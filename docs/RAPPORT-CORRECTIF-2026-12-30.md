# Rapport correctif et complémentaire — 30 décembre 2026

Complète et corrige le `RAPPORT-PREPARATION-FINALE-2026-12-30.md` après les
demandes de réconciliation et de consultation administrative du même jour.
Aucune génération payante lancée, aucun `start`, aucun crédit consommé
(`studio_runtime_jobs` toujours à 0). Aucune fusion, aucun déploiement final.

---

## 1. Réconciliation des chiffres (partition exacte, sans doublons)

### 1.1 Les 999 modèles, répartis sans recouvrement

| Statut final | Nombre | Détail |
|---|---:|---|
| Prêts techniquement (`ready_runtime`) | **940** | Intégration préparée + tarifée + configurée ; seule la validation réelle manque |
| Préparés mais non tarifés | **3** | `add-image-watermark`, `add-video-watermark`, `gemini-omni-character` (`provider_pricing` NULL chez le fournisseur) |
| Intégration bloquée | **56** | voir partition §1.2 |
| **Total** | **999** | 940 + 3 + 56 = 999 |

### 1.2 Les 56 bloqués : cause primaire unique (les motifs se chevauchent)

Chaque modèle bloqué porte **plusieurs** codes de blocage (dont deux
transverses présents sur les 56 : `REAL_TEST_PENDING` et
`CONSTRAINT_REVIEW_REQUIRED`). La somme des motifs dépasse donc 56 — c'est
l'origine de l'écart signalé. La partition par **cause primaire exclusive**
(ordre : action externe → OpenAPI → schéma → contrat) totalise exactement 56 :

| Cause primaire (exclusive) | Modèles | Chevauchements portés en plus |
|---|---:|---|
| A. Action externe de publication (compte lié requis) | **10** | les 10 portent aussi `PROVIDER_ACCOUNT_LINK_MISSING` et `OUTPUT_FORMAT_UNSUPPORTED` |
| B. Opération OpenAPI non confirmée | **11** | aucun autre motif substantiel |
| C. Schéma non supporté | **1** | `topaz-image-upscale` |
| D. Contrat de sortie non déclaré | **34** | dont 20 portent aussi `OUTPUT_FORMAT_UNSUPPORTED` |
| **Total** | **56** | |

Motifs totaux (occurrences, avec recouvrements) : `RESPONSE_CONTRACT_UNSUPPORTED`
34, `OUTPUT_FORMAT_UNSUPPORTED` 30 (= 10 de A + 20 de D),
`OPENAPI_OPERATION_UNCONFIRMED` 11, `EXTERNAL_ACTION_REQUIRED` 10,
`PROVIDER_ACCOUNT_LINK_MISSING` 10, `SCHEMA_UNSUPPORTED` 1 — plus les deux
transverses (56 chacun). 34+30+11+10+10+1 = 96 occurrences pour 56 modèles.

Sous-détail de D (34) : 9 bac-à-sable (infra, pas génération) · 5 LLM/utilitaires
texte à sortie libre non déclarée (any-llm, gpt-5-mini, gpt-5-nano,
openrouter-vision, generate-social-video-script) · 7 modération/analyse sans
contrat borné (moderate-image/text/video, nsfw-moderation, ocr-recognize-text,
midjourney-describe, youtube-download) · 9 générateurs médias dont le champ de
sortie n'est pas déclaré comme URL (gemini-omni-audio, seed-audio-1.5-stem-
separation, seed-audio-1.5-video-dubbing, suno-voice-clone, wan2.7-reference-
to-video, wan2.7-video-edit, wan2.7-video-extend, qwen-image-text-to-image-
lora, qwen-image-text-to-image-2512-lora) · 2 textes racine sans enveloppe
(suno-boost-music-style, suno-generate-lyrics) · 2 créations d'identifiant
(openai-sora-2-pro-characters, seedance-2-omni-reference-train).

### 1.3 Audits gratuits : 197 exécutions, 124 modèles uniques

