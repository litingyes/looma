import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { readCookie } from "./context";
import { DEFAULT_LOCALE, LOCALE_COOKIE, resolveLocale, type Locale } from "@/lib/i18n/config";

export const getLocale = createServerFn({ method: "GET" }).handler(async (): Promise<Locale> => {
  try {
    const request = getRequest();
    return resolveLocale(readCookie(request.headers, LOCALE_COOKIE));
  } catch {
    return DEFAULT_LOCALE;
  }
});
