import { ArrowRight, BookOpen, Github } from "lucide-react";
import { getDocSections, getDocs } from "@/lib/docs";
import type { Locale } from "@/lib/i18n/config";
import { useI18n } from "@/lib/i18n/react";
import { DocLink } from "@/components/docs-link";

export function DocsIndexPage({ locale }: { locale: Locale }) {
  const { t } = useI18n();
  const docs = getDocs(locale);
  const sections = getDocSections(locale);
  const screenshot =
    locale === "zh-CN" ? "/docs/screenshots/inbox.zh-CN.png" : "/docs/screenshots/inbox.png";

  return (
    <div className="space-y-10">
      <header className="max-w-3xl">
        <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
          <BookOpen className="size-3.5" />
          {t("docs.eyebrow")}
        </div>
        <h1 className="mt-3 text-[clamp(2.1rem,4vw,3.4rem)] font-semibold leading-[1.02] tracking-[-0.045em]">
          {t("docs.indexTitle")}
        </h1>
        <p className="mt-5 max-w-2xl text-[14px] leading-7 text-muted-foreground">
          {t("docs.indexDescription")}
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <DocLink
            locale={locale}
            slug="getting-started"
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-[11px] font-medium text-primary-foreground hover:bg-primary/80"
          >
            {t("docs.startHere")}
            <ArrowRight className="size-3" />
          </DocLink>
          <a
            href="https://github.com/litingyes/looma"
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-[11px] font-medium hover:bg-muted"
          >
            <Github className="size-3" />
            GitHub
          </a>
        </div>
      </header>

      <figure className="overflow-hidden rounded-md border border-border bg-card">
        <img
          src={screenshot}
          alt={t("docs.imageAlt")}
          className="max-h-[420px] w-full border-b border-border object-cover object-top"
        />
        <figcaption className="px-3 py-2 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
          {t("docs.caption")}
        </figcaption>
      </figure>

      <div className="grid gap-8 lg:grid-cols-2">
        {sections.map((section) => (
          <section key={section.key}>
            <h2 className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              {t(`docs.sections.${section.key}`)}
            </h2>
            <div className="mt-3 divide-y divide-border overflow-hidden rounded-md border border-border bg-card">
              {section.docs.map((doc) => (
                <DocLink
                  key={doc.slug}
                  locale={locale}
                  slug={doc.slug}
                  className="group block p-4 transition-colors hover:bg-muted/40"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-[13px] font-medium group-hover:text-foreground">
                        {doc.title}
                      </h3>
                      <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                        {doc.description}
                      </p>
                    </div>
                    <ArrowRight className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </div>
                </DocLink>
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="rounded-md border border-dashed p-4 font-mono text-[10px] leading-6 text-muted-foreground">
        {t("docs.count", { count: docs.length })}{" "}
        <a href="/api/openapi.json" className="text-foreground underline underline-offset-4">
          openapi.json
        </a>
      </div>
    </div>
  );
}
