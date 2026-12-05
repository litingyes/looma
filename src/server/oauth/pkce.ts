import { constantTimeEqual } from "../agent/seal";

const VERIFIER_PATTERN = /^[A-Za-z0-9\-._~]{43,128}$/;
const CHALLENGE_PATTERN = /^[A-Za-z0-9_-]{43,128}$/;

function base64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function isValidCodeVerifier(value: string) {
  return VERIFIER_PATTERN.test(value);
}

export function isValidCodeChallenge(value: string) {
  return CHALLENGE_PATTERN.test(value);
}

export async function s256Challenge(verifier: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

export async function verifyPkce(verifier: string, challenge: string) {
  if (!isValidCodeVerifier(verifier) || !isValidCodeChallenge(challenge)) return false;
  const computed = await s256Challenge(verifier);
  return constantTimeEqual(computed, challenge);
}
