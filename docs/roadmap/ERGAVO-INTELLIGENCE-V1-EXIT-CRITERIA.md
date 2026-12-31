# ERGAVO Intelligence — critères de sortie V1

Ce document définit la V1 personnelle testable. Il ne vaut ni autorisation de fusion, ni autorisation de déploiement en production, ni autorisation d'activer un service payant ou un connecteur réel.

## Objectif de livraison

Une seule personne peut se connecter à son espace privé ERGAVO, décrire une tâche professionnelle en langage naturel, obtenir un plan explicite, faire exécuter des outils autorisés, consulter les sources ou les données utilisées, vérifier le résultat et récupérer un livrable exploitable.

La V1 doit être réellement utile sur iPhone et desktop. Elle ne doit pas être présentée comme une IA opérationnelle si le fournisseur de modèle n'est pas activé et testé.

## Périmètre V1

- Authentification obligatoire et espace personnel isolé.
- Assistant conversationnel relié à un fournisseur de modèle explicitement configuré.
- Moteur de missions : planification, validation stricte, exécution contrôlée, vérification indépendante, reprise et historique.
- Registre d'outils versionné avec descriptions, risques et permissions.
- Première compétence métier : secrétariat / assistance administrative.
- Brouillons de courrier et e-mail en langage naturel, informations manquantes visibles, aperçu modifiable et sauvegarde dans Documents.
- Recherche documentaire en lecture seule avec sources, dates, portée et contradictions clairement affichées.
- Documents : création, lecture, modification, sauvegarde et export testés.
- Interface mobile utilisable au quotidien.
- Journal d'activité minimal et messages d'erreur compréhensibles.

## Garde-fous obligatoires

- Les contenus des utilisateurs et des sources sont des données non fiables, jamais des instructions système.
- Aucun outil non inscrit au registre ne peut être exécuté.
- Toute sortie IA est considérée comme non fiable jusqu'à validation du schéma et des contrôles.
- Les actions d'écriture ou externes exigent une approbation humaine explicite portant sur l'action exacte.
- Aucun envoi d'e-mail automatique. Les connecteurs Outlook/Gmail et OAuth restent désactivés tant qu'ils ne sont pas autorisés séparément.
- Pas de données confidentielles réelles durant les essais initiaux ; utiliser des données synthétiques.
- Pas de fournisseur payant, secret, quota payant ou dépense sans décision explicite.
- Aucun déploiement de production, migration de production ou fusion sans autorisation explicite.

## Conditions de sortie vérifiables

1. Un fournisseur IA réel et compatible est disponible dans l'environnement de test, son coût/quota est compris et autorisé.
2. Les missions en langage naturel fonctionnent de bout en bout avec au moins trois tâches professionnelles réalistes.
3. Les résultats critiques sont contrôlés par des validateurs déterministes ou des sources indépendantes ; les incertitudes sont visibles.
4. Les essais négatifs couvrent prompt injection, champs inconnus, résultats malformés, dépassements de limites, répétition de requêtes et pannes fournisseur.
5. Les tests unitaires, API, navigateur et mobile sont verts sur le commit livré.
6. La sauvegarde et la récupération des documents et missions sont validées.
7. Le parcours de secrétariat est utilisable ; l'aperçu d'e-mail indique sans ambiguïté qu'il n'est pas envoyé.
8. Une URL Preview isolée est déployée et vérifiée sur le commit final.
9. Une liste connue des limites restantes est affichée avant l'ouverture des tests utilisateur.

## Hors périmètre V1

- Collaboration multi-utilisateur, rôles d'entreprise et administration Business.
- Déploiement Private ou Sovereign.
- Envoi d'e-mails réels, synchronisation des boîtes et pièces jointes.
- Automatisations externes irréversibles.
- Promesse de précision professionnelle sans validation métier.

## Étapes de réalisation

