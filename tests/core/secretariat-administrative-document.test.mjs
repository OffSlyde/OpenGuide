import test from "node:test";
import assert from "node:assert/strict";
import { composeAdministrativeDocumentDraft } from "../../backend/skills/secretariat/administrative-document.mjs";

test("prépare une demande administrative avec les seuls faits fournis", () => {
  const result = composeAdministrativeDocumentDraft({
    documentType: "document_request", title: "Demande de copie de dossier",
    senderName: "Camille Martin", recipientName: "Service administratif",
    purpose: "Obtenir une copie du dossier",
    context: "Le dossier est nécessaire pour compléter une démarche.",
    facts: ["Le dossier concerne la période de janvier à mars."],
    requestedAction: "Transmettre une copie numérique.", reference: "DOS-2026-014"
  });
  assert.equal(result.ok, true);
  assert.match(result.draft.body, /janvier à mars/);
  assert.match(result.draft.body, /DOS-2026-014/);
  assert.deepEqual(result.draft.missingFields, []);
  assert.equal(result.draft.requiresHumanReview, true);
  assert.equal(result.draft.externalActionPerformed, false);
});

test("signale les éléments manquants sans inventer de faits", () => {
  const result = composeAdministrativeDocumentDraft({ documentType: "follow_up", title: "Relance de dossier" });
  assert.equal(result.ok, true);
  assert.deepEqual(result.draft.missingFields, ["senderName", "recipientName", "purpose", "contextOrFacts", "requestedAction"]);
  assert.match(result.draft.body, /\[à compléter\]/);
  assert.ok(result.draft.warnings.length >= 1);
});

test("accepte une note administrative sans action attendue", () => {
  const result = composeAdministrativeDocumentDraft({
    documentType: "administrative_note", title: "Note de suivi",
    context: "Le dossier est en cours de traitement."
  });
  assert.equal(result.ok, true);
  assert.equal(result.draft.missingFields.includes("requestedAction"), false);
});

test("refuse les champs inconnus, types incorrects et types de document non pris en charge", () => {
  assert.equal(composeAdministrativeDocumentDraft({ documentType: "x", title: "Test" }).code, "INVALID_DOCUMENT_TYPE");
  assert.equal(composeAdministrativeDocumentDraft({ documentType: "document_request", title: "Test", sendNow: true }).code, "UNSUPPORTED_FIELD");
  assert.equal(composeAdministrativeDocumentDraft({ documentType: "document_request", title: 42 }).code, "INVALID_FIELD_TYPE");
  assert.equal(composeAdministrativeDocumentDraft({ documentType: "document_request", title: "x".repeat(201) }).code, "FIELD_TOO_LONG");
  assert.equal(composeAdministrativeDocumentDraft(null).code, "INVALID_INPUT");
});

test("borne le nombre et la taille des faits", () => {
  assert.equal(composeAdministrativeDocumentDraft({
    documentType: "administrative_note", title: "Test", facts: Array(26).fill("fait")
  }).code, "INVALID_FACTS");
  assert.equal(composeAdministrativeDocumentDraft({
    documentType: "administrative_note", title: "Test", facts: ["x".repeat(1001)]
  }).code, "FIELD_TOO_LONG");
});

test("refuse un ton non pris en charge et garde un brouillon sans action externe", () => {
  assert.equal(composeAdministrativeDocumentDraft({
    documentType: "administrative_note", title: "Test", tone: "aggressive"
  }).code, "INVALID_TONE");
  const result = composeAdministrativeDocumentDraft({
    documentType: "document_transmission", title: "Transmission",
    facts: ["Pièce jointe mentionnée par l'utilisateur."]
  });
  assert.equal(result.ok, true);
  assert.equal(result.draft.status, "draft");
  assert.equal(result.draft.externalActionPerformed, false);
});
