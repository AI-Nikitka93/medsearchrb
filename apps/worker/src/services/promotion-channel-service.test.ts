import { strict as assert } from "node:assert";
import { test } from "node:test";

import type { Client } from "@libsql/client/web";

import type { WorkerBindings } from "../env";
import type {
  NotificationOutboxRepository,
  PostedPromotionEvent,
} from "../repositories/notification-outbox-repository";
import type { PromotionAiService } from "./promotion-ai-service";
import { PromotionChannelService } from "./promotion-channel-service";

const env = {
  TURSO_DATABASE_URL: "libsql://test",
  TURSO_AUTH_TOKEN: "test",
  INGEST_SHARED_SECRET: "test",
  BOT_TOKEN: "test-token",
  TELEGRAM_CHANNEL_ID: "@test-channel",
} satisfies WorkerBindings;

const payload = {
  promotion_id: "promotion-1",
  title: "Скидка на обследование",
  description_short: "Предложение и подробные условия проведения акции в клинике на декабрь 2026 года.",
  source_url: "https://clinic.example/promo",
  ends_at: "2026-12-31",
  published_at: "2026-10-20",
  clinic_name: "Клиника",
  clinic_site_url: "https://clinic.example",
  source_name: "test-source",
};

function makeRepository(overrides: Record<string, unknown> = {}) {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const repository = {
    claimPendingPromotionEvents: async () => [
      {
        id: "outbox-1",
        entity_id: "promotion-1",
        dedupe_key: "key-1",
        payload_json: "{}",
        attempt_count: 1,
      },
    ],
    getPromotionChannelPayload: async () => payload,
    markFailed: async (...args: unknown[]) => calls.push({ method: "markFailed", args }),
    markDiscarded: async (...args: unknown[]) => calls.push({ method: "markDiscarded", args }),
    markSent: async (...args: unknown[]) => calls.push({ method: "markSent", args }),
    deactivatePromotion: async (...args: unknown[]) => calls.push({ method: "deactivatePromotion", args }),
    getSentPromotionDelivery: async () => null,
    markSuperseded: async (...args: unknown[]) => calls.push({ method: "markSuperseded", args }),
    listExpiredPostedPromotions: async () => [],
    listPostedPromotionsForSourceCheck: async () => null,
    markPostedPromotionChecked: async (...args: unknown[]) => calls.push({ method: "markPostedPromotionChecked", args }),
    ...overrides,
  } as unknown as NotificationOutboxRepository;

  return { repository, calls };
}

function postedPromotion(overrides: Partial<PostedPromotionEvent> = {}): PostedPromotionEvent {
  return {
    outbox_id: "outbox-1",
    promotion_id: "promotion-1",
    title: "Скидка на обследование",
    description_short: "Условия акции",
    source_url: "https://clinic.example/promo",
    ends_at: "2026-10-23",
    published_at: "2026-10-20",
    clinic_name: "Клиника",
    clinic_site_url: "https://clinic.example",
    source_name: "test-source",
    telegram_chat_id: "-1001234567890",
    telegram_message_id: 42,
    is_active: 1,
    ...overrides,
  };
}

function replaceFetch(handler: typeof fetch) {
  const original = globalThis.fetch;
  globalThis.fetch = handler;
  return () => {
    globalThis.fetch = original;
  };
}

test("an HTTP error from a promotion source does not deactivate or publish it", async () => {
  const { repository, calls } = makeRepository();
  const restoreFetch = replaceFetch(async () => new Response("unavailable", { status: 503 }));

  try {
    const service = new PromotionChannelService(repository, 10, {} as PromotionAiService);
    const result = await service.dispatchPendingWithClient({} as Client, env);

    assert.equal(result.sent, 0);
    assert.equal(result.failed, 1);
    assert.equal(calls.some((call) => call.method === "deactivatePromotion"), false);
    const failedCall = calls.find((call) => call.method === "markFailed");
    assert.ok(failedCall);
    assert.match(String(failedCall.args[2]), /does not confirm that it ended/);
    assert.equal(failedCall.args[4], 6 * 60 * 60 * 1000);
  } finally {
    restoreFetch();
  }
});

test("a generic promotion heading is deferred when it has no offer details", async () => {
  const { repository, calls } = makeRepository({
    getPromotionChannelPayload: async () => ({
      ...payload,
      title: "Скидки и акции месяца",
      description_short: null,
    }),
  });
  let requested = false;
  const restoreFetch = replaceFetch(async () => {
    requested = true;
    throw new Error("unexpected network request");
  });

  try {
    const service = new PromotionChannelService(repository, 10, {} as PromotionAiService);
    const result = await service.dispatchPendingWithClient({} as Client, env);

    assert.equal(result.sent, 0);
    assert.equal(result.skipped, 1);
    assert.equal(requested, false);
    const failedCall = calls.find((call) => call.method === "markDiscarded");
    assert.ok(failedCall);
    assert.match(String(failedCall.args[2]), /Generic promotion title/);
  } finally {
    restoreFetch();
  }
});

