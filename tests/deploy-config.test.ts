import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  parseJsonc,
  validateDeployConfig,
  type DeployConfig,
} from "../scripts/check-deploy-config.ts";

const root = resolve(import.meta.dirname, "..");

function readConfig() {
  return parseJsonc(readFileSync(resolve(root, "wrangler.jsonc"), "utf8")) as DeployConfig;
}

test("wrangler.jsonc parses and is production-ready", () => {
  const errors = validateDeployConfig(readConfig());
  assert.deepEqual(errors, []);
});

test("remote APP_ORIGIN is pinned to the public https origin", () => {
  const config = readConfig();
  assert.equal(config.vars?.APP_ORIGIN, "https://looma.fervo.dev");
});

test("localhost APP_ORIGIN is rejected before deploy", () => {
  const config = readConfig();
  config.vars = { ...config.vars, APP_ORIGIN: "http://localhost:3000" };

  const errors = validateDeployConfig(config);
  assert.ok(errors.some((error) => error.includes("must use https")));
  assert.ok(errors.some((error) => error.includes("state_mismatch")));
});

test("APP_ORIGIN with a path is rejected", () => {
  const config = readConfig();
  config.vars = { ...config.vars, APP_ORIGIN: "https://looma.fervo.dev/login" };

  assert.ok(validateDeployConfig(config).some((error) => error.includes("origin only")));
});

test("plain-vars auth secrets are rejected", () => {
  const config = readConfig();
  config.vars = { ...config.vars, BETTER_AUTH_SECRET: "not-a-secret" };

  assert.ok(
    validateDeployConfig(config).some((error) => error.includes("must be a Wrangler secret")),
  );
});

test("JSONC parser keeps comment markers inside strings and drops trailing commas", () => {
  const parsed = parseJsonc(`{
    // a line comment
    "url": "https://looma.fervo.dev//path",
    "text": "comma,} stays",
    /* a block comment */
    "list": [1, 2, 3,],
  }`) as Record<string, unknown>;

  assert.equal(parsed.url, "https://looma.fervo.dev//path");
  assert.equal(parsed.text, "comma,} stays");
  assert.deepEqual(parsed.list, [1, 2, 3]);
});
