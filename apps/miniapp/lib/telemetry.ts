"use client";

type TelemetryPayload = Record<string, unknown>;

const LOCAL_API_BASE_URL = "http://127.0.0.1:8787";
const DEFAULT_API_BASE_URL = "https://medsearchrb-api.aiartnikitka93.workers.dev";
const TELEMETRY_TIMEOUT_MS = 1200;

const ALLOWED_PAYLOAD_KEYS = new Set([
  "queryLength",
  "resultCount",
  "doctorId",
  "clinicNameHash",
  "promoId",
  "targetHost",
  "sourceName",
  "sourceNameHash",
  "sourceType",
]);

function resolveApiBaseUrl() {
  const explicit = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (explicit) {
    return explicit.replace(/\/+$/, "");
  }

  if (typeof window !== "undefined") {
    const { hostname } = window.location;
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      return LOCAL_API_BASE_URL;
    }
  }

  return DEFAULT_API_BASE_URL;
}

function getTelegramWebApp() {
  if (typeof window === "undefined") {
    return undefined;
  }

  return window.Telegram?.WebApp;
}

function getPlatform() {
  return getTelegramWebApp() ? "telegram" : "web";
}

function getViewport() {
  if (typeof window === "undefined") {
    return "unknown";
  }

  return `${window.innerWidth}x${window.innerHeight}`;
}

function sanitizePayload(payload: TelemetryPayload = {}) {
  const sanitized: TelemetryPayload = {};

  for (const [key, value] of Object.entries(payload)) {
    if (!ALLOWED_PAYLOAD_KEYS.has(key)) {
      continue;
    }

    if (typeof value === "number" && Number.isFinite(value)) {
      sanitized[key] = value;
      continue;
    }

    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed.length > 0 && trimmed.length <= 160) {
        sanitized[key] = trimmed;
      }
      continue;
    }

    if (typeof value === "boolean") {
      sanitized[key] = value;
    }
  }

  return sanitized;
}

export function extractHost(url: string | null | undefined) {
  if (!url) {
    return "unknown";
  }

  try {
    return new URL(url).hostname.toLocaleLowerCase("ru-RU");
  } catch {
    return "unknown";
  }
}

export function hashTelemetryValue(value: string) {
  let hash = 0x811c9dc5;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }

  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function normalizeTelemetrySourceName(sourceName: string) {
  const normalized = sourceName.trim().toLocaleLowerCase("ru-RU");

  if (normalized === "ydoc.by" || normalized.includes("ydoc")) {
    return "YDoc.by";
  }

  if (normalized === "103.by" || normalized.includes("103")) {
    return "103.by";
  }

  if (normalized === "doktora.by" || normalized.includes("doktora")) {
    return "Doktora.by";
  }

  return "external_source";
}

export function trackEvent(eventName: string, payload?: TelemetryPayload) {
  if (typeof window === "undefined") {
    return;
  }

  const trimmedEventName = eventName.trim();
  if (!trimmedEventName) {
    return;
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), TELEMETRY_TIMEOUT_MS);

  try {
    void fetch(`${resolveApiBaseUrl()}/api/v1/telemetry`, {
      method: "POST",
      cache: "no-store",
      keepalive: true,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        eventName: trimmedEventName,
        timestamp: new Date().toISOString(),
        platform: getPlatform(),
        viewport: getViewport(),
        payload: sanitizePayload(payload),
      }),
    })
      .catch(() => undefined)
      .finally(() => window.clearTimeout(timeoutId));
  } catch {
    window.clearTimeout(timeoutId);
  }
}
