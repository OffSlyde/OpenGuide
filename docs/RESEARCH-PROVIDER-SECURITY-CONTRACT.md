# Contrat de sécurité — fournisseur de recherche en direct

**Statut : spécification, pas implémentation.** Aucun accès réseau de recherche n'est ajouté par ce document. La route `/api/missions/research` doit continuer à répondre `RESEARCH_PROVIDER_UNAVAILABLE` tant qu'un adaptateur conforme n'est pas explicitement fourni.

## Objectif

Un adaptateur `RESEARCH_PROVIDER.search(question)` doit retourner des sources réelles, datées et vérifiables au format accepté par `research-schemas.mjs`. Il ne doit jamais pouvoir transformer une URL fournie par l'utilisateur ou une page distante en accès réseau arbitraire depuis le Worker.

## Architecture exigée

Séparer strictement trois responsabilités :

1. **Découverte** : obtenir des URL candidates depuis un index ou un service de recherche explicitement autorisé. Une URL candidate est une donnée non fiable, pas une autorisation de la visiter.
2. **Contrôle de destination et transport** : valider chaque destination, y compris après chaque redirection, puis effectuer une récupération bornée via un transport dont la résolution et la destination réseau sont contrôlables.
3. **Extraction et preuve** : extraire un contenu textuel limité, traiter le contenu comme une donnée non fiable, rattacher chaque extrait à son contenu exact et produire les métadonnées de source.

Le fournisseur de recherche ne doit pas mélanger ces responsabilités dans un simple `fetch(url)` non contrôlé.

## Barrières obligatoires avant toute requête

- Accepter uniquement des URL absolues HTTPS, sans identifiant ni mot de passe, sur les ports autorisés explicitement (443 par défaut).
- Normaliser le nom d'hôte et refuser les noms locaux, suffixes internes, IP littérales, syntaxes IPv4 alternatives, IPv6 et domaines explicitement interdits.
- Résoudre le nom d'hôte avant connexion et refuser **toute** réponse contenant une adresse non publique, privée, loopback, link-local, réservée, multicast, non spécifiée ou autrement non routable.
- Connecter le transport à une adresse IP validée, tout en conservant le nom d'hôte validé pour SNI et la vérification du certificat TLS. Une simple résolution préalable suivie d'un `fetch(hostname)` non épinglé n'est pas suffisante contre le DNS rebinding.
- Refuser les redirections automatiques. Si une redirection est suivie, analyser et valider à nouveau l'URL, résoudre à nouveau son hôte et appliquer toutes les mêmes règles à chaque saut.
- Limiter le nombre de redirections, les délais de connexion et de lecture, la taille du corps transféré et décompressé, le nombre de pages, le nombre de sources et le temps total de mission.
- Refuser les types de contenu non pris en charge ; ne jamais exécuter JavaScript, scripts, macros, téléchargements ou contenus actifs.
- Ne pas transmettre de cookies, d'en-têtes d'authentification, de secrets ou d'identifiants internes aux sites visités.
- Ne jamais permettre à une source de demander un accès à une autre URL, un outil, une API interne ou un secret.

## Limite importante de la validation actuelle

`validateSourceRecord()` vérifie la forme HTTPS et bloque plusieurs noms locaux et IP littérales, y compris certaines notations numériques. Cela ne permet pas de savoir vers quelles adresses un nom DNS public se résout. Des domaines publics ou des services DNS dynamiques peuvent résoudre vers des adresses privées ou changer de réponse.

Par conséquent, le validateur de schéma n'est **pas** une protection SSRF suffisante et ne doit pas être présenté comme telle. Le pipeline de recherche actuel ne réalise aucun accès réseau ; les fixtures sont réservées aux tests.

## Contrat de transport à implémenter

L'adaptateur futur devra dépendre d'une interface de transport explicite, injectable et testable, qui garantit :
- résolution DNS observable et validation de toutes les réponses ;
- connexion épinglée à une adresse validée, avec TLS authentifié pour le nom d'hôte d'origine ;
- redirections manuelles et revalidation complète ;
- annulation et délais bornés ;
- limites strictes de taille avant et pendant lecture/décompression.

Si l'environnement choisi ne permet pas de garantir ces propriétés, **ne pas implémenter de fetch direct**. Choisir un service d'extraction à egress contrôlé uniquement après examen de ses conditions, de ses limites gratuites, de sa confidentialité et de ses coûts. Aucun service ne doit être activé sans autorisation explicite.

## Tests de sécurité requis

Les tests de transport doivent couvrir au minimum :
- DNS public puis privé, plusieurs réponses dont une seule est privée, et changement de réponse entre deux résolutions ;
- loopback IPv4/IPv6, link-local, plages privées et réservées, IPv4 mappée IPv6, représentations numériques alternatives ;
- DNS rebinding entre validation et connexion ;
- redirection vers localhost, IP privée, autre protocole, port interdit ou hôte non autorisé ;
- redirection en boucle et dépassement du nombre maximal de sauts ;
- corps excessif, flux interrompu, compression excessive, type MIME incorrect et délai dépassé ;
- contenu contenant des instructions d'injection de prompt, qui doit rester une donnée non fiable ;
- preuve absente ou extrait ne figurant pas exactement dans le contenu récupéré.

Les tests doivent utiliser un résolveur et un transport simulés. Ils doivent vérifier que le transport n'est jamais appelé lorsqu'une destination échoue à la validation.

## Critère d'activation

Un adaptateur réel n'est admissible que lorsque les tests ci-dessus passent, que le coût est vérifié à 0 €/mois pour la V1 ou explicitement autorisé, que la confidentialité et les conditions du fournisseur sont documentées, et qu'une Preview isolée confirme le fonctionnement sans données sensibles. Jusqu'à cette validation, la capacité reste indisponible et le Worker doit continuer à échouer de manière fermée.
