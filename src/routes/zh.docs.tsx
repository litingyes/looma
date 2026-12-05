import { createFileRoute } from "@tanstack/react-router";
import { DocsLayout } from "@/components/docs-shell";

export const Route = createFileRoute("/zh/docs")({
  component: () => <DocsLayout locale="zh-CN" />,
});
