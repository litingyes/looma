import { createFileRoute, useRouteContext, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  CheckCircle2,
  Cloud,
  Copy,
  Database,
  Download,
  KeyRound,
  Search,
  ShieldCheck,
  Terminal,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { createAgentToken, getAgentAccess, getStats, revokeAgentToken } from "@/server/functions";
import { formatNumber, relativeTime } from "@/lib/format";
import type { AgentTokenRecord } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";

export const Route = createFileRoute("/_app/settings")({
  loader: async () => {
    const [stats, agent] = await Promise.all([getStats(), getAgentAccess()]);
    return { stats, agent };
  },
  component: SettingsPage,
});

function SettingsPage() {
  const { stats, agent } = Route.useLoaderData();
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

      <div className="grid gap-5 lg:grid-cols-[1fr_1.15fr]">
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
              <Row label="Session" value="30 days · encrypted cookie" mono />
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

        <AgentAccessCard agent={agent} />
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

function AgentAccessCard({
  agent,
}: {
  agent: {
    configured: boolean;
    demo: boolean;
    tokens: AgentTokenRecord[];
    mcpUrl: string;
    error?: string;
  };
}) {
  const router = useRouter();
  const createTokenFn = useServerFn(createAgentToken);
  const revokeTokenFn = useServerFn(revokeAgentToken);

  const [name, setName] = useState("");
  const [expiresInDays, setExpiresInDays] = useState(30);
  const [allowCapture, setAllowCapture] = useState(false);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ token: string; record: AgentTokenRecord } | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);

  async function create() {
    if (!name.trim()) {
      toast.error("给 token 起一个名字");
      return;
    }

    setCreating(true);
    try {
      const result = await createTokenFn({
        data: {
          name: name.trim(),
          scopes: allowCapture ? ["vault:read", "capture:create"] : ["vault:read"],
          expiresInDays,
        },
      });
      setCreated(result);
      setName("");
      toast.success("Token 已创建，只显示这一次");
      await router.invalidate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "创建 token 失败");
    } finally {
      setCreating(false);
    }
  }

  async function revoke(token: AgentTokenRecord) {
    if (!window.confirm(`撤销 “${token.name}”？使用该 token 的 Agent 会立即失去访问。`)) {
      return;
    }

    setRevoking(token.id);
    try {
      await revokeTokenFn({ data: { tokenId: token.id } });
      toast.success("Token 已撤销");
      if (created?.record.id === token.id) setCreated(null);
      await router.invalidate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "撤销失败");
    } finally {
      setRevoking(null);
    }
  }

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label}已复制`);
    } catch {
      toast.error("复制失败，请手动选择文本");
    }
  }

  return (
    <Card className="rounded-md shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-[13px]">
          <KeyRound className="size-4 text-muted-foreground" />
          Agent access
          <Badge variant="outline" className="ml-auto h-5 font-mono text-[9px] uppercase">
            {agent.demo ? "demo" : "read-only"}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-[12px] leading-5 text-muted-foreground">
          Agent 通过 Looma token 读取；Cloudflare access token 永远不下发客户端。 MCP 只暴露 library
          / archive，默认不含 workspace 与已删除条目。
        </p>

        {!agent.configured ? (
          <div className="rounded-md border border-dashed p-3">
            <div className="text-[12px] font-medium">LOOMA_KV 未配置</div>
            <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
              创建 KV namespace，把 id 写进{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">
                wrangler.jsonc
              </code>{" "}
              后重新部署。
            </p>
            <pre className="mt-2 overflow-x-auto rounded bg-muted/50 p-2 font-mono text-[10px] text-foreground/80">
              wrangler kv namespace create looma-kv
            </pre>
          </div>
        ) : (
          <>
            <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Token 名称，例如 Cursor"
                maxLength={60}
                className="h-8 rounded-md text-[12px]"
              />
              <select
                value={expiresInDays}
                onChange={(event) => setExpiresInDays(Number(event.target.value))}
                className="h-8 rounded-md border border-input bg-background px-2 text-[11px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <option value={7}>7 天</option>
                <option value={30}>30 天</option>
              </select>
              <Button
                size="sm"
                className="h-8 text-[11px]"
                disabled={creating || !name.trim()}
                onClick={() => void create()}
              >
                {creating ? "Creating…" : "Create token"}
              </Button>
            </div>

            <label className="flex w-fit items-center gap-2 text-[11px] text-muted-foreground">
              <input
                type="checkbox"
                checked={allowCapture}
                onChange={(event) => setAllowCapture(event.target.checked)}
                className="size-3.5 accent-foreground"
              />
              允许采集（capture:create）；MCP 仍需 vault:read
            </label>

            {created ? (
              <div className="space-y-3 rounded-md border border-foreground/15 bg-muted/40 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[12px] font-medium">只显示一次</div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-[10px]"
                    onClick={() => void copy(created.token, "Token ")}
                  >
                    <Copy className="size-3" />
                    Copy token
                  </Button>
                </div>
                <code className="block break-all rounded bg-background px-2 py-1.5 font-mono text-[10px] leading-5">
                  {created.token}
                </code>
                <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                  <Terminal className="size-3" />
                  MCP endpoint
                  <span className="font-mono text-foreground/80">{agent.mcpUrl}</span>
                </div>
                <pre className="overflow-x-auto rounded bg-background p-2 font-mono text-[10px] leading-5 text-foreground/80">
                  {JSON.stringify(
                    {
                      mcpServers: {
                        looma: {
                          type: "http",
                          url: agent.mcpUrl,
                          headers: { Authorization: `Bearer ${created.token}` },
                        },
                      },
                    },
                    null,
                    2,
                  )}
                </pre>
                <div className="flex justify-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-[10px]"
                    onClick={() =>
                      void copy(
                        JSON.stringify(
                          {
                            mcpServers: {
                              looma: {
                                type: "http",
                                url: agent.mcpUrl,
                                headers: { Authorization: `Bearer ${created.token}` },
                              },
                            },
                          },
                          null,
                          2,
                        ),
                        "MCP 配置",
                      )
                    }
                  >
                    <Copy className="size-3" />
                    Copy config
                  </Button>
                </div>
              </div>
            ) : null}

            {agent.tokens.length === 0 ? (
              <div className="rounded-md border border-dashed p-3">
                <div className="flex items-center gap-2 text-[12px] font-medium">
                  <span className="size-1.5 rounded-full bg-muted-foreground/40" />
                  No agent tokens yet
                </div>
                <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                  创建后把 token 放进 MCP 客户端的 Authorization header。Token 只存 hash，
                  明文不会再次出现。
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border overflow-hidden rounded-md border">
                {agent.tokens.map((token) => (
                  <div key={token.id} className="flex items-start justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[12px] font-medium">{token.name}</span>
                        {token.scopes.map((scope) => (
                          <Badge
                            key={scope}
                            variant="outline"
                            className="h-4 px-1.5 font-mono text-[8px]"
                          >
                            {scope}
                          </Badge>
                        ))}
                      </div>
                      <div className="mt-1 font-mono text-[10px] text-muted-foreground">
                        {token.prefix}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-muted-foreground">
                        <span>expires {formatDate(token.expiresAt)}</span>
                        <span>
                          last used {token.lastUsedAt ? relativeTime(token.lastUsedAt) : "never"}
                        </span>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 shrink-0 text-[10px] text-muted-foreground hover:text-destructive"
                      disabled={revoking === token.id}
                      onClick={() => void revoke(token)}
                    >
                      <Trash2 className="size-3" />
                      {revoking === token.id ? "Revoking…" : "Revoke"}
                    </Button>
                  </div>
                ))}
              </div>
            )}

            <p className="text-[10px] leading-4 text-muted-foreground">
              {agent.demo
                ? "Demo 模式使用内存 token store；重启开发服务器后 token 失效。"
                : "Token 与当前浏览器会话绑定；退出登录不会自动撤销，请在这里手动撤销。"}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function formatDate(value: number) {
  return new Date(value).toISOString().slice(0, 10);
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
