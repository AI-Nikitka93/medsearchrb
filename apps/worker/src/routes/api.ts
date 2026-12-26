import { Hono } from "hono";
import { z } from "zod";

import type { WorkerBindings } from "../env";
import { ensureDbReady } from "../lib/db";
import { DoctorsService } from "../services/doctors-service";
import { PromotionsService } from "../services/promotions-service";
import { SearchAiService } from "../services/search-ai-service";
import { withEdgeCache } from "../utils/edge-cache";
import { errorJson, parsePositiveInt } from "../utils/http";
import { normalizeText } from "../utils/normalize";
import { verifyTelegramInitData } from "../utils/telegram-auth";

const api = new Hono<{ Bindings: WorkerBindings }>();
const doctorsService = new DoctorsService();
const promotionsService = new PromotionsService();
const searchAiService = new SearchAiService();

const doctorQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  specialty: z.string().trim().max(120).optional(),
  clinic: z.string().trim().max(120).optional(),
});

const promotionQuerySchema = z.object({
  clinic: z.string().trim().max(120).optional(),
});

const searchUnderstandSchema = z.object({
  q: z.string().trim().min(2).max(200),
});

const telemetryEventNames = [
  "app_opened",
  "booking_cta_clicked",
  "clinic_card_opened",
  "doctor_card_opened",
  "empty_search_shown",
  "promo_card_opened",
  "search_submitted",
] as const;

const telegramSessionSchema = z.object({
  init_data: z.string().trim().min(1).max(8192),
});

const telemetrySchema = z.object({
  eventName: z.enum(telemetryEventNames),
  timestamp: z.string().trim().min(1).max(40),
  platform: z.string().trim().min(1).max(24),
  viewport: z.string().trim().min(1).max(32),
  payload: z.record(z.string(), z.unknown()).optional(),
});

