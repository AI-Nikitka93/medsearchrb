import { strict as assert } from "node:assert";
import { test } from "node:test";

import type { WorkerBindings } from "../env";
import { withEdgeCache } from "../utils/edge-cache";
import api from "./api";

const searchResult = {
  intent: "specialty",
  normalized_query: "сердце",
  mapped_specialties: ["Кардиолог"],
  suggested_terms: [],
  confidence: 0.96,
  reason: "Подходящая специальность найдена.",
};

function makeEnv(overrides: Partial<WorkerBindings> = {}) {
  return {
    APP_ENV: "test",
    TURSO_DATABASE_URL: "libsql://example.invalid",
    TURSO_AUTH_TOKEN: "test-token",
    INGEST_SHARED_SECRET: "test-secret",
    ...overrides,
  } as WorkerBindings;
}

test("public search ignores provider overrides and never falls back to Groq", async () => {
  let aiCalls = 0;
  let externalFetchCalls = 0;
  const originalFetch = globalThis.fetch;
  const env = makeEnv({
    GROQ_API_KEY: "test-key-not-used",
    AI_SEARCH_RATE_LIMITER: {
      limit: async ({ key }) => {
        assert.equal(key, "ai-search:203.0.113.9");
        return { success: true };
      },
    },
    AI: {
      run: async () => {
        aiCalls += 1;
        return {
          response: JSON.stringify({
            ...searchResult,
            intent: "mixed",
            mapped_specialties: [],
            confidence: 0.2,
          }),
        };
      },
    } as unknown as Ai,
  });

  globalThis.fetch = async () => {
    externalFetchCalls += 1;
    throw new Error("External network is disabled in this test");
  };

  try {
    const response = await api.request(
      "/search/understand",
      {
        method: "POST",
        headers: {
          "CF-Connecting-IP": "203.0.113.9",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ q: "сердце", provider: "groq" }),
      },
      env,
    );
    const body = (await response.json()) as { provider?: string };

    assert.equal(response.status, 200);
    assert.equal(body.provider, "cloudflare");
    assert.equal(aiCalls, 1);
    assert.equal(externalFetchCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("search understanding does not accept sensitive query text in a GET URL", async () => {
  let aiCalls = 0;
  const env = makeEnv({
    AI: {
      run: async () => {
        aiCalls += 1;
        return { response: JSON.stringify(searchResult) };
      },
    } as unknown as Ai,
  });

  const response = await api.request("/search/understand?q=сердце", {}, env);

  assert.equal(response.status, 404);
  assert.equal(aiCalls, 0);
});

test("rate-limited search returns 429 before invoking an AI provider", async () => {
  let aiCalls = 0;
  const env = makeEnv({
    AI_SEARCH_RATE_LIMITER: {
      limit: async () => ({ success: false }),
    },
    AI: {
      run: async () => {
        aiCalls += 1;
        return { response: JSON.stringify(searchResult) };
      },
    } as unknown as Ai,
  });

  const response = await api.request(
    "/search/understand",
    {
      method: "POST",
      headers: {
        "CF-Connecting-IP": "203.0.113.9",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ q: "сердце" }),
    },
    env,
  );

  assert.equal(response.status, 429);
  assert.equal(response.headers.get("retry-after"), "60");
  assert.equal(aiCalls, 0);
});

test("production search fails closed when the rate limiter binding is missing", async () => {
  const response = await api.request(
    "/search/understand",
    {
      method: "POST",
      headers: {
        "CF-Connecting-IP": "203.0.113.9",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ q: "сердце" }),
    },
    makeEnv({ APP_ENV: "production" }),
  );

  assert.equal(response.status, 503);
});

test("doctor filters reject overlong values before database access", async (t) => {
  const env = makeEnv({ TURSO_DATABASE_URL: "" });
  const oversizedValue = "x".repeat(121);

  for (const filter of ["q", "specialty", "clinic"]) {
    await t.test(filter, async () => {
      const response = await api.request(
        `/doctors?${filter}=${oversizedValue}`,
        {},
        env,
      );

      assert.equal(response.status, 400);
    });
  }
});

test("promotion clinic filter rejects overlong values before database access", async () => {
  const response = await api.request(
    `/promotions?clinic=${"x".repeat(121)}`,
    {},
    makeEnv({ TURSO_DATABASE_URL: "" }),
  );

  assert.equal(response.status, 400);
});

test("telemetry ignores unrecognized event names instead of logging client input", async () => {
  const originalConsoleLog = console.log;
  const loggedItems: unknown[][] = [];
  console.log = (...args: unknown[]) => {
    loggedItems.push(args);
  };

  try {
    const response = await api.request(
      "/telemetry",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventName: "user supplied log field\nforged_entry=true",
          timestamp: "2026-10-23T12:00:00.000Z",
          platform: "web",
          viewport: "desktop",
        }),
      },
      makeEnv(),
    );

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
    assert.equal(loggedItems.length, 0);
  } finally {
    console.log = originalConsoleLog;
  }
});

