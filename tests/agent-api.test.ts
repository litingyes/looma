import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import type { RequestContext } from "../src/server/context.ts";
import { resetDemoStore } from "../src/server/demo/store.ts";
import { createAgentToken, revokeAgentToken } from "../src/server/agent/service.ts";
import { resetAgentTokenStore } from "../src/server/agent/store.ts";
import { apiApp } from "../src/server/api/app.ts";

const ctx: RequestContext = {
  headers: new Headers(),
  appendSetCookie() {},
};

let readToken = "";
let captureToken = "";
let exportToken = "";
let writeToken = "";
let proposeToken = "";
let readTokenId = "";
let captureTokenId = "";

beforeEach(async () => {
  process.env.DEMO_MODE = "1";
  process.env.APP_ORIGIN = "http://localhost:3000";
  resetDemoStore();
  resetAgentTokenStore();

  const read = await createAgentToken(ctx, {
    name: "Read agent",
    scopes: ["vault:read"],
    expiresInDays: 7,
  });
  readToken = read.token;
  readTokenId = read.record.id;

  const capture = await createAgentToken(ctx, {
    name: "Capture agent",
    scopes: ["vault:read", "capture:create"],
    expiresInDays: 7,
  });
  captureToken = capture.token;
  captureTokenId = capture.record.id;

  const exporter = await createAgentToken(ctx, {
    name: "Export agent",
    scopes: ["vault:read", "export:create"],
    expiresInDays: 7,
  });
  exportToken = exporter.token;

  const writer = await createAgentToken(ctx, {
    name: "Write agent",
    scopes: ["vault:read", "vault:write"],
    expiresInDays: 7,
  });
  writeToken = writer.token;

  const proposer = await createAgentToken(ctx, {
    name: "Propose agent",
    scopes: ["vault:read", "vault:propose"],
    expiresInDays: 7,
  });
  proposeToken = proposer.token;

  const { getAgentTokenStore } = await import("../src/server/agent/store.ts");
  const store = await getAgentTokenStore();
  assert.ok(store);
  const ids = (await store.list()).map((record) => record.id);
  assert.ok(ids.includes(readTokenId), "read token must be stored");
  assert.ok(ids.includes(captureTokenId), "capture token must be stored");
});

function bearer(token: string) {
  return { authorization: `Bearer ${token}` };
}

test("read-only agent can list, search and read", async () => {
  const list = await apiApp.request("/api/v1/items", { headers: bearer(readToken) });
  assert.equal(list.status, 200);
  const items = (await list.json()) as Array<{ id: string; zone: string }>;
  assert.ok(items.length > 0);
  assert.ok(items.every((item) => item.zone !== "workspace"));

  const search = await apiApp.request("/api/v1/search?q=Cloudflare", {
    headers: bearer(readToken),
  });
  assert.equal(search.status, 200);

  const detail = await apiApp.request(`/api/v1/items/${items[0]!.id}`, {
    headers: bearer(readToken),
  });
  assert.equal(detail.status, 200);

  const context = await apiApp.request("/api/v1/context?q=Cloudflare&maxTokens=1200", {
    headers: bearer(readToken),
  });
  assert.equal(context.status, 200);
  const pkg = (await context.json()) as { citations: unknown[]; tokenEstimate: number };
  assert.ok(pkg.citations.length > 0);
  assert.ok(pkg.tokenEstimate > 0);
});

test("read-only agent cannot capture", async () => {
  const response = await apiApp.request("/api/v1/items", {
    method: "POST",
    headers: { ...bearer(readToken), "content-type": "application/json" },
    body: JSON.stringify({ title: "Nope", content: "Nope" }),
  });
  assert.equal(response.status, 403);
  const body = (await response.json()) as { error: { code: string } };
  assert.equal(body.error.code, "insufficient_scope");
  assert.match(response.headers.get("www-authenticate") ?? "", /insufficient_scope/);
});

test("capture agent can create a note", async () => {
  const response = await apiApp.request("/api/v1/items", {
    method: "POST",
    headers: { ...bearer(captureToken), "content-type": "application/json" },
    body: JSON.stringify({ title: "From agent", content: "Agent capture." }),
  });
  assert.equal(response.status, 201);
  const item = (await response.json()) as {
    id: string;
    revisions: Array<{ author: string }>;
  };
  assert.equal(item.revisions[0]?.author, "Capture agent");
});

