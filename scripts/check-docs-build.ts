import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const docsDir = "dist/client/docs";
const sources = readdirSync("docs")
  .filter((file) => file.endsWith(".md"))
  .map((file) => file.replace(/\.md$/, ""));

const required = [
  join(docsDir, "index.html"),
  ...sources.map((slug) => join(docsDir, slug, "index.html")),
];

const missing = required.filter((file) => !existsSync(file));

if (missing.length > 0) {
  console.error("Missing prerendered docs pages:");
  for (const file of missing) console.error(`- ${file}`);
  process.exit(1);
}

console.log(`Verified ${sources.length} prerendered docs pages.`);
