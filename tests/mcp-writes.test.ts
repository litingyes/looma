import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import type { RequestContext } from "../src/server/context.ts";
import type { AgentScope } from "../src/lib/types.ts";
import { demoStore, resetDemoStore } from "../src/server/demo/store.ts";
import { createAgentToken, revokeAgentToken } from "../src/server/agent/service.ts";
import { resetAgentTokenStore } from "../src/server/agent/store.ts";
import { resetIdempotencyStore } from "../src/server/agent/idempotency.ts";
import { resetAgentRateLimit } from "../src/server/agent/rate-limit.ts";
import { apiApp } from "../src/server/api/app.ts";
import { approveProposal } from "../src/server/services/proposals.ts";

const ctx: RequestContext = {
  headers: new Headers(),
  appendSetCookie() {},
};

const protocolVersion = "2025-06-18";

beforeEach(() => {
  process.env.DEMO_MODE = "1";
  process.env.APP_ORIGIN = "http://localhost:3000";
  resetDemoStore();
  resetAgentTokenStore();
  resetIdempotencyStore();
  resetAgentRateLimit();
});

async function makeToken(scopes: AgentScope[], name = "MCP write test") {
  return (await createAgentToken(ctx, { name, scopes, expiresInDays: 7 })).token;
}

async function mcp(body: unknown, token: string) {
  return apiApp.request("/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": protocolVersion,
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
}

async function rawCall(token: string, name: string, args: Record<string, unknown> = {}) {
  const response = await mcp(
    {
      jsonrpc: "2.0",
      id: 10,
      method: "tools/call",
      params: { name, arguments: args },
    },
    token,
  );
  assert.equal(response.status, 200);
  const payload = (await response.json()) as {
    result?: {
      structuredContent?: Record<string, unknown>;
      content?: Array<{ text?: string }>;
      isError?: boolean;
    };
  };
  return payload.result;
}

async function call(token: string, name: string, args: Record<string, unknown> = {}) {
  const result = await rawCall(token, name, args);
  assert.equal(result?.isError, undefined, result?.content?.[0]?.text);
  assert.ok(result?.structuredContent);
  return result.structuredContent;
}

async function readBody(token: string, itemId: string) {
  const result = await rawCall(token, "read_item", { itemId });
  assert.equal(result?.isError, undefined, result?.content?.[0]?.text);
  const text = result?.content?.[0]?.text ?? "";
  const marker = text.indexOf("\n---\n");
  return marker === -1 ? text : text.slice(marker + 5);
}

async function expectError(token: string, name: string, args: Record<string, unknown> = {}) {
  const result = await rawCall(token, name, args);
  assert.equal(result?.isError, true);
  return JSON.parse(result?.content?.[0]?.text ?? "{}") as {
    code?: string;
    currentRevisionId?: string;
  };
}

test("capture_note applies with capture:create", async () => {
  const token = await makeToken(["vault:read", "capture:create"]);
  const result = await call(token, "capture_note", {
    title: "Agent note alpha",
    content: "Captured by an agent.",
    tags: ["agent"],
  });

  assert.equal(result.status, "applied");
  assert.ok(result.itemId);
  assert.match(await readBody(token, result.itemId as string), /Captured by an agent/);
});

test("capture_note proposes when the token only has vault:propose", async () => {
  const token = await makeToken(["vault:read", "vault:propose"]);
  const result = await call(token, "capture_note", {
    title: "Agent note beta",
    content: "This needs review.",
  });

  assert.equal(result.status, "proposed");
  assert.equal(result.requiresReview, true);
  assert.ok(result.proposalId);

  const search = await call(token, "search_items", { query: "Agent note beta" });
  assert.equal((search.hits as unknown[]).length, 0);

  const proposals = await call(token, "list_proposals", {});
  assert.equal((proposals.proposals as unknown[]).length, 1);
});

test("update_content proposes without touching the item, then approval applies it", async () => {
  const token = await makeToken(["vault:read", "vault:propose"]);
  const before = await readBody(token, "itm_01");
  const proposed = await call(token, "update_content", {
    itemId: "itm_01",
    content: "Proposed replacement content.",
    changeSummary: "Tighten the intro",
  });

  assert.equal(proposed.status, "proposed");
  assert.ok(proposed.proposalId);
  const unchanged = await readBody(token, "itm_01");
  assert.equal(unchanged, before);

  const approval = await approveProposal(ctx, proposed.proposalId as string);
  assert.equal(approval.itemId, "itm_01");
  const after = await readBody(token, "itm_01");
  assert.equal(after, "Proposed replacement content.");

  const details = await call(token, "get_proposal", { proposalId: proposed.proposalId });
  assert.equal((details.proposal as { status: string }).status, "applied");
});

test("update_content applies directly with vault:write", async () => {
  const token = await makeToken(["vault:read", "vault:write"]);
  const result = await call(token, "update_content", {
    itemId: "itm_02",
    content: "Directly updated by a trusted agent.",
    changeSummary: "Direct edit",
  });

  assert.equal(result.status, "applied");
  assert.ok(result.revisionId);
  assert.ok(result.contentHash);
  assert.equal(await readBody(token, "itm_02"), "Directly updated by a trusted agent.");
});

test("read-only tokens cannot write", async () => {
  const token = await makeToken(["vault:read"]);
  const error = await expectError(token, "capture_note", {
    content: "Should not be written.",
  });
  assert.equal(error.code, "insufficient_scope");
});

test("expectedRevisionId rejects a stale edit", async () => {
  const token = await makeToken(["vault:read", "vault:write"]);
  const first = await call(token, "read_item", { itemId: "itm_03" });
  await call(token, "update_content", {
    itemId: "itm_03",
    content: "First edit.",
    expectedRevisionId: first.revisionId,
  });

  const error = await expectError(token, "update_content", {
    itemId: "itm_03",
    content: "Second edit.",
    expectedRevisionId: first.revisionId,
  });
  assert.equal(error.code, "revision_conflict");
  assert.ok(error.currentRevisionId);
});

test("clientRequestId makes capture retries idempotent", async () => {
  const token = await makeToken(["vault:read", "capture:create"]);
  const input = {
    title: "Idempotent note",
    content: "Only once.",
    clientRequestId: "req-1",
  };
  const first = await call(token, "capture_note", input);
  const second = await call(token, "capture_note", input);

  assert.equal(first.itemId, second.itemId);
  assert.equal(second.deduplicated, true);
  const search = await call(token, "search_items", { query: "Idempotent note" });
  assert.equal((search.hits as unknown[]).length, 1);
});

test("list_items paginates and filters by collection", async () => {
  const token = await makeToken(["vault:read"]);
  const first = await call(token, "list_items", { limit: 2 });
  const items = first.items as Array<{ id: string }>;
  assert.equal(items.length, 2);
  assert.ok(first.nextCursor);

  const second = await call(token, "list_items", { limit: 2, cursor: first.nextCursor });
  const secondItems = second.items as Array<{ id: string }>;
  assert.equal(
    secondItems.some((item) => items.some((prev) => prev.id === item.id)),
    false,
  );

  const collections = await call(token, "list_collections", {});
  const research = (collections.collections as Array<{ id: string; name: string }>).find(
    (collection) => collection.name === "Research",
  );
  assert.ok(research);
  const filtered = await call(token, "list_items", { collection: research.name });
  assert.ok(
    (filtered.items as Array<{ collectionId?: string }>).every(
      (item) => item.collectionId === research.id,
    ),
  );
});

test("list_revisions returns the current revision first", async () => {
  const token = await makeToken(["vault:read"]);
  const revisions = await call(token, "list_revisions", { itemId: "itm_01" });
  const list = revisions.revisions as Array<{ revisionId: string }>;
  assert.ok(list.length >= 2);
  const item = demoStore().items.find((candidate) => candidate.id === "itm_01");
  assert.equal(list[0]?.revisionId, item?.revisions[0]?.id);
});

test("update_item applies directly with vault:write", async () => {
  const token = await makeToken(["vault:read", "vault:write"]);
  const updated = await call(token, "update_item", {
    itemId: "itm_06",
    title: "Renamed by MCP",
    tags: ["mcp", "metadata"],
  });
  assert.equal(updated.status, "applied");
  assert.equal(updated.title, "Renamed by MCP");
  assert.deepEqual(updated.tags, ["mcp", "metadata"]);

  const listed = await call(token, "list_items", { limit: 100 });
  const item = (listed.items as Array<{ id: string; title: string; tags: string[] }>).find(
    (candidate) => candidate.id === "itm_06",
  );
  assert.equal(item?.title, "Renamed by MCP");
  assert.deepEqual(item?.tags, ["mcp", "metadata"]);
});

test("update_item proposals change metadata after approval", async () => {
  const token = await makeToken(["vault:read", "vault:propose"]);
  const proposed = await call(token, "update_item", {
    itemId: "itm_04",
    tags: ["proposal", "reviewed"],
    collection: "Engineering",
  });
  assert.equal(proposed.status, "proposed");

  await approveProposal(ctx, proposed.proposalId as string);
  const listed = await call(token, "list_items", { limit: 100 });
  const updated = (
    listed.items as Array<{
      id: string;
      tags: string[];
      collection?: string;
    }>
  ).find((item) => item.id === "itm_04");
  assert.ok(updated);
  assert.ok(updated.tags.includes("proposal"));
  assert.equal(updated.collection, "Engineering");
});

test("restore_revision is unavailable in demo mode", async () => {
  const token = await makeToken(["vault:read", "vault:write"]);
  const error = await expectError(token, "restore_revision", {
    itemId: "itm_01",
    revisionId: "itm_01_rev_1",
  });
  assert.equal(error.code, "demo_read_only");
});

test("revoked tokens cannot use write tools", async () => {
  const created = await createAgentToken(ctx, {
    name: "Revoked writer",
    scopes: ["vault:read", "vault:write"],
    expiresInDays: 7,
  });
  await revokeAgentToken(ctx, created.record.id);
  const response = await mcp(
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "capture_note", arguments: { content: "nope" } },
    },
    created.token,
  );
  assert.equal(response.status, 401);
});
