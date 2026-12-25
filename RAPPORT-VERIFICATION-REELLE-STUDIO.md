# Rapport de vérification réelle — SORAHNEX Studio

Date : 22 décembre 2026  
Projet Supabase : `xbuuhfwobrafcbgtdgjx` (ACTIVE_HEALTHY, PostgreSQL 17)  
Branche : `freebuff/66852835040aaa83923ebdbe`  
PR : https://github.com/ibrahimdiango514/SaaS-UGC/pull/93 (ouverte, non fusionnée)  
Prévisualisation : https://pv-66852835040a-a37l-3e88e74e-d843-4118-b3db-ef198e7f1d8b.freebuff.site/ (privée — voir §5)

> Ce rapport remplace les mentions « non vérifié » du rapport précédent. Les données viennent de la base réelle (requêtes en lecture seule via le connecteur Supabase) et de GitHub. Aucune migration n'a été appliquée, aucune Edge Function déployée, aucun paiement ni génération payante lancé, aucune fusion effectuée.

---

## 1. Accès et connecteurs utilisés

| Source | Outil | Résultat |
|---|---|---|
| Supabase | `SUPABASE_LIST_ALL_PROJECTS`, `SUPABASE_RUN_READ_ONLY_QUERY`, `SUPABASE_LIST_FUNCTIONS`, `SUPABASE_GET_FUNCTION`, `SUPABASE_GET_FUNCTION_BODY` | OK. Le projet `xbuuhfwobrafcbgtdgjx` est accessible. |
| GitHub | API GitHub (`pulls/93`, fichiers, commits, check-runs, job Actions) | OK. |
| Netlify | Aucun connecteur Netlify disponible dans les intégrations (seuls GitHub et Supabase sont connectés). Vérification via les check-runs GitHub et HTTP public. | Limite indiquée au §5. |

**Erreurs rencontrées et contournées**

- Requêtes sur la vue `saas_ugc.studio_commercial_catalog_v` : `Bad request: Failed to run sql query: ERROR: 42501: permission denied for function studio_spec_hash`. Le rôle lecture seule n'a pas `EXECUTE` sur cette fonction. J'ai audité les tables de base (`studio_commercial_models`, `studio_runtime_configs`, `studio_ai_models`, `studio_model_integrations`) à la place.
- `SELECT ... updated_at FROM public._edge_function_artifact` : `ERROR: 42703: column "updated_at" does not exist`. La colonne réelle est `created_at`.
- `ugc_credit_ledger.usage` et `ugc_wallets.balance` : `ERROR: 42703` (noms de colonnes différents). Requêtes abandonnées, sans impact sur le rapport.
- GitHub : le premier passage de `validate` a échoué sur `tests/ai-routing-proof.test.tsx` (notre changement de libellé « Crédits Studio UGC » → « Crédits Studio »). Test corrigé, poussé (commit `cdabdd9`), puis CI verte.

## 2. Audit Supabase — schéma et migrations

- Les tables Studio sont dans le schéma **`saas_ugc`**, pas dans `public` ni `ugc_private`. `ugc_private` ne contient que des fonctions. Le commentaire d'en-tête de la migration parle de `saas_ugc.*` : c'est correct.
- **289 migrations appliquées**, dernière version : `20261218145728` (`studio_integration_resolution_stability`).
- **`20261222120000_studio_credits_50_single_library.sql` n'est pas appliquée** (absente de `supabase_migrations.schema_migrations`).
- Les autres migrations Studio (tarification, crédits, catalogue commercial, Extend, stabilité) sont bien appliquées.

### Comptages réels (base de production, lecture seule)

