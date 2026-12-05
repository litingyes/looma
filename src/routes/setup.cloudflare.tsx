import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { ArrowRight, Cloud, Database, HardDrive, ShieldCheck } from "lucide-react";
import { getViewer } from "@/server/functions";
import { getCloudflareConnection, selectCloudflareAccount } from "@/server/cloudflare-functions";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LocaleToggle } from "@/components/locale-toggle";
import { useI18n } from "@/lib/i18n/react";

export const Route = createFileRoute("/setup/cloudflare")({
  beforeLoad: async () => {
    const viewer = await getViewer();
    if (!viewer) throw redirect({ to: "/login" });
    return { viewer };
  },
  loader: () => getCloudflareConnection(),
  component: SetupCloudflare,
});

function SetupCloudflare() {
  const { viewer } = Route.useRouteContext();
  const connection = Route.useLoaderData();
  const navigate = useNavigate();
  const { t } = useI18n();

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6 py-12">
      <div className="mb-8 flex items-center gap-3">
        <div className="grid size-8 place-items-center rounded-[6px] bg-foreground text-[12px] font-semibold text-background">
          lo
        </div>
        <div>
          <div className="text-[16px] font-semibold tracking-tight">looma</div>
          <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            {t("brand.tagline")}
          </div>
        </div>
        <LocaleToggle className="ml-auto" />
      </div>

      <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
        {t("setup.eyebrow")}
      </div>
      <h1 className="mt-2 text-3xl font-semibold tracking-[-0.035em]">{t("setup.title")}</h1>
      <p className="mt-2 max-w-xl text-[13px] leading-6 text-muted-foreground">
        {t("setup.description")}
      </p>

      <Card className="mt-8 rounded-md shadow-none">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-[13px]">
            <Cloud className="size-4 text-muted-foreground" />
            {t("setup.identity")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between rounded-md border bg-muted/25 p-3">
            <div>
              <div className="text-[12px] font-medium">{viewer.name}</div>
              <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                {viewer.email}
              </div>
            </div>
            <ShieldCheck className="size-4 text-muted-foreground" />
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            <Resource
              icon={Database}
              label={t("setup.d1")}
              value={
                connection.configured
                  ? connection.d1Configured
                    ? t("setup.configured")
                    : t("setup.missing")
                  : t("setup.demo")
              }
            />
            <Resource icon={HardDrive} label={t("setup.r2")} value={connection.r2Bucket} />
            <Resource icon={ShieldCheck} label={t("setup.auth")} value={t("setup.stateless")} />
          </div>

          {connection.configured && !connection.dataConfigured ? (
            <p className="rounded-md border border-amber-500/25 bg-amber-500/[0.04] p-3 text-[11px] leading-5 text-amber-800 dark:text-amber-300">
              {t("setup.missingD1Prefix")}{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">
                wrangler d1 migrations apply looma-db --remote
              </code>{" "}
              {t("setup.missingD1Middle")}{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">.env.local</code>
              {t("setup.missingD1Suffix")}
            </p>
          ) : null}

          {connection.configured ? (
            <div className="space-y-2">
              <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                {t("setup.accounts")}
              </div>
              {connection.error ? (
                <p className="rounded-md border border-destructive/25 bg-destructive/[0.03] p-2 text-[11px] text-destructive">
                  {connection.error}
                </p>
              ) : null}
              {connection.accounts.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">{t("setup.noAccounts")}</p>
              ) : (
                connection.accounts.map((account) => (
                  <button
                    key={account.id}
                    type="button"
                    disabled={!connection.dataConfigured}
                    onClick={async () => {
                      try {
                        await selectCloudflareAccount({
                          data: { accountId: account.id, accountName: account.name },
                        });
                        toast.success(t("setup.connected", { name: account.name }));
                        await navigate({ to: "/inbox" });
                      } catch (error) {
                        toast.error(
                          error instanceof Error ? error.message : t("setup.connectionFailed"),
                        );
                      }
                    }}
                    className="flex w-full items-center justify-between rounded-md border bg-card px-3 py-2 text-left transition-colors hover:border-foreground/20 hover:bg-muted/25 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span className="text-[12px] font-medium">{account.name}</span>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {account.id.slice(0, 8)}…
                    </span>
                  </button>
                ))
              )}
            </div>
          ) : (
            <p className="text-[11px] leading-5 text-muted-foreground">
              {t("setup.demoNotePrefix")}{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">
                CLOUDFLARE_OAUTH_CLIENT_SECRET
              </code>{" "}
              {t("setup.demoNoteMiddle")}{" "}
              <code className="ml-1 rounded bg-muted px-1 py-0.5 font-mono text-[10px]">
                BETTER_AUTH_SECRET
              </code>{" "}
              {t("setup.demoNoteSuffix")}
            </p>
          )}
        </CardContent>
      </Card>

      <div className="mt-6 flex items-center justify-between">
        <Link
          to="/login"
          className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground hover:text-foreground"
        >
          {t("setup.back")}
        </Link>
        {!connection.configured || connection.selection ? (
          <Link
            to="/inbox"
            className={buttonVariants({ size: "sm", className: "h-9 gap-2 text-[12px]" })}
          >
            {t("setup.continue")}
            <ArrowRight className="size-3.5" />
          </Link>
        ) : (
          <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
            {t("setup.selectFirst")}
          </span>
        )}
      </div>
    </main>
  );
}

function Resource({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Database;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-md border bg-card p-3">
      <Icon className="size-3.5 text-muted-foreground" />
      <div className="mt-2 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
        {label}
      </div>
      <div className="mt-0.5 font-mono text-[10px]">{value}</div>
    </div>
  );
}
