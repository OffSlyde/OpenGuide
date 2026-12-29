/* ERGAVO — prototype de l'espace de travail */
const PRODUCTION_API_BASE = "https://openguide-api.7dwmf9z454.workers.dev/api";
const PREVIEW_HOST = "ergavo-preview.7dwmf9z454.workers.dev";
function resolveApiBase(hostname, origin) {
  const isPreviewHost = hostname === PREVIEW_HOST || hostname.endsWith("-" + PREVIEW_HOST);
  return isPreviewHost && origin.startsWith("https://")
    ? origin + "/api"
    : PRODUCTION_API_BASE;
}
const API_BASE = resolveApiBase(window.location.hostname, window.location.origin);
const API_URL = API_BASE + "/chat";
const MAX_HISTORY = 12;
if (window.pdfjsLib) window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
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
    sectionName.textContent = active ? active.querySelector("span:nth-child(2)")?.textContent || "ERGAVO" : "ERGAVO";
    setMobileMenuOpen(false);
    window.scrollTo({top:0,behavior:"smooth"});
  }
  navItems.forEach(item => item.addEventListener("click", () => navigate(item.dataset.view)));
  document.querySelectorAll("[data-go]").forEach(button => button.addEventListener("click", () => navigate(button.dataset.go)));
  const mobileMenuButton=document.querySelector("#mobile-menu");
  const mobileNavBackdrop=document.querySelector("#mobile-nav-backdrop");
  function setMobileMenuOpen(open){
    sidebar.classList.toggle("open",open);
    if(mobileNavBackdrop)mobileNavBackdrop.hidden=!open;
    mobileMenuButton?.setAttribute("aria-expanded",String(open));
  }
  mobileMenuButton?.setAttribute("aria-expanded","false");
  mobileMenuButton?.addEventListener("click",()=>setMobileMenuOpen(!sidebar.classList.contains("open")));
  mobileNavBackdrop?.addEventListener("click",()=>setMobileMenuOpen(false));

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
        author.textContent = "ERGAVO";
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
      if (busy) status.classList.remove("error");
    }
    async function refreshAssistantCapability() {
      status.textContent = "Vérification de la disponibilité du moteur IA…";
      try {
        const response = await fetch(API_BASE + "/missions/capabilities", { credentials: "include", cache: "no-store" });
        if (!response.ok) throw new Error("CAPABILITIES_UNAVAILABLE");
        const data = await response.json();
        const provider = Array.isArray(data.limitations) ? data.limitations.find(item => item.id === "live-ai-provider") : null;
        const research = Array.isArray(data.limitations) ? data.limitations.find(item => item.id === "live-web-research") : null;
        if (provider?.available) {
          status.textContent = research?.available
            ? "Moteur IA et recherche documentaire disponibles dans cet environnement."
            : "Moteur IA disponible. Recherche documentaire en ligne non configurée.";
        } else {
          status.textContent = "Moteur IA non activé dans cet environnement. L’assistant ne peut pas encore répondre.";
        }
      } catch {
        status.textContent = "Disponibilité du moteur IA impossible à vérifier. Connecte-toi puis actualise la page.";
      }
    }
    async function sendMessage(message) {
      history.push({role:"user",content:message});
      setBusy(true);
      addMessage("user",message);
      const pending = addMessage("assistant","Je réfléchis…");
      try {
        const response = await fetch(API_URL,{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({messages:history.slice(-MAX_HISTORY)})});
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
  const historyButton=document.querySelector("#history-document");
  const historyPanel=document.querySelector("#version-history-panel");
  const historyList=document.querySelector("#version-history-list");
  const closeHistoryButton=document.querySelector("#close-version-history");

  const askDocumentAI = document.querySelector("#ask-document-ai");
  const importInput = document.querySelector("#import-document");
  const pdfPreview = document.querySelector("#pdf-preview");
  let currentPdfUrl = null;
  const exportButton = document.querySelector("#export-document");
  const printButton = document.querySelector("#print-document");
  const deleteButton = document.querySelector("#delete-document");
  const editorStatus = document.querySelector("#editor-status");
  const projectSelect = document.querySelector("#document-project");
  const documentSearch = document.querySelector("#document-search");
  const documentProjectFilter = document.querySelector("#document-filter-project");
  const recent = document.querySelector("#recent-documents");
  let documents = readDocuments();
  let activeId = null;
  let pendingDocumentDeleteId = null;
  let documentSaveTimer = null;

  function readDocuments() {
    try { const value = JSON.parse(localStorage.getItem(DOC_KEY) || "[]"); return Array.isArray(value) ? value : []; }
    catch { return []; }
  }
  function persistDocuments() {
    try { localStorage.setItem(DOC_KEY,JSON.stringify(documents)); scheduleCloudSync(); return true; }
    catch { notify("Stockage local indisponible sur cet appareil."); return false; }
  }
  function dateLabel(value) {
    try { return new Intl.DateTimeFormat("fr-FR",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"}).format(new Date(value)); }
    catch { return ""; }
  }
  function renderDocuments() {
    const query=(documentSearch?.value||"").trim().toLocaleLowerCase("fr");
    const projectFilter=documentProjectFilter?.value||"";
    const visibleDocuments=[...documents].filter(doc=>{
      const matchesText=!query||(doc.title||"").toLocaleLowerCase("fr").includes(query)||(doc.body||"").toLocaleLowerCase("fr").includes(query);
      const matchesProject=!projectFilter||(projectFilter==="__none"?!doc.projectId:doc.projectId===projectFilter);
      return matchesText&&matchesProject;
    }).sort((a,b)=>b.updatedAt-a.updatedAt);
    count.textContent = visibleDocuments.length + " / " + documents.length + (documents.length > 1 ? " documents" : " document");
    list.replaceChildren();
    if (!visibleDocuments.length) {
      const empty = document.createElement("div"); empty.className="empty-state";
      empty.innerHTML=documents.length?"<span>⌕</span><strong>Aucun résultat</strong><small>Modifiez votre recherche ou le filtre de projet.</small>":"<span>▤</span><strong>Votre espace est vide</strong><small>Créez un document pour commencer.</small>";
      list.appendChild(empty);
    } else {
      visibleDocuments.forEach(doc=>{
        const button=document.createElement("button");button.className="doc-item"+(doc.id===activeId?" active":"");
        const icon=document.createElement("span");icon.textContent="▤";
        const text=document.createElement("div");
        const title=document.createElement("strong");title.textContent=doc.title||"Document sans titre";
        const date=document.createElement("small");date.textContent=dateLabel(doc.updatedAt)+(doc.projectName?" · "+doc.projectName:"");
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
    if(documentSaveTimer){clearTimeout(documentSaveTimer);documentSaveTimer=null;saveCurrentDocument(false);}
    const doc=documents.find(item=>item.id===id);if(!doc)return;
    if(currentPdfUrl){URL.revokeObjectURL(currentPdfUrl);currentPdfUrl=null;}
    if(pdfPreview){pdfPreview.hidden=true;pdfPreview.removeAttribute("src");}
    bodyInput.hidden=false;
    activeId=id;pendingDocumentDeleteId=null;titleInput.disabled=false;bodyInput.disabled=false;if(historyButton)historyButton.disabled=false;formatButtons.forEach(button=>button.disabled=false);if(previewButton)previewButton.disabled=false;saveButton.disabled=false;if(askDocumentAI)askDocumentAI.disabled=false;if(exportButton)exportButton.disabled=false;if(printButton)printButton.disabled=false;if(deleteButton){deleteButton.disabled=false;deleteButton.textContent="Supprimer";}
    titleInput.value=doc.title;bodyInput.value=doc.body;previewMode=false;if(documentPreview){documentPreview.hidden=true;documentPreview.replaceChildren();}bodyInput.hidden=false;if(previewButton)previewButton.textContent="Aperçu";if(projectSelect){projectSelect.disabled=false;projectSelect.value=doc.projectId||"";}editorStatus.textContent="Dernière modification : "+dateLabel(doc.updatedAt);
    renderDocuments();
  }
  function saveCurrentDocument(showMessage=true) {
    if(!activeId)return;
    const doc=documents.find(item=>item.id===activeId);if(!doc)return;
    const nextTitle=titleInput.value.trim()||"Document sans titre";
    const nextBody=bodyInput.value;
    const changed=doc.title!==nextTitle||doc.body!==nextBody;
    if(changed){
      const versions=Array.isArray(doc.history)?doc.history:[];
      if(doc.body||doc.title){
        const latest=versions[0];
        if(!latest||latest.title!==doc.title||latest.body!==doc.body){
          versions.unshift({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),title:doc.title||"Document sans titre",body:doc.body||"",savedAt:doc.updatedAt||Date.now()});
          doc.history=versions.slice(0,20);
        }
      }
    }
    doc.title=nextTitle;doc.body=nextBody;doc.projectId=projectSelect?.value||"";doc.projectName=projects.find(project=>project.id===doc.projectId)?.name||"";doc.updatedAt=Date.now();
    if(persistDocuments()){editorStatus.textContent=cloudReady?"Enregistré localement · synchronisation en cours":"Enregistré sur cet appareil · "+new Intl.DateTimeFormat("fr-FR",{hour:"2-digit",minute:"2-digit"}).format(new Date());editorStatus.classList.remove("saving","save-error");editorStatus.classList.add("saved");renderDocuments();scheduleCloudSync();if(showMessage)notify(cloudReady?"Brouillon enregistré. Synchronisation en cours…":"Brouillon enregistré sur cet appareil.");}
    else{editorStatus.textContent="Échec de sauvegarde · exportez vos données";editorStatus.classList.remove("saving","saved");editorStatus.classList.add("save-error");}
  }
  function scheduleDocumentSave(){
    if(!activeId)return;
    editorStatus.textContent="Modifications en attente…";
    editorStatus.classList.remove("saved","save-error");editorStatus.classList.add("saving");
    if(documentSaveTimer)clearTimeout(documentSaveTimer);
    documentSaveTimer=setTimeout(()=>{documentSaveTimer=null;saveCurrentDocument(false);},700);
  }
  document.querySelector("#new-document")?.addEventListener("click",()=>{
    const doc={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),title:"Nouveau document",body:"",updatedAt:Date.now()};
    documents.push(doc);activeId=doc.id;persistDocuments();renderDocuments();openDocument(doc.id);titleInput.focus();titleInput.select();navigate("documents");
  });
  saveButton?.addEventListener("click",()=>{if(documentSaveTimer){clearTimeout(documentSaveTimer);documentSaveTimer=null;}saveCurrentDocument(true);});
  const draftPrompt=document.querySelector("#ai-draft-prompt");
  const generateDraftButton=document.querySelector("#generate-document");
  const draftStatus=document.querySelector("#ai-draft-status");
  generateDraftButton?.addEventListener("click",async()=>{
    const prompt=(draftPrompt?.value||"").trim();
    if(prompt.length<10){draftStatus.textContent="Décris un peu plus précisément le document souhaité.";return;}
    generateDraftButton.disabled=true;draftStatus.textContent="ERGAVO prépare ton brouillon…";
    try{
      const answer=await fetch(API_URL,{
        method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({messages:[
          {role:"user",content:"Tu es le rédacteur professionnel d’ERGAVO. Prépare un brouillon de document directement exploitable, en français, avec un titre clair, des sections structurées et des listes ou tableaux Markdown si utiles. N’invente jamais de noms, dates, chiffres, références légales, résultats ou faits absents de la demande. Pour toute information manquante, laisse un champ explicite entre crochets, par exemple [À compléter]. Distingue les faits des hypothèses. Ne prétends pas qu’un document est juridiquement, comptablement ou techniquement validé. Demande : "+prompt}
        ]})
      });
      const data=await answer.json();
      if(!answer.ok)throw new Error(data.error||"La génération a échoué.");
      if(typeof data.answer!=="string"||!data.answer.trim())throw new Error("La réponse de l’IA est vide.");
      const generated=data.answer.trim();
      const firstLine=generated.split("\n").find(line=>line.trim())||"Document généré par ERGAVO";
      const title=firstLine.replace(/^#+\s*/,"").replace(/^\*\*/,"").replace(/\*\*$/,"").slice(0,120)||"Document généré par ERGAVO";
      const doc={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),title,body:generated,updatedAt:Date.now()};
      documents.push(doc);activeId=doc.id;persistDocuments();renderDocuments();openDocument(doc.id);navigate("documents");
      draftStatus.textContent="Brouillon créé. Relis et vérifie les informations avant de l’utiliser.";
      draftPrompt.value="";
    }catch(error){draftStatus.textContent=error.message||"Impossible de générer le document. Réessaie.";}
    finally{generateDraftButton.disabled=false;}
  });

  const secretariatForm=document.querySelector("#secretariat-correspondence-form");
  const secretariatStatus=document.querySelector("#secretariat-status");
  const secretariatButton=document.querySelector("#secretariat-generate");
  const secretariatPreview=document.querySelector("#secretariat-preview");
  let pendingSecretariatDocument=null;
  let pendingSecretariatRequest=null;
  secretariatForm?.addEventListener("submit",async event=>{
    event.preventDefault();
    if(!secretariatButton||secretariatButton.disabled)return;
    const prompt=document.querySelector("#secretariat-prompt")?.value.trim()||"";
    const recipientEmail=document.querySelector("#secretariat-recipient-email")?.value.trim()||"";
    const cc=document.querySelector("#secretariat-cc")?.value.trim()||"";
    const bcc=document.querySelector("#secretariat-bcc")?.value.trim()||"";
    if(prompt.length<8){secretariatStatus.textContent="Ajoute quelques précisions sur le message souhaité.";return;}
    if(!pendingSecretariatRequest||pendingSecretariatRequest.prompt!==prompt){
      pendingSecretariatRequest={prompt,key:window.crypto?.randomUUID?window.crypto.randomUUID():"secretariat-"+Date.now()+"-"+Math.random().toString(36).slice(2)};
    }
    secretariatButton.disabled=true;
    secretariatStatus.textContent="ERGAVO analyse ta demande et prépare le brouillon…";
    try{
      const capabilities=await apiRequest("/missions/capabilities",{method:"GET",headers:{}});
      const aiProvider=Array.isArray(capabilities.limitations)?capabilities.limitations.find(item=>item.id==="live-ai-provider"):null;
      if(!aiProvider||aiProvider.available!==true)throw new Error(aiProvider?.message||"Le moteur IA n’est pas activé sur cette prévisualisation. Le formulaire est prêt, mais la rédaction automatique sera disponible après activation contrôlée du fournisseur IA.");
      const task="Prépare un e-mail professionnel à partir de cette demande, sans inventer de faits : "+prompt;
      const data=await apiRequest("/missions",{method:"POST",headers:{"Idempotency-Key":pendingSecretariatRequest.key},body:JSON.stringify({task})});
      pendingSecretariatRequest=null;
      const mission=data.mission;
      if(!mission||mission.status!=="completed"||mission.result?.documentType!=="correspondence")throw new Error("Le moteur n’a pas produit de brouillon d’e-mail exploitable. Reformule ta demande et réessaie.");
      if(mission.verification?.passed!==true)throw new Error("Le brouillon n’a pas passé la vérification. Il n’est pas proposé à l’envoi.");
      const result=mission.result;
      pendingSecretariatDocument={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),title:(result.subject||"E-mail professionnel").replace(/^Objet\s*:\s*/i,"").slice(0,120),body:"",updatedAt:Date.now()};
      document.querySelector("#secretariat-preview-to").value=recipientEmail;
      document.querySelector("#secretariat-preview-cc").value=cc;
      document.querySelector("#secretariat-preview-bcc").value=bcc;
      document.querySelector("#secretariat-preview-subject").value=(result.subject||"Objet : [à compléter]").replace(/^Objet\s*:\s*/i,"");
      document.querySelector("#secretariat-preview-body").value=result.body||"";
      secretariatPreview.hidden=false;
      secretariatPreview.scrollIntoView({behavior:"smooth",block:"start"});
      secretariatStatus.textContent="Brouillon préparé et vérifié. Relis-le avant de l’enregistrer. Aucun e-mail n’a été envoyé.";
      await loadMissionHistory();
    }catch(error){
      secretariatStatus.textContent=error.message||"Impossible de préparer le brouillon. Réessaie.";
    }finally{secretariatButton.disabled=false;}
  });
  document.querySelector("#secretariat-preview-back")?.addEventListener("click",()=>{
    if(secretariatPreview)secretariatPreview.hidden=true;
    document.querySelector("#secretariat-prompt")?.focus();
    secretariatForm?.scrollIntoView({behavior:"smooth",block:"start"});
  });
  document.querySelector("#secretariat-preview-save")?.addEventListener("click",()=>{
    if(!pendingSecretariatDocument)return;
    const to=document.querySelector("#secretariat-preview-to").value.trim();
    const ccValue=document.querySelector("#secretariat-preview-cc").value.trim();
    const bccValue=document.querySelector("#secretariat-preview-bcc").value.trim();
    const subject=document.querySelector("#secretariat-preview-subject").value.trim();
    const body=document.querySelector("#secretariat-preview-body").value;
    const validAddress=value=>/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(value);
    const validAddressList=value=>!value||value.split(/[;,]/).map(address=>address.trim()).every(address=>address&&validAddress(address));
    if(to&&!validAddress(to)){secretariatStatus.textContent="Vérifie l’adresse e-mail du destinataire.";return;}
    if(!validAddressList(ccValue)||!validAddressList(bccValue)){secretariatStatus.textContent="Vérifie les adresses en copie : sépare-les par une virgule ou un point-virgule.";return;}
    pendingSecretariatDocument.title=(subject.slice(0,120)||"E-mail professionnel");
    pendingSecretariatDocument.body="À : "+(to||"[adresse du destinataire à compléter]")+"\n"+(ccValue?"Cc : "+ccValue+"\n":"")+(bccValue?"Cci : "+bccValue+"\n":"")+"\nObjet : "+(subject||"[à compléter]")+"\n\n"+body+"\n\n---\nBrouillon ERGAVO · Non envoyé · Relecture humaine requise.";
    pendingSecretariatDocument.updatedAt=Date.now();
    documents.push(pendingSecretariatDocument);activeId=pendingSecretariatDocument.id;persistDocuments();renderDocuments();openDocument(pendingSecretariatDocument.id);navigate("documents");
    secretariatStatus.textContent="Brouillon enregistré dans Documents. Aucun e-mail n’a été envoyé.";
    pendingSecretariatDocument=null;
    secretariatPreview.hidden=true;
    secretariatForm.reset();
  });


  const templatePanel=document.querySelector("#template-panel");
  const templateToggle=document.querySelector("#toggle-templates");
  function closeTemplatePanel(){if(templatePanel)templatePanel.hidden=true;if(templateToggle)templateToggle.setAttribute("aria-expanded","false");}
  templateToggle?.addEventListener("click",()=>{const open=templatePanel.hidden;templatePanel.hidden=!open;templateToggle.setAttribute("aria-expanded",String(open));if(open)templatePanel.scrollIntoView({behavior:"smooth",block:"nearest"});});
  document.querySelector("#close-templates")?.addEventListener("click",closeTemplatePanel);
  const documentTemplates={
    courrier:{title:"Courrier professionnel",body:"[Nom de l’entreprise / organisation]\n[Adresse]\n\nÀ l’attention de [Nom du destinataire]\n[Adresse]\n\n[Ville], le [Date]\n\nObjet : [Objet du courrier]\n\nMadame, Monsieur,\n\n[Présentez clairement le contexte et l’objet de votre courrier.]\n\n[Développez votre demande ou votre réponse avec les informations utiles et vérifiables.]\n\nJe vous remercie par avance de votre retour et reste à votre disposition pour tout complément.\n\nVeuillez agréer, Madame, Monsieur, mes salutations distinguées.\n\n[Nom et fonction]\n[Coordonnées]"},
    meeting:{title:"Compte rendu de réunion",body:"# Compte rendu de réunion\n\n- Date et heure : [À compléter]\n- Lieu / format : [À compléter]\n- Participants : [À compléter]\n- Rédacteur : [À compléter]\n\n## 1. Objet de la réunion\n[Objectif et contexte]\n\n## 2. Points abordés\n- [Point 1]\n- [Point 2]\n\n## 3. Décisions prises\n- [Décision] — Responsable : [Nom] — Échéance : [Date]\n\n## 4. Actions à réaliser\n| Action | Responsable | Échéance | Statut |\n| --- | --- | --- | --- |\n| [Action] | [Nom] | [Date] | À faire |\n\n## 5. Prochaine réunion\n[Date, heure et sujets à préparer]"},
    report:{title:"Rapport d’activité",body:"# Rapport d’activité\n\n- Période : [À compléter]\n- Service / équipe : [À compléter]\n- Rédacteur : [À compléter]\n\n## 1. Synthèse\n[Résumé des faits marquants]\n\n## 2. Objectifs de la période\n- [Objectif et indicateur]\n\n## 3. Activités réalisées\n[Décrire les actions menées et leur état d’avancement.]\n\n## 4. Résultats et indicateurs\n| Indicateur | Résultat | Référence / objectif | Commentaire |\n| --- | --- | --- | --- |\n| [Indicateur] | [Valeur] | [Valeur] | [Analyse] |\n\n## 5. Difficultés et points de vigilance\n[Éléments factuels, impacts et mesures prises]\n\n## 6. Prochaines étapes\n[Actions, responsables et échéances]"},
    intervention:{title:"Rapport d’intervention",body:"# Rapport d’intervention\n\n- Client / site : [À compléter]\n- Date et horaires : [À compléter]\n- Intervenant(s) : [À compléter]\n- Équipement / véhicule / installation : [Identification précise]\n\n## 1. Demande initiale\n[Motif de l’intervention]\n\n## 2. Constat à l’arrivée\n[Symptômes et observations factuelles]\n\n## 3. Diagnostic et vérifications\n[Contrôles effectués, mesures et résultats. Distinguer les faits des hypothèses.]\n\n## 4. Travaux réalisés\n[Opérations, pièces ou matériaux utilisés]\n\n## 5. Contrôles après intervention\n[Essais réalisés et résultats]\n\n## 6. Réserves et recommandations\n[Points restant à traiter, limites ou prochaine intervention]\n\n## 7. Validation\n- Intervenant : [Nom / signature]\n- Client : [Nom / signature]\n- Date : [À compléter]"},
    site:{title:"Compte rendu de chantier",body:"# Compte rendu de chantier\n\n- Chantier : [Nom / adresse]\n- Date : [À compléter]\n- Météo / conditions : [À compléter]\n- Présents : [À compléter]\n\n## 1. Avancement des travaux\n[Lots concernés, tâches terminées et pourcentage estimé si mesuré]\n\n## 2. Effectifs et moyens\n[Équipes, matériels et approvisionnements]\n\n## 3. Sécurité et qualité\n[Observations, contrôles et actions correctives]\n\n## 4. Points bloquants / réserves\n[Description, impact, responsable]\n\n## 5. Décisions et actions\n| Action | Responsable | Échéance |\n| --- | --- | --- |\n| [Action] | [Nom] | [Date] |\n\n## 6. Prévisions\n[Travaux prévus avant le prochain point]\n\n## 7. Photos et pièces jointes\n[Références des éléments associés]"},
    project:{title:"Plan de projet",body:"# Plan de projet\n\n- Nom du projet : [À compléter]\n- Responsable : [À compléter]\n- Date de lancement : [À compléter]\n- Échéance cible : [À compléter]\n\n## 1. Contexte et besoin\n[Pourquoi ce projet est-il nécessaire ?]\n\n## 2. Objectifs et critères de réussite\n- [Objectif mesurable]\n\n## 3. Périmètre\n**Inclus :** [À compléter]\n\n**Exclus :** [À compléter]\n\n## 4. Livrables attendus\n- [Livrable]\n\n## 5. Planning et jalons\n| Étape | Responsable | Date cible | Statut |\n| --- | --- | --- | --- |\n| [Étape] | [Nom] | [Date] | À faire |\n\n## 6. Ressources et budget estimatif\n[À compléter et à valider]\n\n## 7. Risques et mesures de prévention\n[Identifier les risques et les réponses prévues]\n\n## 8. Suivi et validation\n[Fréquence de suivi, décideurs et critères d’acceptation]"},
    analysis:{title:"Note d’analyse",body:"# Note d’analyse\n\n- Sujet : [À compléter]\n- Périmètre / période : [À compléter]\n- Auteur : [À compléter]\n- Date : [À compléter]\n\n## 1. Question à traiter\n[Formuler la question précise]\n\n## 2. Synthèse exécutive\n[Principaux constats en quelques lignes]\n\n## 3. Sources et données utilisées\n[Origine, date, couverture et qualité des données]\n\n## 4. Méthode et hypothèses\n[Décrire les calculs, filtres et hypothèses]\n\n## 5. Résultats\n| Indicateur | Valeur | Période / unité |\n| --- | --- | --- |\n| [Indicateur] | [Valeur] | [Unité] |\n\n## 6. Interprétation\n[Ce que les résultats permettent de conclure]\n\n## 7. Limites et incertitudes\n[Éléments manquants, biais possibles et réserves]\n\n## 8. Recommandations / prochaines étapes\n[Actions proposées et validations nécessaires]"}
  };
  document.querySelectorAll("[data-template]").forEach(button=>button.addEventListener("click",()=>{
    const template=documentTemplates[button.dataset.template];if(!template)return;
    const doc={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),title:template.title,body:template.body,updatedAt:Date.now()};
    documents.push(doc);activeId=doc.id;persistDocuments();renderDocuments();openDocument(doc.id);navigate("documents");closeTemplatePanel();titleInput.focus();titleInput.select();
    notify("Modèle ajouté à vos documents. Complétez les champs entre crochets.");
  }));

  importInput?.addEventListener("change",async()=>{
    const file=importInput.files?.[0];if(!file)return;
    const extension=file.name.split(".").pop().toLowerCase();
    if(extension==="docx"){
      if(file.size>10*1024*1024){notify("Document Word trop volumineux (maximum 10 Mo).");importInput.value="";return;}
      if(!window.mammoth){notify("Le lecteur Word n’a pas pu être chargé. Vérifiez votre connexion.");importInput.value="";return;}
      try{
        const result=await window.mammoth.extractRawText({arrayBuffer:await file.arrayBuffer()});
        const content=result.value.trim();
        if(!content)throw new Error("Aucun texte exploitable trouvé dans ce document Word.");
        const doc={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),title:file.name.replace(/\.docx$/i,"").slice(0,120)||"Document Word",body:"[Texte extrait automatiquement d’un fichier Word. La mise en page et les tableaux peuvent nécessiter une vérification.]\n\n"+content,updatedAt:Date.now()};
        documents.push(doc);
        if(persistDocuments()){renderDocuments();openDocument(doc.id);notify("Document Word importé : texte extrait.");}
      }catch(error){notify(error.message||"Impossible de lire ce document Word.");}
      importInput.value="";return;
    }
    if(extension==="pdf"){
      if(file.size>15*1024*1024){notify("PDF trop volumineux (maximum 15 Mo).");importInput.value="";return;}
      if(!window.pdfjsLib){notify("Le lecteur PDF n’a pas pu être chargé. Vérifiez votre connexion.");importInput.value="";return;}
      try{
        notify("Lecture du PDF en cours…");
        const bytes=await file.arrayBuffer();
        const pdf=await window.pdfjsLib.getDocument({data:bytes}).promise;
        if(pdf.numPages>150)throw new Error("Ce PDF dépasse la limite de 150 pages.");
        let extracted=[];
        for(let pageNumber=1;pageNumber<=pdf.numPages;pageNumber++){
          const page=await pdf.getPage(pageNumber);
          const content=await page.getTextContent();
          const line=content.items.map(item=>item.str||"").join(" ").replace(/\s+/g," ").trim();
          if(line)extracted.push("Page "+pageNumber+"\n"+line);
        }
        const textContent=extracted.join("\n\n");
        if(!textContent.trim())throw new Error("Aucun texte détecté. Ce PDF est peut-être un scan ou une image.");
        const doc={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),title:file.name.replace(/\.pdf$/i,"").slice(0,120)||"PDF importé",body:"[Texte extrait automatiquement du PDF : "+pdf.numPages+" page(s). Vérifiez la fidélité de l’extraction.]\n\n"+textContent,updatedAt:Date.now()};
        documents.push(doc);
        if(!persistDocuments()){documents=documents.filter(item=>item.id!==doc.id);importInput.value="";return;}
        if(currentPdfUrl)URL.revokeObjectURL(currentPdfUrl);
        currentPdfUrl=URL.createObjectURL(file);
        activeId=doc.id;
        titleInput.value=doc.title;titleInput.disabled=false;bodyInput.value=doc.body;bodyInput.hidden=true;bodyInput.disabled=false;
        if(pdfPreview){pdfPreview.src=currentPdfUrl;pdfPreview.hidden=false;}
        if(projectSelect){projectSelect.disabled=false;projectSelect.value=doc.projectId||"";}
        saveButton.disabled=false;if(askDocumentAI)askDocumentAI.disabled=false;if(exportButton)exportButton.disabled=false;
        if(printButton)printButton.disabled=false;if(deleteButton){deleteButton.disabled=false;deleteButton.textContent="Fermer PDF";}
        editorStatus.textContent="PDF lu · "+pdf.numPages+" page(s) · texte extrait";
        renderDocuments();notify("PDF importé : texte extrait et enregistré localement.");
      }catch(error){notify(error.message||"Impossible de lire ce PDF.");}
      importInput.value="";return;
    }
    if(!["txt","md","markdown"].includes(extension)){notify("Format non pris en charge.");importInput.value="";return;}
    if(file.size>2*1024*1024){notify("Fichier trop volumineux (maximum 2 Mo).");importInput.value="";return;}
    try{
      const content=await file.text();
      const doc={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),title:file.name.replace(/\.(txt|md|markdown)$/i,"").slice(0,120)||"Document importé",body:content,updatedAt:Date.now()};
      documents.push(doc);
      if(persistDocuments()){renderDocuments();openDocument(doc.id);notify("Document importé.");}
    }catch{notify("Impossible de lire ce fichier.");}
    importInput.value="";
  });
  exportButton?.addEventListener("click",()=>{
    if(!activeId)return;
    saveCurrentDocument(false);
    const title=titleInput.value.trim()||"document";
    const blob=new Blob([title+"\n"+"=".repeat(Math.min(title.length,80))+"\n\n"+bodyInput.value],{type:"text/plain;charset=utf-8"});
    const url=URL.createObjectURL(blob);const link=document.createElement("a");
    link.href=url;link.download=title.replace(/[^a-z0-9-_ ]/gi,"").trim().replace(/\s+/g,"-")+".txt";
    document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);
    notify("Export texte préparé.");
  });
  printButton?.addEventListener("click",()=>{
    if(currentPdfUrl){try{pdfPreview.contentWindow.focus();pdfPreview.contentWindow.print();}catch{notify("Utilisez les commandes du lecteur PDF pour imprimer.");}return;}
    if(!activeId)return;
    saveCurrentDocument(false);
    window.print();
  });
  deleteButton?.addEventListener("click",()=>{
    if(currentPdfUrl){URL.revokeObjectURL(currentPdfUrl);currentPdfUrl=null;pdfPreview.hidden=true;pdfPreview.removeAttribute("src");bodyInput.hidden=false;deleteButton.textContent="Supprimer";if(activeId){bodyInput.hidden=false;editorStatus.textContent="Texte extrait disponible dans le document et pour l’assistant.";notify("Aperçu PDF fermé. Le texte extrait reste enregistré.");}else{titleInput.value="";titleInput.disabled=true;bodyInput.value="";bodyInput.disabled=true;printButton.disabled=true;editorStatus.textContent="Aucun document ouvert";notify("Aperçu PDF fermé.");}return;}
    if(!activeId)return;
    const doc=documents.find(item=>item.id===activeId);if(!doc)return;
    if(pendingDocumentDeleteId!==activeId){
      pendingDocumentDeleteId=activeId;
      deleteButton.textContent="Confirmer ?";
      notify("Appuyez une seconde fois sur « Confirmer ? » pour supprimer ce document.");
      return;
    }
    pendingDocumentDeleteId=null;
    markDeleted("document",activeId);
    documents=documents.filter(item=>item.id!==activeId);activeId=null;
    if(persistDocuments()){
      titleInput.value="";bodyInput.value="";titleInput.disabled=true;bodyInput.disabled=true;formatButtons.forEach(button=>button.disabled=true);if(previewButton)previewButton.disabled=true;if(projectSelect){projectSelect.value="";projectSelect.disabled=true;}
      saveButton.disabled=true;if(historyButton)historyButton.disabled=true;if(historyPanel)historyPanel.hidden=true;if(askDocumentAI)askDocumentAI.disabled=true;
      if(exportButton)exportButton.disabled=true;if(printButton)printButton.disabled=true;if(deleteButton)deleteButton.disabled=true;
      editorStatus.textContent="Aucun document ouvert";renderDocuments();notify("Document supprimé.");
    }
  });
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
  documentSearch?.addEventListener("input",renderDocuments);
  documentProjectFilter?.addEventListener("change",renderDocuments);
  projectSelect?.addEventListener("change",scheduleDocumentSave);
  titleInput?.addEventListener("input",scheduleDocumentSave);

  const aiEditPanel=document.querySelector("#ai-edit-panel");
  const aiEditResult=document.querySelector("#ai-edit-result");
  const aiEditDescription=document.querySelector("#ai-edit-description");
  const rejectAiEdit=document.querySelector("#reject-ai-edit");
  const acceptAiEdit=document.querySelector("#accept-ai-edit");
  let pendingAiEdit=null;
  const selectionEditButtons=document.createElement("div");
  selectionEditButtons.className="ai-edit-toolbar";
  selectionEditButtons.innerHTML='<span>Améliorer :</span><button type="button" data-ai-edit="rewrite">Reformuler</button><button type="button" data-ai-edit="correct">Corriger</button><button type="button" data-ai-edit="expand">Développer</button><button type="button" data-ai-edit="shorten">Raccourcir</button><input id="custom-ai-edit" type="text" maxlength="500" placeholder="Instruction personnalisée…"><button type="button" data-ai-edit="custom">Appliquer</button>';
  bodyInput?.insertAdjacentElement("afterend",selectionEditButtons);
  async function requestDocumentEdit(kind){
    if(!activeId||bodyInput.disabled)return;
    const start=bodyInput.selectionStart,end=bodyInput.selectionEnd;
    const fullText=bodyInput.value;
    const selected=fullText.slice(start,end);
    const context=selected.trim()?selected:fullText;
    if(context.length>3500){aiEditDescription.textContent="Pour cette action, sélectionne un passage de 3 500 caractères maximum afin de conserver une réponse fiable. Aucun texte n’a été modifié.";aiEditPanel.hidden=false;return;}
    if(!selected.trim()){aiEditDescription.textContent="Aucun passage sélectionné : la modification portera sur tout le document."; }
    const custom=document.querySelector("#custom-ai-edit")?.value.trim()||"";
    if(kind==="custom"&&!custom){aiEditDescription.textContent="Saisis une instruction personnalisée.";aiEditPanel.hidden=false;return;}
    saveCurrentDocument(false);
    selectionEditButtons.querySelectorAll("button").forEach(b=>b.disabled=true);
    aiEditDescription.textContent="L’IA prépare une proposition…";aiEditPanel.hidden=false;aiEditResult.value="";
    const instructions={rewrite:"Reformule le passage pour le rendre plus clair et professionnel, sans changer le sens.",correct:"Corrige l’orthographe, la grammaire et la ponctuation sans modifier le fond.",expand:"Développe le passage de façon utile sans inventer de faits. Marque les informations manquantes entre crochets.",shorten:"Raccourcis le passage en conservant toutes les informations importantes.",custom};
    try{
      const res=await fetch(API_URL,{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({messages:[{role:"user",content:"Tu es un éditeur professionnel. Applique strictement cette consigne : "+instructions[kind]+". Renvoie uniquement le texte modifié, sans introduction, commentaire ni guillemets. Ne crée aucun fait, nom, chiffre, date ou référence absent du texte.\n\nTexte à modifier :\n"+context}]})});
      const data=await res.json();if(!res.ok)throw new Error(data.error||"La demande a échoué.");
      pendingAiEdit={start,end,original:context,whole:!selected.trim(),source:fullText};
      aiEditResult.value=(data.answer||"").trim();if(!aiEditResult.value)throw new Error("Aucune proposition reçue.");
      aiEditDescription.textContent=selected.trim()?"Vérifie la proposition ci-dessous. Elle remplacera uniquement le passage sélectionné.":"Vérifie la proposition ci-dessous. Elle remplacera le contenu complet du document.";
      aiEditPanel.hidden=false;aiEditResult.focus();
    }catch(error){aiEditDescription.textContent=error.message||"Impossible de contacter l’IA.";pendingAiEdit=null;}
    finally{selectionEditButtons.querySelectorAll("button").forEach(b=>b.disabled=false);}
  }
  selectionEditButtons.querySelectorAll("[data-ai-edit]").forEach(button=>button.addEventListener("click",()=>requestDocumentEdit(button.dataset.aiEdit)));
  rejectAiEdit?.addEventListener("click",()=>{pendingAiEdit=null;aiEditPanel.hidden=true;aiEditResult.value="";});
  acceptAiEdit?.addEventListener("click",()=>{
    if(!pendingAiEdit)return;
    const proposal=aiEditResult.value;
    if(!proposal.trim()){aiEditDescription.textContent="La proposition est vide.";return;}
    if(pendingAiEdit.whole){
      if(bodyInput.value!==pendingAiEdit.source){aiEditDescription.textContent="Le document a changé depuis la demande. Génère une nouvelle proposition pour éviter d’écraser tes modifications.";return;}
      bodyInput.value=proposal;
    }else{
      const current=bodyInput.value.slice(pendingAiEdit.start,pendingAiEdit.end);
      if(current!==pendingAiEdit.original){aiEditDescription.textContent="Le passage a changé depuis la demande. Génère une nouvelle proposition.";return;}
      bodyInput.setRangeText(proposal,pendingAiEdit.start,pendingAiEdit.end,"select");
    }
    pendingAiEdit=null;aiEditPanel.hidden=true;scheduleDocumentSave();notify("Modification acceptée et enregistrée.");
  });


  function renderVersionHistory(){
    if(!activeId||!historyList)return;
    const doc=documents.find(item=>item.id===activeId);
    const versions=Array.isArray(doc?.history)?doc.history:[];
    historyList.replaceChildren();
    if(!versions.length){const empty=document.createElement("p");empty.textContent="Aucune ancienne version pour le moment. Modifie puis enregistre le document pour créer un premier point de restauration.";historyList.appendChild(empty);return;}
    versions.forEach((version,index)=>{
      const item=document.createElement("article");item.className="version-history-item";
      const info=document.createElement("div");const title=document.createElement("strong");title.textContent=version.title||"Document sans titre";
      const date=document.createElement("small");date.textContent=new Intl.DateTimeFormat("fr-FR",{dateStyle:"medium",timeStyle:"short"}).format(new Date(version.savedAt));
      const excerpt=document.createElement("p");excerpt.textContent=(version.body||"").replace(/\s+/g," ").slice(0,150)||"Document vide";
      info.append(title,date,excerpt);
      const restore=document.createElement("button");restore.type="button";restore.className="secondary-button";restore.textContent="Restaurer";
      restore.addEventListener("click",()=>{
        if(!confirm("Restaurer cette version ? Le contenu actuel sera conservé dans l’historique avant restauration."))return;
        saveCurrentDocument(false);
        const current=documents.find(item=>item.id===activeId);
        const history=Array.isArray(current.history)?current.history:[];
        const outgoing={title:current.title||"Document sans titre",body:current.body||""};
        if(outgoing.title!==version.title||outgoing.body!==version.body){
          const latest=history[0];
          if(!latest||latest.title!==outgoing.title||latest.body!==outgoing.body){
            history.unshift({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),...outgoing,savedAt:current.updatedAt||Date.now()});
          }
        }
        current.title=version.title;current.body=version.body;current.updatedAt=Date.now();
        current.history=history.filter(v=>v.id!==version.id).slice(0,20);
        persistDocuments();renderDocuments();openDocument(current.id);historyPanel.hidden=false;renderVersionHistory();notify("Ancienne version restaurée.");
      });
      item.append(info,restore);historyList.appendChild(item);
    });
  }
  historyButton?.addEventListener("click",()=>{if(documentSaveTimer){clearTimeout(documentSaveTimer);documentSaveTimer=null;saveCurrentDocument(false);}historyPanel.hidden=!historyPanel.hidden;if(!historyPanel.hidden)renderVersionHistory();});
  closeHistoryButton?.addEventListener("click",()=>{historyPanel.hidden=true;});

  const formatButtons=[...document.querySelectorAll("[data-md]")];
  const previewButton=document.querySelector("#preview-document");
  const documentPreview=document.querySelector("#document-preview");
  let previewMode=false;
  function insertMarkdown(before,after="",placeholder="Texte"){
    if(!bodyInput||bodyInput.disabled)return;
    const start=bodyInput.selectionStart,end=bodyInput.selectionEnd;
    const selected=bodyInput.value.slice(start,end)||placeholder;
    bodyInput.setRangeText(before+selected+after,start,end,"select");
    bodyInput.focus();scheduleDocumentSave();
  }
  function markdownPreview(source){
    const escape=value=>value.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
    const lines=escape(source).split("\n"),out=[];
    let list=null;
    const closeList=()=>{if(list){out.push(list==="ul"?"</ul>":"</ol>");list=null;}};
    for(const line of lines){
      const trimmed=line.trim();
      if(!trimmed){closeList();continue;}
      const heading=trimmed.match(/^(#{1,3})\s+(.+)$/);
      const bullet=trimmed.match(/^[-*]\s+(.+)$/);
      const numbered=trimmed.match(/^\d+[.)]\s+(.+)$/);
      if(heading){closeList();const level=heading[1].length;out.push("<h"+level+">"+heading[2]+"</h"+level+">");continue;}
      if(bullet||numbered){const type=bullet?"ul":"ol";if(list!==type){closeList();out.push(type==="ul"?"<ul>":"<ol>");list=type;}out.push("<li>"+(bullet?bullet[1]:numbered[1])+"</li>");continue;}
      closeList();
      if(/^\|.*\|$/.test(trimmed)){out.push("<p class=\"preview-table-row\">"+trimmed.slice(1,-1).split("|").map(cell=>"<span>"+cell.trim()+"</span>").join("")+"</p>");continue;}
      const value=trimmed.replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>").replace(/\*(.+?)\*/g,"<em>$1</em>").replace(/`([^`]+)`/g,"<code>$1</code>");
      out.push("<p>"+value+"</p>");
    }
    closeList();return out.join("");
  }
  formatButtons.forEach(button=>button.addEventListener("click",()=>{
    const mode=button.dataset.md;
    if(mode==="bold")insertMarkdown("**","**","Texte en gras");
    if(mode==="italic")insertMarkdown("*","*","Texte en italique");
    if(mode==="heading")insertMarkdown("## ","","Titre");
    if(mode==="list")insertMarkdown("- ","","Élément de liste");
    if(mode==="numbered")insertMarkdown("1. ","","Élément numéroté");
    if(mode==="table")insertMarkdown("| Colonne 1 | Colonne 2 |\n| --- | --- |\n| Valeur | Valeur |","","");
  }));
  previewButton?.addEventListener("click",()=>{
    if(!activeId)return;
    previewMode=!previewMode;
    if(previewMode){documentPreview.innerHTML=markdownPreview(bodyInput.value);documentPreview.hidden=false;bodyInput.hidden=true;previewButton.textContent="Revenir à l’édition";}
    else{documentPreview.hidden=true;bodyInput.hidden=false;previewButton.textContent="Aperçu";}
  });
  bodyInput?.addEventListener("input",()=>{if(previewMode){previewMode=false;documentPreview.hidden=true;bodyInput.hidden=false;previewButton.textContent="Aperçu";}scheduleDocumentSave();});

  window.addEventListener("pagehide",()=>{if(documentSaveTimer){clearTimeout(documentSaveTimer);documentSaveTimer=null;saveCurrentDocument(false);}});
  renderDocuments();

  // Projets : sauvegarde locale, indépendante de la session.
  const PROJECT_KEY="openguide.projects.v1";
  const DELETION_KEY="openguide.deletions.v1";
  const WORKSPACE_OWNER_KEY="openguide.workspace.owner.v1";
  let workspaceDeletions=[];
  try{const saved=JSON.parse(localStorage.getItem(DELETION_KEY)||"[]");workspaceDeletions=Array.isArray(saved)?saved:[];}catch{workspaceDeletions=[];}
  function clearLocalWorkspaceCache(){
    localStorage.removeItem(DOC_KEY);
    localStorage.removeItem(PROJECT_KEY);
    localStorage.removeItem(DELETION_KEY);
    localStorage.removeItem(WORKSPACE_CONFLICT_BACKUP_KEY);
    documents=[];
    projects=[];
    workspaceDeletions=[];
    activeId=null;
    if(titleInput)titleInput.value="";
    if(bodyInput)bodyInput.value="";
    renderDocuments();
    renderProjects();
  }
  function saveDeletions(){localStorage.setItem(DELETION_KEY,JSON.stringify(workspaceDeletions));}
  function markDeleted(itemType,itemId){if(!workspaceDeletions.some(x=>x.itemType===itemType&&x.itemId===itemId)){workspaceDeletions.push({itemType,itemId,deletedAt:Date.now()});saveDeletions();}}
  function applyDeletions(ps,ds,xs){const pids=new Set(xs.filter(x=>x.itemType==="project").map(x=>x.itemId)),dids=new Set(xs.filter(x=>x.itemType==="document").map(x=>x.itemId));return{projects:ps.filter(x=>!pids.has(x.id)),documents:ds.filter(x=>!dids.has(x.id)).map(x=>pids.has(x.projectId)?{...x,projectId:"",projectName:""}:x)};}
  const projectGrid=document.querySelector("#project-grid");
  const projectForm=document.querySelector("#project-form");
  const projectName=document.querySelector("#project-name");
  const projectDescription=document.querySelector("#project-description");
  let projects=[];
  try{const saved=JSON.parse(localStorage.getItem(PROJECT_KEY)||"[]");projects=Array.isArray(saved)?saved:[];}catch{projects=[];}
  function saveProjects(){
    try{localStorage.setItem(PROJECT_KEY,JSON.stringify(projects));scheduleCloudSync();return true;}
    catch{notify("Stockage local indisponible : le projet n’a pas pu être sauvegardé.");return false;}
  }
  function renderProjectOptions(){
    if(documentProjectFilter){
      const selectedFilter=documentProjectFilter.value;
      documentProjectFilter.replaceChildren();
      const all=document.createElement("option");all.value="";all.textContent="Tous les projets";documentProjectFilter.appendChild(all);
      const noneFilter=document.createElement("option");noneFilter.value="__none";noneFilter.textContent="Sans projet";documentProjectFilter.appendChild(noneFilter);
      [...projects].sort((a,b)=>a.name.localeCompare(b.name,"fr")).forEach(project=>{const option=document.createElement("option");option.value=project.id;option.textContent=project.name;documentProjectFilter.appendChild(option);});
      documentProjectFilter.value=[...documentProjectFilter.options].some(option=>option.value===selectedFilter)?selectedFilter:"";
    }
    if(!projectSelect)return;
    const selected=projectSelect.value;
    projectSelect.replaceChildren();
    const none=document.createElement("option");none.value="";none.textContent="Sans projet";projectSelect.appendChild(none);
    [...projects].sort((a,b)=>a.name.localeCompare(b.name,"fr")).forEach(project=>{
      const option=document.createElement("option");option.value=project.id;option.textContent=project.name;projectSelect.appendChild(option);
    });
    projectSelect.value=projects.some(project=>project.id===selected)?selected:"";
  }
  function renderProjects(){
    renderProjectOptions();
    projectGrid.replaceChildren();
    if(!projects.length){
      const empty=document.createElement("div");empty.className="surface empty-state";
      empty.innerHTML="<span>◫</span><strong>Aucun projet créé</strong><small>Votre espace projets est prêt à accueillir vos premiers travaux.</small>";
      projectGrid.appendChild(empty);return;
    }
    [...projects].sort((a,b)=>b.updatedAt-a.updatedAt).forEach(project=>{
      const card=document.createElement("article");card.className="surface project-card";
      const icon=document.createElement("span");icon.className="project-symbol";icon.textContent="◫";
      const title=document.createElement("strong");title.textContent=project.name;
      const desc=document.createElement("p");desc.textContent=project.description||"Aucune description pour le moment.";
      const projectDocuments=documents.filter(doc=>doc.projectId===project.id);
      const date=document.createElement("small");date.textContent=projectDocuments.length+" document"+(projectDocuments.length>1?"s":"")+" · Créé le "+dateLabel(project.createdAt);
      const actions=document.createElement("div");actions.className="project-card-actions";
      const openDocs=document.createElement("button");openDocs.type="button";openDocs.className="project-open";openDocs.textContent="Voir les documents";
      openDocs.addEventListener("click",()=>{if(documentProjectFilter){documentProjectFilter.value=project.id;renderDocuments();}navigate("documents");});
      const createDoc=document.createElement("button");createDoc.type="button";createDoc.className="project-create";createDoc.textContent="＋ Nouveau document";
      createDoc.addEventListener("click",()=>{const doc={id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),title:"Nouveau document",body:"",projectId:project.id,projectName:project.name,updatedAt:Date.now()};documents.push(doc);if(persistDocuments()){renderDocuments();openDocument(doc.id);navigate("documents");titleInput.focus();titleInput.select();notify("Document créé dans le projet "+project.name+".");}});
      const remove=document.createElement("button");remove.type="button";remove.className="project-delete";remove.textContent="Supprimer";
      let projectDeleteArmed=false;
      remove.addEventListener("click",()=>{
        if(!projectDeleteArmed){
          projectDeleteArmed=true;
          remove.textContent="Confirmer ?";
          notify("Appuyez une seconde fois sur « Confirmer ? » pour supprimer ce projet.");
          return;
        }
        markDeleted("project",project.id);
        projects=projects.filter(item=>item.id!==project.id);
        documents.forEach(doc=>{if(doc.projectId===project.id){doc.projectId="";doc.projectName="";}});
        persistDocuments();
        if(saveProjects()){renderProjects();renderDocuments();if(activeId)openDocument(activeId);notify("Projet supprimé. Les documents associés restent disponibles.");}
      });
      actions.append(openDocs,createDoc);card.append(icon,title,desc,date,actions,remove);projectGrid.appendChild(card);
    });
  }
  document.querySelector("#new-project")?.addEventListener("click",()=>{
    projectForm.hidden=false;projectName.focus();
  });
  document.querySelector("#cancel-project")?.addEventListener("click",()=>{
    projectForm.reset();projectForm.hidden=true;
  });
  projectForm?.addEventListener("submit",event=>{
    event.preventDefault();
    const name=projectName.value.trim();if(!name)return;
    projects.push({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),name,description:projectDescription.value.trim(),createdAt:Date.now(),updatedAt:Date.now()});
    if(saveProjects()){renderProjects();renderDocuments();projectForm.reset();projectForm.hidden=true;notify(cloudReady?"Projet enregistré. Synchronisation en cours…":"Projet enregistré sur cet appareil.");}
  });
  renderProjects();

  // Sauvegarde portable des projets et documents locaux.
  const exportBackupButton=document.querySelector("#export-backup");
  const importBackupInput=document.querySelector("#import-backup");
  const backupStatus=document.querySelector("#backup-status");
  function setBackupStatus(message,isError=false){
    if(!backupStatus)return;
    backupStatus.textContent=message;
    backupStatus.classList.toggle("error",isError);
  }
  exportBackupButton?.addEventListener("click",()=>{
    const backup={format:"openguide-workspace-backup",version:2,createdAt:new Date().toISOString(),projects,documents,deletions:workspaceDeletions};
    const blob=new Blob([JSON.stringify(backup,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;
    link.download="openguide-sauvegarde-"+new Date().toISOString().slice(0,10)+".json";
    document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);
    setBackupStatus("Sauvegarde téléchargée. Conservez ce fichier en lieu sûr.");
    notify("Sauvegarde ERGAVO créée.");
  });
  importBackupInput?.addEventListener("change",async()=>{
    const file=importBackupInput.files?.[0];
    if(!file)return;
    try{
      if(file.size>20*1024*1024)throw new Error("Le fichier dépasse la limite de 20 Mo.");
      const backup=JSON.parse(await file.text());
      if(!backup||backup.format!=="openguide-workspace-backup"||![1,2].includes(backup.version)||!Array.isArray(backup.projects)||!Array.isArray(backup.documents)||(backup.version===2&&!Array.isArray(backup.deletions)))throw new Error("Ce fichier n’est pas une sauvegarde ERGAVO valide.");
      if(backup.projects.length>500||backup.documents.length>5000)throw new Error("La sauvegarde contient trop d’éléments.");
      const validBackupTimestamp=value=>value===undefined||value===null||(typeof value==="number"&&Number.isFinite(value)&&value>=0)||(typeof value==="string"&&value.length<=40&&Number.isFinite(Date.parse(value)));
      const validProjects=backup.projects.filter(p=>p&&typeof p.id==="string"&&typeof p.name==="string"&&p.name.trim()&&p.name.length<=120&&typeof (p.description||"")==="string"&&(p.description||"").length<=500&&validBackupTimestamp(p.createdAt)&&validBackupTimestamp(p.updatedAt));
      const validDocuments=backup.documents.filter(d=>d&&typeof d.id==="string"&&typeof (d.title||"")==="string"&&typeof (d.body||"")==="string"&&(d.title||"").length<=120&&(d.body||"").length<=2000000&&(d.projectId===undefined||d.projectId===null||d.projectId===""||typeof d.projectId==="string")&&validBackupTimestamp(d.createdAt)&&validBackupTimestamp(d.updatedAt));
      if(validProjects.length!==backup.projects.length||validDocuments.length!==backup.documents.length)throw new Error("Certains éléments de la sauvegarde sont incomplets ou invalides. Rien n’a été importé.");
      const incomingProjectIds=validProjects.map(p=>p.id);
      const incomingDocumentIds=validDocuments.map(d=>d.id);
      if(incomingProjectIds.some((id,index)=>!id.trim()||incomingProjectIds.indexOf(id)!==index)||incomingDocumentIds.some((id,index)=>!id.trim()||incomingDocumentIds.indexOf(id)!==index))throw new Error("La sauvegarde contient des identifiants vides ou en double. Rien n’a été importé.");
      const knownProjectIds=new Set([...projects.map(p=>p.id),...incomingProjectIds]);
      if(validDocuments.some(d=>d.projectId&& !knownProjectIds.has(d.projectId)))throw new Error("Un document fait référence à un projet absent de la sauvegarde et de cet espace. Rien n’a été importé.");
      if(validDocuments.some(d=>d.history!==undefined&&(!Array.isArray(d.history)||d.history.length>20||d.history.some((v,index,all)=>!v||typeof v.id!=="string"||!v.id.trim()||all.findIndex(other=>other?.id===v.id)!==index||typeof v.title!=="string"||!v.title.trim()||v.title.length>120||typeof v.body!=="string"||v.body.length>2000000||!validBackupTimestamp(v.savedAt)||v.savedAt===undefined||v.savedAt===null))))throw new Error("L’historique d’un document est invalide. Rien n’a été importé.");
      const existingProjectIds=new Set(projects.map(p=>p.id));
      const existingDocumentIds=new Set(documents.map(d=>d.id));
      const incomingDeletions=backup.version===2?backup.deletions.filter(x=>x&&["project","document"].includes(x.itemType)&&typeof x.itemId==="string"&&x.itemId.trim()&&x.deletedAt!==undefined&&x.deletedAt!==null&&validBackupTimestamp(x.deletedAt)).map(x=>({itemType:x.itemType,itemId:x.itemId,deletedAt:asTime(x.deletedAt)})):[];
      if(backup.version===2&&(incomingDeletions.length!==backup.deletions.length||incomingDeletions.some((x,index,all)=>!x.itemId.trim()||all.findIndex(y=>y.itemType===x.itemType&&y.itemId===x.itemId)!==index)))throw new Error("Les marqueurs de suppression de la sauvegarde sont invalides. Rien n’a été importé.");
      const addedProjects=validProjects.filter(p=>!existingProjectIds.has(p.id));
      const addedDocuments=validDocuments.filter(d=>!existingDocumentIds.has(d.id));
      const addedDeletions=incomingDeletions.filter(x=>!workspaceDeletions.some(y=>y.itemType===x.itemType&&y.itemId===x.itemId));
      if(!addedProjects.length&&!addedDocuments.length&&!addedDeletions.length){setBackupStatus("Cette sauvegarde ne contient aucun nouvel élément à importer.");return;}
      if(!window.confirm("Ajouter "+addedProjects.length+" projet(s), "+addedDocuments.length+" document(s) et "+addedDeletions.length+" marqueur(s) de suppression ?"))return;
      const previousProjects=localStorage.getItem(PROJECT_KEY);
      const previousDocuments=localStorage.getItem(DOC_KEY);
      const previousDeletions=localStorage.getItem(DELETION_KEY);
      try{
        const nextProjects=[...projects,...addedProjects];
        const nextDocuments=[...documents,...addedDocuments];
        const nextDeletions=[...workspaceDeletions,...addedDeletions];
        const filtered=applyDeletions(nextProjects,nextDocuments,nextDeletions);
        localStorage.setItem(PROJECT_KEY,JSON.stringify(filtered.projects));
        localStorage.setItem(DOC_KEY,JSON.stringify(filtered.documents));
        localStorage.setItem(DELETION_KEY,JSON.stringify(nextDeletions));
        projects=filtered.projects;documents=filtered.documents;workspaceDeletions=nextDeletions;
      }catch(error){
        if(previousProjects===null)localStorage.removeItem(PROJECT_KEY);else localStorage.setItem(PROJECT_KEY,previousProjects);
        if(previousDocuments===null)localStorage.removeItem(DOC_KEY);else localStorage.setItem(DOC_KEY,previousDocuments);
        if(previousDeletions===null)localStorage.removeItem(DELETION_KEY);else localStorage.setItem(DELETION_KEY,previousDeletions);
        throw new Error("Espace de stockage insuffisant. Aucune modification n’a été conservée.");
      }
      renderProjects();renderDocuments();
      if(activeId&&documents.some(d=>d.id===activeId))openDocument(activeId);
      scheduleCloudSync();
      setBackupStatus("Import terminé : "+addedProjects.length+" projet(s), "+addedDocuments.length+" document(s), "+addedDeletions.length+" suppression(s) synchronisable(s).");
      notify("Sauvegarde importée avec succès.");
    }catch(error){setBackupStatus(error.message||"Impossible de lire cette sauvegarde.",true);}
    finally{importBackupInput.value="";}
  });


  // Compte utilisateur et synchronisation multi-appareils.
  const AUTH_URL=API_BASE;
  const authGate=document.querySelector("#auth-gate");
  const directLogin=new URLSearchParams(window.location.search).get("connexion")==="1";
  if(directLogin&&authGate){authGate.hidden=false;document.title="Connexion — ERGAVO";}
  const authForm=document.querySelector("#auth-form");
  const authEmail=document.querySelector("#auth-email");
  const authPassword=document.querySelector("#auth-password");
  const authStatus=document.querySelector("#auth-status");
  const authSubmit=document.querySelector("#auth-submit");
  const authHelp=document.querySelector("#auth-password-help");
  const authTitle=document.querySelector("#auth-title");
  const authIntro=document.querySelector("#auth-intro");
  const authTabs=[...document.querySelectorAll("[data-auth-mode]")];
  const registerFields=document.querySelector("#register-fields");
  const authFirstName=document.querySelector("#auth-first-name"),authLastName=document.querySelector("#auth-last-name"),authDisplayName=document.querySelector("#auth-display-name"),authProfession=document.querySelector("#auth-profession");
  const sidebarAvatar=document.querySelector("#sidebar-avatar");
  const profileForm=document.querySelector("#profile-form"),profileStatus=document.querySelector("#profile-status");
  const profileFirstName=document.querySelector("#profile-first-name"),profileLastName=document.querySelector("#profile-last-name"),profileDisplayName=document.querySelector("#profile-display-name"),profileProfession=document.querySelector("#profile-profession"),profileBio=document.querySelector("#profile-bio");
  const profileAvatarFile=document.querySelector("#profile-avatar-file"),profilePhotoPreview=document.querySelector("#profile-photo-preview"),removeProfilePhoto=document.querySelector("#remove-profile-photo");
  let profileAvatarData="";
  const profileName=document.querySelector(".profile strong");
  const profileMeta=document.querySelector(".profile small");
  const profile=document.querySelector(".profile");
  let authMode="login",accountUser=null,cloudReady=false,cloudSyncTimer=null,workspaceRevision=0;
  const logoutButton=document.createElement("button");
  logoutButton.type="button";logoutButton.className="profile-logout";logoutButton.textContent="Déconnexion";logoutButton.hidden=true;
  profile?.appendChild(logoutButton);
  function setAuthMessage(message,isError=false){authStatus.textContent=message;authStatus.classList.toggle("error",isError);}
  const passwordRuleChecks = {
    length: value => value.length >= 8,
    uppercase: value => /\p{Lu}/u.test(value),
    lowercase: value => /\p{Ll}/u.test(value),
    number: value => /\p{N}/u.test(value),
    special: value => /[\p{P}\p{S}]/u.test(value)
  };
  function passwordMeetsPolicy(value){
    return Object.values(passwordRuleChecks).every(check => check(value));
  }
  function updatePasswordChecklist(){
    if(!authPassword)return;
    const value=authPassword.value;
    Object.entries(passwordRuleChecks).forEach(([rule,check])=>{
      const item=document.querySelector('[data-password-rule="'+rule+'"]');
      if(!item)return;
      const valid=check(value);
      item.classList.toggle("valid",valid);
      item.classList.toggle("missing",!valid);
      const marker=item.querySelector("span");
      if(marker)marker.textContent=valid?"✓":"○";
      item.setAttribute("aria-label",(valid?"Validé : ":"Manquant : ")+item.lastElementChild.textContent);
    });
  }
  authPassword?.addEventListener("input",updatePasswordChecklist);

  function avatarFallback(profile){return (profile?.displayName||profile?.firstName||"E").trim().slice(0,1).toUpperCase()||"E";}
  function setAvatarElement(element,data,fallback="E"){if(!element)return;element.textContent=data?"":fallback;element.style.backgroundImage=data?'url("'+data+'")':"none";element.classList.toggle("has-photo",!!data);}
  function applyProfile(p={}){
    accountUser={...(accountUser||{}),...p};
    const display=p.displayName||[p.firstName,p.lastName].filter(Boolean).join(" ")||"Mon espace";
    if(profileName)profileName.textContent=display;
    setAvatarElement(sidebarAvatar,p.avatarData,avatarFallback(p));
    if(profileFirstName)profileFirstName.value=p.firstName||"";
    if(profileLastName)profileLastName.value=p.lastName||"";
    if(profileDisplayName)profileDisplayName.value=p.displayName||"";
    if(profileProfession)profileProfession.value=p.profession||"";
    if(profileBio)profileBio.value=p.bio||"";
    profileAvatarData=p.avatarData||"";
    setAvatarElement(profilePhotoPreview,profileAvatarData,avatarFallback(p));
    updatePublicProfilePreview();
  }
  function updatePublicProfilePreview(){
    const name=profileDisplayName?.value.trim()||"Votre nom public";
    const profession=profileProfession?.value.trim()||"Profession non renseignée";
    const bio=profileBio?.value.trim()||"";
    const nameEl=document.querySelector("#public-preview-name"),professionEl=document.querySelector("#public-preview-profession"),bioEl=document.querySelector("#public-preview-bio"),avatarEl=document.querySelector("#public-preview-avatar");
    if(nameEl)nameEl.textContent=name;if(professionEl)professionEl.textContent=profession;if(bioEl)bioEl.textContent=bio;
    setAvatarElement(avatarEl,profileAvatarData,name.slice(0,1).toUpperCase()||"O");
  }
  async function compressProfileImage(file){
    if(!file||!/^image\/(jpeg|png|webp)$/.test(file.type))throw new Error("Choisis une image JPG, PNG ou WebP.");
    const image=new Image(),url=URL.createObjectURL(file);
    try{await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error("Impossible de lire cette image."));image.src=url;});
      const scale=Math.min(1,320/Math.max(image.naturalWidth,image.naturalHeight)),canvas=document.createElement("canvas");
      canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
      canvas.getContext("2d").drawImage(image,0,0,canvas.width,canvas.height);
      let quality=.82,data=canvas.toDataURL("image/jpeg",quality);
      while(data.length>240000&&quality>.35){quality-=.1;data=canvas.toDataURL("image/jpeg",quality);}
      if(data.length>260000)throw new Error("Cette image est trop volumineuse. Essaie une photo plus légère.");
      return data;
    }finally{URL.revokeObjectURL(url);}
  }
  [profileDisplayName,profileProfession,profileBio].forEach(input=>input?.addEventListener("input",updatePublicProfilePreview));
  profileAvatarFile?.addEventListener("change",async()=>{const file=profileAvatarFile.files?.[0];if(!file)return;try{profileAvatarData=await compressProfileImage(file);setAvatarElement(profilePhotoPreview,profileAvatarData,"O");updatePublicProfilePreview();if(profileStatus)profileStatus.textContent="Photo prête. Enregistre le profil pour la publier.";}catch(error){if(profileStatus)profileStatus.textContent=error.message;}finally{profileAvatarFile.value="";}});
  removeProfilePhoto?.addEventListener("click",()=>{profileAvatarData="";setAvatarElement(profilePhotoPreview,"","O");updatePublicProfilePreview();if(profileStatus)profileStatus.textContent="Photo supprimée. Enregistre le profil pour confirmer."});
  profileForm?.addEventListener("submit",async event=>{event.preventDefault();const button=document.querySelector("#profile-save");button.disabled=true;if(profileStatus)profileStatus.textContent="Enregistrement…";try{const result=await apiRequest("/profile",{method:"PUT",body:JSON.stringify({firstName:profileFirstName.value,lastName:profileLastName.value,displayName:profileDisplayName.value,profession:profileProfession.value,bio:profileBio.value,avatarData:profileAvatarData})});applyProfile(result.profile);if(profileStatus)profileStatus.textContent="Profil enregistré et synchronisé avec votre compte.";}catch(error){if(profileStatus)profileStatus.textContent=error.message;}finally{button.disabled=false;}});

  function setAuthMode(mode){
    authMode=mode;
    authTabs.forEach(tab=>tab.classList.toggle("active",tab.dataset.authMode===mode));
    authSubmit.innerHTML=mode==="login"?'Se connecter <span>↗</span>':'Créer mon compte <span>↗</span>';
    authPassword.autocomplete=mode==="login"?"current-password":"new-password";
    if(registerFields){registerFields.hidden=mode!=="register";[authFirstName,authLastName,authDisplayName].forEach(input=>{if(input)input.required=mode==="register";});}
    authHelp.textContent=mode==="login"?"Connectez-vous pour retrouver votre espace.":"Votre mot de passe doit respecter les 5 critères suivants :";
    const passwordRules=document.querySelector("#password-rules");if(passwordRules)passwordRules.hidden=mode!=="register";
    updatePasswordChecklist();
    authTitle.textContent=mode==="login"?"Retrouvez votre espace de travail.":"Créez votre espace professionnel.";
    if(authIntro)authIntro.textContent=mode==="login"?"Connectez-vous pour retrouver vos projets et documents sur tous vos appareils.":"Créez votre compte pour sauvegarder vos projets et retrouver vos documents sur tous vos appareils.";
    setAuthMessage("");
  }
  authTabs.forEach(tab=>tab.addEventListener("click",()=>setAuthMode(tab.dataset.authMode)));
  authFirstName?.addEventListener("input",()=>{if(authDisplayName&&!authDisplayName.dataset.edited)authDisplayName.value=[authFirstName.value,authLastName?.value].filter(Boolean).join(" ");});
  authLastName?.addEventListener("input",()=>{if(authDisplayName&&!authDisplayName.dataset.edited)authDisplayName.value=[authFirstName?.value,authLastName.value].filter(Boolean).join(" ");});
  authDisplayName?.addEventListener("input",()=>{authDisplayName.dataset.edited="1";});
  function asTime(value){if(typeof value==="number")return value;if(typeof value==="string"&&/^\\d{10,13}$/.test(value))return Number(value);const parsed=Date.parse(value);return Number.isFinite(parsed)?parsed:Date.now();}
  function normalizeProject(p){return {...p,createdAt:asTime(p.createdAt||p.created_at),updatedAt:asTime(p.updatedAt||p.updated_at)};}
  function normalizeDocument(d){let history=d.history;if(!Array.isArray(history)&&typeof d.historyJson==="string"){try{history=JSON.parse(d.historyJson);}catch{history=[];}}return {...d,history:Array.isArray(history)?history:[],createdAt:asTime(d.createdAt||d.created_at),updatedAt:asTime(d.updatedAt||d.updated_at),projectName:d.projectName||""};}
  function mergeByFreshness(remote,local,key){
    const map=new Map();
    [...remote,...local].forEach(item=>{const previous=map.get(item.id);if(!previous||asTime(item.updatedAt)>=asTime(previous.updatedAt))map.set(item.id,item);});
    return [...map.values()];
  }
  async function apiRequest(path,options={}){
    const response=await fetch(AUTH_URL+path,{...options,credentials:"include",headers:{"Content-Type":"application/json",...(options.headers||{})}});
    const data=await response.json().catch(()=>({}));
    if(!response.ok){const error=new Error(data.error||"Erreur de connexion ("+response.status+").");error.status=response.status;throw error;}
    return data;
  }

  // Snapshots : imports manuels, privés et explicitement autorisés.
  const snapshotForm=document.querySelector("#snapshot-form");
  const snapshotList=document.querySelector("#snapshot-list");
  const snapshotFeedback=document.querySelector("#snapshot-feedback");
  const snapshotSubmit=document.querySelector("#snapshot-submit");
  function renderSnapshots(items){
    if(!snapshotList)return;
    snapshotList.replaceChildren();
    if(!Array.isArray(items)||!items.length){
      const empty=document.createElement("div");empty.className="empty-state";
      const icon=document.createElement("span");icon.textContent="◈";
      const title=document.createElement("strong");title.textContent="Aucun snapshot enregistré";
      const note=document.createElement("small");note.textContent="Importez votre premier contenu autorisé pour commencer.";
      empty.append(icon,title,note);snapshotList.append(empty);return;
    }
    items.forEach(item=>{
      const card=document.createElement("article");card.className="snapshot-card";
      const head=document.createElement("div");head.className="snapshot-card-head";
      const title=document.createElement("strong");title.textContent=item.title||"Document sans titre";
      const status=document.createElement("span");status.className="snapshot-state";status.textContent="Non vérifié";
      head.append(title,status);
      const meta=document.createElement("small");meta.className="snapshot-meta";
      meta.textContent=(item.metier||"general")+" · Révision "+(item.revision||1)+" · "+dateLabel(item.collectedAt);
      const link=document.createElement("a");link.className="snapshot-source";link.href=item.url;link.target="_blank";link.rel="noopener noreferrer";link.textContent=item.url;
      const preview=document.createElement("p");preview.className="snapshot-preview";preview.textContent=(item.text||"").slice(0,240)+(item.text?.length>240?"…":"");
      const hash=document.createElement("small");hash.className="snapshot-hash";hash.textContent="SHA-256 · "+(item.contentHash||"").slice(0,20)+"…";
      const remove=document.createElement("button");remove.type="button";remove.className="text-button member-remove";remove.textContent="Supprimer";
      remove.addEventListener("click",async()=>{
        if(!window.confirm("Supprimer définitivement ce snapshot de votre espace privé ?"))return;
        remove.disabled=true;
        try{await apiRequest("/snapshots/"+encodeURIComponent(item.id),{method:"DELETE"});await loadSnapshots();notify("Snapshot supprimé.");}
        catch(error){snapshotFeedback.textContent=error.message||"Suppression impossible.";remove.disabled=false;}
      });
      card.append(head,meta,link,preview,hash,remove);snapshotList.append(card);
    });
  }
  async function loadSnapshots(){
    if(!snapshotList||!cloudReady)return;
    snapshotList.replaceChildren();
    const loading=document.createElement("p");loading.className="mission-history-empty";loading.textContent="Chargement de votre base documentaire…";snapshotList.append(loading);
    try{const data=await apiRequest("/snapshots?limit=50");renderSnapshots(data.snapshots||[]);}
    catch(error){snapshotList.replaceChildren();const message=document.createElement("p");message.className="snapshot-feedback error";message.textContent=error.message||"Impossible de charger les snapshots.";snapshotList.append(message);}
  }
  snapshotForm?.addEventListener("submit",async event=>{
    event.preventDefault();
    if(!cloudReady){snapshotFeedback.textContent="Connectez-vous pour enregistrer un snapshot.";return;}
    snapshotSubmit.disabled=true;snapshotFeedback.textContent="Validation et enregistrement…";snapshotFeedback.classList.remove("error");
    try{
      const data=await apiRequest("/snapshots",{method:"POST",body:JSON.stringify({
        url:document.querySelector("#snapshot-url").value.trim(),
        title:document.querySelector("#snapshot-title").value.trim(),
        text:document.querySelector("#snapshot-text").value,
        metier:document.querySelector("#snapshot-metier").value,
        permissionConfirmed:document.querySelector("#snapshot-permission").checked,
        permissionBasis:document.querySelector("#snapshot-permission-basis").value.trim()
      })});
      const state=data.snapshot?.status;
      snapshotFeedback.textContent=state==="unchanged"?"Ce contenu existe déjà : aucun doublon créé.":state==="updated"?"Contenu modifié : nouvelle révision enregistrée.":"Snapshot enregistré dans votre espace privé.";
      snapshotForm.reset();await loadSnapshots();
    }catch(error){snapshotFeedback.textContent=error.message||"Impossible d’enregistrer ce snapshot.";snapshotFeedback.classList.add("error");}
    finally{snapshotSubmit.disabled=false;}
  });
  document.querySelector("#refresh-snapshots")?.addEventListener("click",loadSnapshots);
  document.querySelector('[data-view="snapshots"]')?.addEventListener("click",loadSnapshots);

  const commonLoading=document.querySelector("#common-loading"),commonNoOrg=document.querySelector("#common-no-org"),commonWorkspace=document.querySelector("#common-workspace");
  const commonFeed=document.querySelector("#common-feed"),commonMembers=document.querySelector("#common-members");
  const invitePanel=document.querySelector("#common-invite-panel"),inviteValue=document.querySelector("#common-invite-value"),inviteStatus=document.querySelector("#common-invite-status");
  let organizationData=null;
  async function loadCompanyInvites(){
    const list=document.querySelector("#company-invite-list");if(!list)return;
    try{
      const data=await apiRequest("/organization/invites");list.replaceChildren();
      const labels={active:"Active",expired:"Expirée",exhausted:"Utilisations épuisées",revoked:"Révoquée"};
      (data.invites||[]).forEach(invite=>{
        const row=document.createElement("article");row.className="company-invite-row";
        const info=document.createElement("div");info.className="company-invite-info";
        const state=document.createElement("strong");state.textContent=labels[invite.status]||invite.status;
        const meta=document.createElement("small");meta.textContent="Créée par "+invite.createdByName+" · "+new Intl.DateTimeFormat("fr-FR",{dateStyle:"medium"}).format(new Date(invite.createdAt));
        const usage=document.createElement("small");usage.textContent=invite.uses+" / "+invite.maxUses+" utilisation(s) · Expire le "+new Intl.DateTimeFormat("fr-FR",{dateStyle:"medium"}).format(new Date(invite.expiresAt));
        info.append(state,meta,usage);row.append(info);
        if(invite.status==="active"){
          const revoke=document.createElement("button");revoke.type="button";revoke.className="text-button member-remove";revoke.textContent="Révoquer";
          revoke.addEventListener("click",async()=>{if(!window.confirm("Révoquer cette invitation ? Le code ne permettra plus de rejoindre l’entreprise."))return;revoke.disabled=true;try{await apiRequest("/organization/invites/"+encodeURIComponent(invite.id),{method:"DELETE"});await loadCompanyInvites();await loadOrganizationActivityOnly();notify("Invitation révoquée.");}catch(error){notify(error.message);revoke.disabled=false;}});
          row.append(revoke);
        }
        list.append(row);
      });
      if(!(data.invites||[]).length){const empty=document.createElement("p");empty.className="company-invite-empty";empty.textContent="Aucune invitation créée pour le moment.";list.append(empty);}
    }catch(error){list.textContent=error.message||"Impossible de charger les invitations.";}
  }
  async function loadOrganizationActivityOnly(){
    try{const data=await apiRequest("/organization/activity");renderOrganizationActivity(data.activities||[]);}catch{}
  }
  function renderOrganizationActivity(activities){
    const list=document.querySelector("#common-activity-list"),empty=document.querySelector("#common-activity-empty");
    if(!list||!empty)return;list.replaceChildren();
    if(!activities?.length){empty.hidden=false;return;}empty.hidden=true;
    const labels={invite_revoked:"a révoqué une invitation",role_changed:"a modifié un rôle",member_removed:"a retiré un membre",invite_created:"a créé une invitation",member_joined:"a rejoint l’espace",project_created:"a créé un projet",project_deleted:"a supprimé un projet",document_shared:"a partagé un document",post_created:"a publié un travail",post_deleted:"a supprimé une publication",comment_created:"a ajouté un commentaire"};
    activities.forEach(activity=>{
      const row=document.createElement("article");row.className="common-activity-item";
      const dot=document.createElement("span");dot.className="common-activity-dot";dot.setAttribute("aria-hidden","true");
      const content=document.createElement("div");content.className="common-activity-content";
      const line=document.createElement("p");const actor=document.createElement("strong");actor.textContent=activity.actorName||"Ancien membre";line.append(actor,document.createTextNode(" "+(labels[activity.action]||"a effectué une action")));
      const detail=document.createElement("small");detail.textContent=activity.details||"";
      const time=document.createElement("time");time.dateTime=activity.createdAt||"";time.textContent=activity.createdAt?new Intl.DateTimeFormat("fr-FR",{dateStyle:"medium",timeStyle:"short"}).format(new Date(activity.createdAt)):"";
      content.append(line);if(activity.details)content.append(detail);row.append(dot,content,time);list.append(row);
    });
  }
  function renderCommonFeed(){
    commonFeed.replaceChildren();const posts=organizationData?.posts||[];
    if(!posts.length){const p=document.createElement("p");p.textContent="Aucun travail partagé pour le moment.";commonFeed.append(p);return;}
    posts.forEach(post=>{
      const card=document.createElement("article");card.className="common-post";
      const title=document.createElement("strong");title.textContent=post.title;
      const meta=document.createElement("small");meta.textContent=post.authorName+" · "+dateLabel(post.createdAt);
      const authorRow=document.createElement("div");authorRow.className="common-author-row";
      const authorAvatar=document.createElement("div");authorAvatar.className="common-author-avatar";setAvatarElement(authorAvatar,post.authorAvatar,(post.authorName||"M").slice(0,1).toUpperCase());
      const authorInfo=document.createElement("div");authorInfo.className="common-author-info";const authorName=document.createElement("strong");authorName.textContent=post.authorName||"Membre ERGAVO";const authorProfession=document.createElement("small");authorProfession.textContent=post.authorProfession||"Membre";authorInfo.append(authorName,authorProfession);authorRow.append(authorAvatar,authorInfo);
      const body=document.createElement("pre");body.className="common-post-body";body.textContent=post.body;card.append(title,authorRow,meta,body);
      const comments=document.createElement("div");comments.className="common-comments";
      (post.comments||[]).forEach(comment=>{const item=document.createElement("div");item.className="common-comment";const author=document.createElement("strong");author.textContent=comment.authorName+" · "+dateLabel(comment.createdAt);const text=document.createElement("p");text.textContent=comment.body;item.append(author,text);comments.append(item);});
      const commentForm=document.createElement("form");commentForm.className="common-comment-form";const commentInput=document.createElement("input");commentInput.maxLength=3000;commentInput.placeholder="Ajouter un commentaire…";commentInput.required=true;const commentButton=document.createElement("button");commentButton.className="secondary-button";commentButton.textContent="Commenter";commentForm.append(commentInput,commentButton);
      commentForm.addEventListener("submit",async event=>{event.preventDefault();commentButton.disabled=true;try{await apiRequest("/organization/comments",{method:"POST",body:JSON.stringify({postId:post.id,body:commentInput.value})});await loadOrganization();}catch(e){notify(e.message);}finally{commentButton.disabled=false;}});
      comments.append(commentForm);card.append(comments);
      if(post.userId===accountUser?.id||["owner","admin","moderator"].includes(organizationData.organization.role)){const del=document.createElement("button");del.className="text-button";del.textContent="Supprimer";let armed=false;del.addEventListener("click",async()=>{if(!armed){armed=true;del.textContent="Confirmer la suppression ?";notify("Appuie une seconde fois pour supprimer cette publication.");return;}del.disabled=true;try{await apiRequest("/organization/posts/"+encodeURIComponent(post.id),{method:"DELETE"});await loadOrganization();notify("Publication supprimée.");}catch(e){armed=false;del.disabled=false;del.textContent="Supprimer";notify(e.message);}});card.append(del);}
      commonFeed.append(card);
    });
  }
  function renderSharedProjects(){
    const projects=organizationData?.sharedProjects||[],docs=organizationData?.sharedDocuments||[];
    const list=document.querySelector("#shared-project-list"),select=document.querySelector("#shared-document-project");
    if(!list||!select)return;list.replaceChildren();select.replaceChildren();
    const placeholder=document.createElement("option");placeholder.value="";placeholder.textContent="Choisir un projet";select.append(placeholder);
    projects.forEach(project=>{
      const option=document.createElement("option");option.value=project.id;option.textContent=project.name;select.append(option);
      const card=document.createElement("article");card.className="shared-project-card";
      const title=document.createElement("h3");title.textContent=project.name;
      const desc=document.createElement("p");desc.textContent=project.description||"Aucune description.";
      const meta=document.createElement("small");const projectDocs=docs.filter(doc=>doc.projectId===project.id);meta.textContent=projectDocs.length+" document(s) · mis à jour "+dateLabel(project.updatedAt);
      card.append(title,desc,meta);
      if(!projectDocs.length){const empty=document.createElement("div");empty.className="shared-project-empty";empty.textContent="Aucun document dans ce projet.";card.append(empty);}
      projectDocs.forEach(doc=>{const item=document.createElement("div");item.className="shared-project-doc";const name=document.createElement("strong");name.textContent=doc.title;const by=document.createElement("small");by.textContent=doc.authorName+" · "+dateLabel(doc.updatedAt);const content=document.createElement("pre");content.textContent=doc.body;item.append(name,by,content);card.append(item);});
      if(["owner","admin","moderator"].includes(organizationData?.organization?.role)){const del=document.createElement("button");del.className="text-button";del.textContent="Supprimer le projet";let armed=false;del.addEventListener("click",async()=>{if(!armed){armed=true;del.textContent="Confirmer la suppression ?";notify("Appuie une seconde fois pour supprimer ce projet partagé.");return;}del.disabled=true;try{await apiRequest("/organization/projects/"+encodeURIComponent(project.id),{method:"DELETE"});await loadOrganization();notify("Projet partagé supprimé.");}catch(error){armed=false;del.disabled=false;del.textContent="Supprimer le projet";notify(error.message);}});card.append(del);}
      list.append(card);
    });
    if(!projects.length){const empty=document.createElement("p");empty.className="shared-project-empty";empty.textContent="Aucun projet partagé. Créez le premier projet de l’équipe.";list.append(empty);}
  }
  async function loadOrganization(){
    if(!cloudReady)return;commonLoading.hidden=false;commonNoOrg.hidden=true;commonWorkspace.hidden=true;commonLoading.textContent="Chargement de l’espace commun…";
    try{organizationData=await apiRequest("/organization");commonLoading.hidden=true;if(!organizationData.organization){commonNoOrg.hidden=false;return;}
      commonWorkspace.hidden=false;document.querySelector("#common-company-name").textContent=organizationData.organization.name;const activityData=await apiRequest("/organization/activity");renderOrganizationActivity(activityData.activities||[]);
      const roleLabel=organizationData.organization.role==="owner"?"Responsable":organizationData.organization.role==="admin"?"Administrateur":organizationData.organization.role==="moderator"?"Modérateur":"Membre";document.querySelector("#common-members-count").textContent=(organizationData.members||[]).length+" membre(s) · Votre rôle : "+roleLabel;
      document.querySelector("#create-company-invite").hidden=!["owner","admin"].includes(organizationData.organization.role);document.querySelector("#delete-company-space").hidden=organizationData.organization.role!=="owner";if(["owner","admin"].includes(organizationData.organization.role)){document.querySelector("#common-invite-panel").hidden=false;await loadCompanyInvites();}else{document.querySelector("#common-invite-panel").hidden=true;}
      commonMembers.replaceChildren();(organizationData.members||[]).forEach(m=>{
        const row=document.createElement("div");row.className="common-member-row";
        const avatar=document.createElement("div");avatar.className="common-author-avatar";
        const name=m.displayName||[m.firstName,m.lastName].filter(Boolean).join(" ")||"Membre ERGAVO";
        setAvatarElement(avatar,m.avatarData,name.slice(0,1).toUpperCase());
        const identity=document.createElement("div");identity.className="common-member-identity";
        const publicName=document.createElement("strong");publicName.textContent=name;
        const profession=document.createElement("small");profession.textContent=m.profession||"Profession non renseignée";
        identity.append(publicName,profession);row.append(avatar,identity);
        const role=document.createElement("small");role.className="common-member-role";
        role.textContent=m.role==="owner"?"Responsable":m.role==="admin"?"Administrateur":m.role==="moderator"?"Modérateur":"Membre";row.append(role);
        const currentRole=organizationData.organization.role;
        const canManageRoles=(currentRole==="owner"||currentRole==="admin")&&m.role!=="owner";
        const canRemove=(currentRole==="owner"&&m.role!=="owner")||(currentRole==="admin"&&["admin","moderator","member"].includes(m.role))||(currentRole==="moderator"&&m.role==="member");
        if(canManageRoles||canRemove){
          const controls=document.createElement("div");controls.className="common-member-controls";
          if(canManageRoles){
            const select=document.createElement("select");select.setAttribute("aria-label","Rôle de "+name);
            [["member","Membre"],["moderator","Modérateur"],["admin","Administrateur"]].forEach(([value,label])=>{const option=document.createElement("option");option.value=value;option.textContent=label;select.append(option);});
            select.value=m.role;
            const save=document.createElement("button");save.type="button";save.className="text-button";save.textContent="Appliquer";
            save.addEventListener("click",async()=>{save.disabled=true;try{await apiRequest("/organization/members/"+encodeURIComponent(m.id)+"/role",{method:"PUT",body:JSON.stringify({role:select.value})});await loadOrganization();notify("Rôle mis à jour.");}catch(error){notify(error.message);save.disabled=false;}});
            controls.append(select,save);
          }
          if(canRemove){
            const remove=document.createElement("button");remove.type="button";remove.className="text-button member-remove";remove.textContent="Retirer";
            remove.addEventListener("click",async()=>{if(!window.confirm("Retirer "+name+" de cet espace commun ? Cette personne perdra immédiatement l’accès aux projets, documents, publications et membres de l’entreprise."))return;remove.disabled=true;try{await apiRequest("/organization/members/"+encodeURIComponent(m.id),{method:"DELETE"});await loadOrganization();notify("Membre retiré de l’espace.");}catch(error){notify(error.message);remove.disabled=false;}});
            controls.append(remove);
          }
          row.append(controls);
        }
        commonMembers.append(row);
      });renderCommonFeed();renderSharedProjects();
    }catch(e){commonLoading.hidden=false;commonLoading.textContent=e.message||"Erreur de chargement.";}
  }
  document.querySelector("#delete-company-space")?.addEventListener("click",async()=>{const name=organizationData?.organization?.name||"cet espace";if(!window.confirm("Supprimer définitivement l’espace commun « "+name+" » ? Tous les projets, documents partagés, publications, commentaires et accès des membres seront supprimés. Cette action est irréversible."))return;if(!window.confirm("Dernière confirmation : supprimer l’espace de l’entreprise ?"))return;const button=document.querySelector("#delete-company-space");button.disabled=true;try{await apiRequest("/organization",{method:"DELETE"});await loadOrganization();notify("Espace de l’entreprise supprimé.");}catch(error){notify(error.message);button.disabled=false;}});
  document.querySelector("#shared-project-form")?.addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget;const button=e.currentTarget.querySelector("button");button.disabled=true;try{await apiRequest("/organization/projects",{method:"POST",body:JSON.stringify({name:document.querySelector("#shared-project-name").value,description:document.querySelector("#shared-project-description").value})});form.reset();await loadOrganization();notify("Projet partagé créé.");}catch(error){notify(error.message);}finally{button.disabled=false;}});
  document.querySelector("#refresh-shared-projects")?.addEventListener("click",loadOrganization);
  document.querySelector("#shared-document-form")?.addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget;const button=e.currentTarget.querySelector("button.primary-button");button.disabled=true;const status=document.querySelector("#shared-document-status");try{await apiRequest("/organization/documents",{method:"POST",body:JSON.stringify({projectId:document.querySelector("#shared-document-project").value,title:document.querySelector("#shared-document-title").value,body:document.querySelector("#shared-document-body").value})});form.reset();status.textContent="Document ajouté au projet partagé.";await loadOrganization();}catch(error){status.textContent=error.message;}finally{button.disabled=false;}});
  document.querySelector("#copy-current-to-shared")?.addEventListener("click",()=>{if(!activeId){document.querySelector("#shared-document-status").textContent="Ouvre un document personnel avant de l’insérer.";return;}saveCurrentDocument(false);const doc=documents.find(x=>x.id===activeId);document.querySelector("#shared-document-title").value=doc.title;document.querySelector("#shared-document-body").value=doc.body;document.querySelector("#shared-document-status").textContent="Vérifie le contenu : il sera partagé avec toute l’entreprise après validation.";});
  document.querySelector("#company-create-form")?.addEventListener("submit",async e=>{e.preventDefault();const b=e.currentTarget.querySelector("button");b.disabled=true;try{await apiRequest("/organization/create",{method:"POST",body:JSON.stringify({name:document.querySelector("#company-name").value})});await loadOrganization();notify("Espace commun créé.");}catch(x){notify(x.message);}finally{b.disabled=false;}});
  document.querySelector("#company-join-form")?.addEventListener("submit",async e=>{e.preventDefault();const b=e.currentTarget.querySelector("button");b.disabled=true;try{await apiRequest("/organization/join",{method:"POST",body:JSON.stringify({inviteCode:document.querySelector("#company-invite-code").value})});await loadOrganization();notify("Entreprise rejointe.");}catch(x){notify(x.message);}finally{b.disabled=false;}});
  document.querySelector("#create-company-invite")?.addEventListener("click",async()=>{try{const d=await apiRequest("/organization/invite",{method:"POST",body:"{}"});inviteValue.textContent=d.inviteCode;inviteStatus.textContent="Valable jusqu’au "+new Intl.DateTimeFormat("fr-FR",{dateStyle:"medium"}).format(new Date(d.expiresAt));invitePanel.hidden=false;await loadCompanyInvites();}catch(e){notify(e.message);}});
  document.querySelector("#refresh-company-invites")?.addEventListener("click",loadCompanyInvites);
  document.querySelector("#copy-company-invite")?.addEventListener("click",async()=>{try{await navigator.clipboard.writeText(inviteValue.textContent);inviteStatus.textContent="Code copié.";}catch{inviteStatus.textContent="Sélectionne le code pour le copier.";const r=document.createRange();r.selectNodeContents(inviteValue);const s=window.getSelection();s.removeAllRanges();s.addRange(r);}});
  document.querySelector("#refresh-common")?.addEventListener("click",loadOrganization);
  document.querySelector("#refresh-common-activity")?.addEventListener("click",loadOrganization);
  document.querySelector("#share-current-document")?.addEventListener("click",()=>{if(!activeId){document.querySelector("#common-post-status").textContent="Ouvre un document personnel avant de l’insérer.";return;}saveCurrentDocument(false);const d=documents.find(x=>x.id===activeId);document.querySelector("#common-post-title").value=d.title;document.querySelector("#common-post-body").value=d.body;document.querySelector("#common-post-status").textContent="Vérifie le contenu : il sera visible par toute l’entreprise.";});
  document.querySelector("#common-post-form")?.addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget;const b=e.currentTarget.querySelector("button.primary-button");b.disabled=true;try{await apiRequest("/organization/posts",{method:"POST",body:JSON.stringify({title:document.querySelector("#common-post-title").value,body:document.querySelector("#common-post-body").value})});form.reset();document.querySelector("#common-post-status").textContent="Publication partagée.";await loadOrganization();}catch(x){document.querySelector("#common-post-status").textContent=x.message;}finally{b.disabled=false;}});

  const WORKSPACE_CONFLICT_BACKUP_KEY="ergavo.workspace.conflict-backup.v1";
  function preserveWorkspaceAfterConflict(){
    try{
      const snapshot={ownerId:accountUser?.id||"",revision:workspaceRevision,createdAt:new Date().toISOString(),projects,documents,deletions:workspaceDeletions};
      localStorage.setItem(WORKSPACE_CONFLICT_BACKUP_KEY,JSON.stringify(snapshot));
      return true;
    }catch{return false;}
  }
  async function syncWorkspace(){
    if(!cloudReady||!accountUser)return;
    const payload={baseRevision:workspaceRevision,projects,documents:documents.map(d=>({id:d.id,projectId:d.projectId||"",title:d.title||"Document sans titre",body:d.body||"",history:Array.isArray(d.history)?d.history.slice(0,20):[],createdAt:d.createdAt||d.updatedAt,updatedAt:d.updatedAt||Date.now()})),deletions:workspaceDeletions};
    const result=await apiRequest("/workspace/sync",{method:"PUT",body:JSON.stringify(payload)});
    if(Number.isInteger(result.revision))workspaceRevision=result.revision;
    try{
      const snapshot=JSON.parse(localStorage.getItem(WORKSPACE_CONFLICT_BACKUP_KEY)||"null");
      if(snapshot?.ownerId===accountUser.id)localStorage.removeItem(WORKSPACE_CONFLICT_BACKUP_KEY);
    }catch{}
    return result;
  }
  function scheduleCloudSync(){
    if(!cloudReady||!accountUser)return;
    if(cloudSyncTimer)clearTimeout(cloudSyncTimer);
    cloudSyncTimer=setTimeout(async()=>{
      cloudSyncTimer=null;
      try{await syncWorkspace();if(editorStatus&&activeId){editorStatus.textContent="Synchronisé avec votre compte · "+new Intl.DateTimeFormat("fr-FR",{hour:"2-digit",minute:"2-digit"}).format(new Date());editorStatus.classList.remove("saving","save-error");editorStatus.classList.add("saved");}}
      catch(error){
        const isConflict=error.status===409;
        const backupSaved=isConflict?preserveWorkspaceAfterConflict():false;
        if(editorStatus&&activeId){
          editorStatus.textContent=isConflict
            ?(backupSaved?"Conflit détecté · copie locale de sécurité conservée":"Conflit détecté · données conservées sur cet appareil")
            :"Synchronisation en échec · vos données restent sur cet appareil";
          editorStatus.classList.remove("saving","saved");editorStatus.classList.add("save-error");
        }
        notify(isConflict
          ?"Un autre appareil a modifié cet espace. Ne rechargez pas la page : vos données locales restent sur cet appareil. Téléchargez une sauvegarde depuis Paramètres avant toute reconnexion."
          :"Synchronisation non effectuée : "+error.message);
      }
    },1200);
  }
  async function activateAccount(user){
    const cachedOwner=localStorage.getItem(WORKSPACE_OWNER_KEY);
    const hasUnclaimedLocalWorkspace=!cachedOwner&&(projects.length>0||documents.length>0||workspaceDeletions.length>0);
    if(hasUnclaimedLocalWorkspace&&!window.confirm("Des documents ou projets locaux ne sont associés à aucun compte. Voulez-vous les rattacher à ce compte et les synchroniser ? Choisissez Annuler pour conserver ces données sur cet appareil sans les transférer.")){
      try{await apiRequest("/auth/logout",{method:"POST",body:"{}"});}catch{}
      accountUser=null;cloudReady=false;workspaceRevision=0;authGate.hidden=false;logoutButton.hidden=true;
      setAuthMessage("Connexion annulée. Vos documents locaux sont conservés sur cet appareil et n’ont pas été transférés.");
      return;
    }
    accountUser=user;
    try{const result=await apiRequest("/profile");applyProfile(result.profile);}catch(error){notify("Impossible de charger le profil : "+error.message);}
    profileMeta.textContent="Compte connecté";
    logoutButton.hidden=false;
    setAuthMessage("Chargement de votre espace…");
    const remote=await apiRequest("/workspace");
    workspaceRevision=Number.isInteger(remote.revision)?remote.revision:0;
    const serverProjects=(remote.projects||[]).map(normalizeProject);
    const serverDocuments=(remote.documents||[]).map(normalizeDocument);
    // Vérifier le propriétaire AVANT de lire le cache local : un cache d'un autre compte
    // ne doit jamais être fusionné dans l'espace du compte qui vient de se connecter.
    if(cachedOwner&&cachedOwner!==user.id){
      clearLocalWorkspaceCache();
      notify("Cache local d’un autre compte isolé.");
    }
    const localProjects=projects.map(normalizeProject);
    const localDocuments=documents.map(normalizeDocument);
    const combined=new Map();
    for(const x of [...(remote.deletions||[]),...workspaceDeletions])if(x&&["project","document"].includes(x.itemType)&&typeof x.itemId==="string"){const k=x.itemType+":"+x.itemId;if(!combined.has(k))combined.set(k,{itemType:x.itemType,itemId:x.itemId,deletedAt:asTime(x.deletedAt)});}
    workspaceDeletions=[...combined.values()];
    const merged=applyDeletions(mergeByFreshness(serverProjects,localProjects,"id"),mergeByFreshness(serverDocuments,localDocuments,"id"),workspaceDeletions);
    projects=merged.projects;documents=merged.documents;
    documents.forEach(doc=>{doc.projectName=projects.find(project=>project.id===doc.projectId)?.name||"";});
    saveDeletions();
    localStorage.setItem(PROJECT_KEY,JSON.stringify(projects));
    localStorage.setItem(DOC_KEY,JSON.stringify(documents));
    localStorage.setItem(WORKSPACE_OWNER_KEY,user.id);
    renderProjects();renderDocuments();
    cloudReady=true;
    let syncConflict=false;
    try{await syncWorkspace();}
    catch(error){
      if(error.status!==409)throw error;
      syncConflict=true;
      const backupSaved=preserveWorkspaceAfterConflict();
      notify(backupSaved
        ?"Conflit de synchronisation : une copie locale de sécurité a été conservée. Ne rechargez pas la page. Téléchargez une sauvegarde depuis Paramètres avant toute reconnexion."
        :"Conflit de synchronisation : vos données restent sur cet appareil, mais la copie de sécurité automatique n’a pas pu être créée. Ne rechargez pas la page.");
    }
    navigate("overview");
    setMobileMenuOpen(false);
    authGate.hidden=true;
    await loadOrganization();
    await loadSnapshots();
    await refreshAssistantCapability();
    if(!syncConflict)notify("Espace synchronisé. Vous êtes connecté.");
  }
  authForm?.addEventListener("submit",async event=>{
    event.preventDefault();
    if(authMode==="register"&&!passwordMeetsPolicy(authPassword.value)){updatePasswordChecklist();setAuthMessage("Le mot de passe ne respecte pas encore tous les critères.",true);return;}
    authSubmit.disabled=true;setAuthMessage(authMode==="login"?"Connexion…":"Création du compte…");
    try{
      const data=await apiRequest(authMode==="login"?"/auth/login":"/auth/register",{method:"POST",body:JSON.stringify(authMode==="login"?{email:authEmail.value,password:authPassword.value}:{email:authEmail.value,password:authPassword.value,firstName:authFirstName.value,lastName:authLastName.value,displayName:authDisplayName.value,profession:authProfession.value})});
      await activateAccount(data.user);
    }catch(error){setAuthMessage(error.message,true);}
    finally{authSubmit.disabled=false;}
  });
  logoutButton.addEventListener("click",async()=>{
    try{await apiRequest("/auth/logout",{method:"POST",body:"{}"});}catch{}
    cloudReady=false;accountUser=null;workspaceRevision=0;organizationData=null;authGate.hidden=false;profileName.textContent="Mon espace";profileMeta.textContent="Session locale";logoutButton.hidden=true;setAuthMode("login");notify("Vous êtes déconnecté.");
  });
  (async()=>{
    if(directLogin){authGate.hidden=false;return;}
    try{
      const data=await apiRequest("/auth/me",{method:"GET",headers:{}});
      if(data.user)await activateAccount(data.user);
      else authGate.hidden=false;
    }catch(error){authGate.hidden=false;if(error.status===401){setAuthMessage("");}else{setAuthMessage("Impossible de vérifier la session. Vérifiez votre connexion puis réessayez.",true);}}
  })();


  // Missions — interface du premier moteur vérifié.
  const missionForm=document.querySelector("#mission-task-form");
  const missionTask=document.querySelector("#mission-task");
  const missionSubmit=document.querySelector("#mission-submit");
  const missionFeedback=document.querySelector("#mission-feedback");
  const missionHistory=document.querySelector("#mission-history-list");
  const missionDetail=document.querySelector("#mission-detail");
  const missionDetailStatus=document.querySelector("#mission-detail-status");
  const missionDetailSubtitle=document.querySelector("#mission-detail-subtitle");
  let selectedMissionId=null;
  let pendingMissionRequest=null;
  const missionStatusLabels={planning:"Préparation",running:"Exécution",verifying:"Vérification",completed:"Terminée",failed:"Échec",awaiting_input:"En attente d’informations",awaiting_approval:"En attente d’approbation",cancelled:"Annulée"};
  function missionElement(tag,className,text){
    const node=document.createElement(tag);
    if(className)node.className=className;
    if(text!==undefined)node.textContent=String(text);
    return node;
  }
  function missionDate(value){
    if(!value)return "Date inconnue";
    const date=new Date(value);
    return Number.isNaN(date.getTime())?"Date inconnue":new Intl.DateTimeFormat("fr-FR",{dateStyle:"medium",timeStyle:"short"}).format(date);
  }
  function renderMissionDetail(mission){
    if(!missionDetail||!mission)return;
    selectedMissionId=mission.id;
    const label=missionStatusLabels[mission.status]||mission.status||"État inconnu";
    missionDetailStatus.textContent=label;
    missionDetailStatus.className="mission-status "+(mission.status==="completed"?"is-complete":mission.status==="failed"?"is-failed":"is-progress");
    missionDetailSubtitle.textContent="Créée le "+missionDate(mission.createdAt);
    missionDetail.replaceChildren();
    const objective=missionElement("div","mission-objective");
    objective.append(missionElement("span","mission-overline","OBJECTIF"),missionElement("h3","",mission.goal||mission.title||"Mission sans titre"));
    missionDetail.append(objective);
    if(mission.plan){
      const plan=missionElement("section","mission-plan");
      plan.append(missionElement("h3","","Plan proposé"),missionElement("p","mission-strategy",mission.plan.strategy||"Plan validé par le moteur."));
      const steps=Array.isArray(mission.plan.steps)?mission.plan.steps:[];
      steps.forEach((step,index)=>{
        const row=missionElement("div","mission-step");
        row.append(missionElement("span","mission-step-number",String(index+1)),missionElement("div","mission-step-copy"));
        const copy=row.querySelector(".mission-step-copy");
        copy.append(missionElement("strong","",step.toolId==="math.calculate"?"Calculer le résultat":step.toolId==="text.analyze"?"Analyser le texte":step.toolId==="secretariat.correspondence.draft"?"Préparer un courrier / e-mail":"Étape "+(index+1)));
        if(step.toolId==="secretariat.correspondence.draft"){
          copy.append(missionElement("small","","Brouillon uniquement · relecture humaine obligatoire"));
        }
        if(step.input&&typeof step.input.left==="number"&&typeof step.input.right==="number"){
          const symbols={add:"+",subtract:"−",multiply:"×",divide:"÷"};
          copy.append(missionElement("small","",new Intl.NumberFormat("fr-FR").format(step.input.left)+" "+(symbols[step.input.operation]||"·")+" "+new Intl.NumberFormat("fr-FR").format(step.input.right)));
        }
        copy.append(missionElement("small","",step.verification||"Étape contrôlée par le moteur."));
        plan.append(row);
      });
      missionDetail.append(plan);
    }
    if(mission.result&&mission.result.documentType==="correspondence"){
      const result=missionElement("section","mission-result-value");
      result.append(missionElement("span","mission-overline","BROUILLON DE CORRESPONDANCE"));
      result.append(missionElement("strong","",mission.result.subject||"Objet à compléter"));
      result.append(missionElement("pre","mission-correspondence-body",mission.result.body||""));
      if(Array.isArray(mission.result.missingFields)&&mission.result.missingFields.length){
        const missing=missionElement("p","mission-missing-fields","Informations à compléter : "+mission.result.missingFields.join(", "));
        result.append(missing);
      }
      result.append(missionElement("p","mission-human-review-note","Brouillon non envoyé. Relis et valide le contenu avant toute utilisation."));
      missionDetail.append(result);
    }else if(mission.result&&typeof mission.result.value==="number"){
      const result=missionElement("section","mission-result-value");
      result.append(missionElement("span","mission-overline","RÉSULTAT"),missionElement("strong","",new Intl.NumberFormat("fr-FR",{maximumFractionDigits:10}).format(mission.result.value)));
      missionDetail.append(result);
    }else if(mission.result&&Number.isInteger(mission.result.words)){
      const result=missionElement("section","mission-result-value");
      result.append(missionElement("span","mission-overline","ANALYSE DU TEXTE"));
      const grid=missionElement("div","mission-result-grid");
      const stats=[
        ["Mots",mission.result.words],
        ["Caractères",mission.result.characters],
        ["Sans espaces",mission.result.charactersWithoutWhitespace],
        ["Phrases",mission.result.sentences],
        ["Paragraphes",mission.result.paragraphs],
        ["Lecture estimée",mission.result.readingTimeMinutes+" min"]
      ];
      stats.forEach(([label,value])=>{
        const item=missionElement("div","mission-result-stat");
        item.append(missionElement("small","",label),missionElement("strong","",new Intl.NumberFormat("fr-FR").format(value)));
        grid.append(item);
      });
      result.append(grid);
      missionDetail.append(result);
    }
    if(mission.verification){
      const verified=mission.verification.passed===true;
      const panel=missionElement("div","mission-verification "+(verified?"verified":"not-verified"));
      panel.append(missionElement("span","",verified?"✓":"!"),missionElement("div",""));
      const copy=panel.querySelector("div");
      copy.append(missionElement("strong","",verified?"Résultat vérifié":"Vérification non validée"),missionElement("small","",Array.isArray(mission.verification.checks)?mission.verification.checks.join(" · "):"Contrôle du résultat"));
      missionDetail.append(panel);
    }
    if(mission.errorCode)missionDetail.append(missionElement("p","mission-error-code","Code : "+mission.errorCode));
    missionDetail.append(missionElement("p","mission-updated","Dernière mise à jour : "+missionDate(mission.updatedAt)));
  }
  function renderMissionHistory(items){
    if(!missionHistory)return;
    missionHistory.replaceChildren();
    if(!Array.isArray(items)||!items.length){missionHistory.append(missionElement("p","mission-history-empty","Aucune mission pour le moment. Votre historique apparaîtra ici."));return;}
    items.forEach(item=>{
      const button=missionElement("button","mission-history-item");
      button.type="button";
      button.setAttribute("aria-current",item.id===selectedMissionId?"true":"false");
      const copy=missionElement("span","mission-history-copy");
      copy.append(missionElement("strong","",item.title||"Mission sans titre"),missionElement("small","",missionDate(item.createdAt)));
      button.append(copy,missionElement("span","mission-history-state "+(item.status==="completed"?"is-complete":item.status==="failed"?"is-failed":""),missionStatusLabels[item.status]||item.status||"Inconnue"));
      button.addEventListener("click",async()=>{
        missionHistory.querySelectorAll(".mission-history-item").forEach(row=>row.setAttribute("aria-current","false"));
        button.setAttribute("aria-current","true");
        try{const data=await apiRequest("/missions/"+encodeURIComponent(item.id),{method:"GET",headers:{}});renderMissionDetail(data.mission);}
        catch(error){missionFeedback.textContent=error.message||"Impossible de charger cette mission.";}
      });
      missionHistory.append(button);
    });
  }
  const capabilityList=document.querySelector("#mission-capabilities-list");
  const capabilityLoadState=document.querySelector("#capability-load-state");
  async function loadMissionCapabilities(){
    if(!capabilityList)return;
    capabilityList.replaceChildren(missionElement("p","capability-loading","Vérification des fonctions disponibles…"));
    try{
      const data=await apiRequest("/missions/capabilities",{method:"GET",headers:{}});
      capabilityList.replaceChildren();
      const tools=Array.isArray(data.capabilities)?data.capabilities:[];
      const limits=Array.isArray(data.limitations)?data.limitations:[];
      const toolRows=tools.map(tool=>({
        title:tool.id==="math.calculate"?"Outil de calcul":tool.id==="text.analyze"?"Analyse de texte":tool.id,
        detail:tool.description+(tool.maxCharacters? " Limite : "+new Intl.NumberFormat("fr-FR").format(tool.maxCharacters)+" caractères.":""),
        available:true
      }));
      const rows=[
        ...toolRows,
        {title:"Assistant IA",detail:limits.find(item=>item.id==="live-ai-provider")?.message||"État du fournisseur IA inconnu.",available:limits.find(item=>item.id==="live-ai-provider")?.available===true},
        {title:"Recherche documentaire en ligne",detail:limits.find(item=>item.id==="live-web-research")?.message||"État de la recherche inconnu.",available:limits.find(item=>item.id==="live-web-research")?.available===true}
      ];
      rows.forEach(item=>{
        const row=missionElement("div","capability-row");
        const copy=missionElement("div","capability-copy");
        copy.append(missionElement("strong","",item.title),missionElement("small","",item.detail));
        row.append(copy,missionElement("span","capability-badge "+(item.available?"is-available":"is-unavailable"),item.available?"Disponible":"Indisponible"));
        capabilityList.append(row);
      });
      if(capabilityLoadState)capabilityLoadState.textContent="Mis à jour";
    }catch(error){
      capabilityList.replaceChildren(missionElement("p","capability-loading",error.status===401?"Connectez-vous pour consulter les capacités.":"Impossible de vérifier les capacités pour le moment."));
      if(capabilityLoadState)capabilityLoadState.textContent="Non vérifié";
    }
  }
  async function loadMissionHistory(){
    if(!missionHistory)return;
    missionHistory.replaceChildren(missionElement("p","mission-history-empty","Chargement de votre historique…"));
    try{
      const data=await apiRequest("/missions",{method:"GET",headers:{}});
      renderMissionHistory(data.missions||[]);
    }catch(error){missionHistory.replaceChildren(missionElement("p","mission-history-empty",error.message||"Impossible de charger l’historique."));}
  }
  async function openMissionView(){
    if(!missionHistory)return;
    await Promise.all([loadMissionHistory(),loadMissionCapabilities()]);
  }
  document.querySelectorAll('[data-mission-example]').forEach(button=>button.addEventListener("click",()=>{
    missionTask.value=button.dataset.missionExample||"";
    missionTask.focus();
  }));
  document.querySelector('[data-view="missions"]')?.addEventListener("click",openMissionView);
  document.querySelectorAll('[data-go="missions"]').forEach(button=>button.addEventListener("click",openMissionView));
  document.querySelector("#refresh-missions")?.addEventListener("click",loadMissionHistory);
  missionForm?.addEventListener("submit",async event=>{
    event.preventDefault();
    const task=missionTask.value.trim();
    if(!task){missionFeedback.textContent="Décris la mission avant de l’envoyer.";return;}
    missionSubmit.disabled=true;
    missionFeedback.textContent="Le moteur prépare le plan, exécute l’outil autorisé et vérifie le résultat…";
    try{
      if(!pendingMissionRequest||pendingMissionRequest.task!==task){
        const key=window.crypto?.randomUUID?window.crypto.randomUUID():"mission-"+Date.now()+"-"+Math.random().toString(36).slice(2);
        pendingMissionRequest={task,key};
      }
      const data=await apiRequest("/missions",{method:"POST",headers:{"Idempotency-Key":pendingMissionRequest.key},body:JSON.stringify({task})});
      pendingMissionRequest=null;
      renderMissionDetail(data.mission);
      missionFeedback.textContent=data.replayed?"Mission déjà enregistrée : résultat précédent rechargé.":"Mission terminée. Le résultat et son contrôle sont affichés.";
      await loadMissionHistory();
      missionTask.value="";
    }catch(error){
      missionFeedback.textContent=error.status===422?error.message+" Essayez une opération simple comme 125 × 8.":error.message||"Impossible d’exécuter la mission.";
    }finally{missionSubmit.disabled=false;}
  });

  const textAnalysisForm=document.querySelector("#mission-text-analysis-form");
  const textAnalysisInput=document.querySelector("#mission-text-analysis");
  const textAnalysisSubmit=document.querySelector("#mission-text-analysis-submit");
  const textAnalysisFeedback=document.querySelector("#mission-text-analysis-feedback");
  let pendingTextAnalysisRequest=null;
  textAnalysisForm?.addEventListener("submit",async event=>{
    event.preventDefault();
    const text=textAnalysisInput.value;
    if(!text.trim()){textAnalysisFeedback.textContent="Collez un texte avant de lancer l’analyse.";return;}
    if(text.length>20000){textAnalysisFeedback.textContent="Le texte dépasse la limite de 20 000 caractères.";return;}
    textAnalysisSubmit.disabled=true;
    textAnalysisFeedback.textContent="Analyse locale en cours et vérification indépendante…";
    try{
      if(!pendingTextAnalysisRequest||pendingTextAnalysisRequest.text!==text){
        const key=window.crypto?.randomUUID?window.crypto.randomUUID():"text-analysis-"+Date.now()+"-"+Math.random().toString(36).slice(2);
        pendingTextAnalysisRequest={text,key};
      }
      const data=await apiRequest("/missions",{method:"POST",headers:{"Idempotency-Key":pendingTextAnalysisRequest.key},body:JSON.stringify({toolId:"text.analyze",input:{text}})});
      pendingTextAnalysisRequest=null;
      renderMissionDetail(data.mission);
      textAnalysisFeedback.textContent=data.replayed?"Analyse précédente rechargée depuis l’historique.":"Analyse terminée et résultat vérifié.";
      await loadMissionHistory();
      textAnalysisInput.value="";
    }catch(error){
      textAnalysisFeedback.textContent=error.message||"Impossible d’analyser ce texte.";
    }finally{textAnalysisSubmit.disabled=false;}
  });

  console.info("ERGAVO workspace prototype loaded.");
});