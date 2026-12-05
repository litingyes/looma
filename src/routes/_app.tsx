import { Link, Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { getViewer, getWorkspaceStatus, listCollections } from "@/server/functions";
import { useI18n } from "@/lib/i18n/react";

export const Route = createFileRoute("/_app")({
  beforeLoad: async () => {
    const viewer = await getViewer();
    if (!viewer) throw redirect({ to: "/login" });
    const workspace = await getWorkspaceStatus();
    if (!workspace.demo && !workspace.connected) {
      throw redirect({ to: "/setup/cloudflare" });
    }
    const collections = await listCollections();
    return { viewer, collections };
  },
  component: AppLayout,
  errorComponent: AppError,
});

function AppLayout() {
  const { viewer, collections } = Route.useRouteContext();
  return (
    <AppShell viewer={viewer} collections={collections}>
      <Outlet />
    </AppShell>
  );
}

function AppError({ error }: { error: unknown }) {
  const { t } = useI18n();
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6">
      <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-destructive">
        {t("appError.eyebrow")}
      </div>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">{t("appError.title")}</h1>
      <p className="mt-3 whitespace-pre-wrap rounded-md border border-destructive/25 bg-destructive/[0.03] p-3 font-mono text-[11px] leading-5 text-muted-foreground">
        {error instanceof Error ? error.message : String(error)}
      </p>
      <div className="mt-5 flex gap-2">
        <Link
          to="/setup/cloudflare"
          className="rounded-md bg-foreground px-3 py-2 text-[12px] font-medium text-background"
        >
          {t("appError.openSetup")}
        </Link>
        <Link to="/login" className="rounded-md border px-3 py-2 text-[12px]">
          {t("appError.backToLogin")}
        </Link>
      </div>
    </main>
  );
}
