import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Inbox as InboxIcon,
  Loader2,
  RotateCw,
} from "lucide-react";
import { toast } from "sonner";
import { getInbox, getStats } from "@/server/functions";
import { useI18n } from "@/lib/i18n/react";
import type { MessageKey } from "@/lib/i18n/messages/en";
import { KindBadge } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const Route = createFileRoute("/_app/inbox")({
  loader: async () => {
    const [inbox, stats] = await Promise.all([getInbox(), getStats()]);
    return { inbox, stats };
  },
  component: InboxPage,
});

const statusKeys: Record<string, MessageKey> = {
  queued: "status.queued",
  processing: "status.processing",
  failed: "status.failed",
};

function InboxPage() {
  const { inbox, stats } = Route.useLoaderData();
  const { t, relativeTime, formatNumber } = useI18n();
  const failed = inbox.jobs.filter((job) => job.status === "failed");
  const processing = inbox.jobs.filter((job) => job.status !== "failed");

  return (
    <div className="space-y-8">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
            <InboxIcon className="size-3.5" />
            {t("inbox.eyebrow")}
          </div>
          <h1 className="mt-2 text-3xl font-semibold tracking-[-0.035em]">{t("inbox.title")}</h1>
          <p className="mt-2 max-w-xl text-[13px] leading-6 text-muted-foreground">
            {t("inbox.description")}
          </p>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
          <Clock3 className="size-3.5" />
          {t("inbox.lastUpdated", { time: relativeTime(stats.lastUpdatedAt) })}
        </div>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={t("common.items")}
          value={formatNumber(stats.total)}
          hint={t("inbox.totalHint")}
        />
        <StatCard
          label={t("common.notes")}
          value={formatNumber(stats.notes)}
          hint={t("inbox.notesHint")}
        />
        <StatCard
          label={t("common.documents")}
          value={formatNumber(stats.documents + stats.datasets)}
          hint={t("inbox.documentsHint")}
        />
        <StatCard
          label={t("inbox.needsAttention")}
          value={formatNumber(stats.failed)}
          hint={t("inbox.needsAttentionHint")}
          warn={stats.failed > 0}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.55fr_1fr]">
        <div className="min-w-0 space-y-6">
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[13px] font-semibold">{t("inbox.needsAttention")}</h2>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                {t("inbox.failedCount", { count: failed.length })}
              </span>
            </div>
            {failed.length === 0 ? (
              <EmptyRow text={t("inbox.emptyFailed")} />
            ) : (
              <div className="space-y-2">
                {failed.map((job) => (
                  <Card
                    key={job.id}
                    className="rounded-md border-destructive/25 bg-destructive/[0.03] shadow-none"
                  >
                    <CardContent className="flex items-start gap-3 p-3.5">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-[13px] font-medium">
                            {job.title || t("inbox.untitledJob")}
                          </span>
                          <Badge
                            variant="outline"
                            className="h-5 border-destructive/30 font-mono text-[9px] uppercase text-destructive"
                          >
                            {t("status.failed")}
                          </Badge>
                        </div>
                        <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                          {job.message}
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 shrink-0 gap-1.5 text-[11px]"
                        onClick={() =>
                          toast.message(t("inbox.retryToast"), {
                            description: t("inbox.retryToastDescription"),
                          })
                        }
                      >
                        <RotateCw className="size-3" />
                        {t("common.retry")}
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </section>

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[13px] font-semibold">{t("inbox.processing")}</h2>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                {t("inbox.inFlight", { count: processing.length })}
              </span>
            </div>
            <div className="divide-y divide-border rounded-md border bg-card">
              {processing.map((job) => (
                <div key={job.id} className="flex items-center gap-3 p-3.5">
                  <div className="grid size-8 shrink-0 place-items-center rounded-md bg-muted">
                    <Loader2 className="size-3.5 animate-spin text-foreground" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium">
                      {job.title || t("inbox.untitledJob")}
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      {job.message ?? t(statusKeys[job.status] ?? "status.processing")}
                    </div>
                  </div>
                  <Badge variant="secondary" className="h-5 font-mono text-[9px] uppercase">
                    {t(statusKeys[job.status] ?? "status.processing")}
                  </Badge>
                </div>
              ))}
              {processing.length === 0 ? <EmptyRow text={t("inbox.emptyProcessing")} /> : null}
            </div>
          </section>
        </div>

        <section className="min-w-0">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[13px] font-semibold">{t("inbox.recent")}</h2>
            <Link
              to="/library"
              className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground hover:text-foreground"
            >
              {t("inbox.library")}
              <ArrowUpRight className="size-3" />
            </Link>
          </div>
          <div className="overflow-hidden rounded-md border bg-card">
            {inbox.recent.map((item) => (
              <Link
                key={item.id}
                to="/items/$itemId"
                params={{ itemId: item.id }}
                className="block border-b border-border p-3.5 transition-colors last:border-b-0 hover:bg-muted/45"
              >
                <div className="flex items-center justify-between gap-3">
                  <KindBadge kind={item.kind} />
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {relativeTime(item.updatedAt)}
                  </span>
                </div>
                <div className="mt-2 line-clamp-1 text-[13px] font-medium">{item.title}</div>
                <div className="mt-1 line-clamp-2 text-[11px] leading-5 text-muted-foreground">
                  {item.excerpt}
                </div>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  warn = false,
}: {
  label: string;
  value: string;
  hint: string;
  warn?: boolean;
}) {
  return (
    <Card className="rounded-md border-border bg-card shadow-none">
      <CardHeader className="p-4 pb-1">
        <CardTitle className="font-mono text-[10px] font-normal uppercase tracking-[0.12em] text-muted-foreground">
          {label}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-1">
        <div
          className={warn ? "text-2xl font-semibold text-destructive" : "text-2xl font-semibold"}
        >
          {value}
        </div>
        <div className="mt-1 text-[11px] text-muted-foreground">{hint}</div>
      </CardContent>
    </Card>
  );
}

function EmptyRow({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2 rounded-md border border-dashed p-4 text-[12px] text-muted-foreground">
      <CheckCircle2 className="size-3.5 text-muted-foreground/60" />
      {text}
    </div>
  );
}
