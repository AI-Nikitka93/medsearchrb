import { strict as assert } from "node:assert";
import { test } from "node:test";

import type { WorkerBindings } from "../env";
import { TelegramBotService } from "./telegram-bot-service";

test("/optout routes users to support without collecting or claiming to hide a card", async () => {
  const previousFetch = globalThis.fetch;
  const requests: Array<{ url: string; body: Record<string, unknown> }> = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({
      url: String(input),
      body: JSON.parse(String(init?.body)) as Record<string, unknown>,
    });
    return {
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    } as Response;
  }) as typeof fetch;

  try {
    const service = new TelegramBotService({
      BOT_TOKEN: "test-token",
      SUPPORT_USERNAME: "@privacy_support",
    } as WorkerBindings);

    await service.handleUpdate({
      message: {
        chat: { id: 123 },
        text: "/optout@medsearch_test_bot",
      },
    });
  } finally {
    globalThis.fetch = previousFetch;
  }

  assert.equal(requests.length, 1);
  assert.equal(requests[0]?.url, "https://api.telegram.org/bottest-token/sendMessage");
  assert.equal(requests[0]?.body.chat_id, 123);
  assert.equal(requests[0]?.body.parse_mode, "HTML");
  assert.equal(requests[0]?.body.disable_web_page_preview, true);

  const message = String(requests[0]?.body.text ?? "");
  assert.match(message, /@privacy_support/u);
  assert.match(message, /не скрывает карточку автоматически/u);
  assert.match(message, /Не отправляйте .*медицинские документы/u);
});
