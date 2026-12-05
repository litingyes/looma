import { createFileRoute, Link, redirect, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cloud,
  Database,
  FolderOpen,
  HardDrive,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Table2,
  XCircle,
} from "lucide-react";
import type { SetupAction, SetupStep, WorkspaceReadiness, WorkspaceSetup } from "@/lib/types";
import type { MessageKey } from "@/lib/i18n/messages/en";
import { getViewer } from "@/server/functions";
import {
  finalizeWorkspace,
  getWorkspaceSetup,
  provisionWorkspaceStep,
  selectCloudflareAccount,
} from "@/server/cloudflare-functions";
import { useI18n } from "@/lib/i18n/react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { LocaleToggle } from "@/components/locale-toggle";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";

export const Route = createFileRoute("/setup/cloudflare")({
  beforeLoad: async () => {
    const viewer = await getViewer();
    if (!viewer) throw redirect({ to: "/login" });
    return { viewer };
  },
  loader: () => getWorkspaceSetup(),
  pendingComponent: SetupPending,
  errorComponent: SetupError,
  component: SetupWorkspace,
});

const STEP_LABEL_KEY: Record<SetupStep["id"], MessageKey> = {
  connection: "setup.step.connection",
  account: "setup.step.account",
  database: "setup.step.database",
  schema: "setup.step.schema",
  bucket: "setup.step.bucket",
  vault: "setup.step.vault",
  agentStore: "setup.step.agentStore",
};

const ACTION_LABEL_KEY: Record<SetupAction, MessageKey> = {
  "create-database": "setup.action.create-database",
  "apply-schema": "setup.action.apply-schema",
  "create-bucket": "setup.action.create-bucket",
  "initialize-vault": "setup.action.initialize-vault",
};

const STATUS_LABEL_KEY: Record<SetupStep["status"], MessageKey> = {
  ready: "setup.status.ready",
  action_required: "setup.status.actionRequired",
  blocked: "setup.status.blocked",
  pending: "setup.status.pending",
};

const PLANNED_ACTION_ORDER: SetupAction[] = [
  "create-database",
  "apply-schema",
  "create-bucket",
  "initialize-vault",
];

const STEP_ICON: Record<SetupStep["id"], typeof Database> = {
  connection: Cloud,
  account: ShieldCheck,
  database: Database,
  schema: Table2,
  bucket: HardDrive,
  vault: FolderOpen,
  agentStore: KeyRound,
};

