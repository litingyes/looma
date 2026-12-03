import { CLOUDFLARE_OAUTH_SCOPES } from "../src/server/auth.ts";

const appOrigin = process.env.APP_ORIGIN ?? "http://localhost:3000";
const clientId = process.env.CLOUDFLARE_OAUTH_CLIENT_ID ?? "aaa42658e1b8e4a7cc1a506455e4391c";
const redirectUri = `${appOrigin}/api/auth/callback/cloudflare`;

// Cloudflare's authorize endpoint tells us whether the OAuth client allowlist
// covers a scope by redirecting with error=invalid_scope. We use a fixed PKCE
// challenge here; no token exchange happens.
const codeChallenge = "A".repeat(43);

async function allowsScope(scope: string) {
  const url = new URL("https://dash.cloudflare.com/oauth2/auth");
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    state: "looma-scope-preflight",
    scope,
    redirect_uri: redirectUri,
    code_challenge_method: "S256",
    code_challenge: codeChallenge,
  }).toString();

  const response = await fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
  });
  const location = response.headers.get("location") ?? "";
  const body = response.status >= 400 ? await response.text() : "";
  return !`${location}\n${body}`.includes("invalid_scope");
}

const rows: Array<{ scope: string; allowed: boolean }> = [];
for (const scope of CLOUDFLARE_OAUTH_SCOPES) {
  rows.push({ scope, allowed: await allowsScope(scope) });
}

for (const row of rows) {
  console.log(`${row.allowed ? "ok     " : "MISSING"}  ${row.scope}`);
}

const missing = rows.filter((row) => !row.allowed).map((row) => row.scope);
if (missing.length > 0) {
  console.error("");
  console.error("OAuth client is missing these scopes:");
  for (const scope of missing) console.error(`  - ${scope}`);
  console.error("");
  console.error(
    "Open Manage Account -> OAuth clients -> the Looma client -> Scopes, add them as required, save, then retry.",
  );
  console.error(
    "OAuth client scope IDs are dot-delimited (account-settings.read). Do not use Wrangler's colon form (account:read).",
  );
  process.exit(1);
}

console.log("");
console.log("OAuth scope preflight passed.");
