export type EdgeCacheOptions = {
  cacheControl?: string;
  allowedParams?: readonly string[];
  cacheStorage?: Cache | null;
};

const DEFAULT_CACHE_CONTROL =
  "public, max-age=60, s-maxage=300, stale-while-revalidate=600";

const IGNORED_PARAM_PREFIXES = ["utm_", "fbclid", "gclid", "yclid", "_"];

export function buildCanonicalCacheRequest(
  rawUrl: string,
  allowedParams?: readonly string[],
): Request {
  const parsed = new URL(rawUrl);
  parsed.protocol = "https:";
  parsed.hostname = parsed.hostname.toLowerCase();
  parsed.pathname = parsed.pathname.toLowerCase();
  parsed.hash = "";

  const allowSet = allowedParams ? new Set(allowedParams) : null;
  const entries = Array.from(parsed.searchParams.entries())
    .filter(([key]) => {
      const lower = key.toLowerCase();
      if (allowSet) {
        return allowSet.has(key);
      }
      return !IGNORED_PARAM_PREFIXES.some((prefix) => lower.startsWith(prefix));
    })
    .sort(([aKey, aVal], [bKey, bVal]) =>
      aKey === bKey ? aVal.localeCompare(bVal) : aKey.localeCompare(bKey),
    );

  parsed.search = "";
  for (const [key, value] of entries) {
    parsed.searchParams.append(key, value);
  }

  return new Request(parsed.toString(), { method: "GET" });
}

function getDefaultCache(): Cache | null {
  try {
    if (typeof caches !== "undefined" && caches && "default" in caches) {
      return (caches as unknown as { default: Cache }).default ?? null;
    }
  } catch {
    return null;
  }
  return null;
}

function stripOriginSpecificHeaders(headers: Headers): Headers {
  const clean = new Headers(headers);
  clean.delete("access-control-allow-origin");
  clean.delete("access-control-allow-credentials");
  clean.delete("access-control-expose-headers");
  clean.delete("set-cookie");
  return clean;
}

export async function withEdgeCache(
  request: Request,
  produce: () => Promise<Response>,
  options: EdgeCacheOptions = {},
): Promise<Response> {
  if (request.method !== "GET") {
    return produce();
  }

  const cache =
    options.cacheStorage !== undefined ? options.cacheStorage : getDefaultCache();
  if (!cache) {
    return produce();
  }

  const cacheKey = buildCanonicalCacheRequest(
    request.url,
    options.allowedParams,
  );
  const cacheControl = options.cacheControl ?? DEFAULT_CACHE_CONTROL;

  try {
    const cached = await cache.match(cacheKey);
    if (cached) {
      const hitHeaders = stripOriginSpecificHeaders(cached.headers);
      hitHeaders.set("Cache-Control", cacheControl);
      hitHeaders.set("X-Cache", "HIT");
      return new Response(cached.body, {
        status: cached.status,
        statusText: cached.statusText,
        headers: hitHeaders,
      });
    }
  } catch {
    // Cache lookup failure should never break live API traffic.
  }

  const fresh = await produce();
  if (fresh.status !== 200) {
    return fresh;
  }

  const cacheableHeaders = stripOriginSpecificHeaders(fresh.headers);
  cacheableHeaders.set("Cache-Control", cacheControl);
  cacheableHeaders.set("X-Cache", "MISS");

  const bodyBytes = await fresh.arrayBuffer();
  const toStore = new Response(bodyBytes, {
    status: 200,
    headers: stripOriginSpecificHeaders(cacheableHeaders),
  });

  try {
    await cache.put(cacheKey, toStore);
  } catch {
    // Cache write failure should never break live API traffic.
  }

  return new Response(bodyBytes, {
    status: 200,
    headers: cacheableHeaders,
  });
}
