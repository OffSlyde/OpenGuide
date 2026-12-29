import test from "node:test";
import assert from "node:assert/strict";
import { validateWorkspaceSyncPayload } from "../../backend/core/workspace-validation.mjs";

const validPayload = () => ({
  baseRevision: 3,
  projects: [{
    id: "project-1", name: "Dossier client", description: "Notes de travail",
    createdAt: 1767000000000, updatedAt: 1767000001000
  }],
  documents: [{
    id: "document-1", projectId: "project-1", title: "Compte rendu",
    body: "Contenu du document",
    history: [{ id: "version-1", title: "Ancienne version", body: "Texte précédent", savedAt: 1767000000000 }],
    createdAt: 1767000000000, updatedAt: 1767000001000
  }],
  deletions: [{ itemType: "document", itemId: "document-old", deletedAt: 1767000001000 }]
});

test("accepts a complete workspace payload with project, document history and deletion marker", () => {
  assert.deepEqual(validateWorkspaceSyncPayload(validPayload()), { ok: true });
});

test("rejects duplicate project and document identifiers", () => {
  const duplicateProject = validPayload();
  duplicateProject.projects.push({ ...duplicateProject.projects[0], name: "Autre projet" });
  assert.equal(validateWorkspaceSyncPayload(duplicateProject).code, "INVALID_WORKSPACE_PROJECT");

  const duplicateDocument = validPayload();
  duplicateDocument.documents.push({ ...duplicateDocument.documents[0], title: "Copie" });
  assert.equal(validateWorkspaceSyncPayload(duplicateDocument).code, "INVALID_WORKSPACE_DOCUMENT");
});

test("rejects documents linked to projects absent from the same workspace payload", () => {
  const payload = validPayload();
  payload.documents[0].projectId = "unknown-project";
  assert.equal(validateWorkspaceSyncPayload(payload).code, "INVALID_WORKSPACE_DOCUMENT");
});

test("rejects malformed or oversized document history entries", () => {
  const malformed = validPayload();
  malformed.documents[0].history = [{ id: "v1", title: "Version", body: 42, savedAt: 1767000000000 }];
  assert.equal(validateWorkspaceSyncPayload(malformed).code, "INVALID_WORKSPACE_DOCUMENT");

  const oversized = validPayload();
  oversized.documents[0].history = Array.from({ length: 21 }, (_, i) => ({
    id: "v" + i, title: "Version", body: "Texte", savedAt: 1767000000000
  }));
  assert.equal(validateWorkspaceSyncPayload(oversized).code, "INVALID_WORKSPACE_DOCUMENT");

  const duplicateVersion = validPayload();
  duplicateVersion.documents[0].history.push({ ...duplicateVersion.documents[0].history[0] });
  assert.equal(validateWorkspaceSyncPayload(duplicateVersion).code, "INVALID_WORKSPACE_DOCUMENT");
});

test("rejects duplicate or malformed deletion markers", () => {
  const duplicate = validPayload();
  duplicate.deletions.push({ ...duplicate.deletions[0] });
  assert.equal(validateWorkspaceSyncPayload(duplicate).code, "DUPLICATE_WORKSPACE_DELETION");

  const malformed = validPayload();
  malformed.deletions[0].itemType = "account";
  assert.equal(validateWorkspaceSyncPayload(malformed).code, "INVALID_WORKSPACE_DELETION");
});

test("rejects invalid revision and non-object payloads", () => {
  assert.equal(validateWorkspaceSyncPayload(null).code, "INVALID_WORKSPACE_PAYLOAD");
  const invalidRevision = validPayload();
  invalidRevision.baseRevision = -1;
  assert.equal(validateWorkspaceSyncPayload(invalidRevision).code, "INVALID_WORKSPACE_PAYLOAD");
});

test("rejects workspace history and deletion markers without required timestamps", () => {
  const missingHistoryTimestamp = validPayload();
  delete missingHistoryTimestamp.documents[0].history[0].savedAt;
  assert.equal(validateWorkspaceSyncPayload(missingHistoryTimestamp).code, "INVALID_WORKSPACE_DOCUMENT");

  const missingDeletionTimestamp = validPayload();
  delete missingDeletionTimestamp.deletions[0].deletedAt;
  assert.equal(validateWorkspaceSyncPayload(missingDeletionTimestamp).code, "INVALID_WORKSPACE_DELETION");
});
