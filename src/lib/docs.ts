import type { Locale } from "./i18n/config";
import {
  docNeighbors as findDocNeighbors,
  groupDocSections,
  parseDoc,
  sortDocs,
  type DocPage,
  type DocSection,
} from "./docs-core";

const modules = import.meta.glob("/docs/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const chineseModules = import.meta.glob("/docs/zh/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

function loadDocs(source: Record<string, string>, locale: Locale) {
  return sortDocs(Object.entries(source).map(([path, raw]) => parseDoc(path, raw, locale)));
}

const docsByLocale: Record<Locale, DocPage[]> = {
  en: loadDocs(modules, "en"),
  "zh-CN": loadDocs(chineseModules, "zh-CN"),
};

export function getDocs(locale: Locale): DocPage[] {
  return docsByLocale[locale] ?? docsByLocale.en;
}

export function getDoc(locale: Locale, slug: string): DocPage | undefined {
  return getDocs(locale).find((doc) => doc.slug === slug);
}

export function getDocSections(locale: Locale): DocSection[] {
  return groupDocSections(getDocs(locale));
}

export function docNeighbors(locale: Locale, slug: string) {
  return findDocNeighbors(getDocs(locale), slug);
}

export type { DocPage, DocSection } from "./docs-core";
