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
import type { Viewer } from "@/lib/types";
import { useQueryClient } from "@tanstack/react-query";
import { useCaptureNote } from "@/lib/api/generated/items/items";
import { useUploadFile } from "@/lib/api/generated/uploads/uploads";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const nav = [
  { to: "/inbox", label: "Inbox", icon: Inbox },
  { to: "/library", label: "Library", icon: LayoutGrid },
  { to: "/search", label: "Search", icon: Search },
  { to: "/docs", label: "Docs", icon: BookOpen },
] as const;

const collections = [
  { name: "Research", icon: FolderOpen, count: 4 },
  { name: "Engineering", icon: FileText, count: 3 },
  { name: "Personal", icon: Archive, count: 1 },
];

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

export function AppShell({ viewer, children }: { viewer: Viewer; children: ReactNode }) {
  const { dark, toggle } = useDarkMode();
  const navigate = useNavigate();
  const router = useRouter();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [query, setQuery] = useState("");
  const [captureOpen, setCaptureOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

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

  async function handleSignOut() {
    if (viewer.demo) {
      toast.message("Demo workspace 不需要登录", {
        description: "把 DEMO_MODE 设为 0 并配置 Cloudflare OAuth secret 后即可用真实登录。",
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
                personal data hub
              </div>
            </div>
          </div>

          <div className="px-3 py-4">
            <div className="mb-1 px-2 font-mono text-[10px] uppercase tracking-[0.16em] text-sidebar-foreground/40">
              Workspace
            </div>
            <div className="flex items-center justify-between rounded-md border border-sidebar-border bg-background/45 px-2.5 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="size-1.5 rounded-full bg-foreground" />
                <span className="truncate text-[13px] font-medium">My Vault</span>
              </div>
              <Badge
                variant="outline"
                className="h-5 border-sidebar-border bg-transparent px-1.5 font-mono text-[9px] uppercase"
              >
                {viewer.demo ? "demo" : "live"}
              </Badge>
            </div>
          </div>

          <nav className="space-y-0.5 px-3">
            {nav.map((item) => {
              const active = pathname === item.to || pathname.startsWith(`${item.to}/`);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={cn(
                    "flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] text-sidebar-foreground/75 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                    active && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
                  )}
                >
                  <item.icon className="size-4 opacity-70" />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="mt-6 px-3">
            <div className="mb-1 px-2 font-mono text-[10px] uppercase tracking-[0.16em] text-sidebar-foreground/40">
              Collections
            </div>
            <div className="space-y-0.5">
              {collections.map((collection) => (
                <Link
                  key={collection.name}
                  to="/library"
                  className="flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] text-sidebar-foreground/65 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                >
                  <collection.icon className="size-4 opacity-60" />
                  <span className="flex-1">{collection.name}</span>
                  <span className="font-mono text-[10px] text-sidebar-foreground/35">
                    {collection.count}
                  </span>
                </Link>
              ))}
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
                aria-label="Toggle theme"
              >
                {dark ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
              </button>
            </div>
            <div className="mt-1 flex items-center justify-between px-2">
              <Link
                to="/settings"
                className="text-[11px] text-sidebar-foreground/50 hover:text-sidebar-foreground"
              >
                Settings
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                className="text-[11px] text-sidebar-foreground/50 hover:text-sidebar-foreground disabled:opacity-50"
              >
                {viewer.demo ? "Demo mode" : signingOut ? "Signing out…" : "Sign out"}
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
              <span className="font-mono text-[10px] uppercase tracking-[0.16em]">My Vault</span>
              <span className="text-border">/</span>
              <span className="capitalize text-foreground">
                {pathname === "/" ? "inbox" : pathname.split("/")[1]}
              </span>
            </div>

            <div className="ml-auto flex items-center gap-2">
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
                  placeholder="Search everything…"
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
                Capture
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
    </div>
  );
}

function CaptureDialog({ demo, onClose }: { demo: boolean; onClose: () => void }) {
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
      toast.error("写点内容再保存");
      return;
    }
    setSaving(true);
    try {
      const result = await captureNoteMutation.mutateAsync({
        data: {
          title: title.trim() || content.trim().split("\n")[0]?.slice(0, 80) || "Untitled note",
          content,
          tags: tags
            .split(",")
            .map((tag) => tag.trim())
            .filter(Boolean),
        },
      });
      if (result.status !== 201) throw new Error("保存失败");
      toast.success("已保存到 Library");
      onClose();
      await queryClient.invalidateQueries();
      await router.invalidate();
      await navigate({ to: "/items/$itemId", params: { itemId: result.data.id } });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function uploadFile() {
    if (demo) {
      toast.error("文件上传需要 live D1/R2 workspace");
      return;
    }
    if (!file) {
      toast.error("先选择一个文件");
      return;
    }
    setSaving(true);
    try {
      const result = await uploadFileMutation.mutateAsync({ data: { file } });
      if (result.status !== 201) throw new Error("上传失败");
      toast.success("文件已写入 R2 / D1");
      onClose();
      await queryClient.invalidateQueries();
      await router.invalidate();
      await navigate({ to: "/items/$itemId", params: { itemId: result.data.itemId } });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "上传失败");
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
            <h2 className="text-lg font-semibold tracking-tight">Quick capture</h2>
            <p className="mt-1 text-[12px] text-muted-foreground">
              {mode === "note"
                ? "Markdown note · 保存后进入 Library"
                : "Upload file · 原始文件写入 R2"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2 py-1 text-[12px] text-muted-foreground hover:bg-muted"
          >
            Esc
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
            Note
          </button>
          <button
            type="button"
            onClick={() => setMode("upload")}
            className={cn(
              "rounded px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.1em]",
              mode === "upload" ? "bg-muted text-foreground" : "text-muted-foreground",
            )}
          >
            File
          </button>
        </div>

        {mode === "note" ? (
          <div className="mt-4 space-y-3">
            <Input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Title (optional)"
              className="h-10 bg-background"
              autoFocus
            />
            <Textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder={"Write something…\n\n支持 Markdown"}
              className="min-h-40 resize-y bg-background font-mono text-[13px] leading-6"
            />
            <Input
              value={tags}
              onChange={(event) => setTags(event.target.value)}
              placeholder="tags, comma separated"
              className="h-9 bg-background font-mono text-[12px]"
            />
          </div>
        ) : (
          <label className="mt-4 flex min-h-44 cursor-pointer flex-col items-center justify-center rounded-md border border-dashed bg-background px-4 text-center transition-colors hover:border-foreground/20 hover:bg-muted/20">
            <Upload className="size-5 text-muted-foreground/60" />
            <span className="mt-2 text-[12px] font-medium">
              {file ? file.name : "Choose a file"}
            </span>
            <span className="mt-1 font-mono text-[10px] text-muted-foreground">
              {file ? `${(file.size / 1024 / 1024).toFixed(2)} MB` : "25MB max · PDF 10MB · R2"}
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
            {demo ? "Demo data plane · memory" : "Cloudflare DataPlane · D1 / R2"}
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClose}
              className="h-8 text-[12px]"
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={saving} className="h-8 text-[12px]">
              {saving
                ? mode === "upload"
                  ? "Uploading…"
                  : "Saving…"
                : mode === "upload"
                  ? "Upload file"
                  : "Save note"}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

export function KindBadge({ kind }: { kind: string }) {
  const map: Record<string, { label: string; icon: typeof FileText }> = {
    note: { label: "Note", icon: FileText },
    webpage: { label: "Web", icon: Archive },
    document: { label: "Doc", icon: FileText },
    image: { label: "Image", icon: ImageIcon },
    dataset: { label: "Data", icon: Table2 },
    conversation: { label: "Chat", icon: Sparkles },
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
  return (
    <Button onClick={onCapture} size="sm" className="h-8 gap-1.5 text-[12px]">
      <Upload className="size-3.5" />
      Capture
    </Button>
  );
}
