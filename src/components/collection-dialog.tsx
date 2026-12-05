import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { FolderPlus } from "lucide-react";
import { toast } from "sonner";
import type { Collection } from "@/lib/types";
import {
  useCreateCollection,
  useUpdateCollection,
} from "@/lib/api/generated/collections/collections";
import { useI18n } from "@/lib/i18n/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface CollectionDialogProps {
  mode: "create" | "rename";
  collection?: Collection;
  onClose: () => void;
  onSaved?: (collection: Collection) => void;
}

export function CollectionDialog({ mode, collection, onClose, onSaved }: CollectionDialogProps) {
  const { t } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();
  const createMutation = useCreateCollection();
  const updateMutation = useUpdateCollection();
  const [name, setName] = useState(collection?.name ?? "");
  const [description, setDescription] = useState(collection?.description ?? "");
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error(t("collections.nameRequired"));
      return;
    }

    setSaving(true);
    try {
      const data = {
        name: trimmed,
        description: description.trim() || null,
      };
      let saved: Collection;
      if (mode === "create") {
        const result = await createMutation.mutateAsync({ data });
        if (result.status !== 201) throw new Error(t("collections.createFailed"));
        saved = result.data;
      } else {
        const result = await updateMutation.mutateAsync({
          collectionId: collection?.id ?? "",
          data,
        });
        if (result.status !== 200) throw new Error(t("collections.renameFailed"));
        saved = result.data;
      }

      toast.success(mode === "create" ? t("collections.created") : t("collections.renamed"));
      await queryClient.invalidateQueries();
      await router.invalidate();
      onSaved?.(saved);
      onClose();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : mode === "create"
            ? t("collections.createFailed")
            : t("collections.renameFailed"),
      );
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
        className="w-full max-w-md rounded-lg border border-border bg-card p-5 shadow-xl"
      >
        <div className="flex items-start gap-3">
          <div className="grid size-9 shrink-0 place-items-center rounded-md bg-muted">
            <FolderPlus className="size-4 text-muted-foreground" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold tracking-tight">
              {mode === "create" ? t("collections.createTitle") : t("collections.renameTitle")}
            </h2>
            <p className="mt-1 text-[12px] leading-5 text-muted-foreground">
              {t("collections.dialogHint")}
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

        <div className="mt-4 space-y-3">
          <label className="block space-y-1.5">
            <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
              {t("collections.name")}
            </span>
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t("collections.namePlaceholder")}
              maxLength={80}
              className="h-9 bg-background"
              autoFocus
            />
          </label>
          <label className="block space-y-1.5">
            <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
              {t("collections.description")}
            </span>
            <Input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder={t("collections.descriptionPlaceholder")}
              maxLength={500}
              className="h-9 bg-background"
            />
          </label>
        </div>

        <div className="mt-5 flex justify-end gap-2">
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
              : mode === "create"
                ? t("common.create")
                : t("common.save")}
          </Button>
        </div>
      </form>
    </div>
  );
}
