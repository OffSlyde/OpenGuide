# ERGAVO Source Manager — première version

## Objectif

Le Source Manager tient un registre explicite des sources candidates et décide si un snapshot documentaire fourni à ERGAVO peut être accepté. Cette première version est volontairement sans réseau : aucun fetch, crawler, planificateur ou collecte automatique n'est exécuté.

## Registre et approbation

Chaque source possède un identifiant, un nom, une liste exacte d'hôtes HTTPS autorisés, les métiers couverts, un type de source, un statut et des informations de revue. Les statuts sont `pending`, `approved`, `suspended` et `revoked`.

Une source n'est exploitable que si :
- son statut est `approved` ;
- la permission/licence a été vérifiée ;
- la politique robots.txt a été vérifiée, ou déclarée non applicable pour un import manuel sans aucun accès réseau ;
- l'hôte correspond exactement à un hôte autorisé ;
- le métier demandé est dans son périmètre.

L'API Snapshot actuelle crée une entrée temporaire par requête pour un contenu fourni manuellement par un utilisateur authentifié, sur la base de son attestation de droits. Cette entrée temporaire n'est pas le registre central persistant des sources web ; elle ne permet aucune collecte automatique.

La validité HTTPS d'une URL ne vaut jamais autorisation de collecte. Une permission `user-attested` n'est acceptée que pour un import manuel avec robots déclaré non applicable ; elle ne vaut pas revue indépendante et ne permet pas le crawling. Les entrées destinées à une collecte automatisée doivent être examinées humainement et les licences, conditions d'utilisation, robots.txt, droits d'auteur et obligations RGPD doivent être évalués.

## Snapshots contrôlés

`createSnapshotIngestor` reçoit un snapshot fourni explicitement par un appelant : source, URL, titre, texte, métier et dates. Il :
1. vérifie la source et son périmètre ;
2. refuse les URL non HTTPS, les identifiants, ports, fragments et hôtes non autorisés ;
3. limite la taille du texte ;
4. calcule une empreinte SHA-256 du titre et du texte normalisé ;
5. ignore un contenu identique et incrémente la révision si le contenu change ;
6. conserve l'empreinte précédente pour la traçabilité.

Le dépôt est une interface abstraite `getSnapshot/upsertSnapshot`. Aucun schéma D1 ni stockage de production n'est modifié dans cette PR.

## Sécurité et limites

- Le contenu documentaire est une donnée non fiable, jamais une instruction à suivre.
- Les snapshots restent `unverified` : une empreinte prouve l'identité du contenu, pas sa véracité.
- Les sources suspendues, révoquées ou non vérifiées sont bloquées.
- Aucun domaine générique, wildcard ou sous-domaine implicite n'est autorisé.
- Aucun document restreint ou contenu non autorisé ne doit être indexé.
- Le stockage multi-tenant, l'historique persistant, les validations juridiques et les workflows de revue restent à construire.

## Déploiement

Cette PR ne rend pas encore ERGAVO Search testable en production. Le moteur, le registre et l'ingestion doivent être intégrés à une route applicative, disposer d'un stockage configuré dans un environnement de test, de migrations revues, d'une authentification/autorisation et de tests d'intégration. Aucune migration, binding Cloudflare, variable secrète ou ressource payante n'est créée ici.
