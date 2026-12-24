# ERGAVO Index — D1 storage adapter

**Status:** implementation on a review branch only. No database is connected and no schema has been applied.

## Purpose

The D1 adapter persists normalized ERGAVO Search documents without coupling the lexical engine to Cloudflare. The engine can still build an in-memory index from repository results.

## Scope isolation

- Public documents use the fixed scope key `public`.
- Organization documents use `org:<organization-id>`.
- Every read, list and delete operation is scoped. Omitting `organizationId` means public documents only; it never means all documents.
- A caller must derive the organization ID from an authenticated and authorized membership check. Never trust a client-supplied organization ID as authorization.
- Private company documents must not be added to the public corpus or exposed to another organization.

## Document policy

Documents are validated through the same normalization function as the lexical engine. URLs must be HTTPS and reject credentials, ports, IP literals and local/test domains. Documents marked `restricted` cannot be indexed. The adapter does not fetch URLs, crawl pages, or interpret document text as instructions.

## Schema

The review-only schema artifact is `docs/sql/ergavo-search-index.sql`. It defines a composite primary key on `(scope_key, document_id)` and indexes scoped by profession and source status.

The SQL file is not an applied migration. Before production use, review the repository's migration sequence, test against a disposable D1 database, review retention and access-control requirements, and explicitly approve any production migration.

## API

- `createD1SearchRepository(db)`
- `upsert(document, { organizationId? })`
- `get(id, { organizationId? })`
- `list({ organizationId?, metier?, limit?, offset? })`
- `delete(id, { organizationId? })`

The adapter uses standard D1 `prepare/bind/run/first/all` methods and does not issue DDL.

## Next step

Add a bounded ingestion pipeline for explicitly allowlisted source snapshots, with canonical URL handling, content fingerprints, change detection and provenance. Live crawling remains disabled until source policy and network safety are separately reviewed.
