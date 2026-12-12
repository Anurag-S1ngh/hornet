import { describe, expect, test } from "bun:test";

import { readTextCapped, ResponseTooLarge } from "./read-capped";

/** a body that would stream forever if fully read */
function endless(chunk: Uint8Array) {
  let sent = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      sent += chunk.byteLength;
      controller.enqueue(chunk);
    },
  });
  return { response: new Response(stream), sent: () => sent };
}

describe("readTextCapped", () => {
  test("stops reading an endless body just past the cap", async () => {
    const { response, sent } = endless(new Uint8Array(64 * 1024));
    await expect(readTextCapped(response, 1024 * 1024)).rejects.toBeInstanceOf(ResponseTooLarge);
    expect(sent()).toBeLessThan(2 * 1024 * 1024);
  });

  test("counts bytes, not characters", async () => {
    const text = "é".repeat(600); // 1200 bytes, 600 characters
    await expect(readTextCapped(new Response(text), 1000)).rejects.toBeInstanceOf(ResponseTooLarge);
    expect(await readTextCapped(new Response(text), 1200)).toBe(text);
  });

  test("rejects an oversized declared content-length without reading", async () => {
    const response = new Response("x", { headers: { "content-length": "999999999" } });
    await expect(readTextCapped(response, 1000)).rejects.toBeInstanceOf(ResponseTooLarge);
  });
});
