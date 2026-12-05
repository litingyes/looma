import { createFileRoute } from "@tanstack/react-router";
import { DocsIndexPage } from "@/components/docs-index-page";
import { translate } from "@/lib/i18n/translate";

export const Route = createFileRoute("/zh/docs/")({
  head: () => ({
    meta: [
      { title: translate("zh-CN", "docs.titleSuffix") },
      {
        name: "description",
        content: translate("zh-CN", "docs.indexMetaDescription"),
      },
    ],
  }),
  component: () => <DocsIndexPage locale="zh-CN" />,
});
