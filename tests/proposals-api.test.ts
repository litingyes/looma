import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import type { RequestContext } from "../src/server/context.ts";
import { demoStore, resetDemoStore } from "../src/server/demo/store.ts";
import { createAgentToken } from "../src/server/agent/service.ts";
import { resetAgentTokenStore } from "../src/server/agent/store.ts";
import { resetIdempotencyStore } from "../src/server/agent/idempotency.ts";
import { resetAgentRateLimit } from "../src/server/agent/rate-limit.ts";
import { apiApp } from "../src/server/api/app.ts";

const ctx: RequestContext = {
  headers: new Headers(),
  appendSetCookie() {},
};

let proposeToken = "";
let readToken = "";
let writeToken = "";

beforeEach(async () => {
  process.env.DEMO_MODE = "1";
  process.env.APP_ORIGIN = "http://localhost:3000";
  resetDemoStore();
  resetAgentTokenStore();
  resetIdempotencyStore();
  resetAgentRateLimit();

  const proposer = await createAgentToken(ctx, {
    name: "Proposer",
    scopes: ["vault:read", "vault:propose"],
    expiresInDays: 7,
  });
  proposeToken = proposer.token;

  const reader = await createAgentToken(ctx, {
    name: "Reader",
    scopes: ["vault:read"],
    expiresInDays: 7,
  });
  readToken = reader.token;

  const writer = await createAgentToken(ctx, {
    name: "Writer",
    scopes: ["vault:read", "vault:write"],
    expiresInDays: 7,
  });
  writeToken = writer.token;
});

function bearer(token: string) {
  return { authorization: `Bearer ${token}` };
}

async function mcp(token: string, name: string, args: Record<string, unknown>) {
  const response = await apiApp.request("/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
      ...bearer(token),
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    }),
  });
  assert.equal(response.status, 200);
  const payload = (await response.json()) as {
    result?: { structuredContent?: Record<string, unknown>; isError?: boolean };
  };
  assert.equal(payload.result?.isError, undefined);
  return payload.result?.structuredContent ?? {};
}

test("proposals are scoped to their owner over REST", async () => {
  const proposed = await mcp(proposeToken, "update_content", {
    itemId: "itm_01",
    content: "A reviewable change.",
  });
  const proposalId = proposed.proposalId as string;
  assert.ok(proposalId);

  const own = await apiApp.request("/api/v1/proposals", { headers: bearer(proposeToken) });
  assert.equal(own.status, 200);
  const ownBody = (await own.json()) as Array<{ id: string; status: string }>;
  assert.equal(ownBody.length, 1);
  assert.equal(ownBody[0]?.id, proposalId);
  assert.equal(ownBody[0]?.status, "proposed");

  const other = await apiApp.request("/api/v1/proposals", { headers: bearer(readToken) });
  assert.equal(other.status, 200);
  assert.deepEqual(await other.json(), []);

  const ownDetail = await apiApp.request(`/api/v1/proposals/${proposalId}`, {
    headers: bearer(proposeToken),
  });
  assert.equal(ownDetail.status, 200);
  const detail = (await ownDetail.json()) as { preview: { stale: boolean } };
  assert.equal(detail.preview.stale, false);

  const otherDetail = await apiApp.request(`/api/v1/proposals/${proposalId}`, {
    headers: bearer(readToken),
  });
  assert.equal(otherDetail.status, 404);
});

test("only the browser can approve, and approval applies once", async () => {
  const proposed = await mcp(proposeToken, "update_content", {
    itemId: "itm_02",
    content: "Approved content.",
  });
  const proposalId = proposed.proposalId as string;

  const agentAttempt = await apiApp.request(`/api/v1/proposals/${proposalId}/approve`, {
    method: "POST",
    headers: bearer(proposeToken),
  });
  assert.equal(agentAttempt.status, 403);

  const approved = await apiApp.request(`/api/v1/proposals/${proposalId}/approve`, {
    method: "POST",
  });
  assert.equal(approved.status, 200);
  const approval = (await approved.json()) as { itemId: string; revisionId?: string };
  assert.equal(approval.itemId, "itm_02");
  assert.ok(approval.revisionId);

  const again = await apiApp.request(`/api/v1/proposals/${proposalId}/approve`, {
    method: "POST",
  });
  assert.equal(again.status, 200);

  const item = await apiApp.request("/api/v1/items/itm_02", {
    headers: bearer(readToken),
  });
  const body = (await item.json()) as { content: string };
  assert.equal(body.content, "Approved content.");
});

