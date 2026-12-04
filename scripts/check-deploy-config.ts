#!/usr/bin/env tsx
/**
 * Fail a production deploy when `wrangler.jsonc` still points at a local
 * origin. Better Auth derives the OAuth `redirect_uri` from `APP_ORIGIN`;
 * deploying `http://localhost:3000` makes Cloudflare send the callback to
 * localhost, so the callback request has no `better-auth.oauth_state` cookie
 * for the public domain and login dies with `state_mismatch`.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export interface DeployConfig {
  name?: string;
  main?: string;
  vars?: Record<string, unknown>;
  d1_databases?: Array<{ binding?: string; database_id?: string }>;
  kv_namespaces?: Array<{ binding?: string; id?: string }>;
  r2_buckets?: Array<{ binding?: string; bucket_name?: string }>;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "[::1]", "::1"]);

/** Strip JSONC comments and trailing commas without touching quoted strings. */
export function parseJsonc(input: string): unknown {
  let output = "";
  let inString = false;
  let escaped = false;

  const push = (char: string) => {
    output += char;
  };

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]!;
    const next = input[index + 1];

    if (inString) {
      push(char);
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }

    if (char === '"') {
      inString = true;
      push(char);
      continue;
    }

    if (char === "/" && next === "/") {
      while (index < input.length && input[index] !== "\n") index += 1;
      push("\n");
      continue;
    }

    if (char === "/" && next === "*") {
      index += 2;
      while (index < input.length && !(input[index] === "*" && input[index + 1] === "/")) {
        index += 1;
      }
      index += 1;
      continue;
    }

    if (char === ",") {
      let lookahead = index + 1;
      while (lookahead < input.length && /\s/.test(input[lookahead]!)) lookahead += 1;
      if (input[lookahead] === "}" || input[lookahead] === "]") continue;
    }

    push(char);
  }

  return JSON.parse(output);
}

export function validateDeployConfig(config: DeployConfig): string[] {
  const errors: string[] = [];
  const vars = config.vars ?? {};
  const rawOrigin = typeof vars.APP_ORIGIN === "string" ? vars.APP_ORIGIN.trim() : "";

  if (!rawOrigin) {
    errors.push("vars.APP_ORIGIN is missing; Better Auth needs the public Worker origin.");
  } else {
    let origin: URL | undefined;
    try {
      origin = new URL(rawOrigin);
    } catch {
      errors.push(`vars.APP_ORIGIN is not a valid URL: ${rawOrigin}`);
    }

    if (origin) {
      if (origin.protocol !== "https:") {
        errors.push(`vars.APP_ORIGIN must use https for a production deploy (got ${rawOrigin}).`);
      }
      if (LOCAL_HOSTS.has(origin.hostname)) {
        errors.push(
          `vars.APP_ORIGIN points at ${origin.hostname}; the OAuth callback would leave the public domain and fail with state_mismatch.`,
        );
      }
      if (origin.pathname !== "/" || origin.search || origin.hash) {
        errors.push("vars.APP_ORIGIN must be an origin only, e.g. https://looma.fervo.dev.");
      }
    }
  }

  if (!config.name) errors.push("name is missing.");
  if (!config.main) errors.push("main is missing.");

  if (!config.d1_databases?.some((item) => item.binding === "LOOMA_DB" && item.database_id)) {
    errors.push("LOOMA_DB D1 binding with a database_id is missing.");
  }
  if (!config.kv_namespaces?.some((item) => item.binding === "LOOMA_KV" && item.id)) {
    errors.push("LOOMA_KV KV binding with an id is missing.");
  }
  if (!config.r2_buckets?.some((item) => item.binding === "LOOMA_BLOBS" && item.bucket_name)) {
    errors.push("LOOMA_BLOBS R2 binding with a bucket_name is missing.");
  }

  for (const secret of [
    "BETTER_AUTH_SECRET",
    "CLOUDFLARE_OAUTH_CLIENT_SECRET",
    "APP_COOKIE_SECRET",
  ]) {
    if (typeof vars[secret] === "string" && vars[secret]) {
      errors.push(`${secret} must be a Wrangler secret, not a plain vars value.`);
    }
  }

  return errors;
}

function main() {
  const path = resolve(process.cwd(), "wrangler.jsonc");
  let config: DeployConfig;
  try {
    config = parseJsonc(readFileSync(path, "utf8")) as DeployConfig;
  } catch (error) {
    console.error(`Could not read ${path}: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }

  const errors = validateDeployConfig(config);
  if (errors.length > 0) {
    console.error("Refusing to deploy: wrangler.jsonc is not production-ready.");
    for (const error of errors) console.error(`  - ${error}`);
    console.error("");
    console.error(
      "Fix wrangler.jsonc (APP_ORIGIN must be the public https origin) and rerun `pnpm deploy`.",
    );
    process.exit(1);
  }

  console.log(`Deploy config ok: ${config.name} at ${String(config.vars?.APP_ORIGIN)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