test("an undated promotion without detailed offer conditions is discarded", async () => {
  const { repository, calls } = makeRepository({
    getPromotionChannelPayload: async () => ({
      ...payload,
      ends_at: null,
      published_at: null,
      description_short: "Краткое описание без условий.",
    }),
  });
  let requested = false;
  const restoreFetch = replaceFetch(async () => {
    requested = true;
    throw new Error("unexpected network request");
  });

  try {
    const service = new PromotionChannelService(repository, 10, {} as PromotionAiService, 0);
    const result = await service.dispatchPendingWithClient({} as Client, env);

    assert.equal(result.sent, 0);
    assert.equal(result.skipped, 1);
    assert.equal(requested, false);
    const discardedCall = calls.find((call) => call.method === "markDiscarded");
    assert.ok(discardedCall);
    assert.match(String(discardedCall.args[2]), /no detailed offer conditions/);
    assert.equal(calls.some((call) => call.method === "markFailed"), false);
  } finally {
    restoreFetch();
  }
});

test("offers from one article share one source-page check", async () => {
  const offers = [
    { ...payload, promotion_id: "promotion-1", title: "Первое предложение клиники" },
    { ...payload, promotion_id: "promotion-2", title: "Второе предложение клиники" },
  ];
  let payloadIndex = 0;
  const { repository } = makeRepository({
    claimPendingPromotionEvents: async () => [
      { id: "outbox-1", entity_id: "promotion-1", dedupe_key: "key-1", payload_json: "{}", attempt_count: 1 },
      { id: "outbox-2", entity_id: "promotion-2", dedupe_key: "key-2", payload_json: "{}", attempt_count: 1 },
    ],
    getPromotionChannelPayload: async () => offers[payloadIndex++],
  });
  let sourceFetches = 0;
  let telegramSends = 0;
  const restoreFetch = replaceFetch(async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url === payload.source_url) {
      sourceFetches += 1;
      return new Response(
        `Первое предложение клиники. Второе предложение клиники. ${payload.description_short}`,
        { status: 200 },
      );
    }

    telegramSends += 1;
    return new Response(JSON.stringify({
      ok: true,
      result: { message_id: 40 + telegramSends, chat: { id: -1001234567890 } },
    }), { status: 200, headers: { "content-type": "application/json" } });
  });

  try {
    const service = new PromotionChannelService(
      repository,
      10,
      { isAvailable: () => false } as unknown as PromotionAiService,
      0,
    );
    const result = await service.dispatchPendingWithClient({} as Client, env);

    assert.equal(result.sent, 2);
    assert.equal(sourceFetches, 1);
    assert.equal(telegramSends, 2);
  } finally {
    restoreFetch();
  }
});

