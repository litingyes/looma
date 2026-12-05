import {
  createFileRoute,
  Link,
  useNavigate,
  useRouteContext,
  useRouter,
} from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Filter,
  FolderOpen,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { listItems } from "@/server/functions";
import type { ItemKind } from "@/lib/types";
import type { MessageKey } from "@/lib/i18n/messages/en";
import { useI18n } from "@/lib/i18n/react";
import { useDeleteCollection } from "@/lib/api/generated/collections/collections";
import { KindBadge } from "@/components/app-shell";
import { CollectionDialog } from "@/components/collection-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/library")({
  validateSearch: (search: Record<string, unknown>): { collection?: string } => ({
    collection: typeof search.collection === "string" ? search.collection : undefined,
  }),
  loaderDeps: ({ search }) => ({ collection: search.collection }),
  loader: ({ deps }) => listItems({ data: { collectionId: deps.collection } }),
  component: LibraryPage,
});

const filters: Array<{ labelKey: MessageKey; value: "all" | ItemKind }> = [
  { labelKey: "filter.all", value: "all" },
  { labelKey: "filter.notes", value: "note" },
  { labelKey: "filter.web", value: "webpage" },
  { labelKey: "filter.docs", value: "document" },
  { labelKey: "filter.data", value: "dataset" },
  { labelKey: "filter.images", value: "image" },
];