| Élément | Valeur réelle |
|---|---:|
| Modèles `saas_ugc.studio_ai_models` | 973 |
| Modèles commerciaux `saas_ugc.studio_commercial_models` | **928** (dont 45 modèles IA sans ligne commerciale) |
| Modèles **publiés** | **218** |
| Modèles en brouillon | 710 |
| Catégories avec au moins un modèle publié | 14 |
| Intégrations préparées (`integration_prepared`) | 917 |
| Intégrations bloquées (`blocked`) | 56 |
| Configurations runtime (`studio_runtime_configs`) | 952 (845 activées, 107 désactivées ; 0 `free`) |
| Configurations tarifées (crédits + coût > 0) | 952 / 952 ; crédits de 1 à 116 ; coût max 51 USD |
| Modèles publiés avec config activée, `account_access=available`, `coming_soon=false`, `provider_enabled=true` | 218 / 218 |
| Modèles publiés avec `billing='free'` ou sans crédits | 0 |
| Modèles publiés avec `verified_at` renseigné (test de génération réel) | **0 / 218** |
| Modèles publiés avec `real_test_pending = true` | **218 / 218** |
| Jobs runtime (`studio_runtime_jobs`) | **0** |
| Assets générés (`ugc_generated_assets`) | 0 |
| Fichiers bibliothèque (`public.vyora_files`) | 1 |
| Achats de packs (`ugc_credit_purchases`) | 0 |
| Commandes de recharge (`ugc_recharge_orders`) | 0 |

**Conséquence importante :** les 218 modèles « publiés » sont configurés, tarifés et marqués disponibles, mais **aucun n'a de test de génération réel réussi** (`verified_at` vide, `real_test_pending=true` pour les 928 intégrations préparées) et **aucun job runtime n'a jamais été exécuté**. Ils ne sont donc pas prouvés « opérationnels » au sens de la mission.

### Modèles publiés par catégorie (base réelle)

| Catégorie | Clé | Publiés | Crédits min–max | Extend prêt |
|---|---|---:|---:|---:|
| Text-to-Image | `image-generation` | 20 | 1–2 | 0 |
| Image Editing | `image-editing` | 20 | 1–1 | 0 |
| Text-to-Video | `video-generation` | 18 | 1–11 | 0 |
| Image-to-Video | `video-from-image` | 20 | 1–12 | 0 |
| Video Editing & Extend | `video-editing` | **25** | 1–32 | **15** |
| Audio & Voice | `audio` | 20 | 1–9 | 0 |
| Lipsync & Avatars | `lipsync-avatar` | 17 | 1–10 | 0 |
| Image-to-3D | `image-to-3d` | 7 | 3–22 | 0 |
| Text-to-3D | `text-to-3d` | 3 | 3–7 | 0 |
| LoRA Training | `training` | 12 | 1–56 | 0 |
| Text Generation | `text-assistant` | 20 | 1–10 | 0 |
| LLM & Assistants | `llm` | 20 | 1–1 | 0 |
| LoRA Styles & Faces | `lora` | 15 | 1–2 | 0 |
| Other Tools | `other` | 1 | 1–1 | 0 |

Exemples réels de modèles publiés (nom, coût fournisseur minimum, crédits affichés) :

- `pixverse-v6-extend` (video-editing, Extend) — 0,033 USD → 1 crédit ; coût max mesuré 2,25 USD.
- `happywan-extend` (video-editing, Extend) — 0,10 USD → 2 crédits ; coût max 9 USD.
- `bytedance-seedream-v4` (image-generation) — 0,04 USD → 1 crédit.
- `meshy-6-text-to-3d` (text-to-3d) — 0,50 USD → 7 crédits.
- `tripo3d-h31-image-to-3d` (image-to-3d) — 0,30 USD → 4 crédits.
- `elevenlabs-tts-turbo-2-5` (audio) — 0,00095 USD → 1 crédit.

