import { useCallback, useEffect, useState } from "react";
import {
  HeadContent,
  Scripts,
  createRootRouteWithContext,
  useRouterState,
} from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/toaster";
import appCss from "../styles.css?url";
import { getLocale } from "@/server/locale";
import {
  DEFAULT_LOCALE,
  readLocaleCookie,
  writeLocaleCookie,
  type Locale,
} from "@/lib/i18n/config";
import { docsLocaleFromPath, isDocsPath } from "@/lib/docs-routes";
import { I18nProvider } from "@/lib/i18n/react";

interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  beforeLoad: async ({ location }) => {
    if (isDocsPath(location.pathname)) return { locale: DEFAULT_LOCALE };
    return { locale: await getLocale() };
  },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "theme-color", content: "#ffffff" },
      { name: "description", content: "Looma — your data, your infrastructure, your agents." },
      { title: "Looma · Personal Data Hub" },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  shellComponent: RootDocument,
});

function RootDocument({ children }: { children: React.ReactNode }) {
  const { queryClient, locale: initialLocale } = Route.useRouteContext();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [appLocale, setAppLocale] = useState<Locale>(initialLocale);
  const locale = docsLocaleFromPath(pathname) ?? appLocale;

  const changeLocale = useCallback((next: Locale) => {
    writeLocaleCookie(next);
    setAppLocale(next);
  }, []);

  useEffect(() => {
    const stored = readLocaleCookie(document.cookie);
    if (stored) setAppLocale(stored);
  }, []);

  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <HeadContent />
        <script
          dangerouslySetInnerHTML={{
            __html: `try{const t=localStorage.getItem('looma-theme');if(t==='dark')document.documentElement.classList.add('dark')}catch(e){}`,
          }}
        />
      </head>
      <body>
        <QueryClientProvider client={queryClient}>
          <I18nProvider locale={locale} onLocaleChange={changeLocale}>
            {children}
            <Toaster />
          </I18nProvider>
        </QueryClientProvider>
        <Scripts />
      </body>
    </html>
  );
}
