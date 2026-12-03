import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAgentCookieHeader,
  filterSessionCookies,
  mergeSetCookies,
} from "../src/server/agent/cookies.ts";

test("only Better Auth session cookies are stored", () => {
  const headers = new Headers();
  headers.set(
    "cookie",
    [
      "looma_cf=selection",
      "__Secure-better-auth.session_token=token",
      "better-auth.session_data=encoded",
      "better-auth.account_data.0=chunk-a",
      "better-auth.account_data.1=chunk-b",
      "unrelated=value",
    ].join("; "),
  );

  assert.equal(
    filterSessionCookies(headers),
    [
      "__Secure-better-auth.session_token=token",
      "better-auth.session_data=encoded",
      "better-auth.account_data.0=chunk-a",
      "better-auth.account_data.1=chunk-b",
    ].join("; "),
  );
});

test("set-cookie refreshes replace values and remove expired chunks", () => {
  const merged = mergeSetCookies(
    "better-auth.session_token=old; better-auth.account_data.0=a; better-auth.account_data.1=b",
    [
      "better-auth.session_token=new; Path=/; HttpOnly",
      "better-auth.account_data.0=; Max-Age=0; Path=/",
      "better-auth.account_data.1=; Max-Age=0; Path=/",
      "better-auth.account_data.0=fresh; Path=/",
      "unrelated=ignored; Path=/",
    ],
  );

  assert.equal(merged, "better-auth.session_token=new; better-auth.account_data.0=fresh");
});

test("agent cookie header includes the selection cookie", () => {
  assert.equal(
    buildAgentCookieHeader("better-auth.session_token=token", "selection"),
    "better-auth.session_token=token; looma_cf=selection",
  );
});
