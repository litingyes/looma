import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { Locale } from "@/lib/i18n/config";

export function DocLink({
  locale,
  slug,
  className,
  children,
}: {
  locale: Locale;
  slug: string;
  className?: string;
  children: ReactNode;
}) {
  return locale === "zh-CN" ? (
    <Link to="/zh/docs/$slug" params={{ slug }} className={className}>
      {children}
    </Link>
  ) : (
    <Link to="/docs/$slug" params={{ slug }} className={className}>
      {children}
    </Link>
  );
}

export function DocsHomeLink({
  locale,
  className,
  children,
}: {
  locale: Locale;
  className?: string;
  children: ReactNode;
}) {
  return locale === "zh-CN" ? (
    <Link to="/zh/docs" className={className}>
      {children}
    </Link>
  ) : (
    <Link to="/docs" className={className}>
      {children}
    </Link>
  );
}
