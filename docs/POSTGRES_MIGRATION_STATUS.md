# THEATIS PostgreSQL migration status

## Target

- Provider: Neon PostgreSQL
- Project: `theatis-production-db`
- Region: `aws-eu-central-1` (Frankfurt)
- PostgreSQL: 17
- Database: `theatis`
- Application role: `theatis_app`

## Current state

- A separate Neon project and application role were created for THEATIS.
- The initial PostgreSQL schema was derived from the three current SQLite modules:
  - `server/db/userdb.ts`
  - `server/db/forecastdb.ts`
  - `server/db/monitoringdb.ts`
- The initial schema migration is stored at `server/db/migrations/0001_initial_postgres.sql`.
- The schema was applied to the new, empty Neon database and verified: 12 public tables.
- No SQLite data was copied. No existing database was modified or deleted.
- No application connection string or database password was added to GitHub or Render.
- The application still uses SQLite. This database is not yet connected to a deployed service.

## Required application work before cutover

1. Add a PostgreSQL client and update the package lockfile.
2. Replace synchronous SQLite APIs with an asynchronous repository layer.
3. Convert all direct database call sites in the API, authentication, forecasts, monitoring, and payment flows.
4. Normalize PostgreSQL-specific SQL differences, including placeholders, conflict handling, returned rows, timestamp handling, and quoted reserved identifiers.
5. Add migrations and integration tests against PostgreSQL.
6. Verify auth, forecast creation/history, monitoring rules/events, and payment-related persistence.
7. Only then add `DATABASE_URL` to the new Render service and deploy the migration branch.

## Safety constraints

- Do not merge to `master` without explicit approval.
- Do not change existing secrets or copy production credentials into source control.
- Do not delete, overwrite, or migrate existing SQLite files until a tested backup and a verified cutover plan exist.
- Keep the existing SQLite path available as a rollback route until PostgreSQL has passed acceptance tests.
