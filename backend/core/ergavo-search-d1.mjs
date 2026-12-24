import { normalizeSearchDocument } from "./ergavo-search.mjs";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

function scopeKey(organizationId) {
  if (organizationId === undefined || organizationId === null) return "public";
  if (typeof organizationId !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(organizationId)) {
    throw new TypeError("invalid organizationId");
  }
  return "org:" + organizationId;
}

function mapRow(row) {
  if (!row) return null;
  let tags;
  try { tags = JSON.parse(row.tags_json); } catch { throw new Error("Stored search document has invalid tags_json"); }
  return {
    id: row.document_id,
    title: row.title,
    text: row.body_text,
    url: row.url,
    metier: row.metier,
    tags,
    collectedAt: row.collected_at,
    publishedAt: row.published_at,
    sourceStatus: row.source_status,
    sourceType: row.source_type
  };
}

/**
 * D1-backed document repository.
 *
 * Public documents use scope_key="public". Organization documents use
 * scope_key="org:<organizationId>" and are never returned by public queries.
 * This adapter performs no DDL and never creates or migrates tables.
 */
export function createD1SearchRepository(db) {
  if (!db || typeof db.prepare !== "function") throw new TypeError("A Cloudflare D1-compatible database is required");

  return Object.freeze({
    async upsert(input, options = {}) {
      const doc = normalizeSearchDocument(input);
      if (!doc) throw new TypeError("invalid search document");
      if (doc.sourceStatus === "restricted") throw new TypeError("restricted documents cannot be indexed");
      const scope = scopeKey(options.organizationId);
      const sql = `INSERT INTO ergavo_search_documents
        (scope_key, document_id, title, body_text, url, metier, tags_json, collected_at, published_at, source_status, source_type)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(scope_key, document_id) DO UPDATE SET
          title=excluded.title, body_text=excluded.body_text, url=excluded.url,
          metier=excluded.metier, tags_json=excluded.tags_json,
          collected_at=excluded.collected_at, published_at=excluded.published_at,
          source_status=excluded.source_status, source_type=excluded.source_type`;
      const result = await db.prepare(sql).bind(scope, doc.id, doc.title, doc.text, doc.url,
        doc.metier, JSON.stringify(doc.tags), doc.collectedAt, doc.publishedAt,
        doc.sourceStatus, doc.sourceType).run();
      return { id: doc.id, scope, changes: result?.meta?.changes ?? null };
    },

    async get(id, options = {}) {
      if (typeof id !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(id)) return null;
      const row = await db.prepare(
        "SELECT document_id,title,body_text,url,metier,tags_json,collected_at,published_at,source_status,source_type FROM ergavo_search_documents WHERE scope_key=? AND document_id=?"
      ).bind(scopeKey(options.organizationId), id).first();
      return mapRow(row);
    },

    async list(options = {}) {
      const scope = scopeKey(options.organizationId);
      const limit = Number.isInteger(options.limit) ? Math.min(Math.max(options.limit, 1), MAX_LIMIT) : DEFAULT_LIMIT;
      const offset = Number.isInteger(options.offset) ? Math.max(options.offset, 0) : 0;
      const metier = typeof options.metier === "string" && /^[a-z0-9_-]{1,40}$/i.test(options.metier)
        ? options.metier : null;
      const sql = metier
        ? "SELECT document_id,title,body_text,url,metier,tags_json,collected_at,published_at,source_status,source_type FROM ergavo_search_documents WHERE scope_key=? AND metier=? ORDER BY collected_at DESC, document_id ASC LIMIT ? OFFSET ?"
        : "SELECT document_id,title,body_text,url,metier,tags_json,collected_at,published_at,source_status,source_type FROM ergavo_search_documents WHERE scope_key=? ORDER BY collected_at DESC, document_id ASC LIMIT ? OFFSET ?";
      const statement = db.prepare(sql);
      const result = metier
        ? await statement.bind(scope, metier, limit, offset).all()
        : await statement.bind(scope, limit, offset).all();
      return (result?.results || []).map(mapRow);
    },

    async delete(id, options = {}) {
      if (typeof id !== "string" || !/^[A-Za-z0-9._:-]{1,128}$/.test(id)) return { changes: 0 };
      const result = await db.prepare(
        "DELETE FROM ergavo_search_documents WHERE scope_key=? AND document_id=?"
      ).bind(scopeKey(options.organizationId), id).run();
      return { changes: result?.meta?.changes ?? 0 };
    }
  });
}
