# ERGAVO Snapshot Storage

This adapter persists snapshots accepted by the controlled ingestion pipeline. It is intentionally separate from the existing search-document repository.

## Scope isolation

The repository fixes its scope at construction:
- `public` when no organization ID is supplied;
- `org:<id>` when a server-verified organization ID is supplied.

Never construct an organization-scoped repository from an untrusted request-body value. The calling service must authenticate the user and verify current organization membership before constructing it.

## Persistence model

The D1 table uses a unique key across scope, source, canonical URL and profession. Private snapshots carry an owner user ID foreign key and are deleted when that account is deleted. A changed snapshot updates the current record while preserving the previous content fingerprint and incrementing the revision in the ingestion layer. A future history table may be needed if full version retention is required.

The SQL file is a proposal only. The adapter contains no DDL and does not apply migrations.

## Deployment boundary

This PR does not configure a D1 binding or modify a live database. Before any deployment, review the SQL, add a server-side authenticated route, verify organization authorization, configure a non-production D1 database and run integration tests there. No production migration is authorized by this change.
