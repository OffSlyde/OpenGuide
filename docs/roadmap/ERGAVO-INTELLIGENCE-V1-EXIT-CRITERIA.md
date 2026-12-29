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
