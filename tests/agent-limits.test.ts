import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { assertWriteContent } from "../src/server/agent/limits.ts";
import { checkAgentRateLimit, resetAgentRateLimit } from "../src/server/agent/rate-limit.ts";
import { ApiError } from "../src/server/errors.ts";

beforeEach(() => {
  process.env.DEMO_MODE = "1";
  resetAgentRateLimit();
});

test("write content is capped at 256KB", () => {
  assert.doesNotThrow(() => assertWriteContent("x".repeat(256 * 1024)));
  assert.throws(
    () => assertWriteContent("x".repeat(256 * 1024 + 1)),
    (error: unknown) =>
      error instanceof ApiError && error.code === "payload_too_large" && error.status === 400,
  );
});

test("rate limit rejects after the window budget", async () => {
  for (let index = 0; index < 3; index += 1) {
    await checkAgentRateLimit("token:test", "write", 3, 60);
  }
  await assert.rejects(
    () => checkAgentRateLimit("token:test", "write", 3, 60),
    (error: unknown) =>
      error instanceof ApiError &&
      error.code === "rate_limited" &&
      error.status === 429 &&
      (error.details as { retryAfter?: number }).retryAfter === 60,
  );

  resetAgentRateLimit();
  await assert.doesNotReject(() => checkAgentRateLimit("token:test", "write", 3, 60));
});
