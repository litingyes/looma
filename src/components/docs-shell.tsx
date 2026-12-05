import { useEffect, useState, type ReactNode } from "react";
import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { ArrowLeft, BookOpen, Github, Languages, Moon, Sun } from "lucide-react";
import { getDocSections } from "@/lib/docs";
import { docsPath, docsSlugFromPath } from "@/lib/docs-routes";
import { LOCALE_LABELS, nextLocale, readLocaleCookie, type Locale } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/react";
import { DocLink, DocsHomeLink } from "@/components/docs-link";
import { cn } from "@/lib/utils";

function useDocsTheme() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(localStorage.getItem("looma-theme") === "dark");
  }, []);

  function toggle() {
    setDark((current) => {
      const next = !current;
      localStorage.setItem("looma-theme", next ? "dark" : "light");
      document.documentElement.classList.toggle("dark", next);
      return next;
    });
  }

  return { dark, toggle };
}

function DocsLocaleToggle() {
  const { locale, t, setLocale } = useI18n();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const target = nextLocale(locale);
  const label = LOCALE_LABELS[target];
  const slug = docsSlugFromPath(pathname);
  const className =
    "inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground";
  const onClick = () => setLocale(target);

  return target === "zh-CN" ? (
    slug ? (
      <Link
        to="/zh/docs/$slug"
        params={{ slug }}
        onClick={onClick}
        className={className}
        aria-label={t("common.switchLanguage", { language: label.native })}
        title={t("common.switchLanguage", { language: label.native })}
      >
        <Languages className="size-3.5" />
        <span lang={label.htmlLang}>{label.short}</span>
      </Link>
    ) : (
      <Link
        to="/zh/docs"
        onClick={onClick}
        className={className}
        aria-label={t("common.switchLanguage", { language: label.native })}
        title={t("common.switchLanguage", { language: label.native })}
      >
        <Languages className="size-3.5" />
        <span lang={label.htmlLang}>{label.short}</span>
      </Link>
    )
  ) : slug ? (
    <Link
      to="/docs/$slug"
      params={{ slug }}
      onClick={onClick}
      className={className}
      aria-label={t("common.switchLanguage", { language: label.native })}
      title={t("common.switchLanguage", { language: label.native })}
    >
      <Languages className="size-3.5" />
      <span lang={label.htmlLang}>{label.short}</span>
    </Link>
  ) : (
    <Link
      to="/docs"
      onClick={onClick}
      className={className}
      aria-label={t("common.switchLanguage", { language: label.native })}
      title={t("common.switchLanguage", { language: label.native })}
    >
      <Languages className="size-3.5" />
      <span lang={label.htmlLang}>{label.short}</span>
    </Link>
  );
}

function DocsNav({ locale }: { locale: Locale }) {
  const { t } = useI18n();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const sections = getDocSections(locale);

  return (
    <nav className="space-y-6">
      {sections.map((section) => (
        <div key={section.key}>
          <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            {t(`docs.sections.${section.key}`)}
          </div>
          <div className="space-y-0.5">
            {section.docs.map((doc) => {
              const active = pathname === docsPath(locale, doc.slug);
              return (
                <DocLink
                  key={doc.slug}
                  locale={locale}
                  slug={doc.slug}
                  className={cn(
                    "block rounded-md px-2 py-1.5 text-[12px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                    active && "bg-muted font-medium text-foreground",
                  )}
                >
                  {doc.title}
                </DocLink>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

export function DocsShell({ locale, children }: { locale: Locale; children: ReactNode }) {
  const { dark, toggle } = useDocsTheme();
  const { t, setLocale } = useI18n();

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <DocsHomeLink locale={locale} className="flex items-center gap-2.5">
            <div className="grid size-7 place-items-center rounded-[5px] bg-foreground text-[11px] font-semibold tracking-tight text-background">
              lo
            </div>
            <div>
              <div className="text-[14px] font-semibold leading-none tracking-tight">
                looma docs
              </div>
              <div className="mt-1 hidden font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground sm:block">
                {t("brand.docsTagline")}
              </div>
            </div>
          </DocsHomeLink>

          <div className="ml-auto flex items-center gap-1.5">
            <DocsLocaleToggle />
            <button
              type="button"
              onClick={toggle}
              className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={t("common.toggleTheme")}
            >
              {dark ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
            </button>
            <a
              href="https://github.com/litingyes/looma"
              target="_blank"
              rel="noreferrer"
              className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="GitHub"
            >
              <Github className="size-3.5" />
            </a>
            <Link
              to="/inbox"
              onClick={() => {
                // Keep an explicit app preference; otherwise adopt the docs language.
                if (!readLocaleCookie(document.cookie)) setLocale(locale);
              }}
              className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-[11px] font-medium hover:bg-muted"
              aria-label={t("docs.openApp")}
            >
              <ArrowLeft className="size-3" />
              <span className="hidden sm:inline">{t("docs.openApp")}</span>
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-8 sm:px-6 lg:grid-cols-[210px_minmax(0,1fr)] lg:py-12">
        <aside className="hidden lg:block">
          <div className="sticky top-8">
            <div className="mb-5 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              <BookOpen className="size-3.5" />
              {t("docs.eyebrow")}
            </div>
            <DocsNav locale={locale} />
          </div>
        </aside>

        <main className="min-w-0">
          <details className="mb-6 rounded-md border border-border bg-card p-3 lg:hidden">
            <summary className="cursor-pointer font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
              {t("docs.menu")}
            </summary>
            <div className="mt-4">
              <DocsNav locale={locale} />
            </div>
          </details>
          {children}
        </main>
      </div>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-[11px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>{t("brand.footer")}</span>
          <span className="font-mono text-[10px] uppercase tracking-[0.12em]">
            {t("brand.version")}
          </span>
        </div>
      </footer>
    </div>
  );
}

export function DocsLayout({ locale }: { locale: Locale }) {
  return (
    <DocsShell locale={locale}>
      <Outlet />
    </DocsShell>
  );
}
