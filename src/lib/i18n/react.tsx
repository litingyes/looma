import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import type { Locale } from "./config";
import type { MessageKey } from "./messages/en";
import { translate, type TranslationValues } from "./translate";
import { formatNumber, relativeTime, shortDate } from "@/lib/format";

export interface I18nValue {
  locale: Locale;
  t: (key: MessageKey, values?: TranslationValues) => string;
  setLocale: (locale: Locale) => void;
  relativeTime: (timestamp: number) => string;
  formatNumber: (value: number) => string;
  shortDate: (timestamp: number) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({
  locale,
  onLocaleChange,
  children,
}: {
  locale: Locale;
  onLocaleChange: (locale: Locale) => void;
  children: ReactNode;
}) {
  const t = useCallback(
    (key: MessageKey, values?: TranslationValues) => translate(locale, key, values),
    [locale],
  );

  const value = useMemo<I18nValue>(
    () => ({
      locale,
      t,
      setLocale: onLocaleChange,
      relativeTime: (timestamp: number) => relativeTime(timestamp, locale),
      formatNumber: (value: number) => formatNumber(value, locale),
      shortDate: (timestamp: number) => shortDate(timestamp),
    }),
    [locale, onLocaleChange, t],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside I18nProvider");
  return value;
}
