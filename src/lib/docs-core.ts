import type { Locale } from "./i18n/config";

export const SECTION_ORDER = ["start", "setup", "concepts", "develop", "development"] as const;

export type DocSectionKey = (typeof SECTION_ORDER)[number];

export interface DocPage {
  slug: string;
  title: string;
  description: string;
  section: DocSectionKey;
  order: number;
  body: string;
  locale: Locale;
}

export interface DocSection {
  key: DocSectionKey;
  docs: DocPage[];
}

export interface Frontmatter {
  [key: string]: string;
}

export function isDocSectionKey(value: string): value is DocSectionKey {
  return (SECTION_ORDER as readonly string[]).includes(value);
}

export function parseFrontmatter(raw: string): { data: Frontmatter; body: string } {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { data: {}, body: raw };

  const data: Frontmatter = {};
  for (const line of match[1].split(/\r?\n/)) {
    const separator = line.indexOf(":");
    if (separator === -1) continue;
    const key = line.slice(0, separator).trim();
    const value = line
      .slice(separator + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    if (key) data[key] = value;
  }

  return { data, body: raw.slice(match[0].length) };
}

export function parseDoc(path: string, raw: string, locale: Locale): DocPage {
  const slug = path.split("/").pop()?.replace(/\.md$/, "") ?? "doc";
  const { data, body } = parseFrontmatter(raw);
  const section = data.section ?? "";

  if (!isDocSectionKey(section)) {
    throw new Error(`Unknown docs section "${section}" in ${path}`);
  }
  if (!data.title || !data.description) {
    throw new Error(`Missing title or description in ${path}`);
  }

  const order = Number(data.order ?? 100);
  if (!Number.isFinite(order)) throw new Error(`Invalid docs order in ${path}`);

  return {
    slug,
    title: data.title,
    description: data.description,
    section,
    order,
    body: body.trim(),
    locale,
  };
}

function sectionRank(key: DocSectionKey) {
  return SECTION_ORDER.indexOf(key);
}

export function sortDocs(docs: DocPage[]): DocPage[] {
  return [...docs].sort((a, b) => {
    const sectionDiff = sectionRank(a.section) - sectionRank(b.section);
    if (sectionDiff !== 0) return sectionDiff;
    return a.order - b.order || a.title.localeCompare(b.title);
  });
}

export function groupDocSections(docs: DocPage[]): DocSection[] {
  const sections: DocSection[] = [];
  for (const doc of docs) {
    const section = sections.find((item) => item.key === doc.section);
    if (section) section.docs.push(doc);
    else sections.push({ key: doc.section, docs: [doc] });
  }
  return sections;
}

export function docNeighbors(docs: DocPage[], slug: string) {
  const index = docs.findIndex((doc) => doc.slug === slug);
  return {
    previous: index > 0 ? docs[index - 1] : undefined,
    next: index >= 0 && index < docs.length - 1 ? docs[index + 1] : undefined,
  };
}
