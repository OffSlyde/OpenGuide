const MAX_FIELD_LENGTH = 2000;
const TONES = new Set(["formal", "neutral"]);
const ALLOWED_FIELDS = new Set([
  "senderName", "recipientName", "purpose", "context",
  "requestedAction", "deadline", "reference", "tone"
]);

function readField(input, key) {
  const value = input[key];
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new Error("INVALID_FIELD_TYPE");
  const normalized = value.trim();
  if (normalized.length > MAX_FIELD_LENGTH) throw new Error("FIELD_TOO_LONG");
  return normalized;
}

/**
 * Prepare a correspondence draft from supplied facts only.
 * This skill never sends messages, invents dates, or fills unknown facts.
 */
export function composeCorrespondenceDraft(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, code: "INVALID_INPUT" };
  }
  if (Object.keys(input).some(key => !ALLOWED_FIELDS.has(key))) {
    return { ok: false, code: "UNSUPPORTED_FIELD" };
  }

  let fields;
  try {
    fields = Object.fromEntries([...ALLOWED_FIELDS].map(key => [key, readField(input, key)]));
  } catch (error) {
    return { ok: false, code: error.message || "INVALID_FIELD" };
  }

  const tone = fields.tone || "formal";
  if (!TONES.has(tone)) return { ok: false, code: "INVALID_TONE" };

  const missingFields = [];
  if (!fields.recipientName) missingFields.push("recipientName");
  if (!fields.senderName) missingFields.push("senderName");
  if (!fields.purpose) missingFields.push("purpose");
  if (!fields.context) missingFields.push("context");
  if (!fields.requestedAction) missingFields.push("requestedAction");

  const recipient = fields.recipientName || "[nom du destinataire]";
  const sender = fields.senderName || "[nom de l'expéditeur]";
  const purpose = fields.purpose || "[objet du courrier]";
  const greeting = tone === "formal"
    ? "Madame, Monsieur,"
    : (fields.recipientName ? `Bonjour ${recipient},` : "Bonjour,");

  const paragraphs = [
    greeting,
    fields.recipientName ? `À l'attention de : ${recipient}.` : "",
    `Je vous contacte au sujet de : ${purpose}.`,
    fields.reference ? `Référence communiquée : ${fields.reference}.` : "",
    fields.context || "[Préciser le contexte et les éléments factuels utiles.]",
    fields.requestedAction || "[Préciser l'action ou la réponse attendue.]",
    fields.deadline ? `Échéance souhaitée : ${fields.deadline}.` : "",
    "Je vous remercie par avance de votre retour.",
    tone === "formal" ? "Je vous prie d'agréer, Madame, Monsieur, mes salutations distinguées." : "Merci par avance pour votre retour.",
    sender
  ].filter(Boolean);

  return {
    ok: true,
    draft: {
      documentType: "correspondence",
      status: "draft",
      subject: `Objet : ${purpose}`,
      body: paragraphs.join("\n\n"),
      missingFields,
      warnings: missingFields.length
        ? ["Certaines informations sont absentes : compléter les champs entre crochets avant utilisation."]
        : [],
      requiresHumanReview: true,
      externalActionPerformed: false
    }
  };
}
