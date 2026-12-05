import { DEFAULT_LOCALE, type Locale } from "./config";
import { en, type MessageKey } from "./messages/en";
import { zhCN } from "./messages/zh-CN";
import type { MessageValue } from "./messages/types";

const dictionaries: Record<string, Record<string, MessageValue>> = {
  en,
  "zh-CN": zhCN,
};

export type TranslationValues = Record<string, string | number>;

function resolveMessage(locale: Locale, key: MessageKey): MessageValue {
  const dictionary = dictionaries[locale] ?? dictionaries[DEFAULT_LOCALE];
  return dictionary[key] ?? en[key] ?? key;
}

function selectPlural(message: MessageValue, locale: Locale, values: TranslationValues) {
  if (typeof message === "string") return message;

  const count = Number(values.count ?? 0);
  const category = new Intl.PluralRules(locale).select(count);
  return category === "one" ? message.one : message.other;
}

function interpolate(message: string, values: TranslationValues) {
  return message.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = values[name];
    return value === undefined ? placeholder : String(value);
  });
}

export function translate(locale: Locale, key: MessageKey, values: TranslationValues = {}): string {
  const resolvedLocale = dictionaries[locale] ? locale : DEFAULT_LOCALE;
  const message = selectPlural(resolveMessage(locale, key), resolvedLocale, values);
  return interpolate(message, values);
}
