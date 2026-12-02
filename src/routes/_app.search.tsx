import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowRight, Search as SearchIcon, SlidersHorizontal } from "lucide-react";
import { searchItems } from "@/server/functions";
import { relativeTime } from "@/lib/format";
import { KindBadge } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_app/search")({
  validateSearch: (search: Record<string, unknown>) => ({
    q: typeof search.q === "string" ? search.q : "",
  }),
  loaderDeps: ({ search }) => ({ q: search.q }),
  loader: ({ deps }) => searchItems({ data: { q: deps.q } }),
  component: SearchPage,
});

function SearchPage() {
  const { q } = Route.useSearch();
  const data = Route.useLoaderData();
  const navigate = useNavigate();
  const [query, setQuery] = useState(q);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    void navigate({ to: "/search", search: { q: query } });
  }

  return (
    <div className="space-y-8">
      <header className="max-w-2xl">
        <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
          <SearchIcon className="size-3.5" />
          Search
        </div>
        <h1 className="mt-2 text-3xl font-semibold tracking-[-0.035em]">
          找到原始数据，而不是一段答案
        </h1>
        <p className="mt-2 text-[13px] leading-6 text-muted-foreground">
          标题、正文、标签和来源一起搜。结果保留来源和 Revision，方便 Agent 引用。
        </p>

        <form onSubmit={submit} className="relative mt-6">
          <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索 Cloudflare、D1、个人数据…"
            className="h-12 rounded-md bg-card pl-10 pr-24 text-[14px] shadow-none"
            autoFocus
          />
          <Button
            type="submit"
            size="sm"
            className="absolute right-1.5 top-1/2 h-8 -translate-y-1/2 text-[11px]"
          >
            Search
          </Button>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {["Cloudflare", "Agent", "中文检索", "产品边界"].map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => {
                setQuery(suggestion);
                void navigate({ to: "/search", search: { q: suggestion } });
              }}
              className="rounded-full border bg-background px-2.5 py-1 font-mono text-[10px] text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground"
            >
              {suggestion}
            </button>
          ))}
        </div>
      </header>

      <div className="flex items-center justify-between border-y border-border py-2.5">
        <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
          <span>{data.items.length} results</span>
          {q ? (
            <>
              <span className="text-border">/</span>
              <span className="text-foreground">“{q}”</span>
            </>
          ) : null}
        </div>
        <Button variant="ghost" size="sm" className="h-7 gap-1.5 text-[10px] text-muted-foreground">
          <SlidersHorizontal className="size-3" />
          Filters
        </Button>
      </div>

      {data.items.length === 0 ? (
        <div className="flex min-h-64 flex-col items-center justify-center rounded-md border border-dashed text-center">
          <SearchIcon className="size-5 text-muted-foreground/50" />
          <p className="mt-3 text-[13px] font-medium">没有找到“{q}”</p>
          <p className="mt-1 text-[11px] text-muted-foreground">试试更短的关键词，或换成标签。</p>
        </div>
      ) : (
        <div className="divide-y divide-border overflow-hidden rounded-md border bg-card">
          {data.items.map((item) => (
            <Link
              key={item.id}
              to="/items/$itemId"
              params={{ itemId: item.id }}
              className="group block p-4 transition-colors hover:bg-muted/35 sm:p-5"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <KindBadge kind={item.kind} />
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {item.collection}
                    </span>
                  </div>
                  <h2 className="mt-2 text-[15px] font-medium tracking-tight group-hover:text-foreground">
                    {highlight(item.title, q)}
                  </h2>
                  <p className="mt-1.5 line-clamp-2 max-w-3xl text-[12px] leading-6 text-muted-foreground">
                    {highlight(item.excerpt, q)}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {item.tags.map((tag) => (
                      <Badge
                        key={tag}
                        variant="secondary"
                        className="h-5 font-mono text-[9px] uppercase"
                      >
                        {tag}
                      </Badge>
                    ))}
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {item.source.label}
                    </span>
                    <span className="font-mono text-[10px] text-muted-foreground">·</span>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {relativeTime(item.updatedAt)}
                    </span>
                  </div>
                </div>
                <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground/40 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function highlight(text: string, query: string) {
  const q = query.trim();
  if (!q) return text;
  const index = text.toLowerCase().indexOf(q.toLowerCase());
  if (index === -1) return text;
  return (
    <>
      {text.slice(0, index)}
      <mark className="rounded bg-muted px-0.5 text-foreground">
        {text.slice(index, index + q.length)}
      </mark>
      {text.slice(index + q.length)}
    </>
  );
}
