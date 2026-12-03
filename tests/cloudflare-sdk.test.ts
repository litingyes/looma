import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { CloudflareDataPlane, listCloudflareAccounts } from "../src/server/cloudflare.ts";

const originalFetch = globalThis.fetch;
const calls: Array<{ url: string; init: RequestInit }> = [];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function installFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    calls.push({ url, init });
    return handler(url, init);
  }) as typeof fetch;
}

beforeEach(() => {
  calls.length = 0;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("D1 query goes through the official SDK and maps results", async () => {
  installFetch(() =>
    json({
      success: true,
      result: [{ success: true, results: [{ id: "item_1" }], meta: { rows_read: 1 } }],
    }),
  );

  const plane = new CloudflareDataPlane("token_1", "account_1", "database_1", "bucket_1");
  const rows = await plane.query<{ id: string }>("select * from items where id = ?", ["item_1"]);

  assert.deepEqual(rows, [{ id: "item_1" }]);
  assert.equal(calls.length, 1);

  const [call] = calls;
  assert.match(
    call!.url,
    /^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/account_1\/d1\/database\/database_1\/query$/,
  );
  assert.equal(call!.init.method, "POST");
  assert.equal(new Headers(call!.init.headers).get("authorization"), "Bearer token_1");
  assert.deepEqual(JSON.parse(String(call!.init.body)), {
    sql: "select * from items where id = ?",
    params: ["item_1"],
  });
});

test("D1 batch goes through the official SDK and keeps per-statement results", async () => {
  installFetch(() =>
    json({
      success: true,
      result: [
        { success: true, results: [{ id: "item_1" }], meta: { changes: 1 } },
        { success: true, results: [], meta: { changes: 0 } },
      ],
    }),
  );

  const plane = new CloudflareDataPlane("token_1", "account_1", "database_1", "bucket_1");
  const results = await plane.batch([
    { sql: "insert into items (id) values (?)", params: ["item_1"] },
    { sql: "update items set title = ? where id = ?", params: ["Title", "item_1"] },
  ]);

  assert.deepEqual(
    results.map((result) => result.results),
    [[{ id: "item_1" }], []],
  );
  assert.equal(results[0]!.success, true);
  assert.deepEqual(JSON.parse(String(calls[0]!.init.body)), {
    batch: [
      { sql: "insert into items (id) values (?)", params: ["item_1"] },
      { sql: "update items set title = ? where id = ?", params: ["Title", "item_1"] },
    ],
  });
});

test("listCloudflareAccounts uses the SDK page shape and maps account fields", async () => {
  installFetch((url) => {
    assert.match(url, /\/accounts$/);
    return json({
      success: true,
      result: [{ id: "account_1", name: "Main", type: "standard" }],
      result_info: { page: 1, per_page: 20, count: 1, total_count: 1, total_pages: 1 },
    });
  });

  const accounts = await listCloudflareAccounts("token_1");
  assert.deepEqual(accounts, [{ id: "account_1", name: "Main" }]);
  assert.equal(calls.length, 1);
});

test("SDK errors keep the Cloudflare error message", async () => {
  installFetch(() =>
    json(
      {
        success: false,
        errors: [
          { code: 10000, message: "Authentication error" },
          { code: 10001, message: "Invalid token" },
        ],
      },
      403,
    ),
  );

  const plane = new CloudflareDataPlane("token_1", "account_1", "database_1", "bucket_1");
  await assert.rejects(
    () => plane.query("select 1"),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.message, "Authentication error; Invalid token");
      return true;
    },
  );
});

test("R2 object I/O keeps literal slashes in object keys", async () => {
  installFetch((_url, init) => {
    if (!init.method || init.method === "GET") return new Response("hello", { status: 200 });
    return new Response("", { status: 200 });
  });

  const plane = new CloudflareDataPlane("token_1", "account_1", "database_1", "bucket_1");
  const object = await plane.getObject("vaults/vault_1/blobs/blob_1");
  assert.equal(await object.text(), "hello");
  assert.equal(
    calls[0]!.url,
    "https://api.cloudflare.com/client/v4/accounts/account_1/r2/buckets/bucket_1/objects/vaults/vault_1/blobs/blob_1",
  );
  assert.ok(!calls[0]!.url.includes("%2F"));

  await plane.putObject("vaults/vault_1/blobs/blob_1", new ArrayBuffer(2), "image/png");
  assert.equal(calls[1]!.init.method, "PUT");
  assert.equal(new Headers(calls[1]!.init.headers).get("content-type"), "image/png");

  await plane.deleteObject("vaults/vault_1/blobs/blob_1");
  assert.equal(calls[2]!.init.method, "DELETE");
});

test("R2 getObject still returns non-2xx responses for callers to map", async () => {
  installFetch(() => new Response("missing", { status: 404 }));

  const plane = new CloudflareDataPlane("token_1", "account_1", "database_1", "bucket_1");
  const object = await plane.getObject("vaults/vault_1/blobs/missing");
  assert.equal(object.ok, false);
  assert.equal(object.status, 404);
});

test("R2 writes surface Cloudflare status failures", async () => {
  installFetch(() => new Response("denied", { status: 403 }));

  const plane = new CloudflareDataPlane("token_1", "account_1", "database_1", "bucket_1");
  await assert.rejects(
    () => plane.putObject("vaults/vault_1/blobs/blob_1", new ArrayBuffer(2), "image/png"),
    /R2 upload failed: 403/,
  );
});
