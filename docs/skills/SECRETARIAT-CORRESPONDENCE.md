# Première compétence secrétariat — correspondances

## Périmètre V1

La compétence `secretariat.correspondence.draft` prépare un brouillon de courrier ou d'e-mail à partir de champs explicitement fournis. Elle ne prétend pas envoyer le message ni modifier un dossier externe.

## Entrées

- Expéditeur et destinataire.
- Objet.
- Contexte factuel.
- Action ou réponse attendue.
- Référence et échéance facultatives.
- Ton formel ou neutre.

## Garanties

- Les informations absentes restent des champs à compléter.
- Aucun nom, fait, numéro de dossier ou délai n'est inventé.
- Les champs inconnus et les types invalides sont refusés.
- Chaque résultat porte le statut `draft`.
- Une relecture humaine est toujours requise.
- Aucun envoi ni aucune action externe n'est effectué.

## Limites actuelles

Cette première tranche est un composeur déterministe, pas encore un assistant qui comprend librement une consigne en langage naturel. L'intégration au registre des outils et au parcours Missions, puis le branchement à un planificateur IA approuvé, restent des étapes séparées.
