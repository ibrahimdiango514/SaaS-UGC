# Rapport Studio — état réel du catalogue, historique retrouvé et verrou de publication

Date : 30 décembre 2026. Périmètre : lecture seule + mesures gratuites `estimate-cost`.
**Aucune génération fournisseur payante n’a été lancée. Aucune visibilité n’a été modifiée.**

## 1. Ce qui a été retrouvé dans les travaux antérieurs

Le travail antérieur sur le catalogue Studio est **intact en base**. Il se décompose en couches
distinctes qu’il ne faut pas confondre :

| Couche | Table / mécanisme | État mesuré |
|---|---|---|
| Catalogue technique fournisseur (MuAPI synchronisé) | `saas_ugc.studio_ai_models` | **999 modèles** (`provider_key='muapi'`), schémas d’entrée/sortie, `account_access`, présence au catalogue public |
| Intégrations préparées | `studio_model_integrations` (statut `integration_prepared` + `spec_hash` à jour) | **943 / 999** |
| Configuration runtime | `studio_runtime_configs` (683+ lignes : billing, `max_cost_usd`, `credits`, `quota_kind`, `estimate_path`, `adapter`, `enabled`) | 978 configs, **845 activées**, toutes `metered` avec plafond > 0 pour les prêtes |
| Catalogue commercial (sélection admin) | `studio_commercial_models` (928 lignes rattachées sur 999) | **928 en `visibility='draft'`**, 0 published |
| Vérification réelle | `verified_at` / `verified_hash` écrits par `studio_admin_validation_verify` après un job de validation réussi | **0 modèle vérifié** |
| Générations runtime exécutées | `studio_runtime_jobs` | **0 job dans toute l’histoire** |
| Opérationnel (règle unique) | `assessment()` dans `studio-runtime/core.ts` + vue `studio_commercial_catalog_v` | **0 opérationnel** |
| Publié client | `visibility='published'` + garde DB `studio_publication_guard` | **0 publié** |

Travaux documentés retrouvés : `docs/PILOTE-PHASE-3.5.md` (lot pilote de **15 modèles / 14 catégories**,
statut `prepare_non_verifie`, préparé le 24 déc. 2026), `livrables/pilote-3.5/lot-pilote.json`,
matrice des paramètres, scripts `pilote-3.5.mjs` / `pilote-3.5-mesure.mjs` / `pilote-3.5-admin.mjs`,
instantanés de prix du 7 déc. 2026 (`preuves/*.csv`), audits phase 3.2–3.4. Le pilote n’a **jamais été
exécuté** : aucune génération réelle, aucune validation, aucune publication — par conception
(« aucun modèle ne doit être publié sans test réel réussi », PILOTE §3.3).

## 2. Pourquoi les 928 modèles commerciaux sont tous en `draft`

Ce n’est ni une perte de données ni un bug d’affichage. La publication est **verrouillée par le code
et par la base**, et le verrou n’a jamais été franchi faute de validations :

1. `assessment()` (Edge) exige notamment : accès compte confirmé, endpoint déclaré, schéma exploitable,
   contrat de sortie, prix configuré (plafond > 0), quota résolu, `estimate_path` conforme,
   adapter MuAPI, **`verified_at` présent et `verified_hash` = empreinte courante du modèle**
   (`PAID_VALIDATION_PENDING`), activé, runtime activé.
2. Le trigger DB `ugc_private.studio_publication_guard` refuse `visibility='published'` sans
   `verified_at` + `verified_hash` à jour (+ modèle activé, tarifé ≥ 1 crédit, accès disponible,
   catégorie ouverte, **plafond de 20 publiés par catégorie**).
3. `studio_admin_validation_verify` n’écrit `verified_at`/`verified_hash` qu’après un **job de
   validation réussi** (sortie produite, coût réel ≤ plafond du modèle).
4. `studio_runtime_jobs` est vide : aucun job — donc aucune validation — n’a jamais tourné.

Il existe bien un mécanisme de publication automatique légitime :
`ugc_private.studio_publish_ready_selection(p_per_category ≤ 20)` publie les modèles déjà vérifiés
(draft/listed → published, dans la limite par catégorie). Aujourd’hui il retournerait **0**, car
aucun modèle n’est vérifié. Forcer `visibility` sans vérification est de plus bloqué par le trigger.

## 3. Tableau par catégorie (mesuré le 30 déc. 2026, vue `studio_commercial_catalog_v`)

