import { createFileRoute, notFound } from "@tanstack/react-router";
import { DocNotFound, DocPageContent } from "@/components/doc-page";
import { getDoc } from "@/lib/docs";
import { translate } from "@/lib/i18n/translate";

export const Route = createFileRoute("/zh/docs/$slug")({
  loader: ({ params }) => {
    const doc = getDoc("zh-CN", params.slug);
    if (!doc) throw notFound();
    return doc;
  },
  head: ({ loaderData }) =>
    loaderData
      ? {
          meta: [
            { title: `${loaderData.title} · ${translate("zh-CN", "docs.titleSuffix")}` },
            {
              name: "description",
              content: loaderData.description,
            },
          ],
        }
      : {},
  component: DocRoute,
  notFoundComponent: DocNotFound,
});

function DocRoute() {
  const doc = Route.useLoaderData();
  return <DocPageContent doc={doc} />;
}