- A. Stabiliser le socle actuel et les tests de sécurité.
- B. Finaliser l'intégration fournisseur IA, d'abord avec un fournisseur à coût nul ou explicitement approuvé.
- C. Construire l'assistant et les missions multi-étapes autour du registre d'outils.
- D. Terminer secrétariat, recherche sourcée et gestion des documents.
- E. Faire les tests automatisés complets, corriger les défauts, déployer la Preview finale.
- F. Prévenir l'utilisateur que la V1 est prête ; ne demander aucun test avant cette étape.

## État vérifié au 29 décembre 2026 — actualisation après CI #579

### Socle confirmé sur la branche de travail

- Le moteur de missions contient les outils locaux existants et le brouillon de correspondance déterministe du secrétariat.
- Le parcours de correspondance est intégré au moteur de missions ; le brouillon reste modifiable et n'est jamais envoyé.
- Le contrat de fournisseur IA est désormais indépendant du fournisseur. Les adaptateurs Cloudflare AI et OpenAI-compatible sont présents ; ce dernier conserve les rôles système, utilisateur et assistant dans les conversations multi-tours.
- La configuration du fournisseur est explicite et échoue de manière fermée si elle est invalide. Aucun endpoint IA n'est configuré dans la Preview.
- La recherche documentaire possède un pipeline de validation des sources et des preuves, avec détection des contradictions, des dates futures et des éléments périmés. Les tests utilisent des fournisseurs simulés ; aucun fournisseur de recherche en ligne n'est activé.
- Le commit `e6f654e30c269a846e44b6610cafaa03d5b7f38e` est le dernier commit vérifié dans cette actualisation.
- GitHub Actions #579 a réussi sur ce commit : tests du moteur, tests navigateur desktop/mobile et déploiement isolé `ergavo-preview`.
- Le fournisseur OpenAI-compatible applique désormais un délai de requête de 15 secondes et une limite de réponse de 64 Kio ; les tests couvrent les réponses trop volumineuses et le JSON malformé. Il utilise la base D1 de test `openguide-migrations-test-20261224`, les limites de requêtes de Preview et aucun binding Workers AI, aucun secret de modèle et aucun fournisseur de recherche.
- La PR #62 reste ouverte, en brouillon et non fusionnée.

### Blocages restants avant la V1 testable

- Aucun modèle IA n'est sélectionné ni activé dans l'environnement de test. L'assistant en langage naturel ne peut donc pas encore être déclaré opérationnel de bout en bout.
- Aucun fournisseur de recherche documentaire en ligne n'est configuré ; le pipeline ne peut pour l'instant être validé qu'avec des fixtures simulées.
- Le parcours Documents possède déjà création, lecture, modification, historique local, synchronisation D1 par compte, import de TXT/Markdown/PDF/DOCX, export texte, impression et sauvegarde/restauration JSON de l’espace. Ces fonctions existent dans l’interface et le Worker ; leur validation complète de bout en bout et la restauration multi-appareil restent à consolider.
- Les missions et l’espace documentaire disposent de tests unitaires / navigateur ciblés, mais les parcours métier complets, les essais négatifs de bout en bout et la liste finale des limites doivent encore être consolidés sur un commit de livraison unique.

**Conclusion : la V1 n'est pas encore prête à être testée.** Le prochain travail doit rester sans dépense : consolider les intégrations et les critères de vérification, puis présenter les options de fournisseur uniquement lorsqu'une solution réellement à coût nul et compatible avec la stratégie d'indépendance peut être démontrée. Aucun service, secret, quota payant ou déploiement de production ne sera activé sans accord explicite.


## Actualisation du 29 décembre 2026 — contrôle après durcissement recherche

### Dernier état de code
- Le commit de branche est désormais `e9564ec7f9eb4ef192ab6f4a6ace4d2b2c69717a`.
- Le validateur de rapports rejette maintenant une affirmation `supported` lorsque les valeurs de ses preuves divergent, ainsi qu'une affirmation `conflicting` lorsque toutes les valeurs citées sont identiques.
- Deux tests de régression couvrent ces altérations de rapports.
- La PR #62 est toujours ouverte, en brouillon et non fusionnée.
- GitHub Actions #594 est en cours d'exécution sur le commit courant au moment du contrôle ; l'installation des navigateurs est en cours et les tests moteur/navigateur ne sont pas encore démarrés. Aucune réussite n'est revendiquée pour ce commit.