const telemetryPayloadAllowList = new Set([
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

function sanitizeTelemetryPayload(payload: Record<string, unknown> | undefined) {
  const sanitized: Record<string, string | number | boolean> = {};

  if (!payload) {
    return sanitized;
  }

  for (const [key, value] of Object.entries(payload)) {
    if (!telemetryPayloadAllowList.has(key)) {
      continue;
    }

    if (key.toLowerCase().includes("query") && key !== "queryLength") {
      continue;
    }

    if (key.toLowerCase().includes("clinic") && key !== "clinicNameHash") {
      continue;
    }

    if (typeof value === "number" && Number.isFinite(value)) {
      sanitized[key] = value;
      continue;
    }

    if (typeof value === "boolean") {
      sanitized[key] = value;
      continue;
    }

    if (typeof value === "string") {
      const trimmed = value.trim();
      if (!trimmed || trimmed.length > 160) {
        continue;
      }

      if (key === "doctorId" && !/^[a-zA-Z0-9_-]{6,80}$/.test(trimmed)) {
        continue;
      }

      if (key === "sourceName" && !/^(YDoc\.by|103\.by|Doktora\.by|external_source)$/i.test(trimmed)) {
        continue;
      }

      sanitized[key] = trimmed;
    }
  }

  return sanitized;
}

api.get("/doctors", async (c) =>
  withEdgeCache(
    c.req.raw,
    async () => {
      const query = doctorQuerySchema.safeParse({
        q: c.req.query("q"),
        specialty: c.req.query("specialty"),
        clinic: c.req.query("clinic"),
      });

      if (!query.success) {
        return errorJson(c, 400, "INVALID_FILTERS", query.error.message, false);
      }

      const client = await ensureDbReady(c.env);
      const result = await doctorsService.list(client, {
        q: query.data.q ? normalizeText(query.data.q) : undefined,
        specialty: query.data.specialty ? normalizeText(query.data.specialty) : undefined,
        clinic: query.data.clinic ? normalizeText(query.data.clinic) : undefined,
        page: parsePositiveInt(c.req.query("page"), 1, 500),
        perPage: parsePositiveInt(c.req.query("per_page"), 20, 50),
      });

      return c.json(result);
    },
    { allowedParams: ["q", "specialty", "clinic", "page", "per_page"] },
  ),
);

api.get("/doctors/:id", async (c) =>
  withEdgeCache(
    c.req.raw,
    async () => {
      const doctorId = c.req.param("id");
      const client = await ensureDbReady(c.env);
      const doctor = await doctorsService.getById(client, doctorId);
      if (!doctor) {
        return errorJson(c, 404, "DOCTOR_NOT_FOUND", "doctor not found", false);
      }

      return c.json({ item: doctor });
    },
    { allowedParams: [] },
  ),
);

api.get("/promotions", async (c) =>
  withEdgeCache(
    c.req.raw,
    async () => {
      const query = promotionQuerySchema.safeParse({
        clinic: c.req.query("clinic"),
      });

      if (!query.success) {
        return errorJson(c, 400, "INVALID_FILTERS", query.error.message, false);
      }

      const client = await ensureDbReady(c.env);
      const result = await promotionsService.list(client, {
        clinic: query.data.clinic
          ? normalizeText(query.data.clinic)
          : undefined,
        page: parsePositiveInt(c.req.query("page"), 1, 500),
        perPage: parsePositiveInt(c.req.query("per_page"), 20, 50),
      });

      return c.json(result);
    },
    { allowedParams: ["clinic", "page", "per_page"] },
  ),
);

api.post("/search/understand", async (c) => {
  const payload = await c.req.json().catch(() => null);
  const query = searchUnderstandSchema.safeParse(payload);

  if (!query.success) {
    return errorJson(c, 400, "INVALID_SEARCH_QUERY", query.error.message, false);
  }

  const rateLimiter = c.env.AI_SEARCH_RATE_LIMITER;
  const clientIp = c.req.header("CF-Connecting-IP")?.trim();
  if (!rateLimiter && c.env.APP_ENV === "production") {
    return errorJson(c, 503, "SEARCH_RATE_LIMITER_MISSING", "search is temporarily unavailable", true);
  }
  if (rateLimiter && !clientIp && c.env.APP_ENV === "production") {
    return errorJson(c, 503, "SEARCH_RATE_LIMIT_KEY_MISSING", "search is temporarily unavailable", true);
  }
  if (rateLimiter && clientIp) {
    try {
      const { success } = await rateLimiter.limit({ key: `ai-search:${clientIp}` });
      if (!success) {
        c.header("Retry-After", "60");
        c.header("Cache-Control", "no-store");
        return errorJson(c, 429, "SEARCH_RATE_LIMITED", "too many search requests", true);
      }
    } catch {
      return errorJson(c, 503, "SEARCH_RATE_LIMITER_UNAVAILABLE", "search is temporarily unavailable", true);
    }
  }

  const result = await searchAiService.understandQuery(
    c.env,
    query.data.q,
    "cloudflare",
  );

  return c.json(result);
});

api.post("/telemetry", async (c) => {
  const payload = await c.req.json().catch(() => null);
  const parsed = telemetrySchema.safeParse(payload);

  if (!parsed.success) {
    return c.json({ ok: true });
  }

  const event = {
    type: "telemetry_event",
    eventName: parsed.data.eventName,
    timestamp: parsed.data.timestamp,
    platform: parsed.data.platform === "telegram" ? "telegram" : "web",
    viewport: parsed.data.viewport,
    payload: sanitizeTelemetryPayload(parsed.data.payload),
  };

  console.log(JSON.stringify(event));

  return c.json({ ok: true });
});

api.post("/telegram/session", async (c) => {
  const payload = await c.req.json().catch(() => null);
  const parsed = telegramSessionSchema.safeParse(payload);

  if (!parsed.success) {
    return errorJson(c, 400, "INVALID_TELEGRAM_INIT_DATA", parsed.error.message, false);
  }

  const botToken = c.env.BOT_TOKEN?.trim();
  if (!botToken) {
    return errorJson(c, 503, "BOT_TOKEN_MISSING", "telegram bot token is not configured", false);
  }

  try {
    const session = await verifyTelegramInitData({
      botToken,
      initData: parsed.data.init_data,
      maxAgeSeconds: parsePositiveInt(
        c.env.TELEGRAM_INIT_DATA_MAX_AGE_SECONDS,
        3600,
        86400,
      ),
    });

    return c.json({
      ok: true,
      session,
    });
  } catch (error) {
    return errorJson(
      c,
      401,
      "TELEGRAM_INIT_DATA_INVALID",
      error instanceof Error ? error.message : "telegram init data is invalid",
      false,
    );
  }
});

export default api;
