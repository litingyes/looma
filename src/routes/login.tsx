import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { ArrowRight, Cloud, Database, KeyRound, ShieldCheck } from "lucide-react";
import { getAuthStatus, getViewer } from "@/server/functions";
import { signInWithCloudflare } from "@/lib/auth-client";
import { safeRedirectPath } from "@/lib/redirect";
import { Button } from "@/components/ui/button";
import { LocaleToggle } from "@/components/locale-toggle";
import { useI18n } from "@/lib/i18n/react";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => {
    const redirect = safeRedirectPath(search.redirect, "");
    return redirect ? { redirect } : {};
  },
  beforeLoad: async ({ search }) => {
    const viewer = await getViewer();
    if (viewer) throw redirect({ href: search.redirect || "/inbox" });
  },
  loader: () => getAuthStatus(),
  component: LoginPage,
});

function LoginPage() {
  const authStatus = Route.useLoaderData();
  const { redirect: redirectTo } = Route.useSearch();
  const { t, locale } = useI18n();
  const docsHref = locale === "zh-CN" ? "/zh/docs" : "/docs";

  return (
    <main className="grid min-h-screen bg-background lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden border-r border-border bg-sidebar p-10 lg:flex">
        <div className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:radial-gradient(oklch(0.7_0_0)_0.6px,transparent_0.6px)] [background-size:18px_18px]" />
        <div className="relative flex items-center gap-3">
          <div className="grid size-8 place-items-center rounded-[6px] bg-foreground text-[12px] font-semibold text-background">
            lo
          </div>
          <div>
            <div className="text-[16px] font-semibold tracking-tight">looma</div>
            <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              {t("brand.tagline")}
            </div>
          </div>
        </div>

        <div className="relative max-w-xl">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-background/60 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            <span className="size-1.5 rounded-full bg-foreground" />
            {t("login.eyebrow")}
          </div>
          <h1 className="text-[clamp(2.4rem,3.4vw,3.4rem)] font-semibold leading-[0.98] tracking-[-0.045em]">
            {t("login.hero1")}
            <br />
            {t("login.hero2")}
            <br />
            <span className="text-muted-foreground">{t("login.hero3")}</span>
          </h1>
          <p className="mt-6 max-w-sm text-[14px] leading-6 text-muted-foreground">
            {t("login.description")}
          </p>
        </div>

        <div className="relative grid grid-cols-3 gap-3 text-[11px] text-muted-foreground">
          <div className="flex items-center gap-2 border-t border-border pt-3">
            <ShieldCheck className="size-3.5 text-muted-foreground" />
            {t("login.featureOwned")}
          </div>
          <div className="flex items-center gap-2 border-t border-border pt-3">
            <Database className="size-3.5 text-muted-foreground" />
            {t("login.featurePortable")}
          </div>
          <div className="flex items-center gap-2 border-t border-border pt-3">
            <KeyRound className="size-3.5 text-muted-foreground" />
            {t("login.featureAgent")}
          </div>
        </div>
      </section>

      <section className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm">
          <div className="mb-4 flex justify-end">
            <LocaleToggle />
          </div>
          <div className="mb-10 flex items-center gap-3 lg:hidden">
            <div className="grid size-8 place-items-center rounded-[6px] bg-foreground text-[12px] font-semibold text-background">
              lo
            </div>
            <div className="text-[16px] font-semibold tracking-tight">looma</div>
          </div>

          <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            {t("login.signIn")}
          </div>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight">{t("login.title")}</h2>
          <p className="mt-2 text-[13px] leading-6 text-muted-foreground">
            {t("login.description2")}
          </p>

          <Button
            className="mt-7 h-10 w-full justify-between rounded-md px-4 text-[13px]"
            onClick={() => void signInWithCloudflare(redirectTo || "/setup/cloudflare")}
          >
            <span className="flex items-center gap-2">
              <Cloud className="size-4" />
              {t("login.continue")}
            </span>
            <ArrowRight className="size-4 opacity-60" />
          </Button>

          <div className="mt-4 flex items-center justify-center gap-2 text-[11px] text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            <span className="font-mono uppercase tracking-[0.12em]">{t("login.or")}</span>
            <span className="h-px flex-1 bg-border" />
          </div>

          {authStatus.demoMode ? (
            <a
              href={redirectTo || "/inbox"}
              className="mt-4 inline-flex h-10 w-full items-center justify-center rounded-md border border-border bg-background text-[13px] font-medium transition-colors hover:bg-muted"
            >
              {t("login.demo")}
            </a>
          ) : (
            <div className="mt-4 rounded-md border border-dashed p-3 text-[11px] leading-5 text-muted-foreground">
              {t("login.demoDisabledPrefix")}
              <code className="mx-1 rounded bg-muted px-1 py-0.5 font-mono text-[10px]">
                DEMO_MODE
              </code>
              {t("login.demoDisabledSuffix")}
            </div>
          )}

          <p className="mt-6 text-[11px] leading-5 text-muted-foreground">
            {authStatus.oauthConfigured ? t("login.oauthConfigured") : t("login.oauthMissing")}
          </p>

          {authStatus.oauthConfigured ? (
            <div className="mt-3 rounded-md border border-dashed p-3 text-[11px] leading-5 text-muted-foreground">
              {t("login.scopeHintPrefix")}{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">
                invalid_scope
              </code>
              {t("login.scopeHintRest")}
            </div>
          ) : null}

          <div className="mt-10 flex items-center justify-between border-t border-border pt-4 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            <span>{t("login.footerVersion")}</span>
            <span className="flex items-center gap-3">
              <Link to={docsHref} className="hover:text-foreground">
                {t("login.docs")}
              </Link>
              <a href="https://github.com/litingyes/looma" className="hover:text-foreground">
                {t("login.github")}
              </a>
            </span>
          </div>
        </div>
      </section>
    </main>
  );
}
