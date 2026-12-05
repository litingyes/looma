export const LOCALES = ["en", "zh-CN"] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "looma-locale";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export const LOCALE_LABELS: Record<Locale, { native: string; short: string; htmlLang: string }> = {
  en: { native: "English", short: "EN", htmlLang: "en" },
  "zh-CN": { native: "简体中文", short: "中文", htmlLang: "zh-CN" },
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

export function resolveLocale(value: unknown): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

export function readLocaleCookie(cookieString: string): Locale | undefined {
  for (const part of cookieString.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() !== LOCALE_COOKIE) continue;

    try {
      const value = decodeURIComponent(part.slice(separator + 1).trim());
      return isLocale(value) ? value : undefined;
    } catch {
      return undefined;
    }
  }

  return undefined;
}

export function nextLocale(locale: Locale): Locale {
  return locale === "en" ? "zh-CN" : "en";
}

export function writeLocaleCookie(locale: Locale): void {
  if (typeof document === "undefined") return;

  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  try {
    document.cookie = `${LOCALE_COOKIE}=${encodeURIComponent(locale)}; Path=/; Max-Age=${LOCALE_COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
  } catch {
    // A blocked cookie only loses persistence; the in-memory locale still applies.
  }
}