test("a stale proposal is marked as a conflict", async () => {
  const proposed = await mcp(proposeToken, "update_content", {
    itemId: "itm_03",
    content: "Proposal based on an old revision.",
  });
  const proposalId = proposed.proposalId as string;

  await mcp(writeToken, "update_content", {
    itemId: "itm_03",
    content: "A concurrent direct edit.",
  });

  const response = await apiApp.request(`/api/v1/proposals/${proposalId}/approve`, {
    method: "POST",
  });
  assert.equal(response.status, 409);
  const body = (await response.json()) as { error: { code: string } };
  assert.equal(body.error.code, "revision_conflict");

  const detail = await apiApp.request(`/api/v1/proposals/${proposalId}`, {
    headers: bearer(proposeToken),
  });
  const proposal = (await detail.json()) as { status: string };
  assert.equal(proposal.status, "conflict");
});

test("rejecting a proposal leaves the item unchanged", async () => {
  const before = await apiApp.request("/api/v1/items/itm_04", { headers: bearer(readToken) });
  const beforeBody = (await before.json()) as { content: string };

  const proposed = await mcp(proposeToken, "update_content", {
    itemId: "itm_04",
    content: "Rejected content.",
  });
  const proposalId = proposed.proposalId as string;

  const rejected = await apiApp.request(`/api/v1/proposals/${proposalId}/reject`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ note: "Not now." }),
  });
  assert.equal(rejected.status, 200);
  const rejectedBody = (await rejected.json()) as { status: string; decisionNote?: string };
  assert.equal(rejectedBody.status, "rejected");
  assert.equal(rejectedBody.decisionNote, "Not now.");

  const after = await apiApp.request("/api/v1/items/itm_04", { headers: bearer(readToken) });
  const afterBody = (await after.json()) as { content: string };
  assert.equal(afterBody.content, beforeBody.content);
});

test("expired proposals cannot be applied", async () => {
  const proposed = await mcp(proposeToken, "update_content", {
    itemId: "itm_05",
    content: "Too late.",
  });
  const proposalId = proposed.proposalId as string;
  const stored = demoStore().proposals.find((proposal) => proposal.id === proposalId);
  assert.ok(stored);
  stored.expiresAt = Date.now() - 1000;

  const response = await apiApp.request(`/api/v1/proposals/${proposalId}/approve`, {
    method: "POST",
  });
  assert.equal(response.status, 409);
  const body = (await response.json()) as { error: { code: string } };
  assert.equal(body.error.code, "proposal_expired");
  assert.equal(stored.status, "expired");
});

test("capture proposals create an item on approval", async () => {
  const proposed = await mcp(proposeToken, "capture_note", {
    title: "Reviewable capture",
    content: "Created only after approval.",
  });
  assert.equal(proposed.status, "proposed");
  const proposalId = proposed.proposalId as string;

  const approved = await apiApp.request(`/api/v1/proposals/${proposalId}/approve`, {
    method: "POST",
  });
  assert.equal(approved.status, 200);
  const approval = (await approved.json()) as { itemId: string };

  const item = await apiApp.request(`/api/v1/items/${approval.itemId}`, {
    headers: bearer(proposeToken),
  });
  assert.equal(item.status, 200);
  const body = (await item.json()) as { title: string; content: string };
  assert.equal(body.title, "Reviewable capture");
  assert.equal(body.content, "Created only after approval.");
});
