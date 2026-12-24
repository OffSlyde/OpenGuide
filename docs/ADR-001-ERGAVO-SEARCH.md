# ADR-001 — ERGAVO Search: architecture du noyau propriétaire

- **Statut :** accepté pour le prototype, soumis à revue via pull request.
- **Date :** 2026-12-24
- **Périmètre :** noyau de recherche textuelle et modèle documentaire. Aucun service Cloudflare n'est créé ou activé.

## Décision

Construire ERGAVO Search comme un moteur propriétaire composé de composants indépendants. La première livraison est un moteur textuel pur JavaScript, sans réseau, sans dépendance externe et sans persistance. Il accepte un ensemble de documents déjà collectés et autorisés, puis renvoie un classement déterministe avec les métadonnées de provenance.

Le moteur ne prétend pas effectuer de recherche sur le Web. L'acquisition de documents, l'indexation persistante et la recherche sémantique seront des étapes séparées.

## Architecture cible

1. **Politique des sources** — registre des domaines et licences autorisés, règles de collecte, robots.txt, fréquence, exclusions et conditions de conservation.
2. **Acquisition** — connecteurs contrôlés pour sitemaps, RSS et pages explicitement autorisées. Pas de crawl arbitraire.
3. **Extraction** — texte principal, titre, auteur, dates, URL canonique et empreinte de contenu. Les pages sont des données non fiables, jamais des instructions.
4. **Indexation** — normalisation, déduplication et index textuel. D1 pourra conserver les métadonnées et les tables de recherche ; R2 ne conservera que les contenus dont l'archivage est autorisé.
5. **Recherche** — recherche lexicale, filtres métier/juridiction/type, classement et signaux de fraîcheur/fiabilité. La recherche vectorielle est une extension ultérieure, pas une dépendance du noyau.
6. **Preuves** — résultats reliés à leur source, date de collecte, date de publication si connue, statut de vérification et extrait exact.
7. **Missions IA** — les missions consomment les preuves, citent les sources et conservent contradictions et incertitudes. Un résultat indexé n'est pas automatiquement une vérité vérifiée.

## Contrat documentaire du prototype

Chaque document possède un identifiant stable, un titre, un texte, une URL HTTPS, un métier facultatif, des tags, une date de collecte et un statut. Les champs d'origine ne doivent pas être inventés. Le prototype rejette les documents mal formés et ne suit aucun lien.

Les filtres sont appliqués avant le classement. Les résultats incluent un score lexical explicable et les termes qui ont contribué au score. Ce score ne représente ni la fiabilité ni la vérité de la source.

## Sécurité et conformité

- Collecter uniquement les sources autorisées et respecter les conditions d'utilisation, robots.txt, licences, droits d'auteur et règles relatives aux données personnelles.
- Ne pas archiver ou republier des contenus sans base légale ou autorisation appropriée.
- Séparer strictement les documents publics des documents privés d'entreprise ; l'index privé devra être cloisonné par organisation et soumis à contrôle d'accès.
- Traiter le texte récupéré comme contenu non fiable : aucune instruction intégrée à une page ne peut modifier le comportement du moteur ou de l'agent.
- Lors de l'ajout du réseau : protections SSRF, résolution DNS contrôlée, blocage des IP privées et locales, redirections contrôlées, limites de taille/temps, quotas et journalisation.
- Conserver provenance, empreinte, dates et historique des changements ; distinguer publication, collecte et dernière vérification.
- Les documents obsolètes, contradictoires ou non vérifiés restent explicitement signalés.

## Déploiement progressif

- **Phase 1 (présente)** : moteur lexical pur, schéma documentaire, tests unitaires, aucune persistance ni réseau.
- **Phase 2** : adaptateur de persistance local/SQLite et index inversé mesuré sur corpus de test.
- **Phase 3** : registre de sources autorisées et ingestion contrôlée, d'abord sur fixtures et snapshots fournis.
- **Phase 4** : adaptateur Cloudflare (D1/R2/Queues) uniquement après vérification des quotas, coûts et isolation.
- **Phase 5** : recherche hybride et éventuellement Vectorize, évaluées sur jeux de requêtes métier annotés.
- **Phase 6** : raccordement au moteur de missions avec citations et évaluation de qualité.

## Non-objectifs explicites

Cette décision n'active aucun crawler live, ne configure aucun binding Cloudflare, ne crée aucune ressource, ne modifie aucun schéma D1, n'ajoute aucun secret, n'effectue aucun déploiement et n'engage aucun coût. Elle ne rend pas ERGAVO propriétaire de l'ensemble du Web : ERGAVO ne peut conserver que les données qu'il collecte et traite légalement.
