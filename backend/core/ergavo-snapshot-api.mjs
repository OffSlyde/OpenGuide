import { createSourceRegistry } from "./ergavo-source-registry.mjs";
import { createSnapshotIngestor } from "./ergavo-snapshot-ingest.mjs";

const MAX_BODY_BYTES = 300_000;
const ALLOWED_FIELDS = new Set([
  "url", "title", "text", "metier", "publishedAt",
  "permissionConfirmed", "permissionBasis"
]);

function result(body, status = 200) {
  return { body, status };
}

/**
 * Authenticated, manual-only Snapshot API.
 * The caller must authenticate the user and construct a repository scoped to that user.
 * This endpoint never fetches the submitted URL.
 */
export async function handleSnapshotApi(request, { userId, repository } = {}) {
  if (typeof userId !== "string" || !userId || !repository) {
    return result({ error: "Connexion requise." }, 401);
  }

  const url = new URL(request.url);
  if (request.method === "GET" && url.pathname === "/api/snapshots") {
    const limit = Number(url.searchParams.get("limit") || 20);
    const offset = Number(url.searchParams.get("offset") || 0);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50 ||
        !Number.isInteger(offset) || offset < 0 || offset > 1_000_000) {
      return result({ error: "Pagination invalide. Limite : 1 à 50 résultats ; décalage maximal : 1 000 000." }, 400);
    }
    const snapshots = await repository.listSnapshots({ limit, offset });
    return result({ snapshots });
  }

  if (request.method === "DELETE" && url.pathname.startsWith("/api/snapshots/")) {
    let id;
    try { id = decodeURIComponent(url.pathname.slice("/api/snapshots/".length)); }
    catch { return result({ error: "Snapshot introuvable." }, 404); }
    if (!id || id.includes("/")) return result({ error: "Snapshot introuvable." }, 404);
    const deleted = await repository.deleteSnapshot(id);
    return deleted.changes ? result({ ok: true }) : result({ error: "Snapshot introuvable." }, 404);
  }

  if (request.method !== "POST" || url.pathname !== "/api/snapshots") {
    return result({ error: "Route introuvable." }, 404);
  }

  const declaredLength = request.headers.get("Content-Length");
  if (declaredLength !== null && /^\d+$/.test(declaredLength) && Number(declaredLength) > MAX_BODY_BYTES) {
    return result({ error: "Snapshot trop volumineux." }, 413);
  }

  // Read incrementally so requests without Content-Length cannot bypass the memory bound.
  const reader = request.body?.getReader();
  const chunks = [];
  let totalBytes = 0;
  if (reader) {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_BODY_BYTES) {
        await reader.cancel();
        return result({ error: "Snapshot trop volumineux." }, 413);
      }
      chunks.push(value);
    }
  }
  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const raw = new TextDecoder().decode(bytes);
  let body;
  try { body = JSON.parse(raw); } catch { return result({ error: "Corps JSON invalide." }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some(key => !ALLOWED_FIELDS.has(key))) {
    return result({ error: "Structure du snapshot invalide." }, 400);
  }
  if (body.permissionConfirmed !== true ||
      typeof body.permissionBasis !== "string" ||
      body.permissionBasis.trim().length < 10 ||
      body.permissionBasis.length > 500) {
    return result({ error: "Confirme que tu possèdes ce contenu ou que tu disposes des droits nécessaires, et précise la base de cette autorisation." }, 400);
  }

  let parsed;
  try { parsed = new URL(body.url); } catch { return result({ error: "URL de provenance invalide." }, 400); }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port || parsed.hash ||
      !parsed.hostname || parsed.hostname !== parsed.hostname.toLowerCase() ||
      !parsed.hostname.includes(".") || parsed.hostname.includes(":") ||
      /^(?:\d{1,3}\.){3}\d{1,3}$/.test(parsed.hostname) ||
      /\.(local|internal|test|example)$/i.test(parsed.hostname)) {
    return result({ error: "Utilise une URL HTTPS publique valide, sans identifiant ni port." }, 400);
  }

  if (typeof body.metier !== "string" || !/^[a-z0-9_-]{1,40}$/i.test(body.metier)) {
    return result({ error: "Métier invalide." }, 400);
  }

  const sourceId = "manual-" + userId;
  const registry = createSourceRegistry([{
    id: sourceId,
    name: "Source fournie manuellement par l'utilisateur",
    hosts: [parsed.hostname],
    metiers: [body.metier],
    sourceType: "reference",
    status: "approved",
    permissionStatus: "user-attested",
    robotsStatus: "not-applicable",
    license: body.permissionBasis.trim(),
    policyNotes: "Import manuel uniquement : aucun accès réseau ni crawler."
  }]);
  const ingestor = createSnapshotIngestor({ registry, repository, maxBytes: 250_000 });
  try {
    const ingested = await ingestor.ingest({
      sourceId,
      url: body.url,
      title: body.title,
      text: body.text,
      metier: body.metier,
      publishedAt: body.publishedAt ?? null,
      permissionBasis: body.permissionBasis.trim()
    });
    return result({ snapshot: ingested }, ingested.status === "created" ? 201 : 200);
  } catch (error) {
    if (error?.code === "SNAPSHOT_CONFLICT") {
      return result({ error: "Ce snapshot a été modifié simultanément. Recharge la dernière version avant de réessayer." }, 409);
    }
    if (error instanceof TypeError || error instanceof RangeError) {
      return result({ error: error.message }, 400);
    }
    if (/not approved/.test(error?.message || "")) return result({ error: "Source non autorisée." }, 403);
    throw error;
  }
}
