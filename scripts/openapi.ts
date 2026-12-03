import { writeFile } from "node:fs/promises";
import { buildOpenApiDocument } from "../src/server/api/openapi";

const document = buildOpenApiDocument();
await writeFile("openapi.json", `${JSON.stringify(document, null, 2)}\n`, "utf8");
console.log(`Wrote openapi.json (${Object.keys(document.paths ?? {}).length} paths)`);
