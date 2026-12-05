import { createFileRoute } from "@tanstack/react-router";
import { DocsLayout } from "@/components/docs-shell";

export const Route = createFileRoute("/docs")({
  component: () => <DocsLayout locale="en" />,
});
