import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import type { RequestContext } from "../src/server/context.ts";
import { resetDemoStore } from "../src/server/demo/store.ts";
import { ApiError } from "../src/server/errors.ts";
import {
  authenticateAgent,
  createAgentToken,
  listAgentTokens,
  revokeAgentToken,
} from "../src/server/agent/service.ts";
import { getAgentTokenStore, resetAgentTokenStore } from "../src/server/agent/store.ts";
import { parseAgentToken } from "../src/server/agent/seal.ts";

const ctx: RequestContext = {
  headers: new Headers(),
  appendSetCookie() {},
};

beforeEach(() => {
  process.env.DEMO_MODE = "1";
  process.env.APP_ORIGIN = "http://localhost:3000";
  resetDemoStore();
  resetAgentTokenStore();
});

test("agent token can be created, listed, authenticated and revoked", async () => {
  const created = await createAgentToken(ctx, {
    name: "Test agent",
    scopes: ["vault:read"],
    expiresInDays: 7,
  });

  assert.match(created.token, /^looma_agent_[A-Za-z0-9_-]{16}_[A-Za-z0-9_-]{43}$/);
  assert.equal(created.record.name, "Test agent");
  assert.deepEqual(created.record.scopes, ["vault:read"]);

  const listed = await listAgentTokens(ctx);
  assert.equal(listed.configured, true);
  assert.equal(listed.tokens.length, 1);
  assert.equal(listed.tokens[0]?.id, created.record.id);
  assert.ok(listed.mcpUrl.endsWith("/mcp"));

  const identity = await authenticateAgent(`Bearer ${created.token}`);
  assert.ok(identity);
  assert.equal(identity.record.id, created.record.id);
  assert.equal(identity.context.actor?.id, `agent:${created.record.id}`);
  assert.equal(identity.ownerId, `token:${created.record.id}`);
  assert.equal(identity.context.actor?.ownerId, `token:${created.record.id}`);

  await revokeAgentToken(ctx, created.record.id);
  assert.equal(await authenticateAgent(`Bearer ${created.token}`), null);
  assert.equal((await listAgentTokens(ctx)).tokens.length, 0);
});

test("tokens with capture scope also keep vault:read", async () => {
  const created = await createAgentToken(ctx, {
    name: "Capture agent",
    scopes: ["vault:read", "capture:create"],
    expiresInDays: 30,
  });
  assert.deepEqual(created.record.scopes, ["vault:read", "capture:create"]);
});

test("write scopes are accepted and preserved", async () => {
  const created = await createAgentToken(ctx, {
    name: "Writer",
    scopes: ["vault:read", "vault:propose", "vault:write", "export:create"],
    expiresInDays: 30,
  });
  assert.deepEqual(created.record.scopes, [
    "vault:read",
    "vault:propose",
    "vault:write",
    "export:create",
  ]);
});

test("unknown scopes are rejected", async () => {
  await assert.rejects(
    () =>
      createAgentToken(ctx, {
        name: "Bad scope",
        scopes: ["vault:read", "vault:admin" as never],
        expiresInDays: 7,
      }),
    (error: unknown) => error instanceof ApiError && error.code === "invalid_scope",
  );
});

test("read scope is required", async () => {
  await assert.rejects(
    () =>
      createAgentToken(ctx, {
        name: "Bad",
        scopes: ["capture:create"],
        expiresInDays: 7,
      }),
    (error: unknown) => error instanceof ApiError && error.code === "invalid_scope",
  );
});

test("expired tokens are rejected", async () => {
  const created = await createAgentToken(ctx, {
    name: "Expiring",
    scopes: ["vault:read"],
    expiresInDays: 7,
  });

  const store = await getAgentTokenStore();
  assert.ok(store);
  const record = await store.get(created.record.id);
  assert.ok(record);
  record.expiresAt = Date.now() - 1000;
  await store.put(record, 60);

  assert.equal(await authenticateAgent(`Bearer ${created.token}`), null);
});

test("ids containing base64url underscores still parse", () => {
  const id = "a_b_c_d_e_f_g_hi";
  const secret = "x".repeat(43);
  const parsed = parseAgentToken(`looma_agent_${id}_${secret}`);
  assert.ok(parsed);
  assert.equal(parsed.id, id);
  assert.equal(parsed.secret, secret);
});

test("invalid tokens are rejected", async () => {
  assert.equal(await authenticateAgent(null), null);
  assert.equal(await authenticateAgent("Bearer nope"), null);
  assert.equal(
    await authenticateAgent(
      "Bearer looma_agent_aaaaaaaaaaaaaaaa_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    ),
    null,
  );
});
