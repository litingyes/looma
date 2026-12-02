import { createFileRoute } from "@tanstack/react-router";
import { useRouteContext } from "@tanstack/react-router";
import {
  CheckCircle2,
  Cloud,
  Database,
  Download,
  KeyRound,
  Search,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { getStats } from "@/server/functions";
import { formatNumber, relativeTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

export const Route = createFileRoute("/_app/settings")({
  loader: () => getStats(),
  component: SettingsPage,
});

function SettingsPage() {
  const stats = Route.useLoaderData();
  const { viewer } = useRouteContext({ from: "/_app" });

  return (
    <div className="space-y-8">
      <header>
        <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
          <ShieldCheck className="size-3.5" />
          Settings
        </div>
        <h1 className="mt-2 text-3xl font-semibold tracking-[-0.035em]">控制面与连接</h1>
        <p className="mt-2 max-w-2xl text-[13px] leading-6 text-muted-foreground">
          这里不放用户内容。登录、Cloudflare 连接、Agent 访问和导出都从这里管理。
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
        <Card className="rounded-md shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-[13px]">
              <Cloud className="size-4 text-muted-foreground" />
              Cloudflare connection
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between rounded-md border bg-muted/30 p-3">
              <div>
                <div className="text-[12px] font-medium">
                  {viewer.demo ? "Demo workspace" : "Connected via Cloudflare OAuth"}
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                  {viewer.email || "no email"}
                </div>
              </div>
              <Badge variant="outline" className="h-5 font-mono text-[9px] uppercase">
                {viewer.demo ? "demo" : "active"}
              </Badge>
            </div>

            <div className="space-y-2 text-[11px] text-muted-foreground">
              <Row label="OAuth client" value="aaa42658…e4391c" mono />
              <Row label="Callback" value="/api/auth/callback/cloudflare" mono />
              <Row label="Data plane" value={viewer.demo ? "memory (demo)" : "D1 / R2 REST"} mono />
              <Row label="Token storage" value="encrypted account cookie" mono />
            </div>

            <div className="flex gap-2">
              <Button
                size="sm"
                className="h-8 text-[11px]"
                onClick={() => toast.message("Cloudflare 重新授权即将接入")}
              >
                Reconnect
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-[11px]"
                onClick={() => toast.message("Disconnect 会 revoke token 并清 Cookie")}
              >
                Disconnect
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-md shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-[13px]">
              <KeyRound className="size-4 text-muted-foreground" />
              Agent access
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-[12px] leading-5 text-muted-foreground">
              Agent 通过 Looma token 读取；Cloudflare access token 永远不下发客户端。
            </p>
            <div className="rounded-md border border-dashed p-3">
              <div className="flex items-center gap-2 text-[12px] font-medium">
                <span className="size-1.5 rounded-full bg-muted-foreground/40" />
                No agent tokens yet
              </div>
              <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                v1 接入 AGENT_KV 后，这里生成只读 token，并显示 MCP endpoint。
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-[11px]"
              onClick={() => toast.message("Agent token 需要先接 AGENT_KV")}
            >
              Create read-only token
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card className="rounded-md shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-[13px]">
              <Database className="size-4 text-muted-foreground" />
              Vault
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Metric label="Items" value={formatNumber(stats.total)} />
              <Metric label="Notes" value={formatNumber(stats.notes)} />
              <Metric label="Documents" value={formatNumber(stats.documents + stats.datasets)} />
              <Metric label="Failed" value={formatNumber(stats.failed)} />
            </div>
            <Separator className="my-4" />
            <div className="space-y-2">
              <Row label="Vault" value="My Vault" />
              <Row label="Last update" value={relativeTime(stats.lastUpdatedAt)} />
              <Row label="Schema" value="v0.1 · data only" mono />
              <Row label="Auth tables" value="none (stateless)" mono />
            </div>
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card className="rounded-md shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-[13px]">
                <Download className="size-4 text-muted-foreground" />
                Export
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-[11px] leading-5 text-muted-foreground">
                导出 manifest + items + revisions + blobs + checksums。v1 上限 25MB。
              </p>
              <Button
                variant="outline"
                size="sm"
                className="h-8 w-full text-[11px]"
                onClick={() => toast.message("导出队列正在接入 OAuth R2")}
              >
                Request vault export
              </Button>
            </CardContent>
          </Card>

          <Card className="rounded-md shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-[13px]">
                <Search className="size-4 text-muted-foreground" />
                Search index
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <CheckCircle2 className="size-3.5 text-emerald-600" />
                FTS5 trigram · Chinese LIKE fallback
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-8 w-full text-[11px]"
                onClick={() => toast.message("索引重建将走 D1 REST")}
              >
                Rebuild index
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[11px] text-muted-foreground">{label}</span>
      <span
        className={
          mono ? "font-mono text-[10px] text-foreground/80" : "text-[11px] text-foreground/80"
        }
      >
        {value}
      </span>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border bg-muted/25 p-3">
      <div className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
        {label}
      </div>
      <div className="mt-1 text-lg font-semibold tracking-tight">{value}</div>
    </div>
  );
}
