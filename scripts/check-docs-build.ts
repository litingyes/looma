import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const docsDir = "dist/client/docs";
const zhDocsDir = "dist/client/zh/docs";

function slugs(dir: string) {
  return readdirSync(dir)
    .filter((file) => file.endsWith(".md"))
    .map((file) => file.replace(/\.md$/, ""))
    .sort();
}

const sources = slugs("docs");
const zhSources = slugs("docs/zh");

const missingSources = sources.filter((slug) => !zhSources.includes(slug));
const extraSources = zhSources.filter((slug) => !sources.includes(slug));
if (missingSources.length > 0 || extraSources.length > 0) {
  console.error("English and Chinese docs slugs do not match.");
  if (missingSources.length > 0) console.error(`Missing Chinese: ${missingSources.join(", ")}`);
  if (extraSources.length > 0) console.error(`Missing English: ${extraSources.join(", ")}`);
  process.exit(1);
}

const pages = [
  ...sources.map((slug) => ({
    file: join(docsDir, slug, "index.html"),
    lang: "en",
    title: "Looma Docs",
  })),
  ...zhSources.map((slug) => ({
    file: join(zhDocsDir, slug, "index.html"),
    lang: "zh-CN",
    title: "Looma 文档",
  })),
  { file: join(docsDir, "index.html"), lang: "en", title: "Looma Docs" },
  { file: join(zhDocsDir, "index.html"), lang: "zh-CN", title: "Looma 文档" },
];

const missing = pages.map((page) => page.file).filter((file) => !existsSync(file));

if (missing.length > 0) {
  console.error("Missing prerendered docs pages:");
  for (const file of missing) console.error(`- ${file}`);
  process.exit(1);
}

const problems: string[] = [];
for (const page of pages) {
  const html = readFileSync(page.file, "utf8");
  if (!html.includes(`<html lang="${page.lang}"`)) {
    problems.push(`${page.file} does not declare lang="${page.lang}"`);
  }
  if (!html.includes(`<title>`) || !html.includes(page.title)) {
    problems.push(`${page.file} is missing its localized title (${page.title})`);
  }
}

if (problems.length > 0) {
  console.error("Prerendered docs pages have incorrect metadata:");
  for (const problem of problems) console.error(`- ${problem}`);
  process.exit(1);
}

console.log(
  `Verified ${sources.length} English and ${zhSources.length} Chinese prerendered docs pages.`,
);
