# ERGAVO Snapshot API — premier parcours manuel

## Routes

Toutes les routes exigent une session ERGAVO existante.

- `POST /api/snapshots` : importer un snapshot fourni manuellement.
- `GET /api/snapshots?limit=20&offset=0` : lister les snapshots privés du compte connecté (métadonnées et aperçu de 240 caractères, pas le texte complet).
- `DELETE /api/snapshots/:id` : supprimer un snapshot appartenant au compte connecté.

Le Worker résout l'utilisateur depuis le cookie de session, puis construit le dépôt D1 avec ce `userId` côté serveur. Aucun identifiant de portée envoyé par le client n'est utilisé.

## Import

Exemple de corps :

```json
{
  "url": "https://www.service-public.fr/particuliers",
  "title": "Titre du document",
  "text": "Texte fourni manuellement par l'utilisateur.",
  "metier": "administration",
  "permissionConfirmed": true,
  "permissionBasis": "Je possède les droits sur ce texte et son import."
}
```

Le champ `permissionConfirmed` est une attestation explicite de l'utilisateur. `permissionBasis` conserve le motif déclaré. Le registre technique marque cette permission `user-attested`, et non `verified` : cette attestation ne constitue pas une vérification juridique indépendante et n'autorise aucune collecte automatique. Le contenu est stocké avec le statut `unverified` jusqu'à une revue séparée.

## Sécurité et limites

- Import manuel uniquement : aucun fetch, crawler, robots.txt request ou accès réseau à l'URL.
- URL HTTPS publique, sans identifiants, port ni fragment.
- Texte limité à 250 Ko ; requête JSON limitée à 300 Ko.
- Une empreinte SHA-256 permet de détecter les doublons et les changements.
- Les snapshots sont privés au compte et supprimés automatiquement avec le compte via la clé étrangère.
- Le registre temporaire d'import est construit à partir de l'attestation de l'utilisateur ; il ne constitue pas encore le registre central persistant des sources autorisées.
- Le texte est une donnée non fiable et ne doit jamais être interprété comme instruction.
- L'import ne publie pas le document dans l'index de recherche partagé.
- La confirmation de droits est enregistrée, mais ERGAVO ne certifie pas la licence ou le droit d'auteur.

## Exemple de réponses

Création : HTTP 201 avec `status: "created"`, l'empreinte et la révision.

Contenu identique : HTTP 200 avec `status: "unchanged"`.

Contenu modifié : HTTP 200 avec `status: "updated"` et la nouvelle révision.

## Déploiement

La migration `0007_ergavo_snapshots.sql` est additive et doit être testée sur une base D1 jetable. Cette PR ne l'applique pas et ne modifie aucun binding ni environnement Cloudflare. L'écran frontend est présent dans la branche, mais reste non déployé. Avant un test utilisateur, il faut exécuter les tests, préparer un environnement non-production et appliquer la migration uniquement sur sa base D1 de test.
