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
import { relativeTime, formatNumber } from "@/lib/format";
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

function InboxPage() {
  const { inbox, stats } = Route.useLoaderData();
  const failed = inbox.jobs.filter((job) => job.status === "failed");
  const processing = inbox.jobs.filter((job) => job.status !== "failed");

  return (
    <div className="space-y-8">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
            <InboxIcon className="size-3.5" />
            Inbox
          </div>
          <h1 className="mt-2 text-3xl font-semibold tracking-[-0.035em]">最近进入系统的数据</h1>
          <p className="mt-2 max-w-xl text-[13px] leading-6 text-muted-foreground">
            处理失败的采集、正在解析的文件，以及刚刚保存的内容。先让数据进来，再慢慢整理。
          </p>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
          <Clock3 className="size-3.5" />
          最后更新 {relativeTime(stats.lastUpdatedAt)}
        </div>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total items" value={stats.total} hint="active in this vault" />
        <StatCard label="Notes" value={stats.notes} hint="markdown captures" />
        <StatCard
          label="Documents"
          value={stats.documents + stats.datasets}
          hint="files & datasets"
        />
        <StatCard
          label="Needs attention"
          value={stats.failed}
          hint="failed processing jobs"
          tone={stats.failed ? "warn" : "default"}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.55fr_1fr]">
        <div className="space-y-6">
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[13px] font-semibold">Needs attention</h2>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                {failed.length} failed
              </span>
            </div>
            {failed.length === 0 ? (
              <EmptyRow text="没有失败任务。系统很安静。" />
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
                          <span className="truncate text-[13px] font-medium">{job.title}</span>
                          <Badge
                            variant="outline"
                            className="h-5 border-destructive/30 font-mono text-[9px] uppercase text-destructive"
                          >
                            failed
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
                          toast.message("已排队重试", {
                            description: "Demo 模式下不会真的重新解析。",
                          })
                        }
                      >
                        <RotateCw className="size-3" />
                        Retry
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </section>

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[13px] font-semibold">Processing</h2>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                {processing.length} in flight
              </span>
            </div>
            <div className="divide-y divide-border rounded-md border bg-card">
              {processing.map((job) => (
                <div key={job.id} className="flex items-center gap-3 p-3.5">
                  <div className="grid size-8 shrink-0 place-items-center rounded-md bg-muted">
                    <Loader2 className="size-3.5 animate-spin text-foreground" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium">{job.title}</div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">{job.message}</div>
                  </div>
                  <Badge variant="secondary" className="h-5 font-mono text-[9px] uppercase">
                    {job.status}
                  </Badge>
                </div>
              ))}
              {processing.length === 0 ? <EmptyRow text="没有正在处理的任务。" /> : null}
            </div>
          </section>
        </div>

        <section className="min-w-0">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[13px] font-semibold">Recent captures</h2>
            <Link
              to="/library"
              className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground hover:text-foreground"
            >
              Library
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
  tone = "default",
}: {
  label: string;
  value: number;
  hint: string;
  tone?: "default" | "warn";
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
          className={
            tone === "warn" && value > 0
              ? "text-2xl font-semibold text-destructive"
              : "text-2xl font-semibold"
          }
        >
          {formatNumber(value)}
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
