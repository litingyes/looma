import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import type { RequestContext } from "../src/server/context.ts";
import { resetDemoStore, demoStore } from "../src/server/demo/store.ts";
import { ApiError } from "../src/server/errors.ts";
import {
  MAX_EXPORT_BYTES,
  assertExportSize,
  exportVault,
  formatItemMarkdown,
  isExportableItem,
} from "../src/server/export/service.ts";
import { createZip, listZipEntries } from "../src/server/export/zip.ts";
import { getItem } from "../src/server/services/items.ts";
import { apiApp } from "../src/server/api/app.ts";

const ctx: RequestContext = {
  headers: new Headers(),
  appendSetCookie() {},
};

function readEntry(zip: Uint8Array, name: string): Uint8Array {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let offset = 0;

  while (offset + 30 <= zip.byteLength) {
    assert.equal(view.getUint32(offset, true), 0x04034b50);
    const compressedSize = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const entryName = new TextDecoder().decode(zip.slice(nameStart, nameStart + nameLength));
    const dataStart = nameStart + nameLength + extraLength;
    if (entryName === name) return zip.slice(dataStart, dataStart + compressedSize);
    offset = dataStart + compressedSize;
  }

  throw new Error(`ZIP entry not found: ${name}`);
}

beforeEach(() => {
  process.env.DEMO_MODE = "1";
  resetDemoStore();
});

test("zip writer stores UTF-8 entries and a central directory", () => {
  const zip = createZip([
    { path: "manifest.json", data: new TextEncoder().encode("{}") },
    { path: "blobs/条目.txt", data: new TextEncoder().encode("hello") },
  ]);

  assert.deepEqual(listZipEntries(zip), ["manifest.json", "blobs/条目.txt"]);
  assert.equal(new TextDecoder().decode(readEntry(zip, "manifest.json")), "{}");
  assert.equal(new TextDecoder().decode(readEntry(zip, "blobs/条目.txt")), "hello");
});

test("item markdown includes front matter and the current body", async () => {
  const item = await getItem(ctx, "itm_01");
  assert.ok(item);
  assert.equal(isExportableItem(item), true);

  const markdown = formatItemMarkdown(item);
  assert.match(markdown, /^---\nid: "itm_01"/);
  assert.match(markdown, /title: "个人数据中枢的产品边界"/);
  assert.match(markdown, /tags: \["产品","PDH","边界"\]/);
  assert.match(markdown, /# 个人数据中枢的产品边界/);

  const image = await getItem(ctx, "itm_08");
  assert.ok(image);
  assert.equal(isExportableItem(image), false);
});

test("demo vault export contains manifest, data files and checksums", async () => {
  const archive = await exportVault(ctx);
  assert.ok(archive.zip.byteLength > 0);
  assert.match(archive.filename, /^looma-export-vault_default-\d{4}-\d{2}-\d{2}\.zip$/);

  const entries = listZipEntries(archive.zip);
  for (const name of [
    "manifest.json",
    "README.md",
    "items.jsonl",
    "sources.jsonl",
    "revisions.jsonl",
    "collections.jsonl",
    "blobs.jsonl",
    "checksums.sha256",
  ]) {
    assert.ok(entries.includes(name), `missing ${name}`);
  }

  const manifest = JSON.parse(
    new TextDecoder().decode(readEntry(archive.zip, "manifest.json")),
  ) as {
    counts: { items: number; collections: number };
    scope: { excludes: string[] };
  };
  assert.equal(manifest.counts.items, demoStore().items.length);
  assert.equal(manifest.counts.collections, demoStore().collections.length);
  assert.deepEqual(manifest.scope.excludes, ["workspace", "deleted"]);

  const checksums = new TextDecoder()
    .decode(readEntry(archive.zip, "checksums.sha256"))
    .trim()
    .split("\n");
  assert.equal(checksums.length, entries.length - 1);
  assert.ok(checksums.every((line) => /^[0-9a-f]{64}  /.test(line)));
});

test("export limit rejects oversized vaults", () => {
  assert.throws(
    () => assertExportSize(MAX_EXPORT_BYTES + 1),
    (error: unknown) => error instanceof ApiError && error.status === 413,
  );
});

test("export API returns a zip and a markdown item", async () => {
  const vault = await apiApp.request("/api/v1/export");
  assert.equal(vault.status, 200);
  assert.match(vault.headers.get("content-type") ?? "", /application\/zip/);
  const bytes = new Uint8Array(await vault.arrayBuffer());
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);

  const item = await apiApp.request("/api/v1/items/itm_01/export");
  assert.equal(item.status, 200);
  assert.match(item.headers.get("content-type") ?? "", /text\/markdown/);
  assert.match(await item.text(), /# 个人数据中枢的产品边界/);

  const image = await apiApp.request("/api/v1/items/itm_08/export");
  assert.equal(image.status, 409);
});
