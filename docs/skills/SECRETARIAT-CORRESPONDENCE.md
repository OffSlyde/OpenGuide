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


## Intégration au moteur de missions

Le composeur de correspondance est également enregistré sous `secretariat.correspondence.draft` dans le registre des outils de mission. Le planificateur en langage naturel peut proposer une étape isolée de préparation de courrier à partir des seuls champs fournis. Le moteur recalcule le brouillon et compare l'intégralité du résultat avant de déclarer la mission vérifiée. L'outil crée uniquement un brouillon : il n'envoie aucun e-mail, ne contacte aucun destinataire et n'effectue aucune action externe. Une personne doit relire le brouillon avant toute utilisation.
