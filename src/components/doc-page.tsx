import { ArrowLeft, ArrowRight, Github } from "lucide-react";
import { Markdown } from "@/components/markdown";
import { DocLink, DocsHomeLink } from "@/components/docs-link";
import { docNeighbors, type DocPage } from "@/lib/docs";
import { useI18n } from "@/lib/i18n/react";

export function DocPageContent({ doc }: { doc: DocPage }) {
  const { t } = useI18n();
  const { previous, next } = docNeighbors(doc.locale, doc.slug);
  const editPath = doc.locale === "zh-CN" ? `docs/zh/${doc.slug}.md` : `docs/${doc.slug}.md`;

  return (
    <article className="min-w-0">
      <header className="border-b border-border pb-6">
        <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
          {t(`docs.sections.${doc.section}`)}
        </div>
        <h1 className="mt-2 text-[clamp(1.8rem,3vw,2.6rem)] font-semibold leading-[1.08] tracking-[-0.04em]">
          {doc.title}
        </h1>
        {doc.description ? (
          <p className="mt-3 max-w-2xl text-[13px] leading-6 text-muted-foreground">
            {doc.description}
          </p>
        ) : null}
      </header>

      <div className="py-7">
        <Markdown>{doc.body}</Markdown>
      </div>

      <div className="flex items-center justify-between border-t border-border pt-4">
        <a
          href={`https://github.com/litingyes/looma/blob/release/${editPath}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground hover:text-foreground"
        >
          <Github className="size-3" />
          {t("docs.editOnGithub")}
        </a>
        <span className="font-mono text-[10px] text-muted-foreground">
          {t("docs.updatedAtBuild")}
        </span>
      </div>

      <nav className="mt-8 grid gap-3 border-t border-border pt-5 sm:grid-cols-2">
        {previous ? (
          <DocLink
            locale={doc.locale}
            slug={previous.slug}
            className="group rounded-md border border-border p-3 transition-colors hover:bg-muted/40"
          >
            <span className="inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
              <ArrowLeft className="size-3" />
              {t("docs.previous")}
            </span>
            <span className="mt-1 block text-[12px] font-medium">{previous.title}</span>
          </DocLink>
        ) : (
          <div />
        )}
        {next ? (
          <DocLink
            locale={doc.locale}
            slug={next.slug}
            className="group rounded-md border border-border p-3 text-right transition-colors hover:bg-muted/40"
          >
            <span className="inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
              {t("docs.next")}
              <ArrowRight className="size-3" />
            </span>
            <span className="mt-1 block text-[12px] font-medium">{next.title}</span>
          </DocLink>
        ) : (
          <div />
        )}
      </nav>
    </article>
  );
}

export function DocNotFound() {
  const { t, locale } = useI18n();
  return (
    <div className="rounded-md border border-dashed p-8 text-center">
      <p className="text-[13px] font-medium">{t("docs.notFoundTitle")}</p>
      <p className="mt-1 text-[11px] text-muted-foreground">{t("docs.notFoundDescription")}</p>
      <DocsHomeLink
        locale={locale}
        className="mt-4 inline-flex h-8 items-center rounded-md border border-border px-3 text-[11px] hover:bg-muted"
      >
        {t("docs.backToDocs")}
      </DocsHomeLink>
    </div>
  );
}
