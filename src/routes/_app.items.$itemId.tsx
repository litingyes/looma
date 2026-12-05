import {
  createFileRoute,
  Link,
  notFound,
  useRouteContext,
  useRouter,
} from "@tanstack/react-router";
import { useState } from "react";
import {
  ArrowLeft,
  CalendarClock,
  Download,
  FileEdit,
  GitBranch,
  Link2,
  MoreHorizontal,
  Share2,
  Tag,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { getItem } from "@/server/functions";
import { useQueryClient } from "@tanstack/react-query";
import {
  useRestoreItemRevision,
  useUpdateItemContent,
  useUpdateItemMetadata,
} from "@/lib/api/generated/items/items";
import { useI18n } from "@/lib/i18n/react";
import { KindBadge } from "@/components/app-shell";
import { CollectionPicker } from "@/components/collection-picker";
import { downloadFile } from "@/lib/download";
import { Markdown } from "@/components/markdown";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { ItemDetail } from "@/lib/types";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/_app/items/$itemId")({
  loader: async ({ params }) => {
    const item = await getItem({ data: { id: params.itemId } });
    if (!item) throw notFound();
    return item;
  },
  component: ItemDetailPage,
  notFoundComponent: ItemNotFound,
});

function ItemDetailPage() {
  const item = Route.useLoaderData();
  const { viewer, collections } = useRouteContext({ from: "/_app" });
  const { t, relativeTime, shortDate } = useI18n();
  const content = item.content.replace(/^#\s+[^\n]*\n+/, "");
  const hasBlob = item.source.type === "file_upload" && !viewer.demo;
  const canEditContent = item.kind === "note" || (item.content.length > 0 && item.kind !== "image");
  const [editing, setEditing] = useState(false);
  const [collectionPickerOpen, setCollectionPickerOpen] = useState(false);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [exportingItem, setExportingItem] = useState(false);
  const router = useRouter();
  const queryClient = useQueryClient();
  const restoreRevisionMutation = useRestoreItemRevision();

  async function exportItem() {
    setExportingItem(true);
    try {
      await downloadFile(`/api/v1/items/${item.id}/export`, "looma-item.md");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("item.exportFailed"));
    } finally {
      setExportingItem(false);
    }
  }

  async function restore(revisionId: string) {
    setRestoring(revisionId);
    try {
      await restoreRevisionMutation.mutateAsync({ itemId: item.id, revisionId });
      toast.success(t("item.restoreToast"));
      await queryClient.invalidateQueries();
      await router.invalidate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("item.restoreFailed"));
    } finally {
      setRestoring(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/library"
          search={{}}
          className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          {t("item.back")}
        </Link>
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-[11px]"
            onClick={() => setEditing(true)}
          >
            <FileEdit className="size-3.5" />
            {t("item.edit")}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            className="size-8"
            aria-label={t("common.moreActions")}
          >
            <MoreHorizontal className="size-4" />
          </Button>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_280px]">
        <article className="min-w-0">
          <header className="border-b border-border pb-6">
            <div className="flex flex-wrap items-center gap-2">
              <KindBadge kind={item.kind} />
              <span className="text-border">/</span>
              {item.collectionId && item.collection ? (
                <Link
                  to="/library"
                  search={{ collection: item.collectionId }}
                  className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground hover:text-foreground"
                >
                  {item.collection}
                </Link>
              ) : (
                <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
                  {t("item.unsorted")}
                </span>
              )}
              {item.processingState === "failed" ? (
                <Badge
                  variant="outline"
                  className="h-5 border-destructive/30 font-mono text-[9px] uppercase text-destructive"
                >
                  {t("status.needsAttention")}
                </Badge>
              ) : null}
            </div>
            <h1 className="mt-3 max-w-3xl text-[clamp(1.8rem,3vw,2.5rem)] font-semibold leading-[1.08] tracking-[-0.04em]">
              {item.title}
            </h1>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <CalendarClock className="size-3.5" />
                {t("item.updated", { time: relativeTime(item.updatedAt) })}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Link2 className="size-3.5" />
                {item.source.uri ? (
                  <a
                    href={item.source.uri}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-foreground"
                  >
                    {item.source.label}
                  </a>
                ) : (
                  item.source.label
                )}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px]">
                {item.id}
              </span>
            </div>
            <div className="mt-4 flex flex-wrap gap-1.5">
              {item.tags.map((tag) => (
                <Badge key={tag} variant="secondary" className="h-5 font-mono text-[9px] uppercase">
                  {tag}
                </Badge>
              ))}
            </div>
          </header>

          <div className="py-7">
            {item.kind === "image" && hasBlob ? (
              <img
                src={`/api/v1/items/${item.id}/blob`}
                alt={item.title}
                className="max-h-[560px] w-auto max-w-full rounded-md border bg-muted/20 object-contain"
              />
            ) : item.content ? (
              <Markdown>{content}</Markdown>
            ) : (
              <div className="flex min-h-48 flex-col items-center justify-center rounded-md border border-dashed text-center">
                <FileEdit className="size-5 text-muted-foreground/40" />
                <p className="mt-2 text-[12px] font-medium">{t("item.noPreviewTitle")}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {t("item.noPreviewDescription")}
                </p>
              </div>
            )}
          </div>
        </article>

        <aside className="space-y-5 lg:border-l lg:border-border lg:pl-6">
          <section>
            <h2 className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
              {t("item.source")}
            </h2>
            <div className="mt-3 rounded-md border bg-card p-3">
              <div className="text-[12px] font-medium">{item.source.label}</div>
              <div className="mt-1 break-all font-mono text-[10px] leading-5 text-muted-foreground">
                {item.source.uri ?? t("item.localCapture")}
              </div>
              <div className="mt-3 flex items-center gap-1.5">
                <Badge variant="outline" className="h-5 font-mono text-[9px] uppercase">
                  {item.source.type}
                </Badge>
                <span className="font-mono text-[10px] text-muted-foreground">
                  {shortDate(item.createdAt)}
                </span>
              </div>
            </div>
          </section>

          <section>
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                {t("item.revisions")}
              </h2>
              <span className="font-mono text-[10px] text-muted-foreground">
                {item.revisions.length}
              </span>
            </div>
            <div className="mt-3 space-y-0">
              {item.revisions.map((revision, index) => (
                <div
                  key={revision.id}
                  className="group/revision relative flex gap-3 pb-4 last:pb-0"
                >
                  {index < item.revisions.length - 1 ? (
                    <span className="absolute left-[5px] top-3 h-full w-px bg-border" />
                  ) : null}
                  <span className="relative mt-1 size-2.5 shrink-0 rounded-full border-2 border-background bg-foreground ring-1 ring-foreground/20" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[12px] font-medium">{revision.summary}</div>
                        <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                          {revision.author} · {relativeTime(revision.createdAt)}
                        </div>
                      </div>
                      {!viewer.demo && revision.id !== item.currentRevisionId ? (
                        <button
                          type="button"
                          disabled={restoring === revision.id}
                          onClick={() => void restore(revision.id)}
                          className="shrink-0 font-mono text-[9px] uppercase tracking-[0.08em] text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover/revision:opacity-100"
                        >
                          {restoring === revision.id ? "..." : t("common.restore")}
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <Separator />

          <section>
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                {t("item.relations")}
              </h2>
              <button
                type="button"
                className="text-muted-foreground hover:text-foreground"
                aria-label={t("item.addRelation")}
                onClick={() => toast.message(t("item.addRelation"))}
              >
                <Link2 className="size-3.5" />
              </button>
            </div>
            {item.relations.length === 0 ? (
              <p className="mt-3 text-[11px] leading-5 text-muted-foreground">
                {t("item.noRelations")}
              </p>
            ) : (
              <div className="mt-3 space-y-1.5">
                {item.relations.map((relation) => (
                  <div key={relation.id} className="flex items-center gap-2 text-[11px]">
                    <GitBranch className="size-3 text-muted-foreground" />
                    <span className="text-muted-foreground">{relation.relation}</span>
                    <span className="truncate">{relation.title}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <Separator />

          <section className="space-y-1.5">
            <button
              type="button"
              onClick={() => toast.success(t("item.linkCopied"))}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Share2 className="size-3.5" />
              {t("item.copyLink")}
            </button>
            {hasBlob ? (
              <a
                href={`/api/v1/items/${item.id}/blob`}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Download className="size-3.5" />
                {t("item.downloadOriginal")}
              </a>
            ) : null}
            {item.content ? (
              <button
                type="button"
                disabled={exportingItem}
                onClick={() => void exportItem()}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
              >
                <Download className="size-3.5" />
                {exportingItem ? t("item.exporting") : t("item.export")}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setCollectionPickerOpen(true)}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Tag className="size-3.5" />
              {t("item.addToCollection")}
            </button>
            <button
              type="button"
              onClick={() => toast.error(t("item.deleteToast"))}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 className="size-3.5" />
              {t("item.delete")}
            </button>
          </section>
        </aside>
      </div>

      {editing ? (
        <EditDialog
          item={item}
          collections={collections}
          canEditContent={canEditContent}
          onClose={() => setEditing(false)}
        />
      ) : null}

      {collectionPickerOpen ? (
        <CollectionPicker item={item} onClose={() => setCollectionPickerOpen(false)} />
      ) : null}
    </div>
  );
}

function EditDialog({
  item,
  collections,
  canEditContent,
  onClose,
}: {
  item: ItemDetail;
  collections: Array<{ id: string; name: string }>;
  canEditContent: boolean;
  onClose: () => void;
}) {
  const { t, formatNumber } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();
  const updateContentMutation = useUpdateItemContent();
  const updateMetadataMutation = useUpdateItemMetadata();
  const [title, setTitle] = useState(item.title);
  const [tags, setTags] = useState(item.tags.join(", "));
  const [collection, setCollection] = useState(item.collection ?? "");
  const [value, setValue] = useState(item.content);
  const [saving, setSaving] = useState(false);
  const contentChanged = canEditContent && value !== item.content;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (canEditContent && !value.trim()) {
      toast.error(t("item.contentRequired"));
      return;
    }
    setSaving(true);
    try {
      if (contentChanged) {
        await updateContentMutation.mutateAsync({
          itemId: item.id,
          data: { content: value },
        });
      }
      await updateMetadataMutation.mutateAsync({
        itemId: item.id,
        data: {
          title,
          tags: tags
            .split(",")
            .map((tag) => tag.trim())
            .filter(Boolean),
          collection: collection.trim() || null,
        },
      });
      toast.success(contentChanged ? t("item.savedRevision") : t("item.savedMetadata"));
      onClose();
      await queryClient.invalidateQueries();
      await router.invalidate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("item.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={submit}
        className="w-full max-w-2xl rounded-lg border border-border bg-card p-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">{t("item.editTitle")}</h2>
            <p className="mt-1 text-[12px] text-muted-foreground">
              {!canEditContent
                ? t("item.editOnlyMetadata")
                : contentChanged
                  ? t("item.editContentNote")
                  : t("item.editMetadataNote")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2 py-1 text-[12px] text-muted-foreground hover:bg-muted"
          >
            {t("common.esc")}
          </button>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="space-y-1.5">
            <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
              {t("item.title")}
            </span>
            <Input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="h-9 bg-background"
            />
          </label>
          <label className="space-y-1.5">
            <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
              {t("item.collection")}
            </span>
            <Input
              value={collection}
              onChange={(event) => setCollection(event.target.value)}
              placeholder={t("item.collectionPlaceholder")}
              list="item-collection-options"
              className="h-9 bg-background"
            />
            <datalist id="item-collection-options">
              {collections.map((option) => (
                <option key={option.id} value={option.name} />
              ))}
            </datalist>
          </label>
        </div>
        <label className="mt-3 block space-y-1.5">
          <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
            {t("item.tags")}
          </span>
          <Input
            value={tags}
            onChange={(event) => setTags(event.target.value)}
            placeholder={t("item.tagsPlaceholder")}
            className="h-9 bg-background font-mono text-[12px]"
          />
        </label>
        {canEditContent ? (
          <Textarea
            value={value}
            onChange={(event) => setValue(event.target.value)}
            className="mt-3 min-h-80 resize-y bg-background font-mono text-[13px] leading-6"
            autoFocus
          />
        ) : (
          <p className="mt-3 rounded-md border border-dashed p-3 text-[11px] text-muted-foreground">
            {t("item.blobNote")}
          </p>
        )}
        <div className="mt-4 flex items-center justify-between">
          <span className="font-mono text-[10px] text-muted-foreground">
            {canEditContent
              ? t("item.chars", { count: formatNumber(value.length) })
              : t("item.blobMeta")}
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClose}
              className="h-8 text-[12px]"
            >
              {t("common.cancel")}
            </Button>
            <Button type="submit" size="sm" disabled={saving} className="h-8 text-[12px]">
              {saving
                ? t("common.saving")
                : contentChanged
                  ? t("item.saveRevision")
                  : t("item.saveChanges")}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

function ItemNotFound() {
  const { t } = useI18n();
  return (
    <div className="flex min-h-72 flex-col items-center justify-center text-center">
      <h1 className="text-lg font-semibold">{t("item.notFoundTitle")}</h1>
      <p className="mt-1 text-[12px] text-muted-foreground">{t("item.notFoundDescription")}</p>
      <Link
        to="/library"
        search={{}}
        className="mt-4 font-mono text-[11px] text-foreground hover:underline"
      >
        {t("item.backToLibrary")}
      </Link>
    </div>
  );
}