test("a published post with an expired end date is edited without fetching the source", async () => {
  const post = postedPromotion();
  const { repository, calls } = makeRepository({
    claimPendingPromotionEvents: async () => [],
    listExpiredPostedPromotions: async () => [post],
  });
  const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
  const restoreFetch = replaceFetch(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    requests.push({ url, body });
    return new Response(JSON.stringify({ ok: true, result: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });

  try {
    const service = new PromotionChannelService(repository, 10, {} as PromotionAiService);
    const result = await service.auditPostedPromotionsWithClient({} as Client, env);

    assert.equal(result.date_expired, 1);
    assert.equal(result.edited, 1);
    assert.equal(requests.length, 1);
    assert.match(requests[0].url, /api\.telegram\.org\/bot.*\/editMessageText$/);
    assert.equal(requests[0].body.chat_id, post.telegram_chat_id);
    assert.equal(requests[0].body.message_id, post.telegram_message_id);
    assert.match(String(requests[0].body.text), /Акция завершена/);
    assert.match(String(requests[0].body.text), /Условия акции/);
    assert.equal(calls.some((call) => call.method === "deactivatePromotion"), true);
    assert.equal(calls.some((call) => call.method === "markPostedPromotionChecked"), true);
  } finally {
    restoreFetch();
  }
});

test("a promotion update edits its existing channel post instead of sending a duplicate", async () => {
  const delivery = {
    outbox_id: "sent-outbox",
    chat_id: "-1001234567890",
    message_id: 41,
  };
  const { repository, calls } = makeRepository({
    getSentPromotionDelivery: async () => delivery,
  });
  const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
  const restoreFetch = replaceFetch(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url === payload.source_url) {
      return new Response(
        `${payload.title}. ${payload.description_short}`,
        { status: 200 },
      );
    }

    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    requests.push({ url, body });
    return new Response(JSON.stringify({ ok: true, result: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });

  try {
    const service = new PromotionChannelService(
      repository,
      10,
      { isAvailable: () => false } as unknown as PromotionAiService,
      0,
    );
    const result = await service.dispatchPendingWithClient({} as Client, env);

    assert.equal(result.sent, 0);
    assert.equal(result.edited, 1);
    assert.equal(requests.length, 1);
    assert.match(requests[0].url, /api\.telegram\.org\/bot.*\/editMessageText$/);
    assert.equal(requests[0].body.message_id, delivery.message_id);
    assert.match(String(requests[0].body.text), /Предложение и подробные условия проведения акции/);
    assert.equal(calls.some((call) => call.method === "markSuperseded"), true);
  } finally {
    restoreFetch();
  }
});

test("archive-dated promotion edits existing channel post to ended without calling AI", async () => {
  const archivePayload = {
    ...payload,
    title: "Бесплатное УЗИ щитовидной железы",
    description_short:
      "11.04.2018 Бесплатное УЗИ щитовидной железы для жителей района при обращении в медицинский центр.",
    ends_at: null,
    published_at: null,
  };
  const delivery = {
    outbox_id: "sent-archive-outbox",
    chat_id: "-1001234567890",
    message_id: 152,
  };
  const { repository, calls } = makeRepository({
    getPromotionChannelPayload: async () => archivePayload,
    getSentPromotionDelivery: async () => delivery,
  });
  let aiCalled = false;
  const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
  const restoreFetch = replaceFetch(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url === archivePayload.source_url) {
      return new Response(`${archivePayload.title}. ${archivePayload.description_short}`, { status: 200 });
    }
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    requests.push({ url, body });
    return new Response(JSON.stringify({ ok: true, result: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });

  try {
    const service = new PromotionChannelService(
      repository,
      4,
      {
        isAvailable: () => true,
        auditPromotion: async () => {
          aiCalled = true;
          throw new Error("AI should not be called for deterministic archive dates");
        },
      } as unknown as PromotionAiService,
      0,
    );
    const result = await service.dispatchPendingWithClient({} as Client, env);

    assert.equal(aiCalled, false);
    assert.equal(result.sent, 0);
    assert.equal(result.skipped, 1);
    assert.equal(requests.length, 1);
    assert.match(requests[0].url, /editMessageText$/);
    assert.equal(requests[0].body.message_id, 152);
    assert.match(String(requests[0].body.text), /Акция завершена/);
    assert.equal(calls.some((call) => call.method === "deactivatePromotion"), true);
    assert.equal(calls.some((call) => call.method === "markDiscarded"), true);
  } finally {
    restoreFetch();
  }
});

test("pre-denomination ruble promotion is discarded and not published", async () => {
  const oldRublePayload = {
    ...payload,
    title: "Услуги по гинекологии и УЗИ плюс сертификат",
    description_short:
      "При получении медицинских услуг по гинекологии и УЗИ на сумму 1 500 000 и выше пациентам дарится сертификат на 100 000 рублей.",
    ends_at: null,
    published_at: null,
  };
  const { repository, calls } = makeRepository({
    getPromotionChannelPayload: async () => oldRublePayload,
  });
  let telegramCalled = false;
  const restoreFetch = replaceFetch(async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url === oldRublePayload.source_url) {
      return new Response(`${oldRublePayload.title}. ${oldRublePayload.description_short}`, { status: 200 });
    }
    telegramCalled = true;
    throw new Error("Telegram should not be called for pre-denomination prices");
  });

  try {
    const service = new PromotionChannelService(
      repository,
      4,
      { isAvailable: () => false } as unknown as PromotionAiService,
      0,
    );
    const result = await service.dispatchPendingWithClient({} as Client, env);

    assert.equal(telegramCalled, false);
    assert.equal(result.sent, 0);
    assert.equal(result.skipped, 1);
    assert.equal(calls.some((call) => call.method === "deactivatePromotion"), true);
    const discarded = calls.find((call) => call.method === "markDiscarded");
    assert.ok(discarded);
    assert.match(String(discarded.args[2]), /pre-denomination/i);
  } finally {
    restoreFetch();
  }
});

test("large non-currency counts and license dates do not trigger false-positive archive discard", async () => {
  const validPayload = {
    ...payload,
    title: "Скидка 20 руб на первичный приём",
    description_short:
      "Более 100 000 пациентов выбрали наш центр (лицензия от 14.03.2019). Скидка 20 руб на первичную консультацию врача.",
    ends_at: null,
    published_at: null,
  };
  const { repository, calls } = makeRepository({
    getPromotionChannelPayload: async () => validPayload,
  });
  let telegramCalled = false;
  const restoreFetch = replaceFetch(async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url === validPayload.source_url) {
      return new Response(`${validPayload.title}. ${validPayload.description_short}`, { status: 200 });
    }
    telegramCalled = true;
    return new Response(
      JSON.stringify({ ok: true, result: { message_id: 200, chat: { id: -1001234567890 } } }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  });

  try {
    const service = new PromotionChannelService(
      repository,
      3,
      { isAvailable: () => false } as unknown as PromotionAiService,
      0,
    );
    const result = await service.dispatchPendingWithClient({} as Client, env);

    assert.equal(telegramCalled, true);
    assert.equal(result.sent, 1);
    assert.equal(result.skipped, 0);
    assert.equal(calls.some((call) => call.method === "deactivatePromotion"), false);
  } finally {
    restoreFetch();
  }
});