| Catégorie | Trouvés | Intégrés préparés | Prêts hors vérification* | Vérifiés | Opérationnels | Publiés | Bloqués hors vérification (raison principale) | Générations testées |
|---|---:|---:|---:|---:|---:|---:|---|---:|
| video-from-image | 221 | 217 | 213 | 0 | 0 | 0 | 8 (accès 6, intégration 2) | 0 |
| video-generation | 128 | 126 | 124 | 0 | 0 | 0 | 4 (accès 3, intégration 1) | 0 |
| video-editing | 104 | 102 | 100 | 0 | 0 | 0 | 4 (accès 1, intégration 2, prix 1) | 0 |
| image-editing | 105 | 101 | 86 | 0 | 0 | 0 | 19 (accès 15, intégration 2, prix 2) | 0 |
| image-generation | 89 | 86 | 83 | 0 | 0 | 0 | 6 (accès) | 0 |
| llm | 98 | 93 | 92 | 0 | 0 | 0 | 6 (accès 1, intégration 5) | 0 |
| text-assistant | 78 | 64 | 64 | 0 | 0 | 0 | 14 (intégration) | 0 |
| other | 88 | 72 | 1 | 0 | 0 | 0 | 87 (accès 72, intégration 15) | 0 |
| audio | 31 | 28 | 28 | 0 | 0 | 0 | 3 (intégration) | 0 |
| lipsync-avatar | 17 | 17 | 17 | 0 | 0 | 0 | 0 | 0 |
| lora | 17 | 15 | 15 | 0 | 0 | 0 | 2 (intégration) | 0 |
| training | 13 | 12 | 12 | 0 | 0 | 0 | 1 (intégration) | 0 |
| image-to-3d | 7 | 7 | 7 | 0 | 0 | 0 | 0 | 0 |
| text-to-3d | 3 | 3 | 3 | 0 | 0 | 0 | 0 | 0 |
| **Total** | **999** | **943** | **845** | **0** | **0** | **0** | **154** | **0** |

\* « Prêts hors vérification » = `ready_runtime` dans la vue (intégré, accès confirmé, technique OK,
tarifé, configuré runtime, activé). Pour ces 845 modèles, **le seul verrou restant est la validation
réelle** (`verified_at`), puis la publication (automatique via `studio_publish_ready_selection`,
≤ 20/catégorie — conforme à l’objectif « 10 à 20 modèles par catégorie »).

Catégories commerciales : 15 lignes en base, dont 14 ouvertes (`3d` = agrégat fermé, ses modèles
réels sont en `image-to-3d` / `text-to-3d`) : Text-to-Image, Image Editing, Text-to-Video,
Image-to-Video, Video Editing & Extend, Audio & Voice, Lipsync & Avatars, Image-to-3D, Text-to-3D,
LoRA Training, Text Generation, LLM & Assistants, LoRA Styles & Faces, Other Tools.

Points d’attention mesurés :
- `other` : 72 modèles sans accès compte confirmé côté fournisseur (`account_access` ≠ available
  dans le catalogue technique) — hors comptes déjà rattachés au catalogue commercial ; seul
  `openai-whisper` y est prêt.
- `image-editing` : 15 sans accès confirmé, 2 sans prix mesuré.
- `text-assistant` : 14 intégrations non préparées.
- `text-to-3d` (3) et `image-to-3d` (7) : moins de 10 modèles au catalogue fournisseur — l’offre
  réelle MuAPI ne permet pas 10–20 dans ces catégories sans nouveau fournisseur.

## 4. Lot pilote (15 modèles) — état réel et coûts mesurés gratuitement aujourd’hui

Les 15 modèles du pilote ont **tous les drapeaux verts sauf la vérification**
(intégré, accès, technique, tarifé, runtime prêt, activé). Coûts réels mesurés le 30 déc. 2026 via
l’endpoint gratuit `POST /api/v1/models/{id}/estimate-cost` (aucun débit, aucune génération) —
identiques aux instantanés du 7 déc., tous ≤ plafonds DB `max_cost_usd` :

| Modèle | Catégorie | Coût mesuré (USD) | Plafond DB | État |
|---|---|---:|---:|---|
| gpt-image-2.6-flare-text-to-image | image-generation | 0,06 | 0,85 | prêt hors vérification |
| gpt-image-2.6-flare-image-to-image | image-editing | 0,075 | 0,865 | prêt hors vérification |
| seedance-pro-t2v-fast (5 s/480p) | video-generation | 0,10 | 0,72 | prêt hors vérification |
| pixverse-v5.5-i2v (5 s/360p) | video-from-image | 0,30 | 1,32 | prêt après correction `multi_clip:false` (voir ci-dessous) |
| runway-aleph-v2v | video-editing | 0,90 | 0,90 | prêt (coût = plafond) |
| flux-3-video-extend (5 s/720p) | video-editing | 1,25 | 8,40 | prêt hors vérification |
| elevenlabs-v4-turbo | audio | 0,0004 | 0,04 | prêt hors vérification |
| ltx-2-19b-lipsync | lipsync-avatar | 0,13 | 0,20 | prêt hors vérification |
| tripo3d-h31-image-to-3d | image-to-3d | 0,30 | 0,60 | prêt hors vérification |
| tripo3d-h31-text-to-3d | text-to-3d | 0,20 | 0,50 | prêt hors vérification |
| flux-1-dev-style-lora-trainer | training | 2,50 | 2,50 | prêt (coût = plafond, marge nulle) |
| flux-2-klein-4b-text-to-image-lora | lora | 0,0104 | 0,02 | prêt hors vérification |
| neuraldaredevil-8b-abliterated | text-assistant | 0,0002 | 0,0002 | prêt (coût = plafond) |
| gemini-3-5-flash | llm | 0,0001 | 0,0001 | prêt (coût = plafond) |
| openai-whisper | other | 0,012 | 0,012 | prêt (coût = plafond) |
| **Total d’une validation de chaque modèle** | | **≈ 5,80 USD** | | |