function plannedActions(readiness: WorkspaceReadiness): SetupAction[] {
  const actions = new Set<SetupAction>();
  for (const step of readiness.steps) {
    if (step.action && step.status !== "ready" && step.status !== "pending") {
      actions.add(step.action);
    }
  }
  if (actions.has("create-database")) {
    actions.add("apply-schema");
    actions.add("initialize-vault");
  }
  if (actions.has("apply-schema")) actions.add("initialize-vault");
  return PLANNED_ACTION_ORDER.filter((action) => actions.has(action));
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function SetupWorkspace() {
  const initial = Route.useLoaderData();
  const { t, locale } = useI18n();
  const router = useRouter();
  const navigate = useNavigate();

  const [setup, setSetup] = useState<WorkspaceSetup>(initial);
  const [authorized, setAuthorized] = useState(false);
  const [runningAction, setRunningAction] = useState<SetupAction | null>(null);
  const [selecting, setSelecting] = useState<string | null>(null);
  const [finalizing, setFinalizing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const latestReadiness = useRef<WorkspaceReadiness | null>(initial.readiness);
  const finalizeRequested = useRef(false);

  useEffect(() => {
    setSetup(initial);
    latestReadiness.current = initial.readiness;
  }, [initial]);

  const readiness = setup.readiness;
  const actions = readiness ? plannedActions(readiness) : [];
  const running = runningAction !== null;
  const docsHref =
    locale === "zh-CN" ? "/zh/docs/cloudflare-resources" : "/docs/cloudflare-resources";

  const summary = !readiness
    ? "checking"
    : readiness.ready
      ? "ready"
      : readiness.steps.some((step) => step.blocking && step.status === "blocked")
        ? "blocked"
        : "action";

  useEffect(() => {
    if (!readiness?.ready || setup.demo) return;
    if (setup.selectionReady) {
      void navigate({ to: "/inbox", replace: true });
      return;
    }
    if (finalizeRequested.current) return;

    finalizeRequested.current = true;
    setFinalizing(true);
    finalizeWorkspace()
      .then((next) => {
        if (!next.ready) finalizeRequested.current = false;
        setSetup((prev) => ({
          ...prev,
          readiness: next,
          selectionReady: next.ready,
        }));
      })
      .catch((cause: unknown) => {
        finalizeRequested.current = false;
        setError(errorText(cause));
      })
      .finally(() => setFinalizing(false));
  }, [readiness?.ready, setup.demo, setup.selectionReady, navigate]);

  async function chooseAccount(accountId: string) {
    setSelecting(accountId);
    setError(null);
    try {
      await selectCloudflareAccount({ data: { accountId } });
      await router.invalidate();
    } catch (cause) {
      setError(errorText(cause));
      toast.error(t("setup.connectionFailed"));
    } finally {
      setSelecting(null);
    }
  }

  async function authorizeAndProvision() {
    if (!authorized || running) return;
    setError(null);

    let previousAction: SetupAction | null = null;
    try {
      for (let index = 0; index < 8; index += 1) {
        const current = latestReadiness.current;
        const next = current?.steps.find(
          (step) => step.action && (step.status === "action_required" || step.status === "blocked"),
        );
        if (!next?.action || next.action === previousAction) break;

        previousAction = next.action;
        setRunningAction(next.action);
        const nextReadiness = await provisionWorkspaceStep({
          data: { step: next.action, consent: true },
        });
        latestReadiness.current = nextReadiness;
        setSetup((prev) => ({
          ...prev,
          readiness: nextReadiness,
          selectionReady: nextReadiness.ready || prev.selectionReady,
        }));

        const addressed = nextReadiness.steps.find((step) => step.action === next.action);
        if (!nextReadiness.ready && (!addressed || addressed.status === "blocked")) break;
      }
    } catch (cause) {
      setError(errorText(cause));
      toast.error(t("setup.authorization.failed"));
    } finally {
      setRunningAction(null);
    }
  }

  async function recheck() {
    setError(null);
    try {
      await router.invalidate();
    } catch (cause) {
      setError(errorText(cause));
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col px-6 py-10">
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

      {setup.demo ? (
        <Card className="mt-8 rounded-md shadow-none">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-[13px]">
              <Cloud className="size-4 text-muted-foreground" />
              {t("setup.demo.title")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-[12px] leading-6 text-muted-foreground">
              {t("setup.demo.description")}
            </p>
            <Link
              to="/inbox"
              className="inline-flex h-8 items-center gap-2 rounded-lg bg-primary px-3 text-[12px] font-medium text-primary-foreground"
            >
              {t("setup.demo.enter")}
              <ArrowRight className="size-3.5" />
            </Link>
          </CardContent>
        </Card>
      ) : null}

      {!setup.demo ? (
        <div className="mt-8 space-y-4">
          <Card className="rounded-md shadow-none">
            <CardHeader className="pb-3">
              <CardTitle className="flex flex-wrap items-center gap-2 text-[13px]">
                <span className="flex items-center gap-2">
                  <ShieldCheck className="size-4 text-muted-foreground" />
                  {t("setup.summary.title")}
                </span>
                <Badge
                  variant="outline"
                  className={cn(
                    "ml-auto h-5 font-mono text-[9px] uppercase tracking-[0.08em]",
                    summary === "ready" && "border-emerald-600/30 text-emerald-700",
                    summary === "blocked" && "border-destructive/30 text-destructive",
                    summary === "action" &&
                      "border-amber-500/40 text-amber-700 dark:text-amber-300",
                  )}
                >
                  {t(
                    summary === "ready"
                      ? "setup.overall.ready"
                      : summary === "blocked"
                        ? "setup.overall.blocked"
                        : summary === "action"
                          ? "setup.overall.action"
                          : "setup.overall.checking",
                  )}
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[12px]">
                  <span className="text-muted-foreground">{t("setup.summary.account")}: </span>
                  <span className="font-medium">
                    {setup.account?.name || t("setup.summary.noAccount")}
                  </span>
                  {setup.account ? (
                    <span className="ml-2 font-mono text-[10px] text-muted-foreground">
                      {setup.account.id.slice(0, 8)}…
                    </span>
                  ) : null}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1.5 text-[11px]"
                  disabled={running || selecting !== null || finalizing}
                  onClick={() => void recheck()}
                >
                  <RefreshCw className="size-3.5" />
                  {t("setup.summary.recheck")}
                </Button>
              </div>

              <Progress
                value={
                  readiness && readiness.progress.total > 0
                    ? Math.round((readiness.progress.ready / readiness.progress.total) * 100)
                    : 0
                }
                aria-label={t("setup.summary.progress", {
                  ready: readiness?.progress.ready ?? 0,
                  total: readiness?.progress.total ?? 0,
                })}
              />
              <div className="flex items-center justify-between font-mono text-[10px] text-muted-foreground">
                <span>
                  {t("setup.summary.progress", {
                    ready: readiness?.progress.ready ?? 0,
                    total: readiness?.progress.total ?? 0,
                  })}
                </span>
                <span>{t("setup.summary.note")}</span>
              </div>
            </CardContent>
          </Card>

          {setup.error ? (
            <div className="rounded-md border border-destructive/25 bg-destructive/[0.03] p-3 text-[11px] leading-5 text-destructive">
              {setup.error}
            </div>
          ) : null}

          {error ? (
            <div className="rounded-md border border-destructive/25 bg-destructive/[0.03] p-3 text-[11px] leading-5 text-destructive">
              {error}
            </div>
          ) : null}

          {setup.accounts.length === 0 && !setup.account && !setup.error ? (
            <p className="rounded-md border border-dashed p-3 text-[11px] leading-5 text-muted-foreground">
              {t("setup.noAccounts")}
            </p>
          ) : null}

          {setup.accounts.length > 0 ? (
            <Card className="rounded-md shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-[13px]">
                  <Cloud className="size-4 text-muted-foreground" />
                  {t("setup.accounts")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {setup.accounts.map((account) => {
                  const active = setup.account?.id === account.id;
                  return (
                    <button
                      key={account.id}
                      type="button"
                      disabled={running || selecting !== null || finalizing}
                      onClick={() => void chooseAccount(account.id)}
                      className={cn(
                        "flex w-full items-center justify-between rounded-md border bg-card px-3 py-2 text-left transition-colors hover:border-foreground/20 hover:bg-muted/25 disabled:cursor-not-allowed disabled:opacity-50",
                        active && "border-foreground/30 bg-muted/20",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="text-[12px] font-medium">{account.name}</span>
                        <span className="truncate font-mono text-[10px] text-muted-foreground">
                          {account.id.slice(0, 8)}…
                        </span>
                        {active ? (
                          <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-emerald-700">
                            {t("setup.account.current")}
                          </span>
                        ) : null}
                      </span>
                      {selecting === account.id ? (
                        <Spinner className="size-3.5 text-muted-foreground" />
                      ) : active ? (
                        <CheckCircle2 className="size-4 text-emerald-600" />
                      ) : (
                        <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-muted-foreground">
                          {t("setup.account.choose")}
                        </span>
                      )}
                    </button>
                  );
                })}
              </CardContent>
            </Card>
          ) : null}

          <Card className="rounded-md shadow-none">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-[13px]">
                <Table2 className="size-4 text-muted-foreground" />
                {t("setup.steps.title")}
              </CardTitle>
            </CardHeader>
            <CardContent className="divide-y divide-border px-0 py-0">
              {readiness ? (
                readiness.steps.map((step) => (
                  <StepRow
                    key={step.id}
                    step={step}
                    running={runningAction}
                    t={t}
                    canRetry={authorized && !running && !finalizing}
                    onRetry={
                      step.status === "blocked" && step.action
                        ? () => void authorizeAndProvision()
                        : undefined
                    }
                  />
                ))
              ) : (
                <StepSkeleton t={t} />
              )}
            </CardContent>
          </Card>

          {actions.length > 0 && readiness ? (
            <div className="rounded-md border border-amber-500/30 bg-amber-500/[0.04] p-4">
              <div className="flex items-center gap-2 text-[12px] font-medium text-amber-900 dark:text-amber-200">
                <ShieldAlert className="size-4" />
                {t("setup.authorization.title")}
              </div>
              <p className="mt-2 text-[11px] leading-5 text-muted-foreground">
                {t("setup.authorization.body", {
                  account: setup.account?.name || t("setup.summary.noAccount"),
                  id: setup.account?.id.slice(0, 8) ?? "",
                })}
              </p>
              <ul className="mt-2 space-y-1">
                {actions.map((action) => (
                  <li
                    key={action}
                    className="flex items-start gap-2 text-[11px] leading-5 text-muted-foreground"
                  >
                    <span className="mt-[7px] size-1 shrink-0 rounded-full bg-amber-600/70" />
                    {t(ACTION_LABEL_KEY[action])}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[10px] leading-5 text-muted-foreground">
                {t("setup.authorization.note")}
              </p>

              <label className="mt-3 flex items-start gap-2.5">
                <Checkbox
                  className="mt-0.5"
                  checked={authorized}
                  disabled={running || finalizing}
                  onCheckedChange={(checked) => setAuthorized(checked)}
                />
                <span className="text-[11px] leading-5">{t("setup.authorization.checkbox")}</span>
              </label>

              <Button
                className="mt-3 h-8 gap-2 text-[12px]"
                disabled={!authorized || running || finalizing}
                onClick={() => void authorizeAndProvision()}
              >
                {running ? (
                  <>
                    <Spinner className="size-3.5" />
                    {t("setup.authorization.running")}
                  </>
                ) : (
                  <>
                    {t("setup.authorization.button")}
                    <ArrowRight className="size-3.5" />
                  </>
                )}
              </Button>
              <p className="mt-2 text-[10px] leading-5 text-muted-foreground">
                {t("setup.authorization.docs")}{" "}
                <a href={docsHref} className="underline underline-offset-2 hover:text-foreground">
                  {t("setup.docs")}
                </a>
              </p>
            </div>
          ) : null}

          {readiness?.ready ? (
            <div className="rounded-md border border-emerald-600/25 bg-emerald-500/[0.04] p-4">
              <div className="flex items-center gap-2 text-[12px] font-medium text-emerald-800 dark:text-emerald-300">
                {finalizing ? <Spinner className="size-4" /> : <CheckCircle2 className="size-4" />}
                {finalizing ? t("setup.ready.finalizing") : t("setup.ready.title")}
              </div>
              <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                {t("setup.ready.description")}
              </p>
              {finalizing ? null : (
                <Link
                  to="/inbox"
                  className="mt-3 inline-flex h-8 items-center gap-2 rounded-lg bg-primary px-3 text-[12px] font-medium text-primary-foreground"
                >
                  {t("setup.ready.enter")}
                  <ArrowRight className="size-3.5" />
                </Link>
              )}
            </div>
          ) : null}

          {readiness && summary === "blocked" ? (
            <p className="rounded-md border border-dashed p-3 text-[11px] leading-5 text-muted-foreground">
              {t("setup.blocked.hint")}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="mt-8 flex items-center justify-between border-t border-border pt-4">
        <Link
          to="/login"
          className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground hover:text-foreground"
        >
          {t("setup.back")}
        </Link>
        <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
          {t("setup.footerHint")}
        </span>
      </div>
    </main>
  );
}

function StepRow({
  step,
  running,
  t,
  canRetry,
  onRetry,
}: {
  step: SetupStep;
  running: SetupAction | null;
  t: ReturnType<typeof useI18n>["t"];
  canRetry: boolean;
  onRetry?: () => void;
}) {
  const Icon = STEP_ICON[step.id];
  const isRunning = Boolean(step.action && step.action === running);
  const status = isRunning ? "running" : step.status;
  const tone =
    status === "ready"
      ? "border-emerald-600/25 bg-emerald-500/[0.06] text-emerald-700 dark:text-emerald-300"
      : status === "action_required"
        ? "border-amber-500/30 bg-amber-500/[0.06] text-amber-700 dark:text-amber-300"
        : status === "blocked"
          ? "border-destructive/25 bg-destructive/[0.04] text-destructive"
          : "border-border bg-muted/20 text-muted-foreground";

  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <div className={cn("mt-0.5 grid size-7 shrink-0 place-items-center rounded-md border", tone)}>
        {status === "running" ? (
          <Spinner className="size-3.5" />
        ) : status === "ready" ? (
          <CheckCircle2 className="size-4" />
        ) : status === "blocked" ? (
          <XCircle className="size-4" />
        ) : status === "action_required" ? (
          <AlertTriangle className="size-4" />
        ) : (
          <Icon className="size-3.5" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] font-medium">{t(STEP_LABEL_KEY[step.id])}</span>
          {step.resource ? (
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-[9px] text-muted-foreground">
              {step.resource}
            </code>
          ) : null}
          {!step.blocking ? (
            <span className="font-mono text-[9px] uppercase tracking-[0.08em] text-muted-foreground">
              {t("setup.step.optional")}
            </span>
          ) : null}
          <Badge
            variant="outline"
            className={cn(
              "ml-auto h-5 font-mono text-[9px] uppercase tracking-[0.06em]",
              status === "ready" && "border-emerald-600/30 text-emerald-700",
              status === "blocked" && "border-destructive/30 text-destructive",
              status === "action_required" &&
                "border-amber-500/40 text-amber-700 dark:text-amber-300",
            )}
          >
            {status === "running" ? t("setup.status.running") : t(STATUS_LABEL_KEY[step.status])}
          </Badge>
        </div>
        <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
          {step.message || (step.status === "pending" ? t("setup.step.pending") : null)}
        </p>
        {onRetry && canRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="mt-1 font-mono text-[9px] uppercase tracking-[0.1em] text-foreground underline underline-offset-2"
          >
            {t("common.retry")}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function StepSkeleton({ t }: { t: ReturnType<typeof useI18n>["t"] }) {
  return (
    <div className="space-y-3 px-4 py-3">
      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
        <Spinner className="size-3.5" />
        {t("setup.checking")}
      </div>
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="flex items-center gap-3">
          <Skeleton className="size-7 rounded-md" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-2.5 w-2/3" />
          </div>
          <Skeleton className="h-4 w-14 rounded-full" />
        </div>
      ))}
    </div>
  );
}

function SetupError({ error }: { error: unknown }) {
  const { t } = useI18n();
  const router = useRouter();

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center px-6">
      <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-destructive">
        {t("setup.error.eyebrow")}
      </div>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">{t("setup.error.title")}</h1>
      <p className="mt-2 text-[13px] leading-6 text-muted-foreground">
        {t("setup.error.description")}
      </p>
      <pre className="mt-3 whitespace-pre-wrap rounded-md border border-destructive/25 bg-destructive/[0.03] p-3 font-mono text-[11px] leading-5 text-muted-foreground">
        {error instanceof Error ? error.message : String(error)}
      </pre>
      <div className="mt-5 flex gap-2">
        <Button className="h-8 text-[12px]" onClick={() => void router.invalidate()}>
          {t("common.retry")}
        </Button>
        <Link
          to="/login"
          className="inline-flex h-8 items-center rounded-lg border px-3 text-[12px] font-medium"
        >
          {t("setup.back")}
        </Link>
      </div>
    </main>
  );
}

function SetupPending() {
  const { t } = useI18n();
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col px-6 py-10">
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
        <CardContent className="space-y-4 py-5">
          <Skeleton className="h-3 w-1/3" />
          <Skeleton className="h-1.5 w-full rounded-full" />
          {[0, 1, 2, 3, 4].map((row) => (
            <div key={row} className="flex items-center gap-3">
              <Skeleton className="size-7 rounded-md" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3 w-1/4" />
                <Skeleton className="h-2.5 w-2/3" />
              </div>
              <Skeleton className="h-4 w-14 rounded-full" />
            </div>
          ))}
        </CardContent>
      </Card>
    </main>
  );
}
