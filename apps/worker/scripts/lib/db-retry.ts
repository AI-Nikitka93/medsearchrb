export type RetryOptions = {
  attempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
  randomFn?: () => number;
  onRetry?: (error: unknown, attempt: number, delayMs: number) => void;
};

const TRANSIENT_PATTERNS = [
  "socket hang up",
  "econnreset",
  "etimedout",
  "eai_again",
  "enotfound",
  "epipe",
  "fetcherror",
  "fetch failed",
  "network error",
  "connection reset",
  "connection closed",
  "http 502",
  "http 503",
  "http 504",
  "status 502",
  "status 503",
  "status 504",
  "sqlite_busy",
  "database is locked",
];

function collectErrorText(error: unknown, depth = 0): string {
  if (!error || depth > 3) {
    return "";
  }

  if (typeof error === "string") {
    return error;
  }

  if (typeof error === "object") {
    const record = error as {
      name?: unknown;
      message?: unknown;
      code?: unknown;
      cause?: unknown;
    };
    return [
      typeof record.name === "string" ? record.name : "",
      typeof record.code === "string" ? record.code : "",
      typeof record.message === "string" ? record.message : "",
      collectErrorText(record.cause, depth + 1),
    ]
      .filter(Boolean)
      .join(" ");
  }

  return "";
}

export function isTransientDbError(error: unknown): boolean {
  if (error && typeof error === "object") {
    const status = (error as { status?: unknown; statusCode?: unknown }).status
      ?? (error as { statusCode?: unknown }).statusCode;
    if (status === 429 || status === 502 || status === 503 || status === 504) {
      return true;
    }
  }

  const text = collectErrorText(error).toLowerCase();
  if (!text) {
    return false;
  }

  return TRANSIENT_PATTERNS.some((pattern) => text.includes(pattern));
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withDbRetry<T>(
  operation: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const attempts = Math.max(1, Math.floor(options.attempts ?? 4));
  const baseDelayMs = Math.max(1, options.baseDelayMs ?? 600);
  const maxDelayMs = Math.max(baseDelayMs, options.maxDelayMs ?? 12_000);
  const sleepFn = options.sleepFn ?? defaultSleep;
  const randomFn = options.randomFn ?? Math.random;

  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt >= attempts || !isTransientDbError(error)) {
        throw error;
      }

      const expDelay = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
      const jitter = Math.floor(expDelay * 0.25 * randomFn());
      const delayMs = Math.min(maxDelayMs, expDelay + jitter);
      options.onRetry?.(error, attempt, delayMs);
      await sleepFn(delayMs);
    }
  }

  throw lastError;
}
