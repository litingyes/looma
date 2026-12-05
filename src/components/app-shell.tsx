import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import {
  Archive,
  BookOpen,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Inbox,
  LayoutGrid,
  Moon,
  Plus,
  Search,
  Sparkles,
  Sun,
  Table2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import type { Collection, Viewer } from "@/lib/types";
import type { MessageKey } from "@/lib/i18n/messages/en";
import { useQueryClient } from "@tanstack/react-query";
import { useCaptureNote } from "@/lib/api/generated/items/items";
import { useUploadFile } from "@/lib/api/generated/uploads/uploads";
import { useI18n } from "@/lib/i18n/react";
import { LocaleToggle } from "@/components/locale-toggle";
import { CollectionDialog } from "@/components/collection-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const nav = [
  { to: "/inbox", labelKey: "nav.inbox", icon: Inbox },
  { to: "/library", labelKey: "nav.library", icon: LayoutGrid },
  { to: "/search", labelKey: "nav.search", icon: Search },
  { to: "/docs", labelKey: "nav.docs", icon: BookOpen },
] as const satisfies ReadonlyArray<{ to: string; labelKey: MessageKey; icon: typeof Inbox }>;

const breadcrumbs: Record<string, MessageKey> = {
  inbox: "nav.inbox",
  library: "nav.library",
  search: "nav.search",
  items: "nav.item",
  settings: "nav.settings",
  docs: "nav.docs",
};

function useDarkMode() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const stored = localStorage.getItem("looma-theme");
    const next = stored === "dark";
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
  }, []);

  function toggle() {
    setDark((current) => {
      const next = !current;
      localStorage.setItem("looma-theme", next ? "dark" : "light");
      document.documentElement.classList.toggle("dark", next);
      return next;
    });
  }

  return { dark, toggle };
}