Les crédits stockés correspondent, pour les 218 modèles publiés, à `plafond(coût minimum × 620 × 2 / 100)` (vérifié : 218/218). Le coût maximum mesuré sert de plafond de devis. La grille statique du dépôt (878 modèles, 871 tarifés, jusqu'à 116 crédits) **ne correspond pas** aux chiffres de production : elle ne doit plus être présentée comme un état de production.

### Disponibilité fournisseur

- Statuts en base : 895 modèles `available`, 8 `coming_soon`, 70 `unverified`.
- Les 218 publiés sont tous `available`, `provider_enabled`, non `coming_soon`.
- Dernier contrôle d'accès enregistré : **11 décembre 2026 22:47 UTC** pour les 218 publiés.
- Je n'ai pas appelé l'API MuAPI pour re-tester la disponibilité en direct (règle : aucune génération payante). La disponibilité « effective chez le fournisseur » n'est donc pas revérifiée en direct ; seule la dernière vérification en base est connue.

## 3. Catégories, tarification et packs — état réel

### Catégories

- `saas_ugc.studio_commercial_categories` contient **15 catégories ouvertes** : les 14 officielles + l'ancienne catégorie `3d` (0 modèle publié).
- La migration ferme `3d` et met à jour les 14 libellés officiels. Aucun modèle commercial n'est rattaché à `3d`, donc la fermeture est sans perte.
- Les 14 catégories ont au moins un modèle publié.

### Paramètres de tarification

- `saas_ugc.studio_pricing_settings` : `margin_target=0.5000`, `usd_to_xof=620`, `credit_value_xof=100`, `processing_cost_usd=0` (déjà aligné, historique à 2 lignes).
- `studio_pricing_config` (JSON dans `ugc_app_settings`) est **resté à l'ancien état** : `target_margin_percent=60`, `processing_cost_usd=0.01`. La migration le passe à 50 % / 0. C'est un vrai écart actuel entre le calcul serveur (`studio_credits_for_margin`, qui lit `studio_pricing_settings` à 50 %) et la grille renvoyée par `studio_credit_grid()` (qui lit le JSON à 60 %).
- Les packs dans `studio_pricing_config` sont déjà : Essentiel 50 / 5 000 FCFA, Créateur 150 / 15 000 FCFA (recommandé), Studio 350 / 35 000 FCFA. `studio_purchase_pack` lit cette configuration.
- Formule actuelle en base (`ugc_private.studio_credits_for_margin`) : marge 50 %, frais 0, plancher 1. Elle accepte encore `p_cost = 0` et renvoie 0. La migration change ce comportement pour refuser tout coût ≤ 0.
- `studio_runtime_issue_quote` utilise bien `studio_credits_for_margin(p_cost)` et stocke `pricing_version = 'marge50-majoration100-v3'`. En revanche, sa branche `billing='free'` (crédits 0) existe toujours en base ; la migration désactive les configs `free` (il n'y en a aucune aujourd'hui), mais ne modifie pas cette fonction.

### Blocages réels sur l'achat des packs et la recharge

C'est le point le plus grave découvert dans la base :

1. **`studio_purchase_pack` appelle `ugc_create_recharge_order(price_xof, 'ML', ...)`** en passant 5 000, 15 000 ou 35 000 comme `p_amount_minor`.
   - Or `saas_ugc.ugc_country_pricing` pour `ML` impose `min_amount_minor = 100000` et `max_amount_minor = 50000000`. Les trois packs sont donc **sous le minimum** et l'achat échoue avec `Recharge amount outside configured limits`.
   - Même sans ce blocage, `ugc_create_recharge_order` calcule `credits_to_grant = floor(p_amount_minor × 0,2 / 1000)`, soit **1, 3 et 7 crédits** pour 5 000, 15 000 et 35 000 — pas 50, 150 et 350.
   - `vyora_payment_studio_settle` et `ugc_confirm_recharge` créditent `v_order.credits_to_grant`, pas les crédits du pack. Le pack serait donc mal crédité.
   - Aucune commande ni aucun achat n'existe en base (`0` ligne), ce qui confirme que le parcours n'a jamais abouti.
2. **Recharge personnalisée** : l'écran `StudioPricing.tsx` calcule 100 FCFA/crédit et appelle `ugc_create_recharge_order` avec le montant FCFA. Le backend applique le barème `ugc_country_pricing` (0,2 crédit pour 1 000 unités, minimum ML 100 000) : par exemple 100 000 FCFA donneraient 20 crédits au lieu de 1 000.
3. **Barème dégressif encore présent** : `studio_recharge_ladder` contient 100 FCFA/crédit jusqu'à 499, 95 de 500 à 4 999, 90 au-delà. `studio_recharge_quote()` l'utilise ; `studio_credit_grid()` renvoie aussi `degressive_recharge`. La migration ne le modifie pas. Cela contredit « 100 FCFA le crédit, sans remise » pour la recharge libre.
4. **Abonnements et plans legacy encore en base** : `ugc_plans` contient 4 plans actifs dont un plan `free` (9 crédits/mois) ; `reelora_plans` contient aussi free/studio/pro/enterprise ; `ugc_subscriptions` contient 4 abonnements actifs `free`. Le Studio n'expose plus ces plans dans son interface (route `/app/abonnement` redirigée), mais les données restent actives en base. `ugc_service_catalog` contient 7 services legacy avec `target_gross_margin_pct: 60` (utilisés par l'ancien moteur `reelora-video`, pas par le runtime Studio).

