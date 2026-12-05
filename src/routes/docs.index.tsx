import { createFileRoute } from "@tanstack/react-router";
import { DocsIndexPage } from "@/components/docs-index-page";
import { translate } from "@/lib/i18n/translate";

export const Route = createFileRoute("/docs/")({
  head: () => ({
    meta: [
      { title: translate("en", "docs.titleSuffix") },
      {
        name: "description",
        content: translate("en", "docs.indexMetaDescription"),
      },
    ],
  }),
  component: () => <DocsIndexPage locale="en" />,
});