export function AppShell({
  viewer,
  collections,
  children,
}: {
  viewer: Viewer;
  collections: Collection[];
  children: ReactNode;
}) {
  const { dark, toggle } = useDarkMode();
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const router = useRouter();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [query, setQuery] = useState("");
  const [captureOpen, setCaptureOpen] = useState(false);
  const [collectionDialogOpen, setCollectionDialogOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const docsHref = locale === "zh-CN" ? "/zh/docs" : "/docs";

  const initials = useMemo(
    () =>
      viewer.name
        .split(/\s+/)
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase(),
    [viewer.name],
  );

  const breadcrumbKey = breadcrumbs[pathname.split("/")[1] ?? ""];

  async function handleSignOut() {
    if (viewer.demo) {
      toast.message(t("capture.demoToastTitle"), {
        description: t("capture.demoToastDescription"),
      });
      return;
    }
    setSigningOut(true);
    try {
      const { signOut } = await import("@/lib/auth-client");
      await signOut();
      await router.invalidate();
      await navigate({ to: "/login" });
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="flex min-h-screen">
        <aside className="hidden w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground lg:flex">
          <div className="flex h-16 items-center gap-3 border-b border-sidebar-border px-5">
            <div className="grid size-7 place-items-center rounded-[5px] bg-foreground text-[11px] font-semibold tracking-tight text-background">
              lo
            </div>
            <div>
              <div className="text-[15px] font-semibold leading-none tracking-tight">looma</div>
              <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.16em] text-sidebar-foreground/45">
                {t("brand.tagline")}
              </div>
            </div>
          </div>

          <div className="px-3 py-4">
            <div className="mb-1 px-2 font-mono text-[10px] uppercase tracking-[0.16em] text-sidebar-foreground/40">
              {t("nav.workspace")}
            </div>
            <div className="flex items-center justify-between rounded-md border border-sidebar-border bg-background/45 px-2.5 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="size-1.5 rounded-full bg-foreground" />
                <span className="truncate text-[13px] font-medium">{t("nav.vaultName")}</span>
              </div>
              <Badge
                variant="outline"
                className="h-5 border-sidebar-border bg-transparent px-1.5 font-mono text-[9px] uppercase"
              >
                {viewer.demo ? t("common.demo") : t("common.live")}
              </Badge>
            </div>
          </div>

          <nav className="space-y-0.5 px-3">
            {nav.map((item) => {
              const target = item.to === "/docs" ? docsHref : item.to;
              const active = pathname === target || pathname.startsWith(`${target}/`);
              return (
                <Link
                  key={item.to}
                  to={target}
                  className={cn(
                    "flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] text-sidebar-foreground/75 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                    active && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
                  )}
                >
                  <item.icon className="size-4 opacity-70" />
                  {t(item.labelKey)}
                </Link>
              );
            })}
          </nav>

          <div className="mt-6 px-3">
            <div className="mb-1 flex items-center justify-between px-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-sidebar-foreground/40">
                {t("nav.collections")}
              </span>
              <button
                type="button"
                onClick={() => setCollectionDialogOpen(true)}
                aria-label={t("collections.new")}
                title={t("collections.new")}
                className="grid size-4 place-items-center rounded text-sidebar-foreground/40 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              >
                <Plus className="size-3" />
              </button>
            </div>
            <div className="space-y-0.5">
              {collections.map((collection) => (
                <Link
                  key={collection.id}
                  to="/library"
                  search={{ collection: collection.id }}
                  className="flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] text-sidebar-foreground/65 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                >
                  <FolderOpen className="size-4 opacity-60" />
                  <span className="flex-1 truncate">{collection.name}</span>
                  <span className="font-mono text-[10px] text-sidebar-foreground/35">
                    {collection.itemCount}
                  </span>
                </Link>
              ))}
              {collections.length === 0 ? (
                <p className="px-2.5 py-1 text-[11px] leading-5 text-sidebar-foreground/40">
                  {t("collections.empty")}
                </p>
              ) : null}
            </div>
          </div>

          <div className="mt-auto border-t border-sidebar-border p-3">
            <div className="flex items-center gap-2 rounded-md px-2 py-2">
              <div className="grid size-7 place-items-center rounded-full bg-foreground text-[10px] font-semibold text-background">
                {initials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12px] font-medium">{viewer.name}</div>
                <div className="truncate font-mono text-[10px] text-sidebar-foreground/40">
                  {viewer.email}
                </div>
              </div>
              <button
                type="button"
                onClick={toggle}
                className="grid size-7 place-items-center rounded-md text-sidebar-foreground/55 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                aria-label={t("common.toggleTheme")}
              >
                {dark ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
              </button>
            </div>
            <div className="mt-1 flex items-center justify-between px-2">
              <Link
                to="/settings"
                className="text-[11px] text-sidebar-foreground/50 hover:text-sidebar-foreground"
              >
                {t("nav.settings")}
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                className="text-[11px] text-sidebar-foreground/50 hover:text-sidebar-foreground disabled:opacity-50"
              >
                {viewer.demo
                  ? t("nav.demoMode")
                  : signingOut
                    ? t("nav.signingOut")
                    : t("nav.signOut")}
              </button>
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b border-border bg-background/85 px-4 backdrop-blur-md sm:px-6">
            <Link to="/inbox" className="text-[15px] font-semibold tracking-tight lg:hidden">
              looma
            </Link>
            <div className="hidden items-center gap-2 text-[13px] text-muted-foreground lg:flex">
              <span className="font-mono text-[10px] uppercase tracking-[0.16em]">
                {t("nav.vaultName")}
              </span>
              <span className="text-border">/</span>
              <span className="capitalize text-foreground">
                {breadcrumbKey ? t(breadcrumbKey) : pathname.split("/")[1]}
              </span>
            </div>

            <div className="ml-auto flex items-center gap-2">
              <LocaleToggle />
              <form
                className="relative hidden sm:block"
                onSubmit={(event) => {
                  event.preventDefault();
                  void navigate({ to: "/search", search: { q: query } });
                }}
              >
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t("search.headerPlaceholder")}
                  className="h-8 w-56 rounded-md border-border bg-background pl-8 text-[12px] shadow-none"
                />
                <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border bg-muted px-1 font-mono text-[9px] text-muted-foreground">
                  ↵
                </kbd>
              </form>
              <Button
                size="sm"
                className="h-8 gap-1.5 rounded-md px-3 text-[12px]"
                onClick={() => setCaptureOpen(true)}
              >
                <Plus className="size-3.5" />
                {t("capture.button")}
              </Button>
            </div>
          </header>

          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
            {children}
          </main>
        </div>
      </div>

      {captureOpen ? (
        <CaptureDialog demo={viewer.demo} onClose={() => setCaptureOpen(false)} />
      ) : null}

      {collectionDialogOpen ? (
        <CollectionDialog
          mode="create"
          onClose={() => setCollectionDialogOpen(false)}
          onSaved={(collection) => {
            setCollectionDialogOpen(false);
            void navigate({ to: "/library", search: { collection: collection.id } });
          }}
        />
      ) : null}
    </div>
  );
}

function CaptureDialog({ demo, onClose }: { demo: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const router = useRouter();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const captureNoteMutation = useCaptureNote();
  const uploadFileMutation = useUploadFile();
  const [mode, setMode] = useState<"note" | "upload">("note");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [tags, setTags] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (mode === "upload") {
      await uploadFile();
      return;
    }
    if (!content.trim()) {
      toast.error(t("capture.contentRequired"));
      return;
    }
    setSaving(true);
    try {
      const result = await captureNoteMutation.mutateAsync({
        data: {
          title:
            title.trim() || content.trim().split("\n")[0]?.slice(0, 80) || t("capture.untitled"),
          content,
          tags: tags
            .split(",")
            .map((tag) => tag.trim())
            .filter(Boolean),
        },
      });
      if (result.status !== 201) throw new Error(t("capture.saveFailed"));
      toast.success(t("capture.saved"));
      onClose();
      await queryClient.invalidateQueries();
      await router.invalidate();
      await navigate({ to: "/items/$itemId", params: { itemId: result.data.id } });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("capture.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  async function uploadFile() {
    if (demo) {
      toast.error(t("capture.demoUploadBlocked"));
      return;
    }
    if (!file) {
      toast.error(t("capture.fileRequired"));
      return;
    }
    setSaving(true);
    try {
      const result = await uploadFileMutation.mutateAsync({ data: { file } });
      if (result.status !== 201) throw new Error(t("capture.uploadFailed"));
      toast.success(t("capture.uploaded"));
      onClose();
      await queryClient.invalidateQueries();
      await router.invalidate();
      await navigate({ to: "/items/$itemId", params: { itemId: result.data.itemId } });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("capture.uploadFailed"));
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
        className="w-full max-w-lg rounded-lg border border-border bg-card p-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">{t("capture.title")}</h2>
            <p className="mt-1 text-[12px] text-muted-foreground">
              {mode === "note" ? t("capture.noteHint") : t("capture.fileHint")}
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

        <div className="mt-4 flex w-fit rounded-md border p-0.5">
          <button
            type="button"
            onClick={() => setMode("note")}
            className={cn(
              "rounded px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.1em]",
              mode === "note" ? "bg-muted text-foreground" : "text-muted-foreground",
            )}
          >
            {t("capture.noteTab")}
          </button>
          <button
            type="button"
            onClick={() => setMode("upload")}
            className={cn(
              "rounded px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.1em]",
              mode === "upload" ? "bg-muted text-foreground" : "text-muted-foreground",
            )}
          >
            {t("capture.fileTab")}
          </button>
        </div>

        {mode === "note" ? (
          <div className="mt-4 space-y-3">
            <Input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={t("capture.titlePlaceholder")}
              className="h-10 bg-background"
              autoFocus
            />
            <Textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder={t("capture.contentPlaceholder")}
              className="min-h-40 resize-y bg-background font-mono text-[13px] leading-6"
            />
            <Input
              value={tags}
              onChange={(event) => setTags(event.target.value)}
              placeholder={t("capture.tagsPlaceholder")}
              className="h-9 bg-background font-mono text-[12px]"
            />
          </div>
        ) : (
          <label className="mt-4 flex min-h-44 cursor-pointer flex-col items-center justify-center rounded-md border border-dashed bg-background px-4 text-center transition-colors hover:border-foreground/20 hover:bg-muted/20">
            <Upload className="size-5 text-muted-foreground/60" />
            <span className="mt-2 text-[12px] font-medium">
              {file ? file.name : t("capture.chooseFile")}
            </span>
            <span className="mt-1 font-mono text-[10px] text-muted-foreground">
              {file ? `${(file.size / 1024 / 1024).toFixed(2)} MB` : t("capture.fileMeta")}
            </span>
            <input
              type="file"
              className="sr-only"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </label>
        )}

        <div className="mt-5 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Sparkles className="size-3.5 text-muted-foreground" />
            {demo ? t("capture.demoPlane") : t("capture.livePlane")}
          </div>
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
                ? mode === "upload"
                  ? t("common.uploading")
                  : t("common.saving")
                : mode === "upload"
                  ? t("capture.uploadFile")
                  : t("capture.saveNote")}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

export function KindBadge({ kind }: { kind: string }) {
  const { t } = useI18n();
  const map: Record<string, { label: string; icon: typeof FileText }> = {
    note: { label: t("kind.note"), icon: FileText },
    webpage: { label: t("kind.webpage"), icon: Archive },
    document: { label: t("kind.document"), icon: FileText },
    image: { label: t("kind.image"), icon: ImageIcon },
    dataset: { label: t("kind.dataset"), icon: Table2 },
    conversation: { label: t("kind.conversation"), icon: Sparkles },
  };
  const meta = map[kind] ?? { label: kind, icon: FileText };
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
      <meta.icon className="size-3" />
      {meta.label}
    </span>
  );
}

export function CaptureButton({ onCapture }: { onCapture: () => void }) {
  const { t } = useI18n();
  return (
    <Button onClick={onCapture} size="sm" className="h-8 gap-1.5 text-[12px]">
      <Upload className="size-3.5" />
      {t("capture.button")}
    </Button>
  );
}
