import { drizzle } from "drizzle-orm/d1";
import type { CloudflareDataPlane } from "../cloudflare";
import { createD1Adapter } from "./d1-adapter";
import { schema } from "./schema";

export function createDb(plane: CloudflareDataPlane) {
  return drizzle(createD1Adapter(plane) as never, { schema });
}

export type Db = ReturnType<typeof createDb>;
