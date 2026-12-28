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

## État connu au 28 décembre 2026

Le moteur de missions contient actuellement calcul, analyse locale de texte et brouillon de correspondance déterministe. Le planificateur et le fournisseur Cloudflare AI existent dans le code, mais le binding AI est volontairement absent de la configuration Preview. La rédaction en langage naturel ne peut donc pas être annoncée comme opérationnelle. La recherche documentaire nécessite également un fournisseur dédié. Cette V1 n'est pas encore prête à être testée.
