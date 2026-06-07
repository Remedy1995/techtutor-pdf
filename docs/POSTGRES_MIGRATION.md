# PostgreSQL Migration Path

The current deployment uses SQLite with WAL mode. That is suitable for one host
running the web process and inline worker against one persistent disk.

Move to PostgreSQL before:

- running web and worker processes on different hosts;
- scaling either process above one instance;
- requiring high write concurrency or managed point-in-time recovery.

## Adapter boundary

Database-specific SQL currently lives in:

- `lib/database.mjs`
- `lib/auth.mjs`
- `lib/store.mjs`
- `lib/jobs.mjs`
- `lib/billing.mjs`
- `lib/analytics.mjs`

Keep API routes and worker handlers unchanged. Replace direct `better-sqlite3`
statements behind those modules with a PostgreSQL adapter using transactions and
parameterized queries.

## Required PostgreSQL changes

1. Create versioned SQL migrations for every table and index currently created
   in `lib/database.mjs`.
2. Replace SQLite `ON CONFLICT` statements with PostgreSQL equivalents.
3. Claim jobs with:

   ```sql
   SELECT id
   FROM jobs
   WHERE status = 'queued' AND run_after <= NOW()
   ORDER BY created_at
   FOR UPDATE SKIP LOCKED
   LIMIT 1;
   ```

4. Execute claim/update inside one transaction.
5. Store timestamps as `timestamptz` and analytics IDs as `bigserial`.
6. Export SQLite data, transform booleans and timestamps, then import in
   dependency order: users, sessions, courses, progress, jobs, subscriptions,
   usage, tokens, analytics.
7. Run parity tests against both adapters before switching `DATABASE_URL`.

S3-compatible object storage should be enabled before splitting web and worker,
because local filesystem objects are not shared between hosts.