## 4. Comparaison de la migration `20261222120000` avec la base réelle

### Compatible avec le schéma

- Tables et colonnes utilisées existent : `saas_ugc.studio_pricing_settings`, `studio_pricing_history` (séquence `id` OK, colonnes conformes), `ugc_app_settings`, `studio_commercial_categories`, `studio_runtime_configs`, `studio_commercial_models`.
- La migration est dans `saas_ugc` uniquement, cohérente avec l'emplacement réel.
- Le nom de version `20261222120000` n'entre pas en conflit avec les migrations appliquées.
- `studio_credits_for_margin(numeric)` a déjà un ACL limité à `postgres` ; le `revoke` de la migration ne casse pas les appelants (fonctions `SECURITY DEFINER`).
- L'insertion dans `studio_pricing_history` utilise `changed_by = null`, autorisé.
- Aucun modèle `billing='free'` en base : les `UPDATE` de désactivation ne touchent aucune ligne.

### Risques et conflits à traiter avant application

1. **Ne corrige pas l'achat des packs ni la recharge** (§3) : `studio_purchase_pack`, `ugc_create_recharge_order`, `ugc_country_pricing`, `studio_recharge_quote`, `studio_recharge_ladder` restent inchangés. Appliquer la migration seule laisserait les packs affichés corrects mais **impossibles à acheter correctement**.
2. **Barème dégressif** (`95` et `90` FCFA/crédit) non supprimé → contradiction avec « sans remise ». Décision requise : supprimer la dégressivité ou l'autoriser explicitement.
3. **Publication automatique en fin de migration** : `select ugc_private.studio_publish_ready_selection(20)` publie immédiatement des modèles. Le calcul s'appuie sur la vue `studio_commercial_catalog_v` : `configured`, `pricing_available`, `enabled`, `api_available`, `technical_available`. Il ne vérifie **ni `verified_at`, ni un test de génération réel** ; or les 218 modèles publiés actuels ont tous `real_test_pending = true` et `verified_at` vide. La migration risque donc de publier des modèles non testés.
4. **Plafond de 20 non garanti** : la fonction ne rétrograde jamais les modèles déjà publiés. La catégorie `video-editing` a déjà **25 modèles publiés**. Elle peut aussi publier des brouillons en plus des publiés existants. Une simulation avec les colonnes de base (sans le filtre `spec_hash`) estime **+2 modèles** (220 au total), mais le chiffre réel dépend de la vue et doit être vérifié par un `SELECT` de prévisualisation avant application.
5. **Générations gratuites** : `studio_runtime_issue_quote` en base accepte encore `billing='free'` avec `p_cost=0`. La nouvelle Edge Function refuse, et la migration supprime la config `free` (aucune aujourd'hui), mais aucune contrainte DB n'empêche de recréer une config `free`. Défense en profondeur à ajouter si souhaité.
6. **`studio_credits_for_margin` refuse désormais `p_cost = 0`** : les appelants SQL existants contournent déjà par `case when billing='free' then 0` ; aucun modèle à coût nul en base. Risque faible mais à tester avec la vue après migration.
7. **Prix stockés** : aucune mise à jour des colonnes `credits` n'est faite ; les 218 publiés correspondent déjà à la formule 50 % sur le coût minimum. Les 952 configs sont tarifées, donc pas de modèle à repricer dans cette migration.
8. **Catégorie `3d`** : fermeture sans perte (0 modèle commercial). Aucun conflit.
9. **Historique** : la migration journalise un seul passage de paramètres ; si `studio_pricing_settings` est déjà à 50 %/0, elle n'ajoute pas d'historique, ce qui est normal.

## 5. Edge Functions — état réel et préparation

- Fonction `studio-runtime` : **ACTIVE, version 40, `verify_jwt = false`**, mise à jour le 18 décembre 2026 (entrée `studio-runtime-20261218c.js`, hash de paquet `a398feb8…`).
- Le code déployé est donc **antérieur à cette PR** et son bundle n'est pas identique au bundle du dépôt (`supabase/functions/studio-runtime.edge.js` : hash `8318ba22…` sur `main`, `a4974c79…` sur la PR). Un GET sur `/functions/v1/studio-runtime` répond `{"error":{"code":"METHOD_NOT_ALLOWED"}}` : la fonction est joignable, sans exécuter de génération.
- Dans `public._edge_function_artifact_slices` : 128 tranches pour 18 artifacts ; **0 tranche** pour l'artifact `studio-runtime-a4974c79…` de la PR, et aucune pour `studio-runtime-8318ba22…` de `main`. Les anciens hashes `studio-runtime-*` présents sont différents.
- `public._edge_function_artifact` ne contient aucune ligne `studio-runtime`.
- **Préparation du déploiement** :
  - `node scripts/build-studio-runtime.mjs --check` : OK (artifact `a4974c79…`, 90 106 caractères, 19 tranches).
  - Deux voies possibles, non exécutées :
    1. déploiement direct du bundle via le connecteur `SUPABASE_DEPLOY_FUNCTION` (slug `studio-runtime`, `file_content` = contenu de `supabase/functions/studio-runtime.edge.js`) — c'est le mode qui correspond à la version 40 actuelle (fichier unique, pas de chargeur) ;
    2. voie « chargeur » : appliquer d'abord `artifacts/studio-runtime/publish.sql` (insertion des 19 tranches), puis déployer `artifacts/studio-runtime/loader.ts`. Sans l'insertion des tranches, le chargeur échouerait (`artifact_digest_mismatch`).
  - Je n'ai déployé ni l'un ni l'autre.
- Incohérence à trancher : le dépôt entretient un chargeur et des tranches SQL, mais la production tourne avec un bundle direct version 40 depuis le 18 décembre. Il faut confirmer la voie de déploiement retenue avant d'agir.
- La migration `studio_credits_50` et le déploiement de la nouvelle Edge Function doivent être coordonnés : le code de la PR attend le refus des coûts nuls, et la base doit refléter les mêmes règles.

## 6. GitHub — PR #93

- État : **ouverte**, non fusionnée, `mergeable = true`, `mergeable_state = clean`.
- 3 commits : `136a946` (code + migration + preuves), `cc038b0` (rapport final précédent), `cdabdd9` (correction du test de routage).
- 28 fichiers modifiés, +1 697 / −349.
- CI GitHub Actions `validate` : **succès** après la correction du test (`npm run typecheck`, `typecheck:edge`, `build-universal-validation --check`, `build-studio-runtime --check`, `check:edge-imports`, `npm test`, `npm run build`, `build-privacy-release` — toutes les étapes vertes).
- Le premier passage avait échoué sur `tests/ai-routing-proof.test.tsx` : le test cherchait l'ancien libellé « Crédits Studio UGC », supprimé par la refonte. Le test a été adapté aux nouveaux marqueurs « Crédits Studio » / « Acheter des crédits ».
- Check-runs Netlify sur le commit : « Deploy canceled » (neutre) pour les projets `sorahnex` et `saas-ugc`. Aucun déploiement Netlify réussi ou déclenché.

## 7. Netlify — état de la prévisualisation et du site

- **Aucun connecteur Netlify n'est disponible** dans les intégrations (la recherche d'outils Netlify ne renvoie que des outils GitHub). Impossible de lister les sites/déploiements Netlify ou lire leurs paramètres via un connecteur. Vérifications faites par les check-runs GitHub et HTTP public.
- Site de production autorisé dans `netlify.site.conf` : `saas-ugc-sorahnex` (ID `388937f9-75b8-4ace-ad9b-d43b14f251c9`).
- `https://saas-ugc-sorahnex.netlify.app/` répond **HTTP 200** (titre « SORAHNEX — Create. Evolve. Grow. »). Aucun déploiement n'a été déclenché par cette vérification.
- **Attention** : `netlify.site.conf` contient `POLITIQUE_DEPLOIEMENT=auto-main`. Si les variables d'opt-in Netlify (`VYORA_BUILD_ENABLED=true`, etc.) sont actives, **une fusion sur `main` déclencherait automatiquement un déploiement de production**. Ne pas fusionner sans validation explicite.
- Les check-runs Netlify de la PR portent sur les anciens projets `sorahnex` et `saas-ugc` et sont annulés (« Deploy canceled ») par la garde de déploiement ; ils ne prouvent pas l'état d'un Deploy Preview du site autorisé.
- Prévisualisation Freebuff : serveur local `vite preview` sur le port 3000 **HTTP 200**. Le lien public `https://pv-66852835040a-a37l-3e88e74e-d843-4118-b3db-ef198e7f1d8b.freebuff.site/` renvoie 403 à `curl` avec le message : « This preview is private. Open it from the Browser panel in Freebuff, signed in as the project owner. » Il faut donc l'ouvrir depuis le panneau Browser du propriétaire ; une requête externe anonyme est refusée même quand le serveur est sain.

