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
import {
  createAgentToken,
  getAgentAccess,
  getOAuthGrants,
  getStats,
  revokeAgentToken,
  revokeOAuthGrant,
} from "@/server/functions";
import { useI18n } from "@/lib/i18n/react";
import { downloadFile } from "@/lib/download";
import type { AgentScope, AgentTokenRecord, OAuthGrantSummary } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";

export const Route = createFileRoute("/_app/settings")({
  loader: async () => {
    const [stats, agent, oauthGrants] = await Promise.all([
      getStats(),
      getAgentAccess(),
      getOAuthGrants(),
    ]);
    return { stats, agent, oauthGrants };
  },
  component: SettingsPage,
});

function SettingsPage() {
  const { stats, agent, oauthGrants } = Route.useLoaderData();
  const { viewer } = useRouteContext({ from: "/_app" });
  const { t, relativeTime, formatNumber } = useI18n();
  const [exporting, setExporting] = useState(false);

  async function exportVault() {
    setExporting(true);
    try {
      await downloadFile("/api/v1/export", "looma-export.zip");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("settings.exportFailed"));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-8">
      <header>
        <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
          <ShieldCheck className="size-3.5" />
          {t("settings.eyebrow")}
        </div>
        <h1 className="mt-2 text-3xl font-semibold tracking-[-0.035em]">{t("settings.title")}</h1>
        <p className="mt-2 max-w-2xl text-[13px] leading-6 text-muted-foreground">
          {t("settings.description")}
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[1fr_1.15fr]">
        <Card className="rounded-md shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-[13px]">
              <Cloud className="size-4 text-muted-foreground" />
              {t("settings.cloudflare")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between rounded-md border bg-muted/30 p-3">
              <div>
                <div className="text-[12px] font-medium">
                  {viewer.demo ? t("settings.demoWorkspace") : t("settings.connectedOauth")}
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                  {viewer.email || t("settings.noEmail")}
                </div>
              </div>
              <Badge variant="outline" className="h-5 font-mono text-[9px] uppercase">
                {viewer.demo ? t("common.demo") : t("common.active")}
              </Badge>
            </div>

            <div className="space-y-2 text-[11px] text-muted-foreground">
              <Row label={t("settings.oauthClient")} value="aaa42658…e4391c" mono />
              <Row label={t("settings.callback")} value="/api/auth/callback/cloudflare" mono />
              <Row
                label={t("settings.dataPlane")}
                value={viewer.demo ? t("settings.memoryDemo") : "D1 / R2 REST"}
                mono
              />
              <Row label={t("settings.session")} value={t("settings.sessionValue")} mono />
            </div>

            <div className="flex gap-2">
              <Button
                size="sm"
                className="h-8 text-[11px]"
                onClick={() => toast.message(t("settings.reconnectToast"))}
              >
                {t("settings.reconnect")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-[11px]"
                onClick={() => toast.message(t("settings.disconnectToast"))}
              >
                {t("settings.disconnect")}
              </Button>
            </div>
          </CardContent>
        </Card>

        <AgentAccessCard agent={agent} />
      </div>

      <OAuthAccessCard grants={oauthGrants} configured={agent.configured} mcpUrl={agent.mcpUrl} />

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card className="rounded-md shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-[13px]">
              <Database className="size-4 text-muted-foreground" />
              {t("settings.vault")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Metric label={t("common.items")} value={formatNumber(stats.total)} />
              <Metric label={t("common.notes")} value={formatNumber(stats.notes)} />
              <Metric
                label={t("common.documents")}
                value={formatNumber(stats.documents + stats.datasets)}
              />
              <Metric label={t("common.failed")} value={formatNumber(stats.failed)} />
            </div>
            <Separator className="my-4" />
            <div className="space-y-2">
              <Row label={t("settings.vault")} value={t("nav.vaultName")} />
              <Row label={t("settings.lastUpdate")} value={relativeTime(stats.lastUpdatedAt)} />
              <Row label={t("settings.schema")} value={t("settings.schemaValue")} mono />
              <Row label={t("settings.authTables")} value={t("settings.noneStateless")} mono />
            </div>
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card className="rounded-md shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-[13px]">
                <Download className="size-4 text-muted-foreground" />
                {t("settings.export")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-[11px] leading-5 text-muted-foreground">
                {t("settings.exportDescription")}
              </p>
              <Button
                variant="outline"
                size="sm"
                className="h-8 w-full text-[11px]"
                disabled={exporting}
                onClick={() => void exportVault()}
              >
                {exporting ? t("settings.exporting") : t("settings.requestExport")}
              </Button>
            </CardContent>
          </Card>

          <Card className="rounded-md shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-[13px]">
                <Search className="size-4 text-muted-foreground" />
                {t("settings.searchIndex")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <CheckCircle2 className="size-3.5 text-emerald-600" />
                {t("settings.indexStatus")}
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-8 w-full text-[11px]"
                onClick={() => toast.message(t("settings.rebuildToast"))}
              >
                {t("settings.rebuild")}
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
  const { t, relativeTime } = useI18n();
  const router = useRouter();
  const createTokenFn = useServerFn(createAgentToken);
  const revokeTokenFn = useServerFn(revokeAgentToken);

  const [name, setName] = useState("");
  const [expiresInDays, setExpiresInDays] = useState(30);
  const [allowCapture, setAllowCapture] = useState(false);
  const [allowExport, setAllowExport] = useState(false);
  const [writePolicy, setWritePolicy] = useState<"none" | "review" | "direct">("none");
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ token: string; record: AgentTokenRecord } | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);

  async function create() {
    if (!name.trim()) {
      toast.error(t("settings.tokenNameRequired"));
      return;
    }

    setCreating(true);
    try {
      const scopes: AgentScope[] = ["vault:read"];
      if (allowCapture) scopes.push("capture:create");
      if (writePolicy === "review") scopes.push("vault:propose");
      if (writePolicy === "direct") scopes.push("vault:write");
      if (allowExport) scopes.push("export:create");

      const result = await createTokenFn({
        data: {
          name: name.trim(),
          scopes,
          expiresInDays,
        },
      });
      setCreated(result);
      setName("");
      toast.success(t("settings.tokenCreated"));
      await router.invalidate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("settings.tokenCreateFailed"));
    } finally {
      setCreating(false);
    }
  }

  async function revoke(token: AgentTokenRecord) {
    if (!window.confirm(t("settings.revokeConfirm", { name: token.name }))) {
      return;
    }

    setRevoking(token.id);
    try {
      await revokeTokenFn({ data: { tokenId: token.id } });
      toast.success(t("settings.revoked"));
      if (created?.record.id === token.id) setCreated(null);
      await router.invalidate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("settings.revokeFailed"));
    } finally {
      setRevoking(null);
    }
  }

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t("settings.tokenCopied", { label }));
    } catch {
      toast.error(t("settings.copyFailed"));
    }
  }

  return (
    <Card className="rounded-md shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-[13px]">
          <KeyRound className="size-4 text-muted-foreground" />
          {t("settings.agentAccess")}
          <Badge variant="outline" className="ml-auto h-5 font-mono text-[9px] uppercase">
            {agent.demo
              ? t("common.demo")
              : agent.tokens.some((token) => token.scopes.includes("vault:write"))
                ? t("settings.badgeDirect")
                : agent.tokens.some((token) => token.scopes.includes("vault:propose"))
                  ? t("settings.badgeReview")
                  : t("settings.badgeReadOnly")}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-[12px] leading-5 text-muted-foreground">
          {t("settings.agentDescription")}
        </p>

        {!agent.configured ? (
          <div className="rounded-md border border-dashed p-3">
            <div className="text-[12px] font-medium">{t("settings.kvMissingTitle")}</div>
            <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
              {t("settings.kvMissingDescription")}{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">
                wrangler.jsonc
              </code>{" "}
              {t("settings.kvMissingSuffix")}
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
                placeholder={t("settings.tokenNamePlaceholder")}
                maxLength={60}
                className="h-8 rounded-md text-[12px]"
              />
              <select
                value={expiresInDays}
                onChange={(event) => setExpiresInDays(Number(event.target.value))}
                className="h-8 rounded-md border border-input bg-background px-2 text-[11px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <option value={7}>{t("settings.sevenDays")}</option>
                <option value={30}>{t("settings.thirtyDays")}</option>
              </select>
              <Button
                size="sm"
                className="h-8 text-[11px]"
                disabled={creating || !name.trim()}
                onClick={() => void create()}
              >
                {creating ? t("common.creating") : t("settings.createToken")}
              </Button>
            </div>

            <div className="grid gap-2">
              <label className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                <span className="w-24 shrink-0 font-medium text-foreground/80">
                  {t("settings.writeAccess")}
                </span>
                <select
                  value={writePolicy}
                  onChange={(event) =>
                    setWritePolicy(event.target.value as "none" | "review" | "direct")
                  }
                  className="h-8 rounded-md border border-input bg-background px-2 text-[11px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <option value="none">{t("settings.writeNone")}</option>
                  <option value="review">{t("settings.writeReview")}</option>
                  <option value="direct">{t("settings.writeDirect")}</option>
                </select>
              </label>
              <p className="text-[10px] leading-4 text-muted-foreground">
                {writePolicy === "review"
                  ? t("settings.writeReviewHint")
                  : writePolicy === "direct"
                    ? t("settings.writeDirectWarning")
                    : t("settings.agentDescription")}
              </p>
            </div>

            <div className="flex flex-wrap gap-x-5 gap-y-2">
              <label className="flex w-fit items-center gap-2 text-[11px] text-muted-foreground">
                <input
                  type="checkbox"
                  checked={allowCapture || writePolicy === "direct"}
                  disabled={writePolicy === "direct"}
                  onChange={(event) => setAllowCapture(event.target.checked)}
                  className="size-3.5 accent-foreground"
                />
                {writePolicy === "direct"
                  ? t("settings.writeIncludedCapture")
                  : t("settings.allowCapture")}
              </label>
              <label className="flex w-fit items-center gap-2 text-[11px] text-muted-foreground">
                <input
                  type="checkbox"
                  checked={allowExport}
                  onChange={(event) => setAllowExport(event.target.checked)}
                  className="size-3.5 accent-foreground"
                />
                {t("settings.allowExport")}
              </label>
            </div>

            {created ? (
              <div className="space-y-3 rounded-md border border-foreground/15 bg-muted/40 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[12px] font-medium">{t("settings.shownOnce")}</div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-[10px]"
                    onClick={() => void copy(created.token, t("settings.agentToken"))}
                  >
                    <Copy className="size-3" />
                    {t("settings.copyToken")}
                  </Button>
                </div>
                <code className="block break-all rounded bg-background px-2 py-1.5 font-mono text-[10px] leading-5">
                  {created.token}
                </code>
                <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                  <Terminal className="size-3" />
                  {t("settings.mcpEndpoint")}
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
                        t("settings.copyConfig"),
                      )
                    }
                  >
                    <Copy className="size-3" />
                    {t("settings.copyConfig")}
                  </Button>
                </div>
              </div>
            ) : null}

            {agent.tokens.length === 0 ? (
              <div className="rounded-md border border-dashed p-3">
                <div className="flex items-center gap-2 text-[12px] font-medium">
                  <span className="size-1.5 rounded-full bg-muted-foreground/40" />
                  {t("settings.noTokensTitle")}
                </div>
                <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                  {t("settings.noTokensDescription")}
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
                        <span>{t("settings.expires", { date: formatDate(token.expiresAt) })}</span>
                        <span>
                          {token.lastUsedAt
                            ? t("settings.lastUsed", { time: relativeTime(token.lastUsedAt) })
                            : t("settings.never")}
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
                      {revoking === token.id ? t("common.revoking") : t("common.revoke")}
                    </Button>
                  </div>
                ))}
              </div>
            )}

            <p className="text-[10px] leading-4 text-muted-foreground">
              {agent.demo ? t("settings.demoTokenNote") : t("settings.liveTokenNote")}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function OAuthAccessCard({
  grants,
  configured,
  mcpUrl,
}: {
  grants: OAuthGrantSummary[];
  configured: boolean;
  mcpUrl: string;
}) {
  const { t, relativeTime } = useI18n();
  const router = useRouter();
  const revokeFn = useServerFn(revokeOAuthGrant);
  const [revoking, setRevoking] = useState<string | null>(null);

  async function revoke(grant: OAuthGrantSummary) {
    const name = grant.clientName ?? grant.clientId;
    if (!window.confirm(t("settings.oauthRevokeConfirm", { name }))) return;

    setRevoking(grant.id);
    try {
      await revokeFn({ data: { grantId: grant.id } });
      toast.success(t("settings.oauthRevoked"));
      await router.invalidate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("settings.oauthRevokeFailed"));
    } finally {
      setRevoking(null);
    }
  }

  return (
    <Card className="rounded-md shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-[13px]">
          <ShieldCheck className="size-4 text-muted-foreground" />
          {t("settings.oauthAccess")}
          <Badge variant="outline" className="ml-auto h-5 font-mono text-[9px] uppercase">
            {t("oauth.oauth21")}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-[12px] leading-5 text-muted-foreground">
          {t("settings.oauthDescription")}
        </p>

        <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/25 p-3">
          <span className="font-mono text-[10px] text-muted-foreground">
            {t("settings.mcpEndpoint")}
          </span>
          <code className="min-w-0 break-all font-mono text-[10px] text-foreground/80">
            {mcpUrl}
          </code>
        </div>

        {!configured ? (
          <div className="rounded-md border border-dashed p-3 text-[11px] leading-5 text-muted-foreground">
            {t("settings.oauthKvMissing")}
          </div>
        ) : grants.length === 0 ? (
          <div className="rounded-md border border-dashed p-3">
            <div className="flex items-center gap-2 text-[12px] font-medium">
              <span className="size-1.5 rounded-full bg-muted-foreground/40" />
              {t("settings.oauthEmptyTitle")}
            </div>
            <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
              {t("settings.oauthEmptyDescription")}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-md border">
            {grants.map((grant) => (
              <div key={grant.id} className="flex items-start justify-between gap-3 p-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[12px] font-medium">
                      {grant.clientName ?? grant.clientId}
                    </span>
                    {grant.scopes.map((scope) => (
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
                    {grant.clientId}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-muted-foreground">
                    <span>{t("settings.oauthCreated", { date: formatDate(grant.createdAt) })}</span>
                    <span>
                      {grant.lastUsedAt
                        ? t("settings.lastUsed", { time: relativeTime(grant.lastUsedAt) })
                        : t("settings.never")}
                    </span>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 shrink-0 text-[10px] text-muted-foreground hover:text-destructive"
                  disabled={revoking === grant.id}
                  onClick={() => void revoke(grant)}
                >
                  <Trash2 className="size-3" />
                  {revoking === grant.id ? t("common.revoking") : t("common.revoke")}
                </Button>
              </div>
            ))}
          </div>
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
