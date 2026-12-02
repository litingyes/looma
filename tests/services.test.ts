import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import type { RequestContext } from "../src/server/context.ts";
import { resetDemoStore } from "../src/server/demo/store.ts";
import { ApiError } from "../src/server/errors.ts";
import { getViewer } from "../src/server/session.ts";
import {
  captureNote,
  getInbox,
  getItem,
  getStats,
  listItems,
  restoreRevision,
  searchItems,
  updateItemContent,
  updateItemMetadata,
} from "../src/server/services/items.ts";

const ctx: RequestContext = {
  headers: new Headers(),
  appendSetCookie() {},
};

beforeEach(() => {
  process.env.DEMO_MODE = "1";
  resetDemoStore();
});

test("demo viewer is available without auth", async () => {
  const viewer = await getViewer(ctx);
  assert.equal(viewer?.id, "demo_user");
  assert.equal(viewer?.demo, true);
});

test("demo item list and search use the shared store", async () => {
  const items = await listItems(ctx);
  assert.equal(items.length, 8);

  const search = await searchItems(ctx, "Cloudflare");
  assert.ok(search.items.length > 0);
  assert.ok(search.items.every((item) => item.title || item.excerpt));
});

test("demo capture creates an item visible to list and detail", async () => {
  const created = await captureNote(ctx, {
    title: "Service layer smoke test",
    content: "Hello from the demo store.",
    tags: ["test"],
  });

  assert.equal(created.kind, "note");
  assert.equal(created.tags[0], "test");

  const items = await listItems(ctx);
  assert.equal(items.length, 9);
  assert.ok(items.some((item) => item.id === created.id));

  const detail = await getItem(ctx, created.id);
  assert.equal(detail?.content, "Hello from the demo store.");
});

test("demo content edit appends a revision", async () => {
  const before = await getItem(ctx, "itm_01");
  assert.ok(before);

  const updated = await updateItemContent(ctx, "itm_01", "# Updated\n\nNew body.");
  assert.equal(updated.content, "# Updated\n\nNew body.");
  assert.equal(updated.revisions.length, before.revisions.length + 1);
});

test("demo metadata edit updates tags and collection", async () => {
  const updated = await updateItemMetadata(ctx, "itm_01", {
    title: "Renamed",
    tags: ["a", "b"],
    collection: "Inbox",
  });

  assert.equal(updated.title, "Renamed");
  assert.deepEqual(updated.tags, ["a", "b"]);
  assert.equal(updated.collection, "Inbox");
});

test("demo restore is explicitly unavailable", async () => {
  await assert.rejects(
    () => restoreRevision(ctx, "itm_01", "itm_01_rev_1"),
    (error: unknown) =>
      error instanceof ApiError && error.status === 409 && error.code === "demo_read_only",
  );
});

test("demo stats and inbox read the same store", async () => {
  const stats = await getStats(ctx);
  assert.equal(stats.total, 8);
  assert.equal(stats.notes, 3);

  const inbox = await getInbox(ctx);
  assert.ok(inbox.jobs.length > 0);
  assert.equal(inbox.recent.length, 5);
});
