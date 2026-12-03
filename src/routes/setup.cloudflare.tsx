import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { ArrowRight, Cloud, Database, HardDrive, ShieldCheck } from "lucide-react";
import { getViewer } from "@/server/functions";
import { getCloudflareConnection, selectCloudflareAccount } from "@/server/cloudflare-functions";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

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

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6 py-12">
      <div className="mb-8 flex items-center gap-3">
        <div className="grid size-8 place-items-center rounded-[6px] bg-foreground text-[12px] font-semibold text-background">
          lo
        </div>
        <div>
          <div className="text-[16px] font-semibold tracking-tight">looma</div>
          <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            connect cloudflare
          </div>
        </div>
      </div>

      <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
        Step 2 of 2
      </div>
      <h1 className="mt-2 text-3xl font-semibold tracking-[-0.035em]">确认你的数据空间</h1>
      <p className="mt-2 max-w-xl text-[13px] leading-6 text-muted-foreground">
        登录成功。Looma 现在会用你的 Cloudflare OAuth token 访问你账号里的 D1 / R2。
        选择账号并确认资源后，就可以开始采集。
      </p>

      <Card className="mt-8 rounded-md shadow-none">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-[13px]">
            <Cloud className="size-4 text-muted-foreground" />
            Identity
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
              label="D1 database"
              value={
                connection.configured
                  ? connection.d1Configured
                    ? "configured"
                    : "missing"
                  : "demo"
              }
            />
            <Resource icon={HardDrive} label="R2 bucket" value={connection.r2Bucket} />
            <Resource icon={ShieldCheck} label="Auth" value="stateless" />
          </div>

          {connection.configured && !connection.dataConfigured ? (
            <p className="rounded-md border border-amber-500/25 bg-amber-500/[0.04] p-3 text-[11px] leading-5 text-amber-800 dark:text-amber-300">
              还没有配置{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">
                D1_DATABASE_ID
              </code>
              。 先创建 D1 并运行{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">
                wrangler d1 migrations apply looma-db --remote
              </code>
              ， 再把 database id 写进{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">.env.local</code>
              。
            </p>
          ) : null}

          {connection.configured ? (
            <div className="space-y-2">
              <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                Cloudflare accounts
              </div>
              {connection.error ? (
                <p className="rounded-md border border-destructive/25 bg-destructive/[0.03] p-2 text-[11px] text-destructive">
                  {connection.error}
                </p>
              ) : null}
              {connection.accounts.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">
                  没有读到账号。确认 OAuth scope 含 account-settings.read。
                </p>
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
                        toast.success(`已连接 ${account.name}`);
                        await navigate({ to: "/inbox" });
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "连接失败");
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
              Demo 模式直接使用内存数据。配置{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">
                CLOUDFLARE_OAUTH_CLIENT_SECRET
              </code>{" "}
              与
              <code className="ml-1 rounded bg-muted px-1 py-0.5 font-mono text-[10px]">
                BETTER_AUTH_SECRET
              </code>{" "}
              后，这里会读取{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">
                GET /accounts
              </code>
              。
            </p>
          )}
        </CardContent>
      </Card>

      <div className="mt-6 flex items-center justify-between">
        <Link
          to="/login"
          className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground hover:text-foreground"
        >
          Back
        </Link>
        {!connection.configured || connection.selection ? (
          <Link
            to="/inbox"
            className={buttonVariants({ size: "sm", className: "h-9 gap-2 text-[12px]" })}
          >
            Continue to Inbox
            <ArrowRight className="size-3.5" />
          </Link>
        ) : (
          <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
            Select an account first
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