| Périmètre | Exécutions | Détail |
|---|---:|---|
| Salve pilotes (15 modèles) | 15 | ids pg_net 146995–147009 |
| Salve candidats (121 modèles) | 121 | ids 147012–147132 |
| Relances espacées (429 + correctif happywan) | 61 | 12+12+13+12+12, ids 147139–147205 |
| **Total exécutions** | **197** | 136 `ok=true`, 61 `ok=false` |
| **Modèles uniques audités** | **124** | 121 candidats + 3 pilotes hors top-10 (`runway-aleph-v2v`, `pixverse-v5.5-i2v`, `seedance-pro-t2v-fast`) |

Les 61 `ok=false` = 59 `PROVIDER_HTTP_429` (limite de débit MuAPI pendant la
salve groupée ; estimation de base et devis passaient) + 2 `COST_ABOVE_CAP`
légitimes de `happywan-prime-spicy-text-to-video` avant correction de plafond.
**Dernier audit de chacun des 124 modèles : `ok=true`.**

Couverture par catégorie (modèles uniques) : audio 10 · image-editing 10 ·
image-generation 10 · **image-to-3d 7** (tous ceux qui existent) · lipsync-avatar 10 · llm 10 · lora 10 · other 1 (`openai-whisper` ; la sélection a été
figée avant l'attestation d'accès qui a porté ready de 1 à 72 — 71 modèles
`other` prêts restent à ajouter à une prochaine salve si la catégorie est
commercialisée) · text-assistant 10 · **text-to-3d 3** (tous) · training 10 ·
video-editing 11 · video-from-image 11 · video-generation 11. Total 124.

---

## 2. Consultation administrative du catalogue (point 2)

L'espace d'administration (`/admin`, onglet Studio) consulte désormais, pour
les 14 catégories ouvertes (+ la catégorie fermée `3d`, affichée comme telle)
et chaque modèle :

- **Nom et fournisseur** : nom commercial/fournisseur, `provider_model_id`,
  fournisseur (`MuAPI`), catégorie fournisseur (type de génération :
  Text to Video, Image to Image…) et niveau commercial.
- **Capacités et paramètres réellement supportés** : entrées déclarées
  (image/vidéo/audio/texte via les emplacements `field` officiels), nombre de
  paramètres déclarés et liste des paramètres requis — dérivation
  `declaredCapabilities` (nouveau helper `audit.ts`, testé).
- **Durées et résolutions disponibles** : uniquement les contraintes
  déclarées (`duration` enum/plage, `resolution` enum/défaut de la fiche) ;
  jamais déduites d'un nom de champ — test `studio-capacites-declarees` 4/4.
- **Coût estimé en crédits** : `dès X cr.` (configuration minimale) et
  `plafond Y cr.` (au coût maximal mesuré) pour les modèles métérés, avec la
  mention « devis exact calculé serveur » ; `Non tarifé` si aucun prix
  fournisseur ; jamais de prix saisi à la main.
- **État d'intégration et d'accès** : badges API / Technique / Tarif /
  Vérifié / Test réel, `integration_status` et liste complète des
  `integration_blockers` dans l'éditeur du modèle.
- **Statut précis** (colonne dédiée) : `Opérationnel` uniquement si la
  validation réelle a réussi et que le modèle est publié ; sinon
  `Prêt techniquement · validation réelle en attente` ; sinon `Bloqué` avec
  le motif principal traduit (ex. « contrat de sortie non déclaré par le
  fournisseur »).
- **Bandeau des 15 catégories** avec compteurs `prêts/total` cliquables
  (filtre), Σ = 999 modèles, 940 prêts, 0 opérationnel.

Mise en œuvre : migration `20261229180000_studio_admin_catalog_declared`
(appliquée et vérifiée en base : `ready_runtime`, blocages d'intégration et
`category_counts` ajoutés à `studio_admin_catalog_list`, signature et gardes
inchangées) ; enrichissement capacités côté handler `admin_catalog_list`
(typecheck Edge vert, helper testé unitairement) ; interface
`CommercialCatalog` restructurée (typecheck client vert).

