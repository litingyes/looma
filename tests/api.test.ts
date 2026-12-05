import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { apiApp } from "../src/server/api/app.ts";
import { resetDemoStore } from "../src/server/demo/store.ts";

beforeEach(() => {
  process.env.DEMO_MODE = "1";
  resetDemoStore();
});

test("health is public", async () => {
  const response = await apiApp.request("/api/v1/health");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
});

test("demo API lists and creates items", async () => {
  const list = await apiApp.request("/api/v1/items");
  assert.equal(list.status, 200);
  const items = (await list.json()) as Array<{ id: string }>;
  assert.equal(items.length, 8);

  const created = await apiApp.request("/api/v1/items", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      title: "API test note",
      content: "Created through Hono.",
      tags: ["api-test"],
    }),
  });
  assert.equal(created.status, 201);
  const item = (await created.json()) as { id: string; title: string };
  assert.equal(item.title, "API test note");

  const detail = await apiApp.request(`/api/v1/items/${item.id}`);
  assert.equal(detail.status, 200);
  assert.equal(((await detail.json()) as { content: string }).content, "Created through Hono.");
});

test("API validates request bodies", async () => {
  const response = await apiApp.request("/api/v1/items", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title: "No content" }),
  });
  assert.equal(response.status, 400);
  const body = (await response.json()) as { error: { code: string } };
  assert.equal(body.error.code, "validation_error");
});

test("API returns 401 without a session", async () => {
  const previousDemo = process.env.DEMO_MODE;
  process.env.DEMO_MODE = "0";
  Reflect.deleteProperty(process.env, "BETTER_AUTH_SECRET");
  Reflect.deleteProperty(process.env, "CLOUDFLARE_OAUTH_CLIENT_SECRET");

  try {
    const response = await apiApp.request("/api/v1/items");
    assert.equal(response.status, 401);
    assert.equal(
      ((await response.json()) as { error: { code: string } }).error.code,
      "unauthorized",
    );
  } finally {
    process.env.DEMO_MODE = previousDemo;
  }
});

test("openapi document exposes every operation", async () => {
  const response = await apiApp.request("/api/openapi.json");
  assert.equal(response.status, 200);
  const document = (await response.json()) as {
    paths: Record<string, Record<string, { operationId?: string }>>;
    components?: { securitySchemes?: Record<string, unknown> };
  };

  assert.ok(document.components?.securitySchemes?.bearerAuth);
  assert.ok(document.paths["/api/v1/context"]);
  assert.ok(document.paths["/api/v1/items/{itemId}/relations"]);
  assert.ok(document.paths["/api/v1/items"]);
  assert.ok(document.paths["/api/v1/items/{itemId}"]);
  assert.ok(document.paths["/api/v1/collections"]);
  assert.ok(document.paths["/api/v1/collections/{collectionId}"]);
  assert.ok(document.paths["/api/v1/export"]);
  assert.ok(document.paths["/api/v1/items/{itemId}/export"]);
  assert.ok(document.paths["/api/v1/proposals"]);
  assert.ok(document.paths["/api/v1/proposals/{proposalId}"]);
  assert.ok(document.paths["/api/v1/proposals/{proposalId}/approve"]);
  assert.ok(document.paths["/api/v1/proposals/{proposalId}/reject"]);
  assert.equal(document.paths["/api/v1/proposals"].get?.operationId, "listProposals");
  assert.equal(document.paths["/api/v1/items"].get?.operationId, "listItems");
  assert.equal(document.paths["/api/v1/items"].post?.operationId, "captureNote");
  assert.equal(document.paths["/api/v1/export"].get?.operationId, "exportVault");
});

test("web capture routes are removed", async () => {
  const capture = await apiApp.request("/api/v1/captures", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url: "https://example.com" }),
  });
  assert.equal(capture.status, 404);

  const retry = await apiApp.request("/api/v1/jobs/job_01/retry", { method: "POST" });
  assert.equal(retry.status, 404);

  const cancel = await apiApp.request("/api/v1/jobs/job_01/cancel", { method: "POST" });
  assert.equal(cancel.status, 404);
});
