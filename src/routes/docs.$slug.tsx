import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Github } from "lucide-react";
import { Markdown } from "@/components/markdown";
import { docNeighbors, getDoc } from "@/lib/docs";

export const Route = createFileRoute("/docs/$slug")({
  loader: ({ params }) => {
    const doc = getDoc(params.slug);
    if (!doc) throw notFound();
    return doc;
  },
  head: ({ loaderData }) =>
    loaderData
      ? {
          meta: [
            { title: `${loaderData.title} · Looma Docs` },
            {
              name: "description",
              content: loaderData.description,
            },
          ],
        }
      : {},
  component: DocPage,
  notFoundComponent: DocNotFound,
});

function DocPage() {
  const doc = Route.useLoaderData();
  const { previous, next } = docNeighbors(doc.slug);

  return (
    <article className="min-w-0">
      <header className="border-b border-border pb-6">
        <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
          {doc.section}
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
          href={`https://github.com/litingyes/looma/blob/release/docs/${doc.slug}.md`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground hover:text-foreground"
        >
          <Github className="size-3" />
          Edit on GitHub
        </a>
        <span className="font-mono text-[10px] text-muted-foreground">updated at build</span>
      </div>

      <nav className="mt-8 grid gap-3 border-t border-border pt-5 sm:grid-cols-2">
        {previous ? (
          <Link
            to="/docs/$slug"
            params={{ slug: previous.slug }}
            className="group rounded-md border border-border p-3 transition-colors hover:bg-muted/40"
          >
            <span className="inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
              <ArrowLeft className="size-3" />
              Previous
            </span>
            <span className="mt-1 block text-[12px] font-medium">{previous.title}</span>
          </Link>
        ) : (
          <div />
        )}
        {next ? (
          <Link
            to="/docs/$slug"
            params={{ slug: next.slug }}
            className="group rounded-md border border-border p-3 text-right transition-colors hover:bg-muted/40"
          >
            <span className="inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
              Next
              <ArrowRight className="size-3" />
            </span>
            <span className="mt-1 block text-[12px] font-medium">{next.title}</span>
          </Link>
        ) : (
          <div />
        )}
      </nav>
    </article>
  );
}

function DocNotFound() {
  return (
    <div className="rounded-md border border-dashed p-8 text-center">
      <p className="text-[13px] font-medium">没有找到这篇文档</p>
      <p className="mt-1 text-[11px] text-muted-foreground">
        文档可能在构建时被重命名。回到索引重新选择。
      </p>
      <Link
        to="/docs"
        className="mt-4 inline-flex h-8 items-center rounded-md border border-border px-3 text-[11px] hover:bg-muted"
      >
        Back to docs
      </Link>
    </div>
  );
}
