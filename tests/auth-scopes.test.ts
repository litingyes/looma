import assert from "node:assert/strict";
import test from "node:test";
import { CLOUDFLARE_OAUTH_SCOPES } from "../src/server/auth.ts";

test("cloudflare oauth requests identity, account and data-plane scopes", () => {
  assert.ok(
    CLOUDFLARE_OAUTH_SCOPES.includes("user-details.read"),
    "user-details.read is required by Better Auth's /user lookup",
  );
  assert.ok(CLOUDFLARE_OAUTH_SCOPES.includes("account-settings.read"));
  assert.ok(CLOUDFLARE_OAUTH_SCOPES.includes("d1.read"));
  assert.ok(CLOUDFLARE_OAUTH_SCOPES.includes("d1.write"));
  assert.ok(CLOUDFLARE_OAUTH_SCOPES.includes("workers-r2.read"));
  assert.ok(CLOUDFLARE_OAUTH_SCOPES.includes("workers-r2.write"));
  assert.ok(CLOUDFLARE_OAUTH_SCOPES.includes("offline_access"));
});
