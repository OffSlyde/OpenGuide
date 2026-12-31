const MAX_TEXT = 2000;
const MAX_LIST_ITEMS = 30;
const ALLOWED_FIELDS = new Set([
  "meetingTitle", "meetingDate", "attendees", "topics",
  "decisions", "actionItems", "nextMeeting"
]);

function readText(value, field, { required = false, max = MAX_TEXT } = {}) {
  if (value === undefined || value === null) {
    if (required) throw new Error("MISSING_REQUIRED_FIELD");
    return "";
  }
  if (typeof value !== "string") throw new Error("INVALID_FIELD_TYPE");
  const text = value.trim();
  if (text.length > max) throw new Error("FIELD_TOO_LONG");
  if (required && !text) throw new Error("MISSING_REQUIRED_FIELD");
  return text;
}

function readTextList(value, field) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > MAX_LIST_ITEMS) throw new Error("INVALID_LIST");
  return value.map(item => readText(item, field, { required: true, max: 1000 }));
}

/**
 * Create a structured meeting-minutes draft from facts supplied by the user.
 * No attendees, decisions, owners, dates or actions are inferred.
 */
export function composeMeetingMinutesDraft(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, code: "INVALID_INPUT" };
  }
  if (Object.keys(input).some(key => !ALLOWED_FIELDS.has(key))) {
    return { ok: false, code: "UNSUPPORTED_FIELD" };
  }

  try {
    const meetingTitle = readText(input.meetingTitle, "meetingTitle", { required: true, max: 200 });
    const meetingDate = readText(input.meetingDate, "meetingDate", { max: 100 });
    const attendees = readTextList(input.attendees, "attendees");
    const topics = readTextList(input.topics, "topics");
    const decisions = readTextList(input.decisions, "decisions");
    const nextMeeting = readText(input.nextMeeting, "nextMeeting", { max: 300 });

    const rawActions = input.actionItems ?? [];
    if (!Array.isArray(rawActions) || rawActions.length > MAX_LIST_ITEMS) {
      return { ok: false, code: "INVALID_ACTION_ITEMS" };
    }
    const actionItems = rawActions.map(item => {
      if (!item || typeof item !== "object" || Array.isArray(item) ||
          Object.keys(item).some(key => !["task", "owner", "dueDate"].includes(key))) {
        throw new Error("INVALID_ACTION_ITEM");
      }
      const task = readText(item.task, "task", { required: true, max: 1000 });
      const owner = readText(item.owner, "owner", { max: 200 });
      const dueDate = readText(item.dueDate, "dueDate", { max: 100 });
      return { task, owner, dueDate };
    });

    const missingFields = [];
    if (!meetingDate) missingFields.push("meetingDate");
    if (attendees.length === 0) missingFields.push("attendees");
    if (topics.length === 0) missingFields.push("topics");
    if (decisions.length === 0) missingFields.push("decisions");
    if (actionItems.length === 0) missingFields.push("actionItems");

    const sections = [
      "# Compte rendu de réunion",
      `## Réunion\n${meetingTitle}`,
      `## Date\n${meetingDate || "[Date à compléter]"}`,
      `## Participants\n${attendees.length ? attendees.map(name => `- ${name}`).join("\n") : "- [Participants à compléter]"}`,
      `## Sujets abordés\n${topics.length ? topics.map(topic => `- ${topic}`).join("\n") : "- [Sujets à compléter]"}`,
      `## Décisions\n${decisions.length ? decisions.map(decision => `- ${decision}`).join("\n") : "- [Décisions à compléter]"}`,
      `## Actions à suivre\n${actionItems.length ? actionItems.map(action => `- ${action.task}${action.owner ? ` — Responsable : ${action.owner}` : " — Responsable : [à préciser]"}${action.dueDate ? ` — Échéance : ${action.dueDate}` : " — Échéance : [à préciser]"}`).join("\n") : "- [Actions à compléter]"}`,
      `## Prochaine réunion\n${nextMeeting || "[Date ou modalité à préciser]"}`
    ];

    return {
      ok: true,
      draft: {
        documentType: "meeting_minutes",
        status: "draft",
        title: `Compte rendu — ${meetingTitle}`,
        body: sections.join("\n\n"),
        meeting: { meetingTitle, meetingDate, attendees, topics, decisions, actionItems, nextMeeting },
        missingFields,
        warnings: missingFields.length
          ? ["Des informations sont absentes : compléter les sections signalées avant diffusion."]
          : [],
        requiresHumanReview: true,
        externalActionPerformed: false
      }
    };
  } catch (error) {
    return { ok: false, code: error.message || "INVALID_INPUT" };
  }
}
