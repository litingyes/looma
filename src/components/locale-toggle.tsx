import { Languages } from "lucide-react";
import { LOCALE_LABELS, nextLocale, type Locale } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/react";
import { cn } from "@/lib/utils";

export function LocaleToggle({
  className,
  onSelect,
}: {
  className?: string;
  onSelect?: (locale: Locale) => void;
}) {
  const { locale, t, setLocale } = useI18n();
  const target = nextLocale(locale);
  const label = LOCALE_LABELS[target];

  return (
    <button
      type="button"
      onClick={() => {
        setLocale(target);
        onSelect?.(target);
      }}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
        className,
      )}
      aria-label={t("common.switchLanguage", { language: label.native })}
      title={t("common.switchLanguage", { language: label.native })}
    >
      <Languages className="size-3.5" />
      <span lang={label.htmlLang}>{label.short}</span>
    </button>
  );
}
