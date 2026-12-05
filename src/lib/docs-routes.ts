import type { Locale } from "./i18n/config";

const DOCS_PREFIX: Record<Locale, string> = {
  en: "/docs",
  "zh-CN": "/zh/docs",
};

function normalizeSlug(slug: string) {
  return slug.replace(/^\/+|\/+$/g, "");
}

export function docsPath(locale: Locale, slug?: string) {
  const base = DOCS_PREFIX[locale];
  const normalized = slug ? normalizeSlug(slug) : "";
  return normalized ? `${base}/${normalized}` : base;
}

export function docsLocaleFromPath(pathname: string): Locale | undefined {
  if (pathname === "/zh/docs" || pathname.startsWith("/zh/docs/")) return "zh-CN";
  if (pathname === "/docs" || pathname.startsWith("/docs/")) return "en";
  return undefined;
}

export function isDocsPath(pathname: string) {
  return docsLocaleFromPath(pathname) !== undefined;
}

export function docsSlugFromPath(pathname: string): string | undefined {
  const locale = docsLocaleFromPath(pathname);
  if (!locale) return undefined;

  const prefix = DOCS_PREFIX[locale];
  const rest = pathname.slice(prefix.length).replace(/^\/+|\/+$/g, "");
  return rest || undefined;
}

export function docsSwitchPath(pathname: string, locale: Locale) {
  return docsPath(locale, docsSlugFromPath(pathname));
}
