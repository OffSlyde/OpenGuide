import test from "node:test";
import assert from "node:assert/strict";
import { composeMeetingMinutesDraft } from "../../backend/skills/secretariat/meeting-minutes.mjs";

test("prépare un compte rendu structuré à partir des informations fournies", () => {
  const result = composeMeetingMinutesDraft({
    meetingTitle: "Réunion hebdomadaire",
    meetingDate: "2026-12-30",
    attendees: ["Camille", "Alex"],
    topics: ["Planning du chantier"],
    decisions: ["Conserver le planning actuel"],
    actionItems: [{ task: "Envoyer le planning actualisé", owner: "Camille", dueDate: "2027-01-05" }],
    nextMeeting: "2027-01-06"
  });
  assert.equal(result.ok, true);
  assert.equal(result.draft.status, "draft");
  assert.match(result.draft.body, /Planning du chantier/);
  assert.match(result.draft.body, /Responsable : Camille/);
  assert.deepEqual(result.draft.missingFields, []);
  assert.equal(result.draft.requiresHumanReview, true);
  assert.equal(result.draft.externalActionPerformed, false);
});

test("signale les informations absentes sans inventer de contenu", () => {
  const result = composeMeetingMinutesDraft({ meetingTitle: "Point d'équipe" });
  assert.equal(result.ok, true);
  assert.deepEqual(result.draft.missingFields, [
    "meetingDate", "attendees", "topics", "decisions", "actionItems"
  ]);
  assert.match(result.draft.body, /\[Participants à compléter\]/);
  assert.match(result.draft.body, /\[Date à compléter\]/);
});

test("autorise les champs facultatifs vides sur une action et indique les éléments à préciser", () => {
  const result = composeMeetingMinutesDraft({
    meetingTitle: "Point projet",
    actionItems: [{ task: "Préparer le dossier" }]
  });
  assert.equal(result.ok, true);
  assert.match(result.draft.body, /Responsable : \[à préciser\]/);
  assert.match(result.draft.body, /Échéance : \[à préciser\]/);
});

test("refuse les champs inconnus, les types incorrects et les actions mal formées", () => {
  assert.equal(composeMeetingMinutesDraft({ meetingTitle: "Test", sendEmail: true }).code, "UNSUPPORTED_FIELD");
  assert.equal(composeMeetingMinutesDraft({ meetingTitle: 123 }).code, "INVALID_FIELD_TYPE");
  assert.equal(composeMeetingMinutesDraft({ meetingTitle: "Test", attendees: "Camille" }).code, "INVALID_LIST");
  assert.equal(composeMeetingMinutesDraft({ meetingTitle: "Test", actionItems: [{ owner: "Camille" }] }).code, "MISSING_REQUIRED_FIELD");
  assert.equal(composeMeetingMinutesDraft({ meetingTitle: "Test", actionItems: [{ task: "x", extra: true }] }).code, "INVALID_ACTION_ITEM");
  assert.equal(composeMeetingMinutesDraft(null).code, "INVALID_INPUT");
});

test("borne la taille des champs et le nombre d'éléments", () => {
  assert.equal(composeMeetingMinutesDraft({ meetingTitle: "x".repeat(201) }).code, "FIELD_TOO_LONG");
  assert.equal(composeMeetingMinutesDraft({ meetingTitle: "Test", topics: Array(31).fill("Sujet") }).code, "INVALID_LIST");
});
