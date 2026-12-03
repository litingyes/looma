import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import type { RequestContext } from "../src/server/context.ts";
import { demoStore, resetDemoStore } from "../src/server/demo/store.ts";
import { createAgentToken, revokeAgentToken } from "../src/server/agent/service.ts";
import { resetAgentTokenStore } from "../src/server/agent/store.ts";
import { apiApp } from "../src/server/api/app.ts";

const ctx: RequestContext = {
  headers: new Headers(),
  appendSetCookie() {},
};

let token = "";
let tokenId = "";
let protocolVersion = "2025-06-18";

beforeEach(async () => {
  process.env.DEMO_MODE = "1";
  process.env.APP_ORIGIN = "http://localhost:3000";
  resetDemoStore();
  resetAgentTokenStore();

  const created = await createAgentToken(ctx, {
    name: "MCP test",
    scopes: ["vault:read"],
    expiresInDays: 7,
  });
  token = created.token;
  tokenId = created.record.id;
});

async function mcp(body: unknown, authorization = `Bearer ${token}`) {
  return apiApp.request("/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": protocolVersion,
      ...(authorization ? { authorization } : {}),
    },
    body: JSON.stringify(body),
  });
}

async function call(
  name: string,
  args: Record<string, unknown>,
  id = 10,
): Promise<Record<string, unknown>> {
  const response = await mcp({
    jsonrpc: "2.0",
    id,
    method: "tools/call",
    params: { name, arguments: args },
  });
  assert.equal(response.status, 200);
  const payload = (await response.json()) as {
    result?: { structuredContent?: Record<string, unknown>; isError?: boolean };
  };
  assert.equal(payload.result?.isError, undefined);
  assert.ok(payload.result?.structuredContent);
  return payload.result.structuredContent;
}

test("MCP requires a bearer token", async () => {
  const response = await apiApp.request("/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
  });
  assert.equal(response.status, 401);
  assert.match(response.headers.get("www-authenticate") ?? "", /Bearer/);
});

test("MCP rejects revoked tokens", async () => {
  await revokeAgentToken(ctx, tokenId);
  const response = await apiApp.request("/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
  });
  assert.equal(response.status, 401);
});

test("MCP initializes and lists exactly five read-only tools", async () => {
  const response = await mcp({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: protocolVersion,
      capabilities: {},
      clientInfo: { name: "looma-test", version: "1.0.0" },
    },
  });
  assert.equal(response.status, 200);
  const init = (await response.json()) as {
    result: { protocolVersion: string; serverInfo: { name: string } };
  };
  protocolVersion = init.result.protocolVersion;
  assert.equal(init.result.serverInfo.name, "looma");

  const listed = await mcp({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
  assert.equal(listed.status, 200);
  const payload = (await listed.json()) as {
    result: {
      tools: Array<{
        name: string;
        annotations?: { readOnlyHint?: boolean; openWorldHint?: boolean };
      }>;
    };
  };
  const names = payload.result.tools.map((tool) => tool.name).sort();
  assert.deepEqual(names, [
    "get_context",
    "get_relations",
    "read_item",
    "search_items",
    "vault_overview",
  ]);
  for (const tool of payload.result.tools) {
    assert.equal(tool.annotations?.readOnlyHint, true);
    assert.equal(tool.annotations?.openWorldHint, false);
  }
});

test("MCP excludes workspace items and truncates long content", async () => {
  await mcp({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion, capabilities: {}, clientInfo: { name: "t", version: "1" } },
  });

  const base = demoStore().items[0]!;
  const workspaceItem = {
    ...base,
    id: "itm_workspace",
    title: "Workspace secret",
    zone: "workspace" as const,
    content: "workspace-only content",
    revisions: [{ ...base.revisions[0]!, id: "itm_workspace_rev_1" }],
  };
  const longItem = {
    ...base,
    id: "itm_long",
    title: "Long item",
    content: "x".repeat(5000),
    revisions: [{ ...base.revisions[0]!, id: "itm_long_rev_1" }],
  };
  demoStore().items.push(workspaceItem, longItem);

  const search = await mcp({
    jsonrpc: "2.0",
    id: 20,
    method: "tools/call",
    params: { name: "search_items", arguments: { query: "Workspace secret" } },
  });
  const searchBody = (await search.json()) as {
    result: { structuredContent: { hits: unknown[] } };
  };
  assert.equal(searchBody.result.structuredContent.hits.length, 0);

  const hidden = await mcp({
    jsonrpc: "2.0",
    id: 21,
    method: "tools/call",
    params: { name: "read_item", arguments: { itemId: "itm_workspace" } },
  });
  const hiddenBody = (await hidden.json()) as { result: { isError?: boolean } };
  assert.equal(hiddenBody.result.isError, true);

  const long = await call("read_item", { itemId: "itm_long", maxBytes: 1024 }, 22);
  assert.equal(long.truncated, true);
  assert.ok(Number(long.contentBytes) >= 5000);
});

test("MCP tools return overview, search and item content", async () => {
  await mcp({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion, capabilities: {}, clientInfo: { name: "t", version: "1" } },
  });

  const overview = await call("vault_overview", {}, 11);
  assert.ok(Number(overview.counts && (overview.counts as { total: number }).total) > 0);

  const search = await call("search_items", { query: "Cloudflare" }, 12);
  const hits = search.hits as Array<{ itemId: string }>;
  assert.ok(hits.length > 0);

  const read = await call("read_item", { itemId: hits[0]!.itemId }, 13);
  assert.equal(read.itemId, hits[0]!.itemId);
  assert.ok(String(read.contentHash).length > 0);

  const context = await call("get_context", { query: "Cloudflare", maxTokens: 1200 }, 14);
  assert.ok((context.citations as unknown[]).length > 0);
  assert.ok(Number(context.tokenEstimate) > 0);

  const relations = await call("get_relations", { itemId: hits[0]!.itemId }, 15);
  assert.ok(Array.isArray(relations.relations));
});