Corrections découvertes par la mesure gratuite :
- `pixverse-v5.5-i2v` : l’estimation échoue sans le champ `multi_clip` (schéma fournisseur actuel).
  Avec `multi_clip:false`, coût 0,30 USD conforme. La config de test du lot doit être mise à jour ;
  le runtime, lui, alimente les paramètres depuis le schéma en base.
- Plusieurs modèles ont un coût mesuré **égal au plafond** (aleph, trainer, neuraldaredevil, gemini,
  whisper) : la validation passera (`actual ≤ max` requis, jamais `>`), mais toute hausse fournisseur
  fera échouer la vérification (`cost_exceeded`) — à surveiller, plafonds à relever sur mesures
  réelles si besoin.

## 5. Procédure légitime de vérification + publication (déjà codée, prête à exécuter)

1. Admin : `studio-runtime` action `admin_validation_candidates` (modèles prêts).
2. `admin_validation_estimate` → coût réel mesuré serveur (`estimate-cost` MuAPI).
3. `admin_validation_quote` → devis de validation (plafond du modèle appliqué).
4. `admin_validation_start` (confirmation explicite) → **génération réelle payante** chez MuAPI,
   facturée au compte fournisseur de la plateforme (solde MuAPI requis).
5. Suivi `admin_validation_result` → à la réussite, `studio_admin_validation_verify` écrit
   `verified_at`, `verified_hash` (= empreinte du modèle) et active le modèle.
6. Publication : `studio_publish_ready_selection(20)` publie automatiquement les vérifiés
   (≤ 20/catégorie, ordre `sort_order` commercial). Le trigger `studio_publication_guard` reste le
   filet de sécurité.
7. Côté client/agent : `models`/`catalog_published` exposent alors `operational=true` ;
   `quote` émet le devis en crédits ; l’agent (Lot 8) découvre et chiffre réellement.

Chaîne de dépendances du pilote (PILOTE §1) : l’image source alimente édition/i2v/3D/lipsync ;
l’audio source alimente lipsync/whisper ; la vidéo source alimente aleph/extend. Les validations
doivent donc tourner dans cet ordre, avec les références réelles produites (ou URLs publiques
d’exemple pour les premières validations média).

## 6. Ce qui est bloqué et par quoi

- **Autorisation explicite manquante pour les générations de validation payantes** (consigne
  utilisateur du 30 déc. : « Ne lance aucune génération payante de test sans mon autorisation
  explicite »). Coût estimé du pilote complet : **≈ 5,80 USD** (mesuré gratuitement aujourd’hui).
  Solde MuAPI de la plateforme à confirmer ≥ ce montant + marge.
- `text-to-3d` (3 modèles) et `image-to-3d` (7) : vivier fournisseur inférieur à 10/catégorie —
  plafond structurel de l’offre MuAPI actuelle.
- `other` (72 sans accès confirmé) et les 47 intégrations non préparées : requalification
  fournisseur nécessaire (sync/accès), hors validations.
- Aucune clé supplémentaire requise pour le pilote : `MUAPI_API_KEY` est configurée côté Edge
  (présence confirmée par les mesures `estimate-cost` anonymes réussies et l’historique du projet).

## 7. Conclusion du rapport

Le catalogue n’est **pas** inexistant : 999 modèles techniques synchronisés, 943 intégrations
préparées, 845 configurations runtime prêtes et tarifées, 15 pilotes entièrement prêts. Il est
**non publié parce que jamais vérifié** : le système refuse — à juste titre — de vendre un modèle
sans génération réelle réussie et empreinte enregistrée. Le déblocage est une procédure déjà codée
(validation admin → `publish_ready_selection`), dont la seule étape payante est la génération de
validation (≈ 5,80 USD pour le pilote). Aucun contournement n’est nécessaire ni souhaitable.