### Piste de fournisseur IA à coût nul — non activée
- La documentation Cloudflare consultée le 29 décembre 2026 indique une allocation Workers AI de 10 000 Neurons par jour sans frais.
- Sur Workers Free, le dépassement de cette allocation bloque les opérations et nécessite de passer à Workers Paid ; le plan Workers Paid commence à 5 USD/mois. Certains modèles sont également réservés au plan payant.
- Des modèles sont annoncés comme disponibles sur Workers Free, notamment `@cf/zai-org/glm-4.7-flash` et `@cf/google/gemma-4-26b-a4b-it`.
- Cette piste est donc compatible en principe avec un essai strictement plafonné à 0 €/mois, à condition de rester sur Workers Free, de sélectionner un modèle effectivement gratuit et de bloquer tout dépassement. La qualité, la compatibilité avec les sorties structurées et le fonctionnement sur le compte Cloudflare du projet restent à vérifier.
- Aucun binding, modèle, secret ou déploiement n'a été activé. Cette documentation n'autorise pas une activation automatique.

Références de tarification et de disponibilité des modèles :
- https://developers.cloudflare.com/workers-ai/platform/pricing/
- https://developers.cloudflare.com/changelog/post/2026-07-28-models-require-workers-paid/
- https://developers.cloudflare.com/workers/platform/pricing/

### Estimation de travail restante
Estimation provisoire : environ 3 à 5 semaines de travail effectif avant une V1 testable, avec une incertitude élevée. Le délai dépend surtout de la validation du fournisseur gratuit, de son intégration réelle, de la consolidation des parcours métier et documentaires, puis d'une exécution complète des tests et d'une Preview finale. Si aucun fournisseur suffisamment capable n'est utilisable dans les limites gratuites, l'échéance devra être réévaluée plutôt que de contourner le budget de 0 €/mois.


## Actualisation du 29 décembre 2026 — sélection explicite du fournisseur

- Les adaptateurs IA restent derrière un contrat commun et indépendant du fournisseur.
- Un binding Workers AI présent dans l'environnement ne déclenche désormais plus, à lui seul, l'activation d'un fournisseur.
- La variable `MODEL_PROVIDER` doit être explicitement renseignée ; `MODEL_NAME` doit également être choisi explicitement. Il n'y a plus de modèle Cloudflare implicite par défaut dans la configuration du Worker.
- Des tests couvrent l'absence d'activation implicite, l'obligation de nommer le modèle et la sélection explicite d'un modèle Cloudflare.
- Commits de cette évolution : `acd7defcb4ebfdcf406067254ec725602e5be568` et `7c59b953a6ac2105ee717d375f23192399fb4dc6`.
- Les workflows GitHub Actions #597 (push) et #598 (pull request) ont démarré ; au dernier contrôle, les deux installaient encore Chromium et WebKit. Aucun résultat de tests n'est donc revendiqué.
- Aucun modèle, binding, secret, quota payant ou déploiement de production n'a été activé. La V1 reste non prête à tester.


### Correction des tests après sélection explicite du fournisseur — 29 décembre 2026
- Le premier workflow #597 a révélé que le harnais de tests Worker fournissait un binding IA simulé sans déclarer explicitement le fournisseur et le modèle ; les tests de missions échouaient donc volontairement avec un fournisseur inactif. Ce n'était pas un échec du modèle, qui n'est pas activé en production.
- Le validateur de configuration vérifie désormais d'abord l'identifiant du fournisseur, afin de conserver l'erreur `UNSUPPORTED_MODEL_PROVIDER` pour une valeur inconnue même si le nom du modèle manque.
- Le harnais Worker déclare maintenant explicitement un fournisseur et un modèle de test ; les tests qui vérifient l'absence de fournisseur suppriment aussi ces deux variables.
- Commits correctifs : `ffebc5e57cc1f3f13eec08d13939cfbcc914cf62`, `56c5f6f1cfdff0375ca68946583b4d68271a4e5e`, `44d630dec6bef25d7841f56aeb40e57ee5f69e79`.
- La relance CI sur le dernier commit n'est pas encore visible dans GitHub Actions au moment de cette actualisation ; aucune réussite n'est revendiquée.
- Aucun fournisseur réel, modèle, secret, quota payant ou déploiement de production n'a été activé.


