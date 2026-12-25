# Rapport — récupération des créations issues de Business Grow

**Date** : 2026-12-25. **Branche** : `arena/04372391-saas-ugc`.

## Ce qui a été livré

La récupération des créations terminées côté Grow, annoncée comme restante, est
sormais branchée — en **lecture seule**, sans génération, sans débit et sans
écriture depuis Business Grow.

- **Nouveau panneau** `src/business/growth/StudioCreationsRecovery.tsx` : liste
  les demandes de contenu issues de `business_grow` (via la RPC sécurisée
  `studio_content_request_list`), puis affiche, pour chacune : le statut
  (Soumise / Acceptée / En cours / Terminée / Annulée), la date, l'état de la
  tâche Studio liée, et — si la demande est terminée — le résumé des sorties
  (ex. « 2 vidéos · 1 image · 1 texte ») avec le lien vers Studio pour tout le
  reste (visionnage, téléchargement, utilisation).
- **Filtrage honnête** : seules les demandes `source = 'business_grow'` sont
  montrées ; un brief interne Studio (`source = 'studio'`) n'apparaît pas.
- **Jamais de débit** : le panneau n'importe que `listStudioContentRequests` et
  `requestSummary`. Aucune création ni mise à jour n'est déclenchée, aucune
  génération ni aucun appel critique au moteur Studio n'est lancé.
- **Erreurs honnêtes** : échec d'appel → bandeau « Impossible de lire les
  créations » avec bouton de réessai ; état vide → message clair indiquant ce
  qui apparaîtra (et pourquoi rien ne se déclenche).
- **Intégration** : panneau rendu dans `BriefStudioWorkspace` (écran « Du
  chiffre à la vidéo »), après la carte du brief, ainsi que dans l'état de
  chargement. Cohérence visuelle avec les écrans Grow existants.

## Ce qui n'a pas été fait (et pourquoi)

- **Aucune signature de liens média** côté Grow : Studio reste la source de
  vérité du média. Les sorties y sont signées au chargement ; ici, on montre
  uniquement le résumé des sorties et un lien vers Studio.
- **Aucune mutation de statut** côté Grow : un `completed`/`cancelled` se
  déclenche dans Studio à la fin de la génération (déjà câblé).
- **Aucune génération, aucun débit, aucun crédit** depuis cet espace. La
  génération reste uniquement dans Studio, où le devis est affiché avant tout
  débit.
- **Aucune validation fournisseur** : 0 modèle vérifié et 0 modèle activé
  (983 au catalogue, 0 activé) — nécessite l'autorisation explicite du
  propriétaire et un budget plafonné.

## Tests

- `tests/grow-studio-recovery.test.tsx` : 6 tests verts.
- Suite complète : 4610 tests verts, 1 fichier en 9 tests **pré-existants**
  (`tests/edge-pin-reachable.test.ts`, épinglage de commits introuvables dans ce
  clone — non lié à ce changement, reproductible sur l'arbre propre), 0 échec
  lié à cette livraison.
- Typecheck (`tsc -b`) et `npm run build` : OK.

## Chaîne complète

Grow (`StudioHandoffLink`) → demande de contenu sécurisée → Studio
(`MonteurCreation` : `listStudioContentRequests`, `updateStudioContentRequest`
vers `completed` à la fin de la tâche) → **Grow** (ce panneau de récupération).

Séparation des navigations préservée : Studio et Grow restent deux espaces
régulièrement séparés, avec communication sécurisée uniquement via les RPC
`studio_content_request_*` (propriétés `auth.uid()`).