function makeMemoryCache(): Cache {
  const store = new Map<string, Response>();
  return {
    match: async (req: RequestInfo | URL) => {
      const key = typeof req === "string" ? req : req instanceof URL ? req.toString() : req.url;
      const hit = store.get(key);
      return hit ? hit.clone() : undefined;
    },
    put: async (req: RequestInfo | URL, res: Response) => {
      const key = typeof req === "string" ? req : req instanceof URL ? req.toString() : req.url;
      store.set(key, res.clone());
    },
  } as unknown as Cache;
}

test("edge cache returns MISS then HIT, canonicalizes params, and strips CORS headers", async () => {
  const cache = makeMemoryCache();
  let calls = 0;

  const produce = async () => {
    calls += 1;
    return new Response(JSON.stringify({ ok: true, calls }), {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "https://evil.example",
      },
    });
  };

  const first = await withEdgeCache(
    new Request("https://api.test/api/v1/doctors?per_page=20&page=1&utm_source=tg"),
    produce,
    { cacheStorage: cache, allowedParams: ["page", "per_page"] },
  );
  const second = await withEdgeCache(
    new Request("https://api.test/api/v1/doctors?page=1&per_page=20&fbclid=xyz"),
    produce,
    { cacheStorage: cache, allowedParams: ["page", "per_page"] },
  );

  assert.equal(first.headers.get("X-Cache"), "MISS");
  assert.equal(second.headers.get("X-Cache"), "HIT");
  assert.equal(first.headers.get("Access-Control-Allow-Origin"), null);
  assert.equal(second.headers.get("Access-Control-Allow-Origin"), null);
  assert.equal(calls, 1);
  assert.deepEqual(await second.json(), { ok: true, calls: 1 });
});

test("edge cache never caches non-200 or POST requests", async () => {
  const cache = makeMemoryCache();
  let calls = 0;

  const produce404 = async () => {
    calls += 1;
    return new Response(JSON.stringify({ error: "not found" }), { status: 404 });
  };
  await withEdgeCache(new Request("https://api.test/api/v1/doctors/missing"), produce404, {
    cacheStorage: cache,
  });
  await withEdgeCache(new Request("https://api.test/api/v1/doctors/missing"), produce404, {
    cacheStorage: cache,
  });
  assert.equal(calls, 2);

  await withEdgeCache(
    new Request("https://api.test/api/v1/search/understand", { method: "POST" }),
    async () => {
      calls += 1;
      return new Response("{}", { status: 200 });
    },
    { cacheStorage: cache },
  );
  assert.equal(calls, 3);
});

test("search understanding parses OpenAI-compatible choices[0].message.content responses", async () => {
  const env = makeEnv({
    AI_SEARCH_RATE_LIMITER: {
      limit: async () => ({ success: true }),
    },
    AI: {
      run: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                intent: "problem",
                normalized_query: "болит спина нужен невролог",
                mapped_specialties: ["Невролог"],
                suggested_terms: ["невролог"],
                confidence: 0.92,
                reason: "Подходит невролог.",
              }),
            },
          },
        ],
      }),
    } as unknown as Ai,
  });

  const response = await api.request(
    "/search/understand",
    {
      method: "POST",
      headers: {
        "CF-Connecting-IP": "203.0.113.10",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ q: "болит спина нужен невролог" }),
    },
    env,
  );
  const body = (await response.json()) as {
    intent: string;
    mapped_specialties: string[];
    confidence: number;
  };

  assert.equal(response.status, 200);
  assert.equal(body.intent, "problem");
  assert.deepEqual(body.mapped_specialties, ["Невролог"]);
  assert.equal(body.confidence, 0.92);
});

test("search understanding parses nested result.choices[0].message.content responses", async () => {
  const env = makeEnv({
    AI_SEARCH_RATE_LIMITER: {
      limit: async () => ({ success: true }),
    },
    AI: {
      run: async () => ({
        result: {
          choices: [
            {
              message: {
                content: [
                  {
                    type: "text",
                    text: JSON.stringify({
                      intent: "problem",
                      normalized_query: "болит колено",
                      mapped_specialties: ["Ортопед"],
                      suggested_terms: ["ортопед"],
                      confidence: 0.88,
                      reason: "Подходит ортопед.",
                    }),
                  },
                ],
              },
            },
          ],
        },
      }),
    } as unknown as Ai,
  });

  const response = await api.request(
    "/search/understand",
    {
      method: "POST",
      headers: {
        "CF-Connecting-IP": "203.0.113.11",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ q: "болит колено" }),
    },
    env,
  );
  const body = (await response.json()) as {
    intent: string;
    mapped_specialties: string[];
    confidence: number;
  };

  assert.equal(response.status, 200);
  assert.equal(body.intent, "problem");
  assert.deepEqual(body.mapped_specialties, ["Ортопед"]);
  assert.equal(body.confidence, 0.88);
});