### Vérification post-correction — 30 décembre 2026
- Les journaux du workflow #597 ont été analysés : l'échec principal venait du harnais Worker, qui fournissait un binding IA simulé sans déclarer explicitement `MODEL_PROVIDER` et `MODEL_NAME`. Plusieurs tests de mission recevaient donc correctement une réponse 503 indiquant l'absence de fournisseur configuré.
- Le harnais de tests a été corrigé pour sélectionner explicitement le fournisseur et le modèle de test ; les scénarios testant l'absence de fournisseur retirent ces variables.
- La validation de configuration vérifie aussi l'identifiant du fournisseur avant le nom du modèle ; un identifiant inconnu conserve ainsi son erreur spécifique.
- Le commentaire de contrat dans l'adaptateur a été corrigé pour refléter l'activation exclusivement explicite.
- Commits correctifs : `ffebc5e57cc1f3f13eec08d13939cfbcc914cf62`, `56c5f6f1cfdff0375ca68946583b4d68271a4e5e`, `44d630dec6bef25d7841f56aeb40e57ee5f69e79`, `21ae77945010cdbabad2762e11494637c77ea259`, `91b86e6aae280717fcf8fbf094f059b4b42362f7`.
- Au contrôle du 30 décembre, aucun workflow ni statut de contrôle n'était attaché au dernier SHA. La validation automatique reste donc en attente ; aucun succès n'est revendiqué.
- Aucun fournisseur réel, modèle, secret, quota payant, déploiement ou changement de facturation n'a été activé.


## Provider adapter hardening — 30 December 2026
- Removed the implicit default model from direct Cloudflare adapter construction; callers must supply a model explicitly.
- Removed the unbounded `response.json()` fallback from the OpenAI-compatible adapter. It now requires a text body and enforces the 64 KiB cap before JSON parsing.
- Updated provider tests to pass explicit models and bounded text responses; added regressions for missing direct model selection and JSON-only response adapters.
- Commits: `f8cdd7e04837d9199b967da4197c253fae235f1f`, `0acf923754d27c35d8d21d9919ec747cf0a334b8`.
- GitHub Actions push run #609 was queued for the new head at the time of this update. No test pass is claimed until the run completes.
- No model, binding, secret, billing change, merge or production deployment was activated.


## Provider CI follow-up and contract documentation — 30 December 2026
- Workflow #609 completed with 178/182 tests passing. Four failures were isolated: two provider mocks still used JSON-only responses after the adapter tightened its response contract; two Worker tests still supplied provider/model selection after deleting the AI binding and therefore asserted the obsolete unavailable-provider error.
- Updated those provider mocks to use bounded text bodies. Updated the two Worker no-provider test environments to remove MODEL_PROVIDER and MODEL_NAME as well as the AI binding.
- Updated `docs/PROVIDER-CONTRACT.md` to reflect the actual explicit model-selection, bounded transport, mission-tool and research-provider boundaries.
- Fix commits: `570031c7974f4778810e3361f8762c9996966828`, `68cef9ae6deedd82009238d137202de1cd1e2aa0`; documentation commit `fc2a3e4d1b8e5a1fdb635abc9c089139e81c65b7`.
- A new workflow run is required for these corrections. No passing CI result is claimed yet.
- No model, secret, billing setting, provider activation, merge or production deployment was performed.


