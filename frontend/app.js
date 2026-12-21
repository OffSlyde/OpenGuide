/*
 * OpenGuide — interface de conversation
 * Le navigateur communique avec le Worker API Cloudflare.
 */

const API_URL = "https://openguide-api.7dwmf9z454.workers.dev/api/chat";
const MAX_HISTORY = 12;

document.addEventListener("DOMContentLoaded", () => {
  const form = document.querySelector("#chat-form");
  const input = document.querySelector("#prompt");
  const sendButton = document.querySelector("#send-button");
  const log = document.querySelector("#chat-log");
  const status = document.querySelector("#chat-status");
  const history = [];

  if (!form || !input || !sendButton || !log || !status) return;

  function addMessage(role, content) {
    const article = document.createElement("article");
    article.className = `message ${role === "user" ? "user-message" : "assistant-message"}`;

    const avatar = document.createElement("div");
    avatar.className = "avatar";
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = role === "user" ? "Vous" : "O";

    const body = document.createElement("div");
    body.className = "message-content";

    if (role !== "user") {
      const author = document.createElement("div");
      author.className = "message-author";
      author.textContent = "OpenGuide";
      body.appendChild(author);
    }

    const paragraph = document.createElement("p");
    paragraph.textContent = content;
    body.appendChild(paragraph);

    article.append(avatar, body);
    log.appendChild(article);
    log.scrollTop = log.scrollHeight;
    return paragraph;
  }

  function setBusy(busy) {
    sendButton.disabled = busy;
    input.disabled = busy;
    sendButton.querySelector("span").textContent = busy ? "Réflexion…" : "Envoyer";
    status.classList.remove("error");
    status.textContent = busy
      ? "OpenGuide prépare une réponse…"
      : "Les réponses sont générées par un modèle IA hébergé sur Cloudflare.";
  }

  async function sendMessage(message) {
    history.push({ role: "user", content: message });
    const requestMessages = history.slice(-MAX_HISTORY);
    setBusy(true);
    addMessage("user", message);
    const pending = addMessage("assistant", "Je réfléchis…");

    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: requestMessages })
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || `Le serveur a répondu avec le code ${response.status}.`);
      }
      if (typeof data.answer !== "string" || !data.answer.trim()) {
        throw new Error("La réponse reçue est vide. Réessayez dans un instant.");
      }

      pending.textContent = data.answer;
      history.push({ role: "assistant", content: data.answer });
      while (history.length > MAX_HISTORY) history.shift();
    } catch (error) {
      pending.textContent = error.message === "Failed to fetch"
        ? "Je n’arrive pas à joindre le serveur. Vérifiez votre connexion et réessayez."
        : error.message || "Une erreur est survenue. Veuillez réessayer.";
      status.classList.add("error");
      status.textContent = "La réponse n’a pas pu être générée. Votre message n’a pas été enregistré sur un compte.";
    } finally {
      setBusy(false);
      input.disabled = false;
      input.focus();
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const message = input.value.trim();
    if (!message || sendButton.disabled) return;
    input.value = "";
    sendMessage(message);
  });

  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  console.info("OpenGuide est chargé.");
});
