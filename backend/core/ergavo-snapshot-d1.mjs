const ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
const METIER_PATTERN = /^[a-z0-9_-]{1,40}$/i;

function scopeKey({ organizationId, userId } = {}) {
  if (organizationId !== undefined && organizationId !== null && userId !== undefined && userId !== null) {
    throw new TypeError("choose either organizationId or userId");
  }
  if (userId !== undefined && userId !== null) {
    if (typeof userId !== "string" || !ID_PATTERN.test(userId)) throw new TypeError("invalid userId");
    return "user:" + userId;
  }
  if (organizationId === undefined || organizationId === null) return "public";
  if (typeof organizationId !== "string" || !ID_PATTERN.test(organizationId)) {
    throw new TypeError("invalid organizationId");
  }
  return "org:" + organizationId;
}

function validateKey(sourceId, url, metier) {
  if (typeof sourceId !== "string" || !ID_PATTERN.test(sourceId)) throw new TypeError("invalid sourceId");
  if (typeof url !== "string" || url.length > 2048) throw new TypeError("invalid canonicalUrl");
  let parsed;
  try { parsed = new URL(url); } catch { throw new TypeError("invalid canonicalUrl"); }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port || parsed.hash ||
      !parsed.hostname || parsed.hostname !== parsed.hostname.toLowerCase() ||
      /^(?:\d{1,3}\.){3}\d{1,3}$/.test(parsed.hostname) ||
      /\.(local|internal|test|example)$/i.test(parsed.hostname)) {
    throw new TypeError("invalid canonicalUrl");
  }
  if (typeof metier !== "string" || !METIER_PATTERN.test(metier)) throw new TypeError("invalid metier");
}

function mapRow(row) {
  if (!row) return null;
  return {
    id: row.snapshot_id,
    sourceId: row.source_id,
    url: row.canonical_url,
    host: row.host,
    title: row.title,
    text: row.body_text,
    metier: row.metier,
    collectedAt: row.collected_at,
    publishedAt: row.published_at,
    contentHash: row.content_hash,
    previousContentHash: row.previous_content_hash,
    revision: row.revision,
    sourceStatus: row.source_status,
    permissionBasis: row.permission_basis
  };
}

/**
 * D1 persistence for controlled snapshots. The organization scope is fixed when
 * the repository is constructed; do not derive it from request body/client input.
 * This adapter performs no DDL or migrations.
 */
export function createD1SnapshotRepository(db, options = {}) {
  if (!db || typeof db.prepare !== "function") throw new TypeError("A Cloudflare D1-compatible database is required");
  const scope = scopeKey(options);
  const ownerUserId = options.userId ?? null;

  return Object.freeze({
    async getSnapshot(sourceId, canonicalUrl, metier) {
      validateKey(sourceId, canonicalUrl, metier);
      const row = await db.prepare(
        "SELECT snapshot_id,source_id,canonical_url,host,title,body_text,metier,collected_at,published_at,content_hash,previous_content_hash,revision,source_status,permission_basis FROM ergavo_snapshots WHERE scope_key=? AND source_id=? AND canonical_url=? AND metier=?"
      ).bind(scope, sourceId, canonicalUrl, metier).first();
      return mapRow(row);
    },

    async upsertSnapshot(record) {
      if (!record || typeof record !== "object" || Array.isArray(record)) throw new TypeError("invalid snapshot record");
      validateKey(record.sourceId, record.url, record.metier);
      const parsedUrl = new URL(record.url);
      if (typeof record.id !== "string" || !ID_PATTERN.test(record.id) ||
          typeof record.host !== "string" || record.host !== parsedUrl.hostname ||
          new TextEncoder().encode(record.text ?? "").byteLength > 250_000 ||
          typeof record.title !== "string" || !record.title.trim() ||
          typeof record.text !== "string" || !record.text.trim() ||
          typeof record.permissionBasis !== "string" || record.permissionBasis.trim().length < 10 || record.permissionBasis.length > 500 ||
          typeof record.contentHash !== "string" || !/^[a-f0-9]{64}$/.test(record.contentHash) ||
          (record.previousContentHash !== null && !/^[a-f0-9]{64}$/.test(record.previousContentHash)) ||
          !Number.isInteger(record.revision) || record.revision < 1 ||
          typeof record.collectedAt !== "string" || !Number.isFinite(Date.parse(record.collectedAt)) ||
          (record.publishedAt !== null && (!Number.isFinite(Date.parse(record.publishedAt)) || typeof record.publishedAt !== "string")) ||
          record.sourceStatus !== "unverified") throw new TypeError("invalid snapshot record");
      const result = await db.prepare(
        `INSERT INTO ergavo_snapshots
          (scope_key,owner_user_id,snapshot_id,source_id,canonical_url,host,title,body_text,metier,collected_at,published_at,content_hash,previous_content_hash,revision,source_status,permission_basis)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(scope_key,source_id,canonical_url,metier) DO UPDATE SET
            snapshot_id=excluded.snapshot_id,host=excluded.host,title=excluded.title,
            body_text=excluded.body_text,collected_at=excluded.collected_at,
            published_at=excluded.published_at,content_hash=excluded.content_hash,
            previous_content_hash=excluded.previous_content_hash,revision=excluded.revision,
            source_status=excluded.source_status,permission_basis=excluded.permission_basis
          WHERE ergavo_snapshots.content_hash IS excluded.previous_content_hash`
      ).bind(scope, ownerUserId, record.id, record.sourceId, record.url, record.host, record.title,
        record.text, record.metier, record.collectedAt, record.publishedAt,
        record.contentHash, record.previousContentHash, record.revision, record.sourceStatus, record.permissionBasis).run();
      const changes = result?.meta?.changes ?? null;
      if (changes === 0) {
        const conflict = new Error("snapshot changed since it was read; retry from the latest revision");
        conflict.code = "SNAPSHOT_CONFLICT";
        throw conflict;
      }
      return { id: record.id, scope, changes };
    },

    async listSnapshots(options = {}) {
      const limit = Number.isInteger(options.limit) ? Math.min(Math.max(options.limit, 1), 50) : 20;
      const offset = Number.isInteger(options.offset) ? Math.max(options.offset, 0) : 0;
      const result = await db.prepare(
        "SELECT snapshot_id,source_id,canonical_url,host,title,substr(body_text,1,240) AS body_text,metier,collected_at,published_at,content_hash,previous_content_hash,revision,source_status FROM ergavo_snapshots WHERE scope_key=? ORDER BY collected_at DESC, snapshot_id ASC LIMIT ? OFFSET ?"
      ).bind(scope, limit, offset).all();
      return (result?.results || []).map(mapRow);
    },

    async deleteSnapshot(snapshotId) {
      if (typeof snapshotId !== "string" || !ID_PATTERN.test(snapshotId)) return { changes: 0 };
      const result = await db.prepare(
        "DELETE FROM ergavo_snapshots WHERE scope_key=? AND snapshot_id=?"
      ).bind(scope, snapshotId).run();
      return { changes: result?.meta?.changes ?? 0 };
    }
  });
}