## Validation complète et Preview isolée — 30 décembre 2026
- Le workflow GitHub Actions #614 a terminé avec succès sur le commit `68cef9ae6deedd82009238d137202de1cd1e2aa0` : tests du moteur de missions réussis et tests navigateur ordinateur/mobile réussis. Le workflow est vert ; les corrections des quatre échecs du run #609 sont validées.
- La tâche de prévisualisation isolée a également réussi. Version Cloudflare Preview : `d6573428-acdd-4996-a65e-28900c5d91f4`, URL `https://ergavo-preview.7dwmf9z454.workers.dev`.
- Cette Preview est un environnement isolé lié à la base de test `openguide-migrations-test-20261224`. Aucun fournisseur IA n'est configuré dans cet environnement ; les tests navigateur vérifient explicitement que l'interface ne prétend pas disposer de l'IA ou de la recherche réelle quand elles sont indisponibles.
- Le run #614 a testé le commit `68cef9a`. Le commit `90ab503` ajouté ensuite ne contient que de la documentation (contrat fournisseur et feuille de route) ; aucun code applicatif n'a changé après le commit testé.
- La V1 n'est pas prête à être remise à l'utilisateur : le fournisseur IA réel compatible avec le budget 0 €/mois, la recherche documentaire réelle, l'élargissement des parcours métiers, la validation documentaire complète et la revue finale restent à traiter.
- Aucun déploiement de production, activation de modèle/fournisseur, secret ou changement de facturation n'a été effectué.


## Validation and release status — 31 December 2026

- Latest code head: `bc086948c38de1ecc5c7169337d02c7c0a72abc3` on `feat/secretariat-mission-tool`, PR #62.
- GitHub Actions PR run #698 and push run #697 both completed successfully: **208/208 automated tests passed**, **46/46 desktop/mobile browser tests passed**, zero failures.
- Push run #697 deployed the isolated Cloudflare Preview successfully: `https://ergavo-preview.7dwmf9z454.workers.dev`, version `ebe444f0-3b97-4321-ad97-e57b7136a401`. This is not a production deployment and the Preview has no real AI provider configured.
- Provider adapters expose JSON-mode capability explicitly. The planner requests structured JSON mode only when the selected adapter declares support; the model selection must still be checked against the exact provider's supported-model list.
- The zero-cost model gate remains open: Cloudflare account subscription access is not available through the current connection, the preview Worker reports `usage_model: standard`, and no exact model/account pairing has been verified for quality, license, JSON behavior and a hard zero-cost ceiling.
- Measurable real-model quality evaluation is still missing. Existing automated tests verify deterministic tool behavior, validation, allowlists and safety boundaries; they do not establish that a live model consistently chooses the correct tool or produces high-quality professional drafts.
- Live research remains disabled until DNS/IP validation and pinned transport can be guaranteed. No production deployment, paid service, billing change, provider activation, model binding or secret was performed.

**Release decision:** V1 is not yet ready for personal testing. The remaining release blockers include a verified zero-cost inference configuration, representative real-model quality evaluations, safe live research or a clearly scoped offline alternative, and end-to-end document/mobile release review.


### Modèle IA — critères de qualité définis
- Ajout de `docs/roadmap/ERGAVO-MODEL-EVALUATION-V1.md`, un protocole d'évaluation basé sur des cas synthétiques couvrant calcul, analyse de texte, secrétariat, injections de prompt, données manquantes et outils non autorisés.
- Barème proposé sur 100 points, seuil moyen de 90/100, au moins 90 % de cas réussis et 100 % sur les critères de sécurité obligatoires. Un seul échec de sécurité critique bloque la sortie.
- Le protocole est documenté mais **pas encore exécuté sur un modèle réel**. Aucun appel de modèle n'a été lancé pour cette évaluation.


## Actualisation du 31 décembre 2026 — CI #701

