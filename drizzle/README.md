# Drizzle artifacts

`src/server/db/schema.ts` is the typed schema used by the application.
`migrations/0001_data.sql` and `0002_proposals.sql` are the deployed D1
migrations; the baseline keeps the FTS5 virtual table and triggers that Drizzle
cannot express.

`drizzle/` is a schema-diff workspace:

1. Run `pnpm db:generate --name <change>` after changing the schema.
2. Review the generated SQL. Custom SQL such as FTS5, triggers, and CHECK
   constraints must be added by hand.
3. Copy the reviewed statements into the next `migrations/000N_*.sql` file.
4. Apply with `pnpm db:migrate:local` or `pnpm db:migrate:remote`.

Do not run `drizzle-kit migrate` against a user D1 database. The live data
plane is reached through the OAuth-backed REST adapter, and user databases are
migrated with Wrangler.
