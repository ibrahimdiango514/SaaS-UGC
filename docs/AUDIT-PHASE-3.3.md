# SORAHNEX Studio — Phase 3.3 : Extend intégré, tarification dynamique, Autres outils IA

Date : 23 décembre 2026. Branche : `freebuff/66852835040aaa83923ebdbe` (depuis `5246bb6`, PR #93 non fusionnée).

## 1. Autres outils IA — audit des 17 modèles

Source : `public/catalogue/sorahnex-studio-selection.json` (`source.other_audit`, catégorie `other`).

- Inventaire réel : **17** modèles. Fiches documentées dans le catalogue statique / preuves CSV : **16**. La 17e fiche commerciale n'a pas de fiche publique ni de tarif vérifiable dans le catalogue statique : elle reste hors sélection (« inventaire sans fiche publique »).
- Sélection : **3** modèles réels sur 17 (minimum commercial 10 non atteint → catégorie en préparation, aucun modèle fictif ajouté).
  - `openai-whisper` (ordre 1, `verification`, `published`) : existant.
  - `ocr-recognize-text` (ordre 2, `soon`, `draft`) : ajouté ; entrée privée `image_url` (fichier du workspace).
  - `moderate-video` (ordre 3, `soon`, `draft`) : ajouté ; entrée privée `video_url` (fichier du workspace).
- Les 2 ajouts n'utilisent ni compte social connecté, ni lien public externe. Ils restent en `soon` / `draft` tant que le backend ne les déclare pas opérationnels.
- Modèles bloqués (**13**) :
  - **10 publication réseau avec compte connecté + média public** (`account_id`, `media_url`) : `facebook-publish`, `instagram-publish`, `linkedin-publish`, `pinterest-publish`, `threads-publish`, `tiktok-publish`, `x-publish`, `youtube-publish`, `youtube-set-thumbnail`, `youtube-update-metadata`.
  - **2 liens publics externes** : `youtube-download` et `moderate-image` (déclarés « Public URLs »).
  - **1 sans tarif fournisseur fiable** : `gemini-omni-audio` (aucun coût dans les preuves CSV).
- Aucune règle de sécurité contournée (URL publique, entrées, tarifs, intégrations).
- Navigation : catégorie toujours présente dans les 14 entrées, 3 cartes affichées, alerte « 3 modèles réels sur 10 minimums », inventaire réel 17.

## 2. Extend contextuel

- `video-editing` est renommée **« Montage vidéo »** et ne contient plus que les 9 modèles de montage non-Extend.
- Nouvelle fonction `buildExtendTools(catalogue, selection, operationalIds)` : retourne les 9 modèles Extend sélectionnés (hors rail).
- La catégorie affiche 9 modèles (< 10 → préparation). Total affiché dans les 14 catégories : **202** (211 sélectionnés − 9 Extend contextuels).
- Action contextuelle `data-testid="studio-extend-action"` **« Étendre la vidéo »** :
  - visible uniquement sur un résultat vidéo ;
  - en réel : uniquement si la vidéo source est retrouvée dans la bibliothèque (`storage_path === output.path`) **et** `listRuntimeExtensionModels(sourceFileId)` renvoie au moins un modèle `enabled && access_confirmed && source_ready !== false` ;
  - absente sur les résultats image, audio ou vidéo sans modèle compatible.
- Panneau `ExtendPanel.tsx` : source associée automatiquement (`fileId` + titre + visuel, aucun nouvel upload), uniquement les modèles compatibles, choix du modèle, durée réelle du schéma runtime, options du modèle, prompt de suite, devis, lancement, suivi, ajout dans le même historique.
- Lancement réel : `extension_quote` (redemandé avec `refresh: true` juste avant débit), contrôle du changement de montant, puis `extension_start` avec le `quote_id` ; aucun montant de crédits n'est envoyé par le navigateur.
- En aperçu : modèles Extend réels, durées réelles, devis étiqueté **« Exemple »**.
- Les intégrations Extend existantes (`Library.tsx`, endpoints `extension_candidates`, `extension_quote`, `extension_start`) sont conservées.
- Ancienne action « Prolonger » basée sur `summary.extendable` supprimée.

## 3. Durées réelles exposées (sans plafond arbitraire)

`durationControl` ne tronque plus à 30 s (`capped: false`, suppression de `DUREE_STUDIO_MAX`). Les bornes/options viennent uniquement de la fiche du modèle. Mise à jour automatique au changement de modèle.

### Texte vers Vidéo (`video-generation`)

| Modèle | Durée réelle |
| --- | --- |
| pixverse-v6-max-text-to-video | 1–15 s |
| pixverse-v6-t2v | 1–15 s |
| seedance-2.5-text-to-video | 4–30 s |
| happywan-prime-spicy-text-to-video | 2–45 s |
| pixverse-v5.5-t2v | 5 / 8 / 10 s |
| seedance-2-mini-omni-reference | 4–15 s |
| pixverse-v4.5-t2v | 5–8 s (pas 3) |
| pixverse-v5-t2v | 5–8 s (pas 3) |
| vidu-q3-turbo-text-to-video | 1–16 s |
| vidu-q3-pro-text-to-video | 1–16 s |
| seedance-pro-t2v-fast | 2–12 s |
| minimax-h3-max-turbo-text-to-video | 5 à 15 s (pas 1) |
| seedance-v1.5-pro-t2v | 4–12 s |
| wan3.0-text-to-video | 2–30 s |
| wan3.0-spicy-text-to-video | 2–30 s |
| minimax-h3-text-to-video-spicy | 5 à 15 s (pas 1) |
| seedance-2-vip-text-to-video-fast | 4–15 s |
| minimax-h3-open-text-to-video | 5 à 15 s (pas 1) |

### Image vers Vidéo (`video-from-image`)

| Modèle | Durée réelle |
| --- | --- |
| seedance-2-omni-reference | 4–15 s |
| seedance-2.5-omni-reference | 4–30 s |
| pixverse-v6-transition | 1–15 s |
| minimax-h3-max-reference-to-video | 5 à 15 s (pas 1) |
| vidu-q4-reference-to-video | 3–16 s |
| happywan-prime-reference-to-video | 2–45 s |
| minimax-h3-reference-to-video-spicy | 5 à 15 s (pas 1) |
| wan3.0-reference-to-video | 2–30 s |
| wan3.0-spicy-reference-to-video | 2–30 s |
| seedance-2-spicy-omni-reference-fast | 4–15 s |
| vidu-q2-reference | 2–8 s |
| pixverse-v5.5-i2v | 5 / 8 / 10 s |
| pixverse-v4.5-i2v | 5–8 s (pas 3) |
| pixverse-v5-i2v | 5–8 s (pas 3) |
| vidu-q3-turbo-first-last-frames | 1–16 s |
| minimax-h3-open-reference-to-video | 5 à 15 s (pas 1) |
| vidu-q3-pro-first-last-frames | 1–16 s |
| seedance-v1.5-pro-i2v | 4–12 s |
| kling-4.0-reference-to-video | 3–30 s |
| seedance-2.5-flash-reference-to-video | 4–30 s |

### Montage vidéo (`video-editing`) — 9 affichés

| Modèle | Durée réelle |
| --- | --- |
| seedance-2-motion-control | 4–15 s |
| seedance-2.5-video-edit | 4–30 s |
| seedance-2.5-motion-control | 4–30 s |
| luma-flash-reframe | 5 / 8 / 10 s |
| seedance-2-video-edit | 4–15 s |
| gemini-omni-video-edit | 4 / 6 / 8 / 10 s |
| wan2.2-animate | libre (fournisseur) |
| seedance-2-spicy-motion-control | 4–15 s |
| runway-aleph-v2v | libre (fournisseur) |

### Extend contextuel (`video-editing`) — 9 outils hors rail

| Modèle | Durée réelle |
| --- | --- |
| flux-3-video-extend | 5–20 s (source < 50 Mo, < 15 s) |
| seedance-2.5-intl-video-extend | 4–30 s |
| seedance-2.5-video-extend | 4–30 s |
| pixverse-v6-extend | 1–15 s |
| wan2.2-spicy-video-extend | 5 / 8 s |
| seedance-2.5-flash-video-extend | 4–30 s |
| ltx-2.3-video-extend | 1–20 s |
| happywan-prime-extend | 2–45 s |
| seedance-v1.5-pro-video-extend | 4–12 s |

## 4. Tarification — méthode et fonctions backend

- Aucun tarif réel calculé dans le navigateur. Formule commerciale inchangée (marge 50 %, 620 FCFA/USD, 100 FCFA/crédit).
- Nouvelle action backend **`catalog_quotes`** dans `supabase/functions/studio-runtime/handler.ts` (même chemin que `quote`) :
  1. validation de la liste (1 à 20 items), rate limit `quote` ;
  2. `commercialIds(jwt)` → identifiants publiés (RPC `studio_shop_published_ids`) ;
  3. par item : `studio_runtime_model`, `assessment(model, ctx.plan).operational` (sinon `MODEL_NOT_OPERATIONAL`), `inputParams` (schéma + validation + fichiers privés), `measuredCost` (appel fournisseur `/api/v1/models/<id>/estimate-cost`, cache borné), puis `studio_runtime_issue_quote` (calcul des crédits en base) ;
  4. `pricingFor(cost, credits, null, settings)` avec `studio_pricing_snapshot` ;
  5. réponse `{ quotes: [{ model_id, available: true, quote_id, credits, expires_at, balance, pricing } | { model_id, available: false, reason }] }`.
- `quote` et `catalog_quotes` refusent les modèles non opérationnels, les paramètres non pris en charge et les devis sans coût fiable.
- `studio_runtime_start` revalide le devis côté serveur avant réservation/débit (inchangé) ; le frontend n'envoie que `quote_id` + `request_key`. Réservation sécurisée, anti-double débit, remboursement, isolation et idempotence conservés.
- Frontend : `requestCatalogQuotes(items)` dans `src/studio/runtime/client.ts` ; type `UniversalCatalogQuoteItem` dans `src/lib/api.ts` ; `MonteurCreation.tsx` charge les devis de la liste du sélecteur (modèles aux paramètres par défaut complets, mode réel uniquement), avec états « Calcul du devis… », montant « X crédits pour N s », ou « Devis indisponible (raison) ». En aperçu, seul un libellé « Exemple · X crédits » est affiché.
- `ExtendPanel.tsx` utilise `quoteRuntimeExtension` (`extension_quote`), `startRuntimeExtension` (`extension_start`) et `readRuntimeJob` ; jamais `fetch` direct, jamais de formule de prix.

### Exemples de devis issus du backend de test (`tests/studio-phase33.test.ts`)

Backend `createHandler` avec fournisseur simulé (aucun appel réel, aucun débit réel) :

- `model-a`, paramètres `{ prompt: 'Un chat', duration: 5 }`, coût fournisseur mesuré **0,20 USD** → réponse `available: true`, `credits: 4`, `quote_id` fourni par le RPC simulé, `balance: 100`, `pricing: { cost_usd: 0.20, credits: 4 }`.
- `model-b` (config désactivée) → `available: false`, `reason: 'MODEL_NOT_OPERATIONAL'`, aucune estimation ni réservation.
- `model-a` avec durée 99 (hors plage 1–30) → `available: false`, aucune estimation.
- `model-a` sans prompt obligatoire → `available: false`, aucune estimation.
- Liste vide ou 21 items → HTTP 400, aucune estimation.

Limite : aucun modèle n'est marqué opérationnel dans la base de production (`studio_runtime_configs.verified_at = 0`) et aucun backend déployé/authentifié n'est accessible ici. En mode réel, `catalog_quotes` et `extension_quote` renvoient donc `MODEL_NOT_OPERATIONAL` tant qu'une activation serveur n'est pas faite. Les devis réels n'ont pas pu être observés en direct ; ils sont vérifiés via le handler de test et les tests de contrat.

## 5. Fichiers modifiés

- `src/studio/catalogue/taxonomy.json` : libellé « Montage vidéo ».
- `public/catalogue/sorahnex-studio-selection.json` : 211 modèles, 2 ajouts `other`, `other_audit`, notes, catégories (`video-editing` 9, `other` 3).
- `src/studio/workspace/library.ts` : filtre Extend du rail, `buildExtendTools`, durées sans plafond, prompt Extend / other.
- `src/studio/workspace/ExtendPanel.tsx` : nouveau panneau Extend.
- `src/studio/workspace/parts.tsx` : affichage du devis sur les cartes modèles.
- `src/studio/MonteurCreation.tsx` : Extend contextuel, devis de liste, source vidéo automatique, retrait de `extendCurrent`.
- `src/studio/runtime/client.ts`, `src/lib/api.ts` : `requestCatalogQuotes`, types.
- `supabase/functions/studio-runtime/handler.ts` : action `catalog_quotes`.
- Bundle reconstruit : `supabase/functions/studio-runtime.edge.js`, `artifacts/studio-runtime/{loader.ts,publish.sql,manifest.json}`.
- Tests : `tests/studio-phase33.test.ts` (nouveau), `tests/studio-workspace.test.ts`, `tests/studio-espace-travail.test.tsx`, `tests/studio-catalogue.test.ts`.
- Captures : `preview-studio-v33/01…04`.

## 6. Tests et résultats

- `npx tsc -b` : OK.
- `npx vitest run tests/studio-*.test.ts tests/studio-*.test.tsx` : **67 fichiers, 672 tests OK**.
- `npm run build` : OK.
- Captures aperçu : desktop 1440 px (résultat vidéo + action, panneau Extend avec 9 modèles compatibles et devis « Exemple », catégorie Autres outils IA avec 3 cartes) et mobile 390 px (workspace).
- Aucune génération payante, aucun débit réel, aucune migration, aucun déploiement production, aucune fusion de PR.
