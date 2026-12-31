# Bilan de validation — Lot 1 : boucle d'outils native de l'agent

Date : 2026-12-29 · Branche : `arena/99928e98-saas-ugc` (PR #101) · Chemin : écran **Agent IA** d Business Grow → conversation fournisseur disponible, lecture CRM par outil natif, proposition, panneau d'exécutions, photo jointe.

## Ce qui a été livré

1. **ai-core outillé (additivement, sans régression)** : types `tool`/`toolCalls`/`AiToolDefinition` ; adaptateurs OpenAI (sérialisation des appels et des résultats d'outils, parsing des `tool_calls`) et Anthropic historique (résultats d'outil rendus en tours utilisateur préfixés — aucun support d'outils Anthropic inventé) ; sans `tools`, les requêtes sont identiques à avant.
2. **Endpoint central `vyora-ai`** : relaie et valide `tools` (16 définitions max, bornées en caractères) et renvoie `tool_calls` parsés — les fournisseurs centraux parlant le protocole OpenAI peuvent appeler des outils.
3. **Route Grow `business-grow`** : `buildCentralRequest` sérialise les outils ; parsing des appels d'outils sur la réponse centrale ; repli adaptateur exposant les appels.
4. **Nouveau module `completerAvecLecturesOutils` (intelligence.ts)** : boucle bornée (3 tours modèle, lectures bornées par `limite`, 6 000 caractères par lecture) exposant au modèle 8 outils documentés — `lire_enregistrements` (liste blanche de catégories lisibles, lecture **scopée au workspace**), `rechercher_contact`, 5 propositions système, `propose_business_action`. Les lectures s'exécutent immédiatement (données du workspace destinées à l'utilisateur connecté) ; les propositions sont acquittées `en_attente_approbation` et **n'écrivent jamais de donnée métier**. Les erreurs de lecture deviennent des résultats d'outil explicites (« Lecture impossible… ») — le modèle le dit à l'utilisateur au lieu d'inventer.
5. **Handler `messages.send` branché** : si un workspace scopé est disponible, la boucle complète orchestre modèle et lectures ; sinon le chemin historique direct est conservé. Propositions natives fusionnées avec celles extraites du texte (dédoublonnage par titre, 8 maximum) ; si le texte final est vide mais des actions ont été créées, l'assistant répond par un message factuel de renvoi aux cartes — jamais par une affirmation d'exécution.
6. **Interface Agent IA** : carte « Progression de la tâche » (Compréhension → Lecture de vos données → Réponse) alimentée par l'état réel (`providerAvailable`) ; panneau « Exécutions d'outils de l'agent » lu par `tools.list` (5 dernières exécutions, statut coloré, bouton Actualiser) ; pièces jointes photo : bouton, compression canvas (max 1024 px, JPEG 0.78, rejet au-delà de la limite serveur), aperçus avant envoi retirables, aperçus affichés sur la bulle utilisateur, mention honnête de non-conservation dans l'historique.

## Vérifications réellement exécutées

- **Unitaires/intégration** : `tests/business-agent-outils-natifs.test.ts` (catalogue scopé, propositions depuis appels d'outils, lectures scopées, boucle complète en 2 appels modèle avec résultats d'outil) ; `tests/ai-core-outils.test.ts` (sérialisation OpenAI et parsing) ; 2 tests d'intégration handler (lecture CRM native en 2 appels, proposition native seule persistée en exécution `en_attente_approbation`).
- **Suites touchées** : 12 fichiers, **205/205 PASS** (dont non-régression des Edge existantes, du moteur local et des écrans agent).
- **Navigateur** (magasin mocké stateful, aucune écriture sur le projet réel) : `scripts/validation-agent-outils.mjs` — **11/11 PASS** : bouton photo, rejet explicite d'un fichier non-image, aperçu de la photo jointe, carte de progression pendant l'envoi, réponse relue, payload image JPEG transmis au modèle (capturé), carte de proposition, panneau d'exécutions avec statuts réels, aucun débordement mobile. Captures : `01-progression-tache.png`, `02-executions-et-proposition.png`, `03-agent-mobile.png`.
- **Repli local** : `validation-agent-ia.mjs` non lancé dans ce lot (chemin inchangé ; suites unitaires du moteur local vertes) — à relancer en non-régression au prochain lot interface.
- **Typecheck** : propre sur tout le dépôt.

## Nature des preuves

- Mock navigateur + fetch mocké en tests unitaires : **aucune écriture sur Supabase réel**, aucun appel fournisseur facturé, aucun test Android physique.
- La boucle native contre un fournisseur réel reste à constater en environnement déployé : l'Edge `business-grow` et `vyora-ai` doivent être (re)déployées avec ce code — déploiement hors périmètre de ce lot (aucun déploiement sans autorisation explicite).

## Limites connues (honnêtes)

- Les lectures de l'agent ne couvrent pas encore **tous** les modules (liste blanche : contacts, opportunités, tâches, catalogue, mouvements de stock, devis/factures, créances/paiements, dépenses, échéanciers, concurrents, conformité) ; les autres modules restent accessibles par les écrans et le contexte enrichi existant — extension au Lot 4.
- Documents joints (PDF/Word/Excel) et microphone : Lot 2 (le backend images existe ; l'extraction documentaire est câblée au Lot 2 uniquement si le modèle/fournisseur la supporte, sinon refus explicite).
- Tâches de fond et recherche web : Lot 5 (endpoint web réel requis) ; Studio chiffré confirmé dans la conversation : Lot 3.
- Le repli local déterministe (sans fournisseur) reste un filet de sécurité, pas l'agent cible : dès qu'un fournisseur est configuré, l'agent est le modèle généraliste pilotant les outils.
