# Bilan de validation — Lot 5 : tâches suivies, interruption/reprise et garde-fou web

Date : 2026-12-29 · Branche : `arena/99928e98-saas-ugc` (PR #101) · Chemin : journal des tâches de l'agent (Edge `business-grow` → panneau Agent IA). Suite des Lots 1–4.

## Ce qui a été livré

1. **Étapes de lecture persistées (journal de tâches durable)** : chaque lecture exécutée par la boucle de l'agent (`lire_enregistrements`, `rechercher_contact`) est désormais enregistrée comme exécution durable — créée puis résolue `executed` (ou `failed` avec le motif) via les RPC existantes `bg_create_tool_execution` / `bg_resolve_tool_execution`, en best-effort (un échec de journalisation ne bloque jamais la réponse). Le parcours complet d'une demande — lectures puis propositions — est donc rejouable et vérifiable après coup dans le journal, **sans dépendre de la requête HTTP restée ouverte** : les étapes survivent à la fermeture de la page et se relisent par `tools.list`. Aucune migration nouvelle n'a été nécessaire (réutilisation de la table d'exécutions existante) — décisionnea délibérée : pas de table de tâches parallèle.
2. **Panneau « Tâches et exécutions de l'agent »** : résumé de chaque étape (catégorie lue, proposition), statut coloré, erreur affichée pour les lectures échouées, **auto-actualisation toutes les 6 s tant qu'une tâche attend une décision** (la progression se suit sans recharger), bouton Actualiser conservé.
3. **Interruption** : une proposition en attente peut être refusée directement depuis le panneau (armement en deux temps « Refuser (interrompre) » → « Confirmer le refus »), résolue côté serveur (`tools.resolve`, `rejected`) et dé-synchronisée de la carte de proposition locale. La **reprise** reste la confirmation dans la carte de la conversation, qui exécute réellement l'écriture avant de marquer l'exécution — le panneau ne prétend pas exécuter depuis le journal.
4. **Enchaînement sans validation par étape** : les lectures restent immédiates dans la boucle (Lot 1), bornées (3 tours, plafond de lectures) — les lectures enchaînent sans demander l'accord de l'utilisateur à chaque pas ; seuls les effets d'écriture attendent une validation.
5. **Garde-fou web explicite** : l'instruction système (sections du constructeur **et** prompt de base du handler, donc aussi le chemin « prompt de base préservé ») énonce désormais que **l'agent n'a pas d'accès à Internet en temps réel** et ne doit jamais prétendre avoir consulté le web ; pour une information externe, il s'appuie sur les données de l'entreprise et la veille concurrentielle saisie, et propose une action manuelle.

## Recherche web : état réel (honnête)

Aucun endpoint de recherche web ni clé n'est autorisé/configuré dans ce projet à ce jour. Conformément au plan, **aucune recherche web n'est simulée** : pas d'outil inventé, pas de résultats fabriqués. L'agent dispose de `request_connector_read` (proposition de lecture de connecteur, toujours soumise à approbation) et de la veille concurrentielle existante. Le jour où un endpoint réel sera autorisé, il se branchera comme fournisseur supplémentaire du registre (Lot 1) sans reconstruire Business Grow.

## Vérifications réellement exécutées

- **Unitaires/intégration** : boucle — étape journalisée en succès, en échec (la boucle conclut proprement), et journal en panne (la boucle survit) ; handler — la lecture `bg2_tour_visits` devient une exécution `read_only` créée puis résolue `executed` avec le bon périmètre ; instruction — garde-fou web présent dès que le contexte est construit.
- **Suites touchées** : 14 fichiers, **234/234 PASS**.
- **Navigateur** (magasin mocké stateful, aucune écriture sur le projet réel) : `scripts/validation-agent-lot5.mjs` — **12/12 PASS** : panneau visible, étape de lecture persistée affichée avec son résumé et son statut « Exécutée », proposition « En attente de validation », erreur de lecture échouée affichée telle quelle, refus en deux temps capturé côté mock (`tools.resolve` rejected sur la bonne exécution), badge « Refusée » après rechargement du journal, journal toujours présent après rechargement complet de la page, aucun débordement mobile. Captures : `01-journal-taches.png`, `02-apres-refus.png`, `03-agent-mobile.png`.
- **Non-régression** : `validation-agent-outils.mjs` **11/11** (titre du panneau mis à jour dans le harnais).
- **Typecheck et build** : propres.

## Nature des preuves

- Mock navigateur + tests en mémoire : **aucune écriture sur Supabase réel**, aucun appel fournisseur facturé.
- La persistance réelle des étapes suppose le déploiement de l'Edge `business-grow` mis à jour (hors périmètre — aucune autorisation de déploiement reçue) ; le comportement serveur complet est prouvé par les tests handler contre les dépendances mockées.

## Limites connues (honnêtes)

- L'exécution reste synchrone pendant la réponse (boucle bornée à 3 tours de lectures) : une tâche longue au-delà de ces bornes n'est pas découplée du navigateur — un vrai découplage exigerait une file d'attente/tâches durables côté serveur, ce qui requiert une migration et un déploiement sur autorisation explicite (préparée, non appliquée, non déployée à ce jour).
- L'auto-actualisation du panneau est un polling de lecture (6 s) tant qu'une proposition attend ; il n'y a pas de push temps réel.
- La reprise après échec d'une écriture = re-demande à l'agent ou nouvelle proposition : le journal conserve l'erreur et le motif, aucun rejeu automatique aveugle.