## 8. Packs et crédits — synthèse de cohérence

| Point vérifié | État réel |
|---|---|
| Définition des 3 packs (config DB, fonction d'achat, code frontend) | Cohérente : 50/5 000, 150/15 000 (recommandé), 350/35 000 ; 100 FCFA/crédit |
| Grille renvoyée par `studio_credit_grid` | Packs corrects, mais `target_margin_percent` = 60 et `processing_cost_usd` = 0,01 (JSON non migré) |
| Calcul serveur des crédits de génération | Marge 50 %, frais 0, plancher 1 (déjà en base) ; refus du coût nul seulement après migration |
| Crédits des 218 modèles publiés | Conformes à la formule 50 % sur le coût minimum (218/218) ; fourchette 1–56 |
| Achat des packs | **Cassé** : `studio_purchase_pack` → `ugc_create_recharge_order` (minimum ML 100 000, crédits calculés 1/3/7) |
| Recharge libre | **Incohérente** : frontend 100 FCFA/crédit, backend `ugc_country_pricing` (0,2/1000) et barème dégressif 95/90 |
| Abonnements / plan gratuit | Retirés de l'interface Studio, mais encore actifs dans les tables legacy `ugc_plans`, `reelora_plans`, `ugc_subscriptions` |
| Extend | 32 capacités (32 `continuation`), dont 15 modèles publiés activés dans `video-editing` ; aucun test réel de génération |

## 9. Blocages et actions proposées (validation requise avant toute production)

1. **Corriger le parcours d'achat des packs et de la recharge** avant d'appliquer la migration ou de fusionner : soit une fonction de commande Studio dédiée qui utilise `price_xof`/`credits` des packs sans passer par `ugc_country_pricing`, soit aligner `ugc_country_pricing` et `ugc_create_recharge_order`. Décider aussi du sort de `studio_recharge_ladder` (dégressif) et de `studio_recharge_quote`.
2. **Décider du niveau de preuve pour publier** : les 218 modèles publiés n'ont aucun test réel (`verified_at` vide, 0 job). La migration peut en publier 2 de plus (estimation) sans test. Faut-il exiger un test réel réussi et/ou limiter strictement à 20 (rétrograder les 25 de `video-editing`) ?
3. **Prévisualiser l'effet de `studio_publish_ready_selection(20)`** avec un `SELECT` (sans l'exécuter) une fois la migration relue, puis l'appliquer avec votre accord.
4. **Déployer la nouvelle Edge Function** après accord, en choisissant la voie bundle direct ou chargeur + `publish.sql`, puis vérifier que la version active correspond au hash attendu.
5. **Nettoyer les données legacy** si le Studio ne doit plus avoir aucun plan gratuit/abonnement actif (`ugc_plans`, `reelora_plans`, `ugc_subscriptions`) ; ces données sont hors interface mais encore actives en base.
6. **Valider la prévisualisation depuis le panneau Browser** du propriétaire (le lien est privé) avant toute fusion.
7. **Ne pas fusionner la PR ni déployer** tant que les points 1 à 4 ne sont pas validés : `auto-main` déclencherait un déploiement de production à la fusion, et la production tourne encore avec une Edge Function du 18 décembre.

Aucune génération payante, aucun paiement réel, aucune migration, aucun déploiement et aucune fusion n'ont été effectués pendant cette vérification.
