/* OpenGuide — prototype de l'espace de travail */
const API_URL = "https://openguide-api.7dwmf9z454.workers.dev/api/chat";
const MAX_HISTORY = 12;
const DOC_KEY = "openguide.documents.v1";
let toastTimer;

document.addEventListener("DOMContentLoaded", () => {
  const views = [...document.querySelectorAll(".view")];
  const navItems = [...document.querySelectorAll(".nav-item[data-view]")];
  const sectionName = document.querySelector("#current-section");
  const sidebar = document.querySelector("#sidebar");
  const toast = document.querySelector("#toast");

  function notify(message) {
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
  }
  function navigate(name) {
    const target = document.querySelector("#view-" + name);
    if (!target) return;
    views.forEach(view => view.classList.toggle("active", view === target));
    navItems.forEach(item => item.classList.toggle("active", item.dataset.view === name));
    const active = navItems.find(item => item.dataset.view === name);
    sectionName.textContent = active ? active.querySelector("span:nth-child(2)")?.textContent || "OpenGuide" : "OpenGuide";
    sidebar.classList.remove("open");
    window.scrollTo({top:0,behavior:"smooth"});
  }
  navItems.forEach(item => item.addEventListener("click", () => navigate(item.dataset.view)));
  document.querySelectorAll("[data-go]").forEach(button => button.addEventListener("click", () => navigate(button.dataset.go)));
  document.querySelector("#mobile-menu")?.addEventListener("click", () => sidebar.classList.toggle("open"));
  document.addEventListener("click", event => {
    if (window.innerWidth <= 760 && sidebar.classList.contains("open") && !sidebar.contains(event.target) && !event.target.closest("#mobile-menu")) sidebar.classList.remove("open");
  });

  // Assistant IA — conserve l'API existante.
  const form = document.querySelector("#chat-form");
  const input = document.querySelector("#prompt");
  const sendButton = document.querySelector("#send-button");
  const log = document.querySelector("#chat-log");
  const status = document.querySelector("#chat-status");
  const history = [];
  if (form && input && sendButton && log && status) {
    function addMessage(role, content) {
      const article = document.createElement("article");
      article.className = "message " + (role === "user" ? "user-message" : "assistant-message");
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
      if (!busy) status.textContent = "Les réponses sont générées par un modèle IA hébergé sur Cloudflare.";
    }
    async function sendMessage(message) {
      history.push({role:"user",content:message});
      setBusy(true);
      addMessage("user",message);
      const pending = addMessage("assistant","Je réfléchis…");
      try {
        const response = await fetch(API_URL,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({messages:history.slice(-MAX_HISTORY)})});
        const data = await response.json().catch(()=>({}));
        if (!response.ok) throw new Error(data.error || "Le serveur a répondu avec le code " + response.status + ".");
        if (typeof data.answer !== "string" || !data.answer.trim()) throw new Error("La réponse reçue est vide. Réessayez.");
        pending.textContent = data.answer;
        history.push({role:"assistant",content:data.answer});
        while(history.length > MAX_HISTORY) history.shift();
      } catch(error) {
        pending.textContent = error.message === "Failed to fetch" ? "Impossible de joindre le serveur. Vérifiez votre connexion et réessayez." : error.message || "Une erreur est survenue.";
        status.classList.add("error");
        status.textContent = "La réponse n’a pas pu être générée.";
      } finally {
        setBusy(false);
        input.focus();
      }
    }
    form.addEventListener("submit",event => {
      event.preventDefault();
      const message = input.value.trim();
      if (!message || sendButton.disabled) return;
      input.value = "";
      sendMessage(message);
    });
    input.addEventListener("keydown",event => {
      if(event.key === "Enter" && !event.shiftKey){event.preventDefault();form.requestSubmit();}
    });
    document.querySelectorAll("[data-prompt]").forEach(button => button.addEventListener("click",() => {
      navigate("assistant");
      input.value = button.dataset.prompt;
      input.focus();
    }));
  }

  // Documents : brouillons stockés sur cet appareil uniquement.
  const titleInput = document.querySelector("#document-title");
  const bodyInput = document.querySelector("#document-body");
  const list = document.querySelector("#document-list");
  const count = document.querySelector("#document-count");
  const saveButton = document.querySelector("#save-document");
  const askDocumentAI = document.querySelector("#ask-document-ai");
  const editorStatus = document.querySelector("#editor-status");
  const recent = document.querySelector("#recent-documents");
  let documents = readDocuments();
  let activeId = null;

  function readDocuments() {
    try { const value = JSON.parse(localStorage.getItem(DOC_KEY) || "[]"); return Array.isArray(value) ? value : []; }
    catch { return []; }
  }
  function persistDocuments() {
    try { localStorage.setItem(DOC_KEY,JSON.stringify(documents)); return true; }
    catch { notify("Stockage local indisponible sur cet appareil."); return false; }
  }
  function dateLabel(value) {
    try { return new Intl.DateTimeFormat("fr-FR",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"}).format(new Date(value)); }
    catch { return ""; }
  }
  function renderDocuments() {
    count.textContent = documents.length + (documents.length > 1 ? " éléments" : " élément");
    list.replaceChildren();
    if (!documents.length) {
      const empty = document.createElement("div"); empty.className="empty-state";
      empty.innerHTML="<span>▤</span><strong>Votre espace est vide</strong><small>Créez un document pour commencer.</small>";
      list.appendChild(empty);
    } else {
      [...documents].sort((a,b)=>b.updatedAt-a.updatedAt).forEach(doc=>{
        const button=document.createElement("button");button.className="doc-item"+(doc.id===activeId?" active":"");
        const icon=document.createElement("span");icon.textContent="▤";
        const text=document.createElement("div");
        const title=document.createElement("strong");title.textContent=doc.title||"Document sans titre";
        const date=document.createElement("small");date.textContent=dateLabel(doc.updatedAt);
        text.append(title,date);button.append(icon,text);
        button.addEventListener("click",()=>openDocument(doc.id));list.appendChild(button);
      });
    }
    if(recent){
      recent.replaceChildren();
      if(!documents.length){
        const empty=document.createElement("div");empty.className="empty-state";
        empty.innerHTML="<span>▤</span><strong>Aucun document pour le moment</strong><small>Créez votre premier document pour le retrouver ici.</small>";recent.appendChild(empty);
      }else{
        [...documents].sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,3).forEach(doc=>{
          const button=document.createElement("button");button.className="doc-item";
          const icon=document.createElement("span");icon.textContent="▤";
          const text=document.createElement("div");const title=document.createElement("strong");title.textContent=doc.title||"Document sans titre";
          const date=document.createElement("small");date.textContent=dateLabel(doc.updatedAt);text.append(title,date);button.append(icon,text);
          button.addEventListener("click",()=>{navigate("documents");openDocument(doc.id);});recent.appendChild(button);
        });
      }
    }
  }
  function openDocument(id) {
    const doc=documents.find(item=>item.id===id);if(!doc)return;
    activeId=id;titleInput.disabled=false;bodyInput.disabled=false;saveButton.disabled=false;if(askDocumentAI)askDocumentAI.disabled=false;
    titleInput.value=doc.title;bodyInput.value=doc.body;editorStatus.textContent="Dernière modification : "+dateLabel(doc.updatedAt);
    renderDocuments();
  }
  function saveCurrentDocument(showMessage=true) {
    if(!activeId)return;
    const doc=documents.find(item=>item.id===activeId);if(!doc)return;
    doc.title=titleInput.value.trim()||"Document sans titre";doc.body=bodyInput.value;doc.updatedAt=Date.now();
    if(persistDocuments()){editorStatus.textContent="Brouillon enregistré à "+new Intl.DateTimeFormat("fr-FR",{hour:"2-digit",minute:"2-digit"}).format(new Date());renderDocuments();if(showMessage)notify("Brouillon enregistré sur cet appareil.");}
  }
  document.querySelector("#new-document")?.addEventListener("click",()=>{
    const doc={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),title:"Nouveau document",body:"",updatedAt:Date.now()};
    documents.push(doc);activeId=doc.id;persistDocuments();renderDocuments();openDocument(doc.id);titleInput.focus();titleInput.select();navigate("documents");
  });
  saveButton?.addEventListener("click",()=>saveCurrentDocument(true));
  askDocumentAI?.addEventListener("click",()=>{
    if(!activeId||!input)return;
    saveCurrentDocument(false);
    const title=titleInput.value.trim()||"Document sans titre";
    const content=bodyInput.value.trim();
    const excerpt=content.length>8000?content.slice(0,8000)+"\n[Contenu tronqué pour cette demande]":content;
    navigate("assistant");
    input.value="Je travaille sur le document suivant : \""+title+"\".\n\nVoici son contenu :\n---\n"+(excerpt||"[Document vide]")+"\n---\n\nAide-moi à améliorer ce document. Commence par analyser son objectif, sa structure, sa clarté et les éventuelles informations manquantes. Propose des améliorations concrètes sans inventer de faits. Ne modifie pas le document automatiquement : présente-moi tes propositions pour validation.";
    input.focus();
    notify("Document transmis dans le champ de l’assistant. Vérifiez le contenu avant l’envoi.");
  });
  titleInput?.addEventListener("input",()=>{if(activeId)saveCurrentDocument(false);});
  bodyInput?.addEventListener("input",()=>{if(activeId)saveCurrentDocument(false);});
  renderDocuments();

  // Projets : cartes de démonstration, sans stockage serveur.
  const projectGrid=document.querySelector("#project-grid");
  document.querySelector("#new-project")?.addEventListener("click",()=>{
    const name=window.prompt("Quel est le nom de votre projet ?");
    if(!name||!name.trim())return;
    const card=document.createElement("article");card.className="surface project-card";
    const icon=document.createElement("span");icon.className="project-symbol";icon.textContent="◫";
    const title=document.createElement("strong");title.textContent=name.trim();
    const desc=document.createElement("p");desc.textContent="Projet créé dans cette session de démonstration.";
    const state=document.createElement("small");state.textContent="À organiser";
    card.append(icon,title,desc,state);
    const empty=projectGrid.querySelector(".empty-state");if(empty)empty.remove();
    projectGrid.prepend(card);notify("Projet ajouté à votre espace.");
  });

  console.info("OpenGuide workspace prototype loaded.");
});