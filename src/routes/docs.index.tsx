import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BookOpen, Github } from "lucide-react";
import { allDocs, docSections } from "@/lib/docs";

export const Route = createFileRoute("/docs/")({
  head: () => ({
    meta: [
      { title: "Looma Docs" },
      {
        name: "description",
        content: "Looma 的产品、架构、部署和 API 文档。",
      },
    ],
  }),
  component: DocsIndex,
});

function DocsIndex() {
  return (
    <div className="space-y-10">
      <header className="max-w-3xl">
        <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
          <BookOpen className="size-3.5" />
          Documentation
        </div>
        <h1 className="mt-3 text-[clamp(2.1rem,4vw,3.4rem)] font-semibold leading-[1.02] tracking-[-0.045em]">
          Build on data you own.
        </h1>
        <p className="mt-5 max-w-2xl text-[14px] leading-7 text-muted-foreground">
          Looma 是一个部署在你自己的 Cloudflare 账号里的个人数据中枢。这里的文档覆盖
          本地启动、Cloudflare OAuth、D1/R2 数据层、API 契约和前端约定。
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Link
            to="/docs/$slug"
            params={{ slug: "getting-started" }}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-[11px] font-medium text-primary-foreground hover:bg-primary/80"
          >
            Start here
            <ArrowRight className="size-3" />
          </Link>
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
          src="/docs/screenshots/inbox.png"
          alt="Looma Inbox"
          className="max-h-[420px] w-full border-b border-border object-cover object-top"
        />
        <figcaption className="px-3 py-2 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
          Inbox · demo workspace
        </figcaption>
      </figure>

      <div className="grid gap-8 lg:grid-cols-2">
        {docSections.map((section) => (
          <section key={section.title}>
            <h2 className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              {section.title}
            </h2>
            <div className="mt-3 divide-y divide-border overflow-hidden rounded-md border border-border bg-card">
              {section.docs.map((doc) => (
                <Link
                  key={doc.slug}
                  to="/docs/$slug"
                  params={{ slug: doc.slug }}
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
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="rounded-md border border-dashed p-4 font-mono text-[10px] leading-6 text-muted-foreground">
        {allDocs.length} docs · generated at build time ·{" "}
        <a href="/api/openapi.json" className="text-foreground underline underline-offset-4">
          openapi.json
        </a>
      </div>
    </div>
  );
}
