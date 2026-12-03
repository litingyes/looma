const SEAL_VERSION = "v1";
const SEAL_CONTEXT = "looma-agent-store-v1:";
const TOKEN_PREFIX = "looma_agent_";

function base64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function secretMaterial() {
  return (
    process.env.APP_COOKIE_SECRET || process.env.BETTER_AUTH_SECRET || "dev-only-agent-store-secret"
  );
}

async function sealKey() {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(SEAL_CONTEXT + secretMaterial()),
  );
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function sealString(value: string): Promise<string> {
  const key = await sealKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(value);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext),
  );
  return `${SEAL_VERSION}.${base64Url(new Uint8Array([...iv, ...ciphertext]))}`;
}

export async function unsealString(value: string): Promise<string | null> {
  try {
    const [version, payload] = value.split(".", 2);
    if (version !== SEAL_VERSION || !payload) return null;

    const bytes = fromBase64Url(payload);
    const iv = bytes.slice(0, 12);
    const ciphertext = bytes.slice(12);
    const key = await sealKey();
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
    return new TextDecoder().decode(plaintext);
  } catch {
    return null;
  }
}

export function randomBase64Url(bytes: number) {
  return base64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export function generateAgentToken() {
  const id = randomBase64Url(12);
  const secret = randomBase64Url(32);
  return { id, secret, token: `${TOKEN_PREFIX}${id}_${secret}` };
}

export function parseAgentToken(token: string): { id: string; secret: string } | null {
  if (!token.startsWith(TOKEN_PREFIX)) return null;

  // base64url ids may contain "_", so the separator must be located by the
  // fixed token shape (16-char id + separator + 43-char secret), not by the
  // first underscore.
  const rest = token.slice(TOKEN_PREFIX.length);
  if (rest.length !== 60 || rest[16] !== "_") return null;

  const id = rest.slice(0, 16);
  const secret = rest.slice(17);
  if (!/^[A-Za-z0-9_-]{16}$/.test(id) || !/^[A-Za-z0-9_-]{43}$/.test(secret)) return null;
  return { id, secret };
}

export async function hashToken(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) {
    diff |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return diff === 0;
}

export function bearerToken(authorization: string | null | undefined) {
  if (!authorization) return null;
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}
