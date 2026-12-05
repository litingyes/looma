import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowRight, Search as SearchIcon, SlidersHorizontal } from "lucide-react";
import { searchItems } from "@/server/functions";
import type { MessageKey } from "@/lib/i18n/messages/en";
import { useI18n } from "@/lib/i18n/react";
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

const suggestions: MessageKey[] = [
  "search.suggestion.cloudflare",
  "search.suggestion.agent",
  "search.suggestion.mcp",
  "search.suggestion.d1",
];

function SearchPage() {
  const { q } = Route.useSearch();
  const data = Route.useLoaderData();
  const navigate = useNavigate();
  const { t, relativeTime } = useI18n();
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
          {t("search.eyebrow")}
        </div>
        <h1 className="mt-2 text-3xl font-semibold tracking-[-0.035em]">{t("search.title")}</h1>
        <p className="mt-2 text-[13px] leading-6 text-muted-foreground">
          {t("search.description")}
        </p>

        <form onSubmit={submit} className="relative mt-6">
          <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("search.placeholder")}
            className="h-12 rounded-md bg-card pl-10 pr-24 text-[14px] shadow-none"
            autoFocus
          />
          <Button
            type="submit"
            size="sm"
            className="absolute right-1.5 top-1/2 h-8 -translate-y-1/2 text-[11px]"
          >
            {t("search.button")}
          </Button>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {suggestions.map((key) => {
            const suggestion = t(key);
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setQuery(suggestion);
                  void navigate({ to: "/search", search: { q: suggestion } });
                }}
                className="rounded-full border bg-background px-2.5 py-1 font-mono text-[10px] text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground"
              >
                {suggestion}
              </button>
            );
          })}
        </div>
      </header>

      <div className="flex items-center justify-between border-y border-border py-2.5">
        <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
          <span>{t("search.results", { count: data.items.length })}</span>
          {q ? (
            <>
              <span className="text-border">/</span>
              <span className="text-foreground">“{q}”</span>
            </>
          ) : null}
        </div>
        <Button variant="ghost" size="sm" className="h-7 gap-1.5 text-[10px] text-muted-foreground">
          <SlidersHorizontal className="size-3" />
          {t("search.filters")}
        </Button>
      </div>

      {data.items.length === 0 ? (
        <div className="flex min-h-64 flex-col items-center justify-center rounded-md border border-dashed text-center">
          <SearchIcon className="size-5 text-muted-foreground/50" />
          <p className="mt-3 text-[13px] font-medium">{t("search.emptyTitle", { query: q })}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">{t("search.emptyDescription")}</p>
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