Vérification : les champs RPC ont été prouvés par requêtes équivalentes sur
5 modèles témoins couvrant les 4 causes de blocage et le cas prêt (ex.
`seedance-pro-t2v-fast` : `ready_runtime=true`, crédits dès 1 / plafond 9 ;
`facebook-publish`, `flux-3-dev`, `wan2.7-video-edit`, `topaz-image-upscale` :
motifs exacts). Un test de session admin réelle n'a pas été exécuté : la base
n'autorise qu'**un seul administrateur** (index partiel unique
`ugc_user_roles_single_admin_idx`) et créer un second admin jetable est
impossible sans toucher au compte admin réel — interdit. La session jetable
de test a été intégralement nettoyée (0 résidu). L'affichage complet sera
visible après le redéploiement groupé final (handler Edge inclus), que la
consigne du jour reporte à la vérification conjointe.

## 3. Préparation du Studio client (point 3)

Vérifié dans le code et les tests, sans génération facturable :

- **Sélection** : `listPublishedModels()` (`catalog_published`) et
  `loadRuntimeModels()` lisent les réponses serveur filtrées par
  `assessment` ; aucune liste de modèles codée en dur côté client. Après
  validation, les modèles vérifiés apparaissent automatiquement
  (publication ≤20/catégorie, garde `studio_publication_guard`).
- **Paramètres** : formulaires générés depuis `customerSchema` (règles
  déclarées uniquement : types, enums, bornes, champs de téléversement) ;
  toute valeur est revalidée serveur avant devis.
- **Devis** : `requestRuntimeQuote`/`requestCatalogQuotes` → coût mesuré
  `estimate-cost`, devis serveur expirant, crédits calculés en base. Un
  modèle non opérationnel est refusé (`409 MODEL_NOT_OPERATIONAL`, prouvé en
  session réelle le 30 déc.).
- **Crédits** : `studio_runtime_start` verrouille par utilisateur, refuse
  (`insufficient_credits`) si le solde est inférieur au devis, réserve les
  crédits avec clé d'idempotence, limite à 3 générations simultanées ;
  `submit()` revérifie `operational` avant tout appel fournisseur.
- **Suivi de tâches** : jobs + historique (`readRuntimeJob`,
  `listRuntimeJobs`), bibliothèque de résultats, quotas.
- Suites Studio du jour : **136 tests verts** (8 fichiers ciblés parcours/
  devis/publication/capacités + 6 fichiers catalogue/crédits/workers) ;
  `studio-espace-travail` inclus.

## 4. Suite du développement (point 4)

- **Business Grow** : harnais de routes **88/88 PASS** (relancé après les
  changements du jour) ; aucun chantier bloqué par l'attente Studio.
- **Agent IA** : suites `agent-lot8-generiques` et parcours Studio vertes ;
  la consigne `PAID_VALIDATION_PENDING` (commit `205fc02`) entrera en
  production avec le repin du déploiement final.
- **Intégrations** : Zernio `reachable:true` (session antérieure), Connect v5
  en place ; les 10 actions de publication MuAPI restent dans le périmètre
  Connect (compte lié), pas dans Studio.

## 5. Tests effectués ce jour

- `studio-capacites-declarees` : 4/4 (nouveau).
- Suites Studio/Agent ciblées : 104/104 puis 32/32.
- Routes Business Grow : 88/88.
- Typechecks client et Edge : verts.
- Base : partition 999/940/3/56 revérifiée ; définitions RPC avant/après
  comparées ; champs enrichis prouvés sur témoins ; session jetable nettoyée
  (0 utilisateur, 0 rôle, 0 job).

## 6. Blocages restants

1. **Validation réelle payante** : décision utilisateur explicite, toujours
   refusée à ce stade — 940 modèles restent `prêts techniquement`.
2. **Redéploiement Edge** (handler admin enrichi + bundle agent) : reporté,
   avec la fusion PR #101 et le déploiement Netlify unique, à la vérification
   conjointe de ce bilan — conformément à la consigne.
3. **16 tests d'épinglage Edge** pré-fusion : comportement attendu, résolus
   par la procédure de repin documentée au moment de la fusion.
4. Limites d'offre fournisseur : `text-to-3d` (3 modèles) et `image-to-3d`
   (7) ne peuvent pas atteindre 10 fonctionnels — catalogue fournisseur
   épuisé, pas un défaut de préparation.

Commits du jour : `205fc02` (plafonds trainer + consigne agent),
`20be0d2` (plafond happywan), `780c141` (rapport de préparation) + ce correctif
et l'enrichissement admin. PR #101 ouverte, aucune fusion.
