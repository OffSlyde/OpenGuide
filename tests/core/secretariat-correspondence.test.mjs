import test from "node:test";
import assert from "node:assert/strict";
import { composeCorrespondenceDraft } from "../../backend/skills/secretariat/correspondence.mjs";

test("prépare un courrier avec uniquement les informations fournies", () => {
  const result = composeCorrespondenceDraft({
    senderName: "Camille Martin",
    recipientName: "Service facturation",
    purpose: "Demande de duplicata de facture",
    context: "La facture de mars ne figure pas dans notre dossier.",
    requestedAction: "Merci de nous transmettre un duplicata.",
    reference: "Compte client 12345",
    tone: "formal"
  });
  assert.equal(result.ok, true);
  assert.match(result.draft.subject, /duplicata de facture/);
  assert.match(result.draft.body, /facture de mars/);
  assert.match(result.draft.body, /Compte client 12345/);
  assert.deepEqual(result.draft.missingFields, []);
  assert.equal(result.draft.requiresHumanReview, true);
  assert.equal(result.draft.externalActionPerformed, false);
});

test("signale les informations manquantes sans les inventer", () => {
  const result = composeCorrespondenceDraft({ purpose: "Suivi de dossier" });
  assert.equal(result.ok, true);
  assert.deepEqual(result.draft.missingFields, [
    "recipientName", "senderName", "context", "requestedAction"
  ]);
  assert.match(result.draft.body, /\[nom du destinataire\]/);
  assert.match(result.draft.body, /\[Préciser le contexte/);
  assert.equal(result.draft.warnings.length, 1);
});

test("permet une formulation neutre et conserve le statut de brouillon", () => {
  const result = composeCorrespondenceDraft({
    senderName: "Camille",
    recipientName: "Alex",
    purpose: "Organisation de réunion",
    context: "Nous devons fixer une date.",
    requestedAction: "Proposer deux créneaux.",
    tone: "neutral"
  });
  assert.equal(result.ok, true);
  assert.match(result.draft.body, /^Bonjour Alex,/);
  assert.equal(result.draft.status, "draft");
  assert.equal(result.draft.externalActionPerformed, false);
});

test("refuse les champs inconnus, les types incorrects et les textes trop longs", () => {
  assert.equal(composeCorrespondenceDraft({ purpose: "Test", sendNow: true }).code, "UNSUPPORTED_FIELD");
  assert.equal(composeCorrespondenceDraft({ purpose: 42 }).code, "INVALID_FIELD_TYPE");
  assert.equal(composeCorrespondenceDraft({ purpose: "x".repeat(2001) }).code, "FIELD_TOO_LONG");
  assert.equal(composeCorrespondenceDraft({ purpose: "Test", tone: "aggressive" }).code, "INVALID_TONE");
  assert.equal(composeCorrespondenceDraft(null).code, "INVALID_INPUT");
});
