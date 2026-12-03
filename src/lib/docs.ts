export interface DocPage {
  slug: string;
  title: string;
  description: string;
  section: string;
  order: number;
  body: string;
}

interface Frontmatter {
  [key: string]: string;
}

const SECTION_ORDER = ["Start", "Setup", "Concepts", "Develop", "Development"];

function parseFrontmatter(raw: string): { data: Frontmatter; body: string } {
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

const modules = import.meta.glob("/docs/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

export const allDocs: DocPage[] = Object.entries(modules)
  .map(([path, raw]) => {
    const slug = path.split("/").pop()?.replace(/\.md$/, "") ?? "doc";
    const { data, body } = parseFrontmatter(raw);
    return {
      slug,
      title: data.title ?? slug,
      description: data.description ?? "",
      section: data.section ?? "Docs",
      order: Number(data.order ?? 100),
      body: body.trim(),
    };
  })
  .sort((a, b) => {
    const sectionDiff = SECTION_ORDER.indexOf(a.section) - SECTION_ORDER.indexOf(b.section);
    if (sectionDiff !== 0) return sectionDiff;
    return a.order - b.order || a.title.localeCompare(b.title);
  });

export function getDoc(slug: string): DocPage | undefined {
  return allDocs.find((doc) => doc.slug === slug);
}

export interface DocSection {
  title: string;
  docs: DocPage[];
}

export const docSections: DocSection[] = allDocs.reduce<DocSection[]>((sections, doc) => {
  const section = sections.find((item) => item.title === doc.section);
  if (section) section.docs.push(doc);
  else sections.push({ title: doc.section, docs: [doc] });
  return sections;
}, []);

export function docNeighbors(slug: string) {
  const index = allDocs.findIndex((doc) => doc.slug === slug);
  return {
    previous: index > 0 ? allDocs[index - 1] : undefined,
    next: index >= 0 && index < allDocs.length - 1 ? allDocs[index + 1] : undefined,
  };
}
