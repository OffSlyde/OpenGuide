const isRecord = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const validId = value => typeof value === "string" && value.trim().length > 0 && value.length <= 100;
const validTimestamp = value => value === undefined || value === null ||
  (typeof value === "number" && Number.isFinite(value) && value >= 0) ||
  (typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value)));

function validateHistory(history) {
  if (!Array.isArray(history) || history.length > 20) return false;
  const ids = new Set();
  for (const version of history) {
    if (!isRecord(version) || !validId(version.id) ||
        typeof version.title !== "string" || version.title.trim().length < 1 || version.title.length > 120 ||
        typeof version.body !== "string" || version.body.length > 2_000_000 ||
        version.savedAt === undefined || version.savedAt === null || !validTimestamp(version.savedAt) || ids.has(version.id)) return false;
    ids.add(version.id);
  }
  return true;
}

/**
 * Validate the complete account workspace payload before creating any D1 statements.
 * IDs and project references are checked as a set so duplicate or orphaned records
 * cannot be silently accepted by the synchronization layer.
 */
export function validateWorkspaceSyncPayload(body) {
  if (!isRecord(body) || !Array.isArray(body.projects) || !Array.isArray(body.documents) ||
      !Array.isArray(body.deletions) || body.projects.length > 500 ||
      body.documents.length > 5000 || body.deletions.length > 5500 ||
      !Number.isInteger(body.baseRevision) || body.baseRevision < 0) {
    return { ok: false, code: "INVALID_WORKSPACE_PAYLOAD" };
  }

  const projectIds = new Set();
  for (const project of body.projects) {
    if (!isRecord(project) || !validId(project.id) ||
        typeof project.name !== "string" || project.name.trim().length < 2 || project.name.length > 120 ||
        (project.description !== undefined && (typeof project.description !== "string" || project.description.length > 500)) ||
        !validTimestamp(project.createdAt) || !validTimestamp(project.updatedAt) ||
        projectIds.has(project.id)) {
      return { ok: false, code: "INVALID_WORKSPACE_PROJECT" };
    }
    projectIds.add(project.id);
  }

  const documentIds = new Set();
  for (const document of body.documents) {
    if (!isRecord(document) || !validId(document.id) ||
        typeof document.title !== "string" || document.title.trim().length < 1 || document.title.length > 120 ||
        typeof document.body !== "string" || document.body.length > 2_000_000 ||
        (document.projectId !== undefined && document.projectId !== "" &&
          (typeof document.projectId !== "string" || !projectIds.has(document.projectId))) ||
        (document.history !== undefined && !validateHistory(document.history)) ||
        !validTimestamp(document.createdAt) || !validTimestamp(document.updatedAt) ||
        documentIds.has(document.id)) {
      return { ok: false, code: "INVALID_WORKSPACE_DOCUMENT" };
    }
    documentIds.add(document.id);
  }

  const deletionKeys = new Set();
  for (const deletion of body.deletions) {
    if (!isRecord(deletion) || !["project", "document"].includes(deletion.itemType) ||
        !validId(deletion.itemId) || deletion.deletedAt === undefined || deletion.deletedAt === null || !validTimestamp(deletion.deletedAt)) {
      return { ok: false, code: "INVALID_WORKSPACE_DELETION" };
    }
    const key = deletion.itemType + ":" + deletion.itemId;
    if (deletionKeys.has(key)) return { ok: false, code: "DUPLICATE_WORKSPACE_DELETION" };
    deletionKeys.add(key);
  }

  return { ok: true };
}
