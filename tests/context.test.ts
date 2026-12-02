import assert from "node:assert/strict";
import test from "node:test";
import { readCookie } from "../src/server/context.ts";

test("readCookie finds a named cookie", () => {
  const headers = new Headers();
  headers.set("cookie", ["a=1", `looma_cf=${"abc123"}`, "z=9"].join("; "));
  assert.equal(readCookie(headers, "looma_cf"), "abc123");
});

test("readCookie decodes encoded cookie values", () => {
  const headers = new Headers();
  const raw = ["abc", "123", "=", "xyz"].join("");
  headers.set("cookie", ["a=1", `looma_cf=${encodeURIComponent(raw)}`].join("; "));
  assert.equal(readCookie(headers, "looma_cf"), raw);
});

test("readCookie returns undefined when missing", () => {
  assert.equal(readCookie(new Headers(), "looma_cf"), undefined);

  const headers = new Headers();
  headers.set("cookie", "session=1; other=2");
  assert.equal(readCookie(headers, "looma_cf"), undefined);
});