function LibraryPage() {
  const items = Route.useLoaderData();
  const search = Route.useSearch();
  const { collections } = useRouteContext({ from: "/_app" });
  const { t, relativeTime } = useI18n();
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const deleteMutation = useDeleteCollection();
  const [kind, setKind] = useState<"all" | ItemKind>("all");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"table" | "list">("table");
  const [collectionDialog, setCollectionDialog] = useState<"create" | "rename" | null>(null);
  const [deleting, setDeleting] = useState(false);
  const activeCollection = collections.find((collection) => collection.id === search.collection);
  const collectionIsEmpty = Boolean(activeCollection) && items.length === 0;

  useEffect(() => {
    if (search.collection && !activeCollection) {
      void navigate({ to: "/library", search: {}, replace: true });
    }
  }, [activeCollection, navigate, search.collection]);

  async function removeCollection() {
    if (!activeCollection) return;
    if (!window.confirm(t("collections.deleteConfirm", { name: activeCollection.name }))) return;

    setDeleting(true);
    try {
      await deleteMutation.mutateAsync({ collectionId: activeCollection.id });
      toast.success(t("collections.deleted"));
      await queryClient.invalidateQueries();
      await router.invalidate();
      await navigate({ to: "/library", search: {} });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("collections.deleteFailed"));
    } finally {
      setDeleting(false);
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (kind !== "all" && item.kind !== kind) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.excerpt.toLowerCase().includes(q) ||
        item.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [items, kind, query]);

  return (
    <div className="space-y-7">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
            <LayoutGrid className="size-3.5" />
            {t("nav.library")}
          </div>
          <h1 className="mt-2 text-3xl font-semibold tracking-[-0.035em]">
            {activeCollection ? activeCollection.name : t("library.title")}
          </h1>
          <p className="mt-2 max-w-xl text-[13px] leading-6 text-muted-foreground">
            {activeCollection
              ? t("library.collectionDescription", { count: activeCollection.itemCount })
              : t("library.description")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {activeCollection ? (
            <>
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-[11px]"
                onClick={() => setCollectionDialog("rename")}
              >
                <Pencil className="size-3" />
                {t("collections.rename")}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 gap-1.5 text-[11px] text-muted-foreground hover:text-destructive"
                disabled={deleting}
                onClick={() => void removeCollection()}
              >
                <Trash2 className="size-3" />
                {t("collections.delete")}
              </Button>
            </>
          ) : null}
          <div className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
            <span>{t("library.count", { count: items.length })}</span>
            <span className="text-border">/</span>
            <span>{t("library.shown", { shown: filtered.length })}</span>
          </div>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-1.5">
        <Link
          to="/library"
          search={{}}
          className={cn(
            "inline-flex h-7 items-center rounded-md border px-2.5 text-[11px] transition-colors",
            !activeCollection
              ? "border-foreground/20 bg-muted/50 font-medium text-foreground"
              : "text-muted-foreground hover:border-foreground/20 hover:text-foreground",
          )}
        >
          {t("collections.all")}
        </Link>
        {collections.map((collection) => (
          <Link
            key={collection.id}
            to="/library"
            search={{ collection: collection.id }}
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[11px] transition-colors",
              activeCollection?.id === collection.id
                ? "border-foreground/20 bg-muted/50 font-medium text-foreground"
                : "text-muted-foreground hover:border-foreground/20 hover:text-foreground",
            )}
          >
            <FolderOpen className="size-3 opacity-60" />
            {collection.name}
            <span className="font-mono text-[9px] text-muted-foreground/70">
              {collection.itemCount}
            </span>
          </Link>
        ))}
        <button
          type="button"
          onClick={() => setCollectionDialog("create")}
          className="inline-flex h-7 items-center gap-1 rounded-md border border-dashed px-2.5 text-[11px] text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground"
        >
          <Plus className="size-3" />
          {t("collections.new")}
        </button>
      </div>

      <div className="flex flex-col gap-3 border-y border-border py-3 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-1">
          {filters.map((filter) => (
            <button
              key={filter.value}
              type="button"
              onClick={() => setKind(filter.value)}
              className={cn(
                "h-7 rounded-md px-2.5 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors",
                kind === filter.value
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {t(filter.labelKey)}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("library.filterPlaceholder")}
              className="h-8 w-48 bg-background pl-8 text-[12px]"
            />
          </div>
          <div className="flex rounded-md border p-0.5">
            <button
              type="button"
              onClick={() => setView("table")}
              className={cn(
                "grid size-6 place-items-center rounded",
                view === "table" ? "bg-muted" : "text-muted-foreground",
              )}
              aria-label={t("library.tableView")}
            >
              <List className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setView("list")}
              className={cn(
                "grid size-6 place-items-center rounded",
                view === "list" ? "bg-muted" : "text-muted-foreground",
              )}
              aria-label={t("library.listView")}
            >
              <LayoutGrid className="size-3.5" />
            </button>
          </div>
          <Button variant="outline" size="sm" className="h-8 gap-1.5 text-[11px]">
            <Filter className="size-3" />
            {t("library.filterButton")}
          </Button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="flex min-h-64 flex-col items-center justify-center rounded-md border border-dashed p-8 text-center">
          <Search className="size-5 text-muted-foreground/50" />
          <p className="mt-3 text-[13px] font-medium">
            {collectionIsEmpty ? t("library.emptyCollectionTitle") : t("library.emptyTitle")}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {collectionIsEmpty
              ? t("library.emptyCollectionDescription")
              : t("library.emptyDescription")}
          </p>
        </div>
      ) : view === "table" ? (
        <div className="overflow-hidden rounded-md border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="h-9 pl-4 font-mono text-[9px] uppercase tracking-[0.12em]">
                  {t("library.tableTitle")}
                </TableHead>
                <TableHead className="h-9 font-mono text-[9px] uppercase tracking-[0.12em]">
                  {t("library.tableKind")}
                </TableHead>
                <TableHead className="hidden h-9 font-mono text-[9px] uppercase tracking-[0.12em] md:table-cell">
                  {t("library.tableSource")}
                </TableHead>
                <TableHead className="hidden h-9 font-mono text-[9px] uppercase tracking-[0.12em] lg:table-cell">
                  {t("library.tableCollection")}
                </TableHead>
                <TableHead className="h-9 pr-4 text-right font-mono text-[9px] uppercase tracking-[0.12em]">
                  {t("library.tableUpdated")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((item) => (
                <TableRow key={item.id} className="group cursor-pointer">
                  <TableCell className="max-w-[420px] py-2.5 pl-4">
                    <Link to="/items/$itemId" params={{ itemId: item.id }} className="block">
                      <div className="truncate text-[13px] font-medium group-hover:text-foreground">
                        {item.title}
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                        {item.excerpt}
                      </div>
                    </Link>
                  </TableCell>
                  <TableCell className="py-2.5">
                    <KindBadge kind={item.kind} />
                  </TableCell>
                  <TableCell className="hidden py-2.5 text-[11px] text-muted-foreground md:table-cell">
                    <span className="font-mono text-[10px]">{item.source.label}</span>
                  </TableCell>
                  <TableCell className="hidden py-2.5 lg:table-cell">
                    {item.collectionId && item.collection ? (
                      <Link to="/library" search={{ collection: item.collectionId }}>
                        <Badge variant="outline" className="h-5 font-mono text-[9px] uppercase">
                          {item.collection}
                        </Badge>
                      </Link>
                    ) : (
                      <Badge variant="outline" className="h-5 font-mono text-[9px] uppercase">
                        —
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="py-2.5 pr-4 text-right font-mono text-[10px] text-muted-foreground">
                    {relativeTime(item.updatedAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {filtered.map((item) => (
            <Link
              key={item.id}
              to="/items/$itemId"
              params={{ itemId: item.id }}
              className="group rounded-md border bg-card p-4 transition-colors hover:border-foreground/20 hover:bg-muted/25"
            >
              <div className="flex items-center justify-between gap-2">
                <KindBadge kind={item.kind} />
                <span className="font-mono text-[10px] text-muted-foreground">
                  {relativeTime(item.updatedAt)}
                </span>
              </div>
              <div className="mt-3 line-clamp-1 text-[14px] font-medium">{item.title}</div>
              <div className="mt-1 line-clamp-2 text-[11px] leading-5 text-muted-foreground">
                {item.excerpt}
              </div>
              <div className="mt-3 flex items-center gap-1.5">
                {item.tags.slice(0, 3).map((tag) => (
                  <span
                    key={tag}
                    className="rounded bg-muted px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground"
                  >
                    {tag}
                  </span>
                ))}
                <ArrowUpRight className="ml-auto size-3.5 text-muted-foreground/50 group-hover:text-foreground" />
              </div>
            </Link>
          ))}
        </div>
      )}

      {collectionDialog ? (
        <CollectionDialog
          mode={collectionDialog}
          collection={collectionDialog === "rename" ? activeCollection : undefined}
          onClose={() => setCollectionDialog(null)}
          onSaved={(collection) => {
            if (collectionDialog === "create") {
              void navigate({ to: "/library", search: { collection: collection.id } });
            }
          }}
        />
      ) : null}
    </div>
  );
}
