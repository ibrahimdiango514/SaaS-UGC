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

---

# Rapport — Étape 2 : exploitation des créations terminées (consultation + réutilisation)

**Date** : 2026-12-25. **Branche** : `arena/04372391-saas-ugc`.

**Statut de cette étape** : développé et testé **localement**. Pas fusionné,
pas déployé. PR #96 étendue (pas mergée).

## Ce qui a été livré (Étape 2)

Depuis le panneau de récupération, les médias des créations terminées issues de
Grow peuvent être consultés et réutilisés **sans génération ni débit** :

1. **Consultation** — bouton « Consulter » par média : génère la **URL signée
   à la demande** via `runtimeOutputUrl` (même chemin sécurisé que Studio,
   TTL 2 h) puis ouvre l'onglet dans un nouvel onglet avec `noopener,noreferrer`.
   Aucune signature en masse dès l'ouverture du panneau ; en cas d'échec, un
   toast d'erreur — jamais un faux lien.

2. **Réutilisation** — bouton « Réutiliser » : navigue vers **Marketing**
   (`/app/business/marketing`) ; la fiche « Nouvelle campagne » s'ouvre
   **présélectionnée** : nom, objectif et message suggérés (dérivés du titre et
   du type de média, **sans chiffre inventé ni promesse de résultat**), avec la
   création Studio rattachée en métadonnées. L'attachment transite via un
   **singleton consommé une fois** (`src/business/growth/pendingReuse.ts`),
   effacé dès la fermeture de la fiche : aucune persistance au-delà de la
   navigation.

3. **Marketing rattaché** (`src/business/marketing/`) :
   - `model.ts` — `Campaign.studioMedia` optionnel, validé par forme à
     l'ingestion (`studioMediaAttachmentFromRecord` : `source='studio'`,
     kind vidéo/image/audio/file, `requestId` + `label` obligatoires), puis
     sérialisé (`campaignToData` écrit `studioMedia` ou null).
   - `MarketingWorkspace.tsx` — section « Création Studio rattachée » dans la
     fiche de campagne : badge + bouton « Retirer » quand un média est lié ;
     états de chargement / erreur / vide honnêtes ; sélection par **pilules**
     (métadonnées uniquement, sans clé de stockage). Libellé en ligne et dans
     la modale de détail (avec lien « Ouvrir dans Studio »). Le rendu en liste
     affiche « Création Studio : <label> » sous la campagne liée.
   - Réutilisation héritée à la sauvegarde : le CRM enregistre seulement les
     **métadonnées** (requestId/kind/mime/label) — jamais le média lui-même ni
     la clé Storage — sous la forme existante de `Campaign`.

## Ce qui n'a pas été fait (Étape 2) et pourquoi

- **Messages** (`MessagesWorkspace`) : non couvert. Le module Messages n'a ni
  campagne ni champ média — c'est un composeur strictement manuel. Le contenu
  métier « communication » en Grow est la campagne marketing (WhatsApp/e-mail/
  SMS), qui porte ce rattachément. Étendre Messages signerait une autre
  surface ; non demandé par l'étape, non fait.
- **Aucune signature de lien dans Marketing** : la fiche marketing n'affiche
  aucune URL signée. La consultation reste au panneau de récupération ; la
  fiche marketing mentionne uniquement le **rattachément** et renvoie vers
  Studio pour tout visionnage.
- **Aucune mutation** au moment de la réutilisation : aucun statut Studio ne
  change, aucune génération, aucun débit, aucune bibliothèque modifiée. Le
  passage de la donnée passe par un singleton mémoire, effacé après usage.
- **Aucune validation fournisseur** — 0 modèle vérifié (983 catalogue).
- **Aucun déploiement** — PR #96 élargit le périmètre de la PR existante,
  elle reste **ouverte** (aucun merge).

## Tests

- `tests/grow-studio-recovery.test.tsx` : 10 tests verts (6 existants + 4
  nouveaux : consultation à la demande, réutilisation sans débit, pas de
  média pour demande non terminée, pas de signature en masse).
- `tests/studio-media-grow.test.ts` : 8 tests (extraction, filtres, titre,
  suggestion sans chiffre inventé, rattachement/validation/sérialization).
