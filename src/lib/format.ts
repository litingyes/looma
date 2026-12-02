import { format, formatDistanceToNow } from "date-fns";
import { zhCN } from "date-fns/locale";

export function relativeTime(timestamp: number) {
  return formatDistanceToNow(timestamp, { addSuffix: true, locale: zhCN });
}

export function shortDate(timestamp: number) {
  return format(timestamp, "yyyy-MM-dd HH:mm");
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat("zh-CN").format(value);
}
