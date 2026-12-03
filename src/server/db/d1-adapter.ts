import type { CloudflareDataPlane } from "../cloudflare";

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[]; success: true }>;
  raw<T = unknown>(): Promise<T[][]>;
  run(): Promise<{ results: []; success: true }>;
}

export interface D1DatabaseLike {
  prepare(sql: string): D1PreparedStatementLike;
  batch(
    statements: D1PreparedStatementLike[],
  ): Promise<Array<{ results: unknown[]; success: true }>>;
}

interface BoundStatement {
  sql: string;
  params: unknown[];
}

class CloudflarePreparedStatement implements D1PreparedStatementLike {
  constructor(
    private readonly plane: CloudflareDataPlane,
    private readonly statement: BoundStatement,
  ) {}

  bind(...values: unknown[]): D1PreparedStatementLike {
    return new CloudflarePreparedStatement(this.plane, {
      sql: this.statement.sql,
      params: values,
    });
  }

  async first<T = unknown>(): Promise<T | null> {
    const rows = await this.plane.query<T>(this.statement.sql, this.statement.params);
    return rows[0] ?? null;
  }

  async all<T = unknown>(): Promise<{ results: T[]; success: true }> {
    const results = await this.plane.query<T>(this.statement.sql, this.statement.params);
    return { results, success: true };
  }

  async raw<T = unknown>(): Promise<T[][]> {
    const rows = await this.plane.query<Record<string, unknown>>(
      this.statement.sql,
      this.statement.params,
    );
    return rows.map((row) => Object.values(row)) as T[][];
  }

  async run(): Promise<{ results: []; success: true }> {
    await this.plane.query(this.statement.sql, this.statement.params);
    return { results: [], success: true };
  }

  get sql() {
    return this.statement.sql;
  }

  get params() {
    return this.statement.params;
  }
}

class CloudflareD1Adapter implements D1DatabaseLike {
  constructor(private readonly plane: CloudflareDataPlane) {}

  prepare(sql: string): D1PreparedStatementLike {
    return new CloudflarePreparedStatement(this.plane, { sql, params: [] });
  }

  async batch(statements: D1PreparedStatementLike[]) {
    const prepared = statements as CloudflarePreparedStatement[];
    const results = await this.plane.batch<unknown>(
      prepared.map((statement) => ({
        sql: statement.sql,
        params: statement.params,
      })),
    );

    return results.map((result) => ({
      results: result.results ?? [],
      success: true as const,
    }));
  }
}

/**
 * Adapts the OAuth-backed Cloudflare D1 REST data plane to the subset of the
 * D1 database API used by drizzle-orm/d1. Batch writes keep D1's atomic
 * semantics; Drizzle transactions are not used over the REST transport.
 */
export function createD1Adapter(plane: CloudflareDataPlane): D1DatabaseLike {
  return new CloudflareD1Adapter(plane);
}
