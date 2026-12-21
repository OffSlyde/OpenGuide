const copy = {
  fr: {
    eyebrow:"UN GUIDE OUVERT À TOUS", headline:'Le numérique,<br><span>enfin plus simple.</span>',
    intro:"Des explications claires et des guides pratiques pour mieux comprendre les outils numériques et les démarches du quotidien.",
    cta:"Essayer le guide ↓", status:"Prototype gratuit · Sans compte · En français et en anglais",
    toolEyebrow:"ASSISTANT DE CLARIFICATION", toolTitle:"Qu’aimerais-tu comprendre ?",
    toolDesc:"Choisis un sujet ou écris ta question. OpenGuide te propose un premier parcours simple.",
    questionLabel:"Ta question", placeholder:"Ex. : Comment créer un compte et sécuriser mon mot de passe ?",
    submit:"Obtenir un guide", privacy:"La question reste dans ton navigateur : ce prototype n’envoie aucune donnée à un serveur.",
    f1title:"Des mots simples", f1desc:"Des étapes courtes, sans jargon inutile, pour avancer à son rythme.",
    f2title:"Un accès ouvert", f2desc:"Une initiative open source pensée pour rester gratuite et améliorable par la communauté.",
    f3title:"La sécurité d’abord", f3desc:"Des rappels pour protéger ses comptes et vérifier les informations importantes.",
    disclaimerTitle:"À propos de ce prototype", disclaimerText:"OpenGuide est un projet en développement. Les réponses affichées sont des conseils généraux pré-écrits, pas un service d’assistance automatisé ni un avis professionnel. Vérifie toujours les informations sensibles auprès d’une source officielle.",
    footer:"Projet open source en développement · Contributions bienvenues", result:"Voici un premier parcours", empty:"Écris une question pour commencer.",
    steps:["Définis précisément ce que tu veux accomplir.","Repère le site ou l’application officielle concernée. Évite les liens reçus dans des messages inattendus.","Avance étape par étape et lis les informations avant de valider.","Ne partage jamais ton mot de passe, un code de connexion ou tes coordonnées bancaires.","En cas de doute, arrête-toi et vérifie auprès du service officiel."]
  },
  en: {
    eyebrow:"AN OPEN GUIDE FOR EVERYONE", headline:'Digital life,<br><span>made simpler.</span>',
    intro:"Clear explanations and practical guides to help everyone understand digital tools and everyday online tasks.",
    cta:"Try the guide ↓", status:"Free prototype · No account · French and English",
    toolEyebrow:"CLARITY ASSISTANT", toolTitle:"What would you like to understand?",
    toolDesc:"Choose a topic or write your question. OpenGuide will suggest a simple starting path.",
    questionLabel:"Your question", placeholder:"e.g. How do I create an account and secure my password?",
    submit:"Get a guide", privacy:"Your question stays in your browser: this prototype does not send data to a server.",
    f1title:"Plain language", f1desc:"Short steps, without unnecessary jargon, so you can move at your own pace.",
    f2title:"Open access", f2desc:"An open-source initiative designed to stay free and improve through community contributions.",
    f3title:"Safety first", f3desc:"Reminders to protect your accounts and verify important information.",
    disclaimerTitle:"About this prototype", disclaimerText:"OpenGuide is a project in development. The displayed responses are general pre-written guidance, not an automated support service or professional advice. Always verify sensitive information with an official source.",
    footer:"Open-source project in development · Contributions welcome", result:"Here is a suggested starting path", empty:"Write a question to get started.",
    steps:["Define exactly what you want to achieve.","Find the relevant official website or app. Avoid links in unexpected messages.","Work through each step and read the details before confirming.","Never share your password, sign-in code, or banking details.","If unsure, stop and check with the official service."]
  }
};
let language = "fr";
const $ = id => document.getElementById(id);
function applyLanguage(){
  document.documentElement.lang = language;
  document.querySelectorAll("[data-i18n]").forEach(el => {
    const key = el.dataset.i18n;
    if(copy[language][key]) el.innerHTML = copy[language][key];
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach(el => el.placeholder = copy[language][el.dataset.i18nPlaceholder]);
  $("langToggle").textContent = language === "fr" ? "EN" : "FR";
  document.querySelectorAll(".chip").forEach((button, i) => {
    const fr = ["Créer un compte","Éviter les arnaques","Partager un document"];
    const en = ["Create an account","Avoid scams","Share a document"];
    button.textContent = (language === "fr" ? fr : en)[i];
  });
}
$("langToggle").addEventListener("click", () => { language = language === "fr" ? "en" : "fr"; applyLanguage(); });
document.querySelectorAll(".chip").forEach(button => button.addEventListener("click", () => {
  $("question").value = button.dataset.question;
  $("question").focus();
}));
$("submitQuestion").addEventListener("click", () => {
  const question = $("question").value.trim();
  const box = $("answer");
  if (!question) { box.hidden = false; box.textContent = copy[language].empty; return; }
  box.hidden = false;
  box.innerHTML = `<h3>${copy[language].result}</h3><p></p><ol></ol>`;
  box.querySelector("p").textContent = question;
  copy[language].steps.forEach(step => {
    const li = document.createElement("li"); li.textContent = step; box.querySelector("ol").appendChild(li);
  });
});
$("year").textContent = new Date().getFullYear();
applyLanguage();
