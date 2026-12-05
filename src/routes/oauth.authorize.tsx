import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Check, ExternalLink, ShieldCheck, X } from "lucide-react";
import { getOAuthAuthorizeRequest, approveOAuthRequest, getViewer } from "@/server/functions";
import type { OAuthAuthorizeError, OAuthAuthorizeView } from "@/server/oauth/types";
import { useI18n } from "@/lib/i18n/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LocaleToggle } from "@/components/locale-toggle";
import { Separator } from "@/components/ui/separator";

export const Route = createFileRoute("/oauth/authorize")({
  validateSearch: (search: Record<string, unknown>) => ({
    response_type: typeof search.response_type === "string" ? search.response_type : "",
    client_id: typeof search.client_id === "string" ? search.client_id : "",
    redirect_uri: typeof search.redirect_uri === "string" ? search.redirect_uri : "",
    state: typeof search.state === "string" ? search.state : "",
    code_challenge: typeof search.code_challenge === "string" ? search.code_challenge : "",
    code_challenge_method:
      typeof search.code_challenge_method === "string" ? search.code_challenge_method : "",
    scope: typeof search.scope === "string" ? search.scope : "",
    resource: typeof search.resource === "string" ? search.resource : "",
  }),
  beforeLoad: async ({ location }) => {
    const viewer = await getViewer();
    if (!viewer) {
      throw redirect({ to: "/login", search: { redirect: location.href } });
    }
  },
  loaderDeps: ({ search }) => ({ ...search }),
  loader: async ({ deps }) => {
    const result = await getOAuthAuthorizeRequest({ data: deps });
    if (result.kind === "redirect") {
      throw redirect({ href: result.redirectUrl });
    }
    return result;
  },
  head: () => ({
    meta: [
      { title: "Authorize · Looma" },
      { name: "robots", content: "noindex" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: OAuthAuthorizePage,
});

function OAuthAuthorizePage() {
  const result = Route.useLoaderData();
  const search = Route.useSearch();
  const { t } = useI18n();
  const approve = useServerFn(approveOAuthRequest);
  const [submitting, setSubmitting] = useState<"allow" | "deny" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(decision: "allow" | "deny") {
    setSubmitting(decision);
    setError(null);
    try {
      const response = await approve({
        data: {
          params: { ...search },
          decision,
        },
      });
      window.location.assign(response.redirectUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("oauth.error"));
      setSubmitting(null);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4 sm:p-6">
      <div className="w-full max-w-xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
            <ShieldCheck className="size-3.5" />
            {t("oauth.eyebrow")}
          </div>
          <LocaleToggle />
        </div>

        {result.kind === "error" ? (
          <OAuthErrorCard error={result.error} />
        ) : (
          <ConsentCard
            view={result.view}
            submitting={submitting}
            error={error}
            onDecide={(decision) => void decide(decision)}
          />
        )}
      </div>
    </main>
  );
}

function OAuthErrorCard({ error }: { error: OAuthAuthorizeError }) {
  const { t } = useI18n();
  return (
    <Card className="rounded-md shadow-none">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-[15px]">
          <AlertTriangle className="size-4 text-destructive" />
          {t("oauth.invalidTitle")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-[12px] leading-6 text-muted-foreground">{t("oauth.invalidBody")}</p>
        <div className="rounded-md border border-destructive/20 bg-destructive/[0.03] p-3 font-mono text-[11px] leading-5 text-muted-foreground">
          <div className="text-foreground">{error.error}</div>
          <div>{error.description}</div>
        </div>
        <p className="text-[11px] leading-5 text-muted-foreground">{t("oauth.close")}</p>
      </CardContent>
    </Card>
  );
}

function ConsentCard({
  view,
  submitting,
  error,
  onDecide,
}: {
  view: OAuthAuthorizeView;
  submitting: "allow" | "deny" | null;
  error: string | null;
  onDecide: (decision: "allow" | "deny") => void;
}) {
  const { t } = useI18n();
  const disabled = !view.workspaceReady || submitting !== null;

  return (
    <Card className="rounded-md shadow-none">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <div className="grid size-8 place-items-center rounded-[6px] bg-foreground text-[12px] font-semibold text-background">
                lo
              </div>
              <div>
                <div className="text-[15px] font-semibold tracking-tight">Looma</div>
                <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                  {t("oauth.consent")}
                </div>
              </div>
            </div>
            <CardTitle className="mt-4 text-[20px] tracking-tight">
              {t("oauth.title", { client: view.clientName })}
            </CardTitle>
            <p className="mt-2 text-[12px] leading-6 text-muted-foreground">
              {t("oauth.subtitle")}
            </p>
          </div>
          <Badge variant="outline" className="h-5 shrink-0 font-mono text-[9px] uppercase">
            {view.demo ? t("common.demo") : t("oauth.oauth21")}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="space-y-2 text-[11px]">
          <div className="flex items-start justify-between gap-3">
            <span className="text-muted-foreground">{t("oauth.client")}</span>
            <span className="max-w-[65%] break-words text-right font-mono text-[11px]">
              {view.clientName}
            </span>
          </div>
          <div className="flex items-start justify-between gap-3">
            <span className="text-muted-foreground">{t("oauth.redirect")}</span>
            <span className="max-w-[65%] break-all text-right font-mono text-[11px]">
              {view.redirectHost}
            </span>
          </div>
          {view.accountName || view.accountId ? (
            <div className="flex items-start justify-between gap-3">
              <span className="text-muted-foreground">{t("oauth.account")}</span>
              <span className="max-w-[65%] break-words text-right font-mono text-[11px]">
                {view.accountName ?? view.accountId}
              </span>
            </div>
          ) : null}
          {view.vaultId ? (
            <div className="flex items-start justify-between gap-3">
              <span className="text-muted-foreground">{t("oauth.vault")}</span>
              <span className="max-w-[65%] break-all text-right font-mono text-[11px]">
                {view.vaultId}
              </span>
            </div>
          ) : null}
        </div>

        <Separator />

        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            {t("oauth.scopes")}
          </div>
          <div className="mt-2 divide-y divide-border rounded-md border">
            {view.scopes.map((scope) => (
              <div key={scope} className="flex items-start gap-2 p-3">
                <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
                <div className="min-w-0">
                  <div className="font-mono text-[10px] text-foreground">{scope}</div>
                  <p className="mt-0.5 text-[11px] leading-5 text-muted-foreground">
                    {scope === "offline_access"
                      ? t("oauth.scope.offlineAccess")
                      : scope === "vault:propose"
                        ? t("oauth.scope.vaultPropose")
                        : scope === "vault:write"
                          ? t("oauth.scope.vaultWrite")
                          : t("oauth.scope.vaultRead")}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {view.scopes.includes("vault:write") ? (
          <div className="flex items-start gap-2 rounded-md border border-destructive/25 bg-destructive/[0.04] p-3 text-[11px] leading-5 text-muted-foreground">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
            <span>{t("oauth.writeWarning")}</span>
          </div>
        ) : null}

        <div className="flex items-start gap-2 rounded-md border border-amber-500/20 bg-amber-500/[0.04] p-3 text-[11px] leading-5 text-muted-foreground">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
          <span>{t("oauth.warning")}</span>
        </div>

        {!view.workspaceReady ? (
          <div className="rounded-md border border-dashed p-3 text-[11px] leading-5 text-muted-foreground">
            {t("oauth.workspaceNotReady")}{" "}
            <a href="/setup/cloudflare" className="text-foreground underline underline-offset-4">
              {t("oauth.openSetup")}
              <ExternalLink className="ml-0.5 inline size-3" />
            </a>
          </div>
        ) : null}

        {error ? (
          <div className="rounded-md border border-destructive/20 bg-destructive/[0.03] p-3 text-[11px] leading-5 text-destructive">
            {error}
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-3">
          <p className="max-w-[60%] text-[10px] leading-4 text-muted-foreground">
            {t("oauth.footer")}
          </p>
          <div className="flex shrink-0 gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-[11px]"
              disabled={submitting !== null}
              onClick={() => onDecide("deny")}
            >
              <X className="size-3" />
              {t("oauth.deny")}
            </Button>
            <Button
              size="sm"
              className="h-8 text-[11px]"
              disabled={disabled}
              onClick={() => onDecide("allow")}
            >
              <Check className="size-3" />
              {submitting === "allow" ? t("oauth.submitting") : t("oauth.allow")}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
