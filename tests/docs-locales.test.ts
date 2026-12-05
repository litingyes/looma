import assert from "node:assert/strict";
import test from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDocSectionKey, parseFrontmatter, SECTION_ORDER } from "../src/lib/docs-core.ts";

const root = resolve(import.meta.dirname, "..");
const englishDir = resolve(root, "docs");
const chineseDir = resolve(root, "docs", "zh");

function markdownSlugs(dir: string) {
  return readdirSync(dir)
    .filter((file) => file.endsWith(".md"))
    .map((file) => file.replace(/\.md$/, ""))
    .sort();
}

function readDoc(dir: string, slug: string) {
  return readFileSync(resolve(dir, `${slug}.md`), "utf8");
}

function stripCodeBlocks(markdown: string) {
  return markdown.replace(/```[\s\S]*?```/g, "");
}

function internalLinks(markdown: string) {
  return [...stripCodeBlocks(markdown).matchAll(/\]\((\/[^)\s]+)\)/g)].map((match) => match[1]);
}

function assertBalancedFences(slug: string, markdown: string) {
  const fences = markdown.match(/^```/gm) ?? [];
  assert.equal(fences.length % 2, 0, `${slug} has an unbalanced code fence`);
}

test("english and simplified chinese docs cover the same slugs", () => {
  assert.deepEqual(markdownSlugs(chineseDir), markdownSlugs(englishDir));
  assert.equal(markdownSlugs(englishDir).length, 9);
});

test("docs frontmatter is localized and mirrors section and order", () => {
  const cjk = /[\u3400-\u9fff]/;
  const slugs = markdownSlugs(englishDir);

  for (const slug of slugs) {
    const englishRaw = readDoc(englishDir, slug);
    const chineseRaw = readDoc(chineseDir, slug);
    const english = parseFrontmatter(englishRaw);
    const chinese = parseFrontmatter(chineseRaw);

    for (const [name, data] of [
      ["english", english.data],
      ["chinese", chinese.data],
    ] as const) {
      assert.ok(data.title, `${slug} ${name} is missing title frontmatter`);
      assert.ok(data.description, `${slug} ${name} is missing description frontmatter`);
      assert.ok(
        isDocSectionKey(data.section),
        `${slug} ${name} has an invalid section: ${data.section}`,
      );
      assert.ok(Number.isFinite(Number(data.order)), `${slug} ${name} has an invalid order`);
    }

    assert.equal(english.data.section, chinese.data.section, `${slug} section differs`);
    assert.equal(english.data.order, chinese.data.order, `${slug} order differs`);
    assert.equal(cjk.test(english.data.title), false, `${slug} english title contains CJK`);
    assert.equal(
      cjk.test(english.data.description),
      false,
      `${slug} english description contains CJK`,
    );

    assertBalancedFences(`english/${slug}`, englishRaw);
    assertBalancedFences(`chinese/${slug}`, chineseRaw);
  }
});

test("docs internal links stay inside their locale tree", () => {
  for (const slug of markdownSlugs(englishDir)) {
    for (const link of internalLinks(readDoc(englishDir, slug))) {
      assert.equal(
        link.startsWith("/zh/docs"),
        false,
        `english/${slug} links to the Chinese tree: ${link}`,
      );
    }

    for (const link of internalLinks(readDoc(chineseDir, slug))) {
      if (!link.startsWith("/docs") && !link.startsWith("/zh/docs")) continue;
      assert.ok(link.startsWith("/zh/docs"), `chinese/${slug} links to the English tree: ${link}`);
    }
  }
});

test("section order list is canonical and complete", () => {
  assert.deepEqual([...SECTION_ORDER], ["start", "setup", "concepts", "develop", "development"]);
});