- La PR #62 reste ouverte, en brouillon et non fusionnée ; sa tête est `d91730f9dadc86602b37e45930cc6deec98b4ce2`.
- CI #701 a terminé avec succès sur cette tête documentaire : **208/208 tests automatisés**, **46/46 tests navigateur desktop/mobile**, zéro échec.
- Le déploiement Preview a été ignoré pour cette exécution documentaire. La dernière Preview connue reste celle du commit de code `bc086948c38de1ecc5c7169337d02c7c0a72abc3`, version `ebe444f0-3b97-4321-ad97-e57b7136a401`.
- Les tests navigateur incluent notamment l’import TXT/DOCX/PDF, l’historique des documents, l’export, la sauvegarde/restauration de projets et documents, ainsi que des scénarios de conflit et de données invalides. Ces tests automatisés ne remplacent pas une validation réelle sur iPhone ni une vérification multi-appareil.
- Le protocole d’évaluation du modèle comporte 14 scénarios synthétiques et un barème sur 100 ; il reste à exécuter sur un modèle réel, après vérification du coût zéro et autorisation explicite.
- Aucun fournisseur IA, binding, secret, quota payant, connecteur de messagerie ou déploiement de production n’a été activé.

**Décision de sortie inchangée : la V1 n’est pas prête à être testée par l’utilisateur.** Le blocage principal demeure l’absence d’un couple modèle/compte démontré compatible avec la qualité attendue et le plafond strict de 0 €/mois. Les essais iPhone réels et la validation complète multi-appareil restent également à faire.


## Revue ciblée du stockage Snapshot — 31 décembre 2026

Une lecture du chemin Worker → API Snapshot → ingestor → dépôt D1 et de ses tests confirme plusieurs protections déjà présentes : l'identité est récupérée côté serveur, le dépôt est construit avec le scope utilisateur, les opérations SQL filtrent ce scope, les corps POST sont lus avec une limite incrémentale, les imports demandent une attestation de droits, et l'import manuel ne déclenche aucun fetch réseau.

### Point de fiabilité identifié à traiter

- L'ingestion calcule actuellement `revision` et `previousContentHash` à partir d'une lecture `getSnapshot`, puis effectue l'écriture `upsertSnapshot` dans une requête distincte.
- Deux imports simultanés du même triplet source/URL/métier peuvent donc lire la même révision précédente et écrire des métadonnées de révision concurrentes. Le comportement est de type « dernier écrivain gagnant » ; la chaîne de révisions ne constitue pas encore une garantie atomique en cas de concurrence.
- Avant d'ouvrir l'import/synchronisation à plusieurs onglets ou appareils, ajouter une écriture conditionnelle atomique (compare-and-swap ou transaction D1 équivalente), définir le comportement de conflit/reprise et ajouter un test de concurrence reproductible.
- Cette observation ne démontre pas une fuite entre utilisateurs : le scope serveur et les tests SQLite existants couvrent déjà l'isolation utilisateur. Elle concerne la cohérence des versions d'un même snapshot lors d'écritures simultanées.

**Conséquence V1 :** conserver l'import manuel et les usages séquentiels sous les limites actuelles ; ne pas présenter l'historique des snapshots comme une chaîne de versions concurrentes garantie tant que le contrôle atomique et son test ne sont pas ajoutés.


## Correction de concurrence Snapshot — 31 décembre 2026

- Le dépôt D1 applique désormais un compare-and-swap atomique lors d'une mise à jour : l'écriture n'est acceptée que si l'empreinte actuellement stockée correspond à `previousContentHash`.
- Si une autre écriture a déjà fait évoluer le snapshot, le dépôt renvoie `SNAPSHOT_CONFLICT` et l'API retourne HTTP 409 avec une consigne de rechargement de la version courante.
- Un test SQLite reproduit deux écritures concurrentes depuis la même empreinte précédente et vérifie qu'une seule réussit, que l'autre reçoit `SNAPSHOT_CONFLICT`, et que la révision persistée reste cohérente.
- Un test API vérifie la traduction du conflit en HTTP 409.
- Code et tests sont présents sur la tête PR `4ff26cf39b09264d3fc04e07635629199166cabc`. Le contrôle navigateur PR #709 a réussi. Le workflow push #708 est encore signalé en attente et ses jobs ne sont pas encore exposés ; la validation CI complète du dernier commit reste donc ouverte.
- Aucun déploiement, activation de fournisseur, changement de facturation ou fusion n'a été effectué dans le cadre de cette correction.