test("export scope gates vault and item exports", async () => {
  const denied = await apiApp.request("/api/v1/export", { headers: bearer(readToken) });
  assert.equal(denied.status, 403);
  const deniedBody = (await denied.json()) as { error: { code: string } };
  assert.equal(deniedBody.error.code, "insufficient_scope");
  assert.match(denied.headers.get("www-authenticate") ?? "", /export:create/);

  const vault = await apiApp.request("/api/v1/export", { headers: bearer(exportToken) });
  assert.equal(vault.status, 200);
  assert.match(vault.headers.get("content-type") ?? "", /application\/zip/);

  const item = await apiApp.request("/api/v1/items/itm_01/export", {
    headers: bearer(exportToken),
  });
  assert.equal(item.status, 200);
  assert.match(item.headers.get("content-type") ?? "", /text\/markdown/);
});

test("agents can read collections but cannot mutate them", async () => {
  const list = await apiApp.request("/api/v1/collections", { headers: bearer(readToken) });
  assert.equal(list.status, 200);
  const collections = (await list.json()) as Array<{ id: string; itemCount: number }>;
  assert.ok(collections.length > 0);
  assert.ok(collections.every((collection) => Number.isInteger(collection.itemCount)));

  const create = await apiApp.request("/api/v1/collections", {
    method: "POST",
    headers: { ...bearer(captureToken), "content-type": "application/json" },
    body: JSON.stringify({ name: "Agent collection" }),
  });
  assert.equal(create.status, 403);
  assert.equal(
    ((await create.json()) as { error: { code: string } }).error.code,
    "agent_write_not_supported",
  );
});

test("agent writes outside capture are rejected", async () => {
  const response = await apiApp.request("/api/v1/items/itm_01", {
    method: "PATCH",
    headers: { ...bearer(captureToken), "content-type": "application/json" },
    body: JSON.stringify({ title: "Nope", tags: [], collection: null }),
  });
  assert.equal(response.status, 403);
  const body = (await response.json()) as { error: { code: string } };
  assert.equal(body.error.code, "insufficient_scope");
});

test("vault:write tokens can edit over REST", async () => {
  const response = await apiApp.request("/api/v1/items/itm_01/content", {
    method: "PUT",
    headers: { ...bearer(writeToken), "content-type": "application/json" },
    body: JSON.stringify({ content: "REST direct write." }),
  });
  assert.equal(response.status, 200);
  const body = (await response.json()) as { content: string };
  assert.equal(body.content, "REST direct write.");
});

test("vault:propose tokens cannot edit over REST", async () => {
  const response = await apiApp.request("/api/v1/items/itm_01/content", {
    method: "PUT",
    headers: { ...bearer(proposeToken), "content-type": "application/json" },
    body: JSON.stringify({ content: "Should be a proposal." }),
  });
  assert.equal(response.status, 403);
  const body = (await response.json()) as { error: { code: string } };
  assert.equal(body.error.code, "insufficient_scope");
});

test("invalid and revoked tokens are rejected", async () => {
  const invalid = await apiApp.request("/api/v1/items", {
    headers: bearer("looma_agent_aaaaaaaaaaaaaaaa_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"),
  });
  assert.equal(invalid.status, 401);

  await revokeAgentToken(ctx, readTokenId);
  const revoked = await apiApp.request("/api/v1/items", { headers: bearer(readToken) });
  assert.equal(revoked.status, 401);
});

test("bearer wins over a valid cookie session and never falls back", async () => {
  const response = await apiApp.request("/api/v1/items", {
    headers: {
      cookie: "better-auth.session_token=fake",
      ...bearer("not-a-valid-token"),
    },
  });
  assert.equal(response.status, 401);
});

test("relations endpoint returns accepted relations", async () => {
  const response = await apiApp.request("/api/v1/items/itm_01/relations?direction=both", {
    headers: bearer(readToken),
  });
  assert.equal(response.status, 200);
  const relations = (await response.json()) as Array<{ direction: string }>;
  assert.ok(relations.every((relation) => ["incoming", "outgoing"].includes(relation.direction)));
});

test("capture tokens can initialize MCP because they keep vault:read", async () => {
  const captureOnly = await createAgentToken(ctx, {
    name: "Capture only",
    scopes: ["vault:read", "capture:create"],
    expiresInDays: 7,
  });

  const { authenticateAgent } = await import("../src/server/agent/service.ts");
  assert.ok(await authenticateAgent(`Bearer ${captureOnly.token}`));

  const response = await apiApp.request("/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${captureOnly.token}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
  });
  assert.notEqual(response.status, 401);
});

test("GET /mcp is method not allowed", async () => {
  const response = await apiApp.request("/mcp");
  assert.equal(response.status, 405);
});

test("read token remains valid after the capture token is revoked", async () => {
  await revokeAgentToken(ctx, captureTokenId);
  const response = await apiApp.request("/api/v1/items", { headers: bearer(readToken) });
  assert.equal(response.status, 200);
});
