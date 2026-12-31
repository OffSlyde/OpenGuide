# ERGAVO — intégration e-mail du secrétariat

## Décision produit

La compétence secrétariat doit pouvoir préparer des e-mails destinés à des contacts externes à ERGAVO, puis les envoyer depuis la boîte professionnelle connectée de la secrétaire, uniquement après validation explicite.

ERGAVO ne doit pas limiter les destinataires aux utilisateurs de sa propre plateforme. Une adresse e-mail externe ordinaire est un destinataire valide.

## Parcours utilisateur cible

1. **Connecter une boîte** : la secrétaire choisit un fournisseur pris en charge et autorise ERGAVO via OAuth. Les premières intégrations visées sont Microsoft Outlook / Microsoft 365 et Gmail / Google Workspace.
2. **Rédiger** : la secrétaire décrit la demande en langage naturel ou remplit le formulaire. ERGAVO prépare le message à partir des informations fournies.
3. **Prévisualiser** : afficher un écran de revue distinct avec le compte expéditeur, À, Cc, Cci, objet, corps complet et pièces jointes. Les champs sont modifiables avant envoi. Les destinataires externes sont autorisés.
4. **Confirmer** : l'envoi ne peut avoir lieu qu'après une action explicite sur un bouton clairement libellé « Envoyer cet e-mail ». Modifier ou prévisualiser ne déclenche jamais d'envoi.
5. **Résultat** : afficher le statut réel du fournisseur (envoyé, échec, résultat incertain) et une référence permettant de retrouver le message. Ne jamais afficher « envoyé » avant confirmation du fournisseur.
6. **Historique** : conserver une trace minimale de la mission et de la validation, sans dupliquer inutilement le contenu sensible du courrier.

## Architecture des connecteurs

- Définir une interface fournisseur indépendante du moteur de missions : connexion/état, identité de la boîte, création d'un brouillon fournisseur, envoi d'un brouillon confirmé, consultation du résultat.
- Implémenter les fournisseurs séparément : Microsoft Graph pour Outlook/Microsoft 365 et Gmail API pour Google Workspace.
- Les compétences métier ne doivent pas dépendre directement des API Microsoft ou Google ; elles passent par une couche d'adaptation commune.
- Le compte expéditeur doit être choisi et affiché explicitement lorsque plusieurs boîtes sont connectées.
- Prévoir déconnexion et révocation d'accès par l'utilisateur.

## Sécurité et validation obligatoires

- OAuth avec flux adapté aux applications web et protection contre CSRF / substitution de session (state, PKCE lorsque supporté).
- Demander les scopes minimaux nécessaires. Ne pas demander l'accès complet à la boîte si l'envoi seul suffit. Les scopes exacts seront validés au moment de l'implémentation et selon les exigences des fournisseurs.
- Stocker les jetons côté serveur uniquement, chiffrés au repos, jamais dans le navigateur, les journaux ou les documents générés.
- Séparer la permission de rédiger de la permission d'envoyer.
- Toute demande d'envoi doit être liée à une prévisualisation précise (empreinte du contenu, expéditeur et destinataires). Si un élément change après validation, demander une nouvelle confirmation.
- Prévenir les doubles envois avec une clé d'idempotence et une gestion explicite des résultats incertains.
- Les pièces jointes nécessiteront contrôles de taille, de type et de sécurité avant toute transmission.
- Journaliser qui a confirmé l'envoi, quand, depuis quelle boîte et le résultat retourné, avec minimisation des données personnelles.
- Ne jamais envoyer automatiquement un message, même si une mission ou un planificateur IA le propose.

## Livraison progressive sans coût initial

### Étape A — maintenant, sans fournisseur externe
- Clarifier le formulaire de rédaction et les champs e-mail.
- Construire une prévisualisation fidèle et modifiable (expéditeur, destinataires, objet, corps).
- Ajouter un état « fournisseur non connecté » et une interface de connecteurs non fonctionnelle / simulée.
- Tester le parcours avec des données synthétiques ; aucun vrai e-mail ne part.

### Étape B — connecteurs réels, après décision explicite
- Vérifier les conditions, quotas, politiques et coûts éventuels de Microsoft et Google.
- Enregistrer les applications OAuth et configurer les secrets uniquement après autorisation.
- Tester d'abord en environnement de développement avec une boîte de test dédiée.
- Activer l'envoi réel seulement après validation du parcours complet et de ses protections.

### Étape C — fonctions complémentaires
- Réponses et fils de discussion, pièces jointes, plusieurs boîtes, signatures, modèles et règles d'équipe.
- Ces fonctions ne doivent pas retarder la première version de la rédaction et de l'envoi contrôlé.

## Hors périmètre actuel

Aucun compte e-mail réel n'est connecté, aucun jeton OAuth ni secret fournisseur n'est créé, aucun abonnement payant n'est activé et aucun message n'est envoyé dans le cadre de cette tranche de développement.
