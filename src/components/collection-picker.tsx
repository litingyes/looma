import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouteContext, useRouter } from "@tanstack/react-router";
import { FolderOpen, Inbox } from "lucide-react";
import { toast } from "sonner";
import type { ItemDetail } from "@/lib/types";
import { useUpdateItemMetadata } from "@/lib/api/generated/items/items";
import { useI18n } from "@/lib/i18n/react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function CollectionPicker({ item, onClose }: { item: ItemDetail; onClose: () => void }) {
  const { collections } = useRouteContext({ from: "/_app" });
  const { t } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();
  const updateMutation = useUpdateItemMetadata();
  const [saving, setSaving] = useState<string | null>(null);

  async function choose(collectionId: string | null, collectionName: string | null) {
    setSaving(collectionId ?? "unsorted");
    try {
      const result = await updateMutation.mutateAsync({
        itemId: item.id,
        data: {
          title: item.title,
          tags: item.tags,
          collection: collectionName,
        },
      });
      if (result.status !== 200) throw new Error(t("collections.addFailed"));
      toast.success(t("collections.added"));
      await queryClient.invalidateQueries();
      await router.invalidate();
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("collections.addFailed"));
    } finally {
      setSaving(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-5 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">{t("collections.pickerTitle")}</h2>
            <p className="mt-1 text-[12px] leading-5 text-muted-foreground">
              {t("collections.pickerHint")}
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

        <div className="mt-4 space-y-1">
          <button
            type="button"
            disabled={saving !== null}
            onClick={() => void choose(null, null)}
            className={cn(
              "flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-[12px] transition-colors",
              !item.collectionId
                ? "border-foreground/20 bg-muted/50 font-medium"
                : "hover:bg-muted/40",
            )}
          >
            <Inbox className="size-3.5 text-muted-foreground" />
            <span className="flex-1">{t("collections.unsorted")}</span>
            {!item.collectionId ? (
              <span className="font-mono text-[9px] uppercase text-muted-foreground">
                {t("common.active")}
              </span>
            ) : null}
          </button>
          {collections.map((collection) => (
            <button
              key={collection.id}
              type="button"
              disabled={saving !== null}
              onClick={() => void choose(collection.id, collection.name)}
              className={cn(
                "flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-[12px] transition-colors",
                item.collectionId === collection.id
                  ? "border-foreground/20 bg-muted/50 font-medium"
                  : "hover:bg-muted/40",
              )}
            >
              <FolderOpen className="size-3.5 text-muted-foreground" />
              <span className="flex-1 truncate">{collection.name}</span>
              <span className="font-mono text-[10px] text-muted-foreground">
                {collection.itemCount}
              </span>
            </button>
          ))}
        </div>

        <div className="mt-4 flex justify-end">
          <Button variant="ghost" size="sm" className="h-8 text-[12px]" onClick={onClose}>
            {t("common.cancel")}
          </Button>
        </div>
      </div>
    </div>
  );
}
