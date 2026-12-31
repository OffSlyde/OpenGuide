const MAX_TEXT = 2000;
const MAX_FACTS = 25;
const DOCUMENT_TYPES = new Set([
  "administrative_note", "document_request", "document_transmission", "follow_up"
]);
const TONES = new Set(["formal", "neutral"]);
const ALLOWED_FIELDS = new Set([
  "documentType", "title", "senderName", "recipientName", "purpose",
  "context", "facts", "requestedAction", "deadline", "reference", "tone"
]);

function readText(value, { required = false, max = MAX_TEXT } = {}) {
  if (value === undefined || value === null) {
    if (required) throw new Error("MISSING_REQUIRED_FIELD");
    return "";
  }
  if (typeof value !== "string") throw new Error("INVALID_FIELD_TYPE");
  const normalized = value.trim();
  if (normalized.length > max) throw new Error("FIELD_TOO_LONG");
  if (required && !normalized) throw new Error("MISSING_REQUIRED_FIELD");
  return normalized;
}

function readFacts(value) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > MAX_FACTS) throw new Error("INVALID_FACTS");
  return value.map(item => readText(item, { required: true, max: 1000 }));
}

/**
 * Prepare a bounded administrative document draft using only user-supplied facts.
 * This function does not assert legal compliance or perform external actions.
 */
export function composeAdministrativeDocumentDraft(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, code: "INVALID_INPUT" };
  }
  if (Object.keys(input).some(key => !ALLOWED_FIELDS.has(key))) {
    return { ok: false, code: "UNSUPPORTED_FIELD" };
  }

  try {
    const documentType = readText(input.documentType, { required: true, max: 40 });
    if (!DOCUMENT_TYPES.has(documentType)) return { ok: false, code: "INVALID_DOCUMENT_TYPE" };
    const title = readText(input.title, { required: true, max: 200 });
    const senderName = readText(input.senderName, { max: 200 });
    const recipientName = readText(input.recipientName, { max: 200 });
    const purpose = readText(input.purpose, { max: 500 });
    const context = readText(input.context);
    const facts = readFacts(input.facts);
    const requestedAction = readText(input.requestedAction, { max: 1000 });
    const deadline = readText(input.deadline, { max: 100 });
    const reference = readText(input.reference, { max: 200 });
    const tone = readText(input.tone, { max: 20 }) || "formal";
    if (!TONES.has(tone)) return { ok: false, code: "INVALID_TONE" };

    const missingFields = [];
    if (!senderName) missingFields.push("senderName");
    if (!recipientName) missingFields.push("recipientName");
    if (!purpose) missingFields.push("purpose");
    if (!context && facts.length === 0) missingFields.push("contextOrFacts");
    if (!requestedAction && documentType !== "administrative_note") missingFields.push("requestedAction");

    const labels = {
      administrative_note: "Note administrative",
      document_request: "Demande de document",
      document_transmission: "Transmission de document",
      follow_up: "Relance administrative"
    };
    const greeting = tone === "formal" ? "Madame, Monsieur," :
      (recipientName ? `Bonjour ${recipientName},` : "Bonjour,");
    const factsSection = facts.length
      ? facts.map(fact => `- ${fact}`).join("\n")
      : "[Éléments factuels à compléter]";
    const body = [
      greeting,
      `Objet : ${title}`,
      `Émetteur : ${senderName || "[à compléter]"}`,
      `Destinataire : ${recipientName || "[à compléter]"}`,
      purpose ? `Motif : ${purpose}` : "Motif : [à préciser]",
      context || "Contexte : [à compléter]",
      `Éléments communiqués :\n${factsSection}`,
      reference ? `Référence : ${reference}` : "",
      requestedAction ? `Suite attendue : ${requestedAction}` :
        (documentType === "administrative_note" ? "" : "Suite attendue : [à préciser]"),
      deadline ? `Échéance indiquée : ${deadline}` : "",
      "Ce document est un brouillon préparatoire. Vérifier les informations, les pièces jointes et les règles applicables avant toute utilisation.",
      tone === "formal" ? "Je vous prie d'agréer, Madame, Monsieur, mes salutations distinguées." : "Cordialement,",
      senderName || "[Nom à compléter]"
    ].filter(Boolean).join("\n\n");

    return {
      ok: true,
      draft: {
        documentType,
        status: "draft",
        title: `${labels[documentType]} — ${title}`,
        body,
        missingFields,
        warnings: [
          ...(missingFields.length ? ["Des informations sont manquantes : compléter les champs signalés avant utilisation."] : []),
          "Le contenu n'est pas une validation juridique ou réglementaire ; vérifier les exigences applicables et les pièces justificatives."
        ],
        requiresHumanReview: true,
        externalActionPerformed: false
      }
    };
  } catch (error) {
    return { ok: false, code: error.message || "INVALID_INPUT" };
  }
}
