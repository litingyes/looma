import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import type { RequestContext } from "../src/server/context.ts";
import { resetDemoStore } from "../src/server/demo/store.ts";
import { ApiError } from "../src/server/errors.ts";
import {
  createCollection,
  deleteCollection,
  listCollections,
  updateCollection,
} from "../src/server/services/collections.ts";
import { captureNote, listItems } from "../src/server/services/items.ts";
import { apiApp } from "../src/server/api/app.ts";

const ctx: RequestContext = {
  headers: new Headers(),
  appendSetCookie() {},
};

beforeEach(() => {
  process.env.DEMO_MODE = "1";
  resetDemoStore();
});

test("demo collections are seeded from item membership with real counts", async () => {
  const collections = await listCollections(ctx);
  assert.deepEqual(
    collections.map((collection) => [collection.name, collection.itemCount]),
    [
      ["Engineering", 3],
      ["Personal", 1],
      ["Research", 4],
    ],
  );

  const research = collections.find((collection) => collection.name === "Research");
  assert.ok(research);
  const items = await listItems(ctx, 200, { collectionId: research.id });
  assert.equal(items.length, 4);
  assert.ok(items.every((item) => item.collectionId === research.id));
});

test("creating, renaming and deleting a demo collection", async () => {
  const created = await createCollection(ctx, { name: "Reading", description: "Later" });
  assert.equal(created.name, "Reading");
  assert.equal(created.itemCount, 0);

  const renamed = await updateCollection(ctx, created.id, { name: "Papers" });
  assert.equal(renamed.name, "Papers");

  const item = await captureNote(ctx, { title: "A note", content: "Body" });
  assert.equal(item.collection, "Inbox");

  await deleteCollection(ctx, created.id);
  const collections = await listCollections(ctx);
  assert.equal(
    collections.some((collection) => collection.id === created.id),
    false,
  );
});

test("duplicate collection names are rejected", async () => {
  await assert.rejects(
    () => createCollection(ctx, { name: "Research" }),
    (error: unknown) => error instanceof ApiError && error.code === "collection_name_taken",
  );

  const collections = await listCollections(ctx);
  const research = collections.find((collection) => collection.name === "Research");
  assert.ok(research);
  const other = collections.find((collection) => collection.name === "Engineering");
  assert.ok(other);

  await assert.rejects(
    () => updateCollection(ctx, other.id, { name: "Research" }),
    (error: unknown) => error instanceof ApiError && error.code === "collection_name_taken",
  );
});

test("deleting a collection keeps its items as unsorted", async () => {
  const collections = await listCollections(ctx);
  const personal = collections.find((collection) => collection.name === "Personal");
  assert.ok(personal);

  await deleteCollection(ctx, personal.id);

  const items = await listItems(ctx);
  const item = items.find((candidate) => candidate.id === "itm_08");
  assert.ok(item);
  assert.equal(item.collection, undefined);
  assert.equal(item.collectionId, undefined);
});

test("collection API lists, creates, updates and deletes", async () => {
  const list = await apiApp.request("/api/v1/collections");
  assert.equal(list.status, 200);
  const initial = (await list.json()) as Array<{ id: string; name: string; itemCount: number }>;
  assert.equal(initial.length, 3);

  const createdResponse = await apiApp.request("/api/v1/collections", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "API collection" }),
  });
  assert.equal(createdResponse.status, 201);
  const created = (await createdResponse.json()) as { id: string; name: string };
  assert.equal(created.name, "API collection");

  const updateResponse = await apiApp.request(`/api/v1/collections/${created.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "API renamed" }),
  });
  assert.equal(updateResponse.status, 200);
  assert.equal(((await updateResponse.json()) as { name: string }).name, "API renamed");

  const deleteResponse = await apiApp.request(`/api/v1/collections/${created.id}`, {
    method: "DELETE",
  });
  assert.equal(deleteResponse.status, 204);

  const after = await apiApp.request("/api/v1/collections");
  const final = (await after.json()) as Array<{ id: string }>;
  assert.equal(
    final.some((collection) => collection.id === created.id),
    false,
  );
});

test("items can be filtered by collection through the API", async () => {
  const list = await apiApp.request("/api/v1/collections");
  const collections = (await list.json()) as Array<{ id: string; name: string }>;
  const engineering = collections.find((collection) => collection.name === "Engineering");
  assert.ok(engineering);

  const response = await apiApp.request(`/api/v1/items?collectionId=${engineering.id}`);
  assert.equal(response.status, 200);
  const items = (await response.json()) as Array<{ collectionId?: string }>;
  assert.equal(items.length, 3);
  assert.ok(items.every((item) => item.collectionId === engineering.id));
});