- `tests/marketing-studio-media.test.tsx` : 3 tests (fiche pré-remplie par la
  réutilisation, sauvegarde avec attachment purgé de tout path, retrait avant
  l'envoi).
- `npm run typecheck` : OK.
- Suite complète : 4625 passés, 1 fichier pré-existante en 9 tests
  (`tests/edge-pin-reachable.test.ts`), 2 ignorés — c'est exactement le même
  périmètre qu'avant cette étape.

## Chaîne complète (Étape 2)

Studio (génération) → `studio_content_request` terminée → Grow
(`StudioCreationsRecovery` : lecture seule + consultation signée à la demande
+ réutilisation) → Marketing (fiche + campagne enregistrée avec métadonnées
rattachées, écrit par RPC existante `business_grow` scopée à l'entreprise).

Studio reste la source de vérité du média ; Grow n'est jamais une bibliothèque
de second rang et ne débite jamais.

---

# Rapport — compléments : consultation, réutilisation dans les messages et bibliothèque

**Date** : 2026-12-25. **Branche** : `arena/04372391-saas-ugc`.

**Statut** : développé et testé **localement**. Non fusionné, non déployé. PR #96 étendue.

## 1. Marketing — consultation des médias depuis la fiche campagne

- La fiche campagne affiche désormais le média rattaché sous forme de **prévisualisation sécurisée** : image, vidéo (lecteur contrôlé), audio (lecteur), fichier (lien d'ouverture + badge) — jamais la clé Storage.
- Signature de lien **à la demande** via `runtimeOutputUrl` (TTL 2 h), même chemin que Studio ; bouton « Ouvrir le média » → nouvel onglet `noopener,noreferrer`.
- Erreurs : échec de signature → message « indisponible » + réessai ; demande introuvable → état honnête « média indisponible » sans URL inventée ; attachement incompatible avec le canal (ex. image + SMS) → bandeau d'alerte.
- **Retirer le média** (sans toucher au média original dans Studio) : met à jour la campagne avec `studioMedia: null`.
- **Le canal borne les médias proposés** : SMS → aucun média (note « SMS n'accepte que du texte ») ; WhatsApp → vidéo/image/audio (pas le fichier générique) ; e-mail → toutes pièces jointes. Changer de canal invalide le média rattaché incompatible (il est retiré).

## 2. Messages — rattachement et prévisualisation

- `MessagesWorkspace` propose une **sélection de canal** (E-mail / WhatsApp) et une section « Création Studio rattachée » listant uniquement les créations terminées compatibles avec le canal choisi.
- La sélection affiche l'**aperçu sécurisé** (même composant partagé), un bouton « Retirer » et la note d'attachement manuel — aucun envoi automatique, aucun fournisseur de messagerie.
- Le canal choisi pilote l'état des boutons « Ouvrir dans ma messagerie / WhatsApp » (celui non choisi est désactivé).
- Consommation Grow → Messages : le bouton « Utiliser dans Messages » de la bibliothèque pousse la création via le singleton consommé une fois ; la fiche messages s'ouvre avec le média déjà rattaché.

## 3. Bibliothèque de médias dans Grow

- Nouveau panneau `StudioMediaLibrary` (écran « Du chiffre à la vidéo ») : liste les créations Studio terminées issues de Grow, avec recherche par titre, filtres par type (Tous/Vidéo/Image/Audio/Fichier), prévisualisation, et deux actions par entrée : **Réutiliser dans Marketing** et **Utiliser dans Messages**.
- **Aucune duplication de fichier** : la bibliothèque conserve une référence sécurisée à la demande (lien signé à la demande), jamais une copie ; la donnée transite par le singleton et les métadonnées.

## Sécurité et cohérence

- Chaque écran de Grow lit les demandes via la RPC owner-scoped (`studio_content_request_list`) ; les URLs signées restent générées par le même chemin Studio (`runtimeOutputUrl` → `signedStorageUrl`), jamais persistées, jamais rendues comme permanentes.
- Aucune clé Storage n'est exposée dans le DOM (vérifié par tests).
- Aucun appel de génération Studio ni débit de crédits depuis Grow ; la Library, Marketing et Messages n'appellent aucune mutation de statut Studio.
- Navigation Studio/Grow indépendant ; communication via RPC/routes existantes ; séparation des espaces préservée.
- Les 9 tests `edge-pin-reachable` connus (non liés) restent rouges — 4649 tests passent (+24 depuis la dernière étape).

## Limites restantes

- La Library ne propose pas de suppression ni de re-numérotation des créations : c'est une lecture seule avec réutilisation.
- La consultation signée reste dans l'écran qui la déclenche ; aucune prélecture hors Grow.
- Les préviews ne s'attachent pas au texte du message : l'attachement reste manuel, comme la copie/envoi existants.
- Tests hors réseau ; aucun déploiement.
