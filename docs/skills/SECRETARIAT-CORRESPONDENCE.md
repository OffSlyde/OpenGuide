# Première compétence secrétariat — correspondances

## Périmètre V1

La compétence `secretariat.correspondence.draft` prépare un brouillon de courrier ou d'e-mail à partir de champs explicitement fournis. Elle ne prétend pas envoyer le message ni modifier un dossier externe.

## Utilisation dans la preview

Le formulaire est intégré à la page Documents. Il appelle la route authentifiée `POST /api/skills/secretariat/correspondence/draft`, puis enregistre le brouillon reçu dans les Documents de l'utilisateur.

## Entrées

- Expéditeur et destinataire.
- Objet.
- Contexte factuel.
- Action ou réponse attendue.
- Référence et échéance facultatives.
- Ton formel ou neutre.

## Garanties

- Les informations absentes restent des champs à compléter, avec des placeholders explicites dans le brouillon, dont le nom du destinataire et celui de l'expéditeur.
- Aucun nom, fait, numéro de dossier ou délai n'est inventé.
- Les champs inconnus et les types invalides sont refusés.
- Chaque résultat porte le statut `draft`.
- Une relecture humaine est toujours requise.
- Aucun envoi ni aucune action externe n'est effectué.

## Limites actuelles

Cette première tranche comprend un composeur déterministe à champs structurés. L'intégration au registre des outils et au parcours Missions est proposée dans la PR dédiée `feat/secretariat-mission-tool`. La planification en langage naturel dépend toujours d'un fournisseur IA activé dans l'environnement concerné.


## Missions integration

The correspondence composer is also registered as `secretariat.correspondence.draft` in the mission tool registry. The natural-language planner may propose one isolated correspondence-draft step using only the supplied fields. The mission engine recomputes the draft and compares the complete output before marking the mission verified. The tool creates a draft only: it never sends email, contacts a recipient, or performs an external action. A person must review the draft before use.
