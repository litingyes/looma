import { formatDistanceToNow } from "date-fns";
import { enUS, zhCN } from "date-fns/locale";
import type { Locale } from "./i18n/config";

const dateFnsLocale = { en: enUS, "zh-CN": zhCN } as const;
const intlLocale = { en: "en-US", "zh-CN": "zh-CN" } as const;

export function relativeTime(timestamp: number, locale: Locale) {
  return formatDistanceToNow(timestamp, { addSuffix: true, locale: dateFnsLocale[locale] });
}

// Render UTC so Workers SSR and the browser produce identical text; local time caused hydration mismatches.
export function shortDate(timestamp: number) {
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, "0");
  const day = `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  return `${day} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`;
}

export function formatNumber(value: number, locale: Locale) {
  return new Intl.NumberFormat(intlLocale[locale]).format(value);
}
