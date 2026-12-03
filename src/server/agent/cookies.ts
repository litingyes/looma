const SESSION_COOKIE_BASES = [
  "better-auth.session_token",
  "better-auth.session_data",
  "better-auth.account_data",
];

const SELECTION_COOKIE = "looma_cf";

function stripCookiePrefix(name: string) {
  return name.replace(/^__Secure-/, "").replace(/^__Host-/, "");
}

export function isSessionCookieName(name: string) {
  const base = stripCookiePrefix(name);
  return SESSION_COOKIE_BASES.some(
    (candidate) => base === candidate || base.startsWith(`${candidate}.`),
  );
}

function parseCookieHeader(header: string): Map<string, string> {
  const cookies = new Map<string, string>();
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator <= 0) continue;
    const name = part.slice(0, separator).trim();
    if (!name) continue;
    cookies.set(name, part.slice(separator + 1).trim());
  }
  return cookies;
}

function serializeCookies(cookies: Map<string, string>) {
  return Array.from(cookies.entries())
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
}

function unquote(value: string) {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1);
  }
  return value;
}

function parseSetCookie(value: string) {
  const segments = value.split(";");
  const pair = segments[0] ?? "";
  const separator = pair.indexOf("=");
  if (separator <= 0) return null;

  const name = pair.slice(0, separator).trim();
  const cookieValue = unquote(pair.slice(separator + 1).trim());
  let maxAge: number | null = null;

  for (const segment of segments.slice(1)) {
    const attribute = segment.indexOf("=");
    if (attribute === -1) continue;
    if (segment.slice(0, attribute).trim().toLowerCase() === "max-age") {
      const parsed = Number(segment.slice(attribute + 1).trim());
      if (Number.isFinite(parsed)) maxAge = parsed;
    }
  }

  return { name, value: cookieValue, expired: maxAge === 0 || cookieValue === "" };
}

export function filterSessionCookies(headers: Headers): string {
  const cookies = parseCookieHeader(headers.get("cookie") ?? "");
  for (const name of Array.from(cookies.keys())) {
    if (!isSessionCookieName(name)) cookies.delete(name);
  }
  return serializeCookies(cookies);
}

export function mergeSetCookies(cookieHeader: string, setCookies: string[]): string {
  const cookies = parseCookieHeader(cookieHeader);

  for (const setCookie of setCookies) {
    const parsed = parseSetCookie(setCookie);
    if (!parsed || !isSessionCookieName(parsed.name)) continue;

    if (parsed.expired) {
      for (const name of Array.from(cookies.keys())) {
        if (name === parsed.name || name.startsWith(`${parsed.name}.`)) cookies.delete(name);
      }
      continue;
    }

    cookies.set(parsed.name, parsed.value);
  }

  return serializeCookies(cookies);
}

export function buildAgentCookieHeader(storedJar: string, selectionValue: string) {
  const cookies = parseCookieHeader(storedJar);
  cookies.set(SELECTION_COOKIE, selectionValue);
  return serializeCookies(cookies);
}
