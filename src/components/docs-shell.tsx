import { useEffect, useState, type ReactNode } from "react";
import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { ArrowLeft, BookOpen, Github, Moon, Sun } from "lucide-react";
import { docSections } from "@/lib/docs";
import { cn } from "@/lib/utils";

function useDocsTheme() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(localStorage.getItem("looma-theme") === "dark");
  }, []);

  function toggle() {
    setDark((current) => {
      const next = !current;
      localStorage.setItem("looma-theme", next ? "dark" : "light");
      document.documentElement.classList.toggle("dark", next);
      return next;
    });
  }

  return { dark, toggle };
}

function DocsNav() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  return (
    <nav className="space-y-6">
      {docSections.map((section) => (
        <div key={section.title}>
          <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            {section.title}
          </div>
          <div className="space-y-0.5">
            {section.docs.map((doc) => {
              const active = pathname === `/docs/${doc.slug}`;
              return (
                <Link
                  key={doc.slug}
                  to="/docs/$slug"
                  params={{ slug: doc.slug }}
                  className={cn(
                    "block rounded-md px-2 py-1.5 text-[12px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                    active && "bg-muted font-medium text-foreground",
                  )}
                >
                  {doc.title}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

export function DocsShell({ children }: { children: ReactNode }) {
  const { dark, toggle } = useDocsTheme();

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Link to="/docs" className="flex items-center gap-2.5">
            <div className="grid size-7 place-items-center rounded-[5px] bg-foreground text-[11px] font-semibold tracking-tight text-background">
              lo
            </div>
            <div>
              <div className="text-[14px] font-semibold leading-none tracking-tight">
                looma docs
              </div>
              <div className="mt-1 font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                product & engineering
              </div>
            </div>
          </Link>

          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggle}
              className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Toggle theme"
            >
              {dark ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
            </button>
            <a
              href="https://github.com/litingyes/looma"
              target="_blank"
              rel="noreferrer"
              className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="GitHub"
            >
              <Github className="size-3.5" />
            </a>
            <Link
              to="/inbox"
              className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-[11px] font-medium hover:bg-muted"
            >
              <ArrowLeft className="size-3" />
              Open app
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-8 sm:px-6 lg:grid-cols-[210px_minmax(0,1fr)] lg:py-12">
        <aside className="hidden lg:block">
          <div className="sticky top-8">
            <div className="mb-5 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              <BookOpen className="size-3.5" />
              Documentation
            </div>
            <DocsNav />
          </div>
        </aside>

        <main className="min-w-0">
          <details className="mb-6 rounded-md border border-border bg-card p-3 lg:hidden">
            <summary className="cursor-pointer font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
              Documentation menu
            </summary>
            <div className="mt-4">
              <DocsNav />
            </div>
          </details>
          {children}
        </main>
      </div>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-[11px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>Looma — your data, your infrastructure, your agents.</span>
          <span className="font-mono text-[10px] uppercase tracking-[0.12em]">
            v0.1 · self-hosted
          </span>
        </div>
      </footer>
    </div>
  );
}

export function DocsLayout() {
  return (
    <DocsShell>
      <Outlet />
    </DocsShell>
  );
}
