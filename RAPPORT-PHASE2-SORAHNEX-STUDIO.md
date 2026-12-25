# SORAHNEX Studio — Rapport de correction phase 2

Date : 22 décembre 2026. Branch : `freebuff/66852835040aaa83923ebdbe` (PR #93).
Aucune migration appliquée, aucune Edge Function déployée, aucune fusion, aucun déploiement Netlify, aucun paiement réel et aucune génération fournisseur.

## 1. Achats de packs et recharge : circuit Studio isolé

### Fonctions et fichiers corrigés

- `supabase/migrations/20261222120000_studio_credits_50_single_library.sql`
  - `studio_pricing_config` : marge 50 %, frais 0, change 620, crédit 100, packs 50/150/350, recharge 5 000–350 000 FCFA par pas de 1 000.
  - `studio_recharge_ladder` : un seul palier à 100 FCFA/crédit (suppression des paliers 95 et 90).
  - `ugc_private.studio_enforce_catalog_publication` : démarque les modèles non vérifiés ou au-delà de 20 par catégorie, sans publier.
  - `studio_publish_ready_selection` : sélection manuelle uniquement, exige `verified_at`, `verified_hash`, disponibilité fournisseur et catégorie ouverte.
  - Déclencheur `studio_publication_guard` : interdit toute publication non vérifiée ou une 21e publication dans une catégorie.
- `supabase/migrations/20261222180000_studio_phase2_isolated_purchase_runtime_catalog.sql`
  - `ugc_private.vyora_studio_price` : packs exacts (`price = credits × 100`) et recharge libre à 100 FCFA/crédit ; plus aucun barème dégressif.
  - `ugc_private.studio_purchase_order` : circuit isolé, verrou par utilisateur, idempotence par `(user_id, idempotency_key)`, rejet des fournisseurs ressemblant à SasPay, commande + achat figés.
  - `public.studio_purchase_pack` : appelle uniquement `studio_purchase_order`, jamais `ugc_create_recharge_order` ni le minimum ML de 100 000 FCFA.
  - `public.studio_purchase_recharge` : nouvelle RPC de recharge personnalisée Studio, 100 FCFA = 1 crédit.
  - `public.studio_credit_grid` et `public.studio_recharge_quote` : plus de `degressive_recharge`, calcul serveur direct.
  - `vyora_payment_studio_settle` : confirmation en ligne idempotente ; conserve le prix de base (5 000 / 15 000 / 35 000 ou montant libre) dans l'historique, pas le montant majoré des frais.
- `src/pages/StudioPricing.tsx` : la recharge hors ligne appelle `studio_purchase_recharge`, plus `ugc_create_recharge_order`.
- `src/pages/Dashboard.tsx` : lien « Acheter des crédits » vers `/app/credits`, plus de renvoi « Abonnement ».
- Edge paiement : `supabase/functions/_shared/saspay/store.ts` utilise déjà les RPC `vyora_payment_*` ; aucune modification de source nécessaire côté paiement, les RPC serveur ayant été corrigées.

### Comportement démontré sans paiement réel

- Packs : Essentiel 5 000 FCFA → **50 crédits** ; Créateur 15 000 → **150** ; Studio 35 000 → **350**. `amount_minor = price_xof × 100` et `credits_to_grant` exacts.
- Recharge : 5 000 → 50 ; 7 000 → 70 ; 15 000 → 150 ; 35 000 → 350. Montant hors bornes ou non multiple de 100 refusé.
- Idempotence : rejouer la même clé retourne la même commande (`reused: true`) ; réutiliser la clé avec un autre pack est refusé (`idempotency_key_reused`). La confirmation administrateur et la confirmation en ligne ne créditent qu'une fois (statut `paid` + clé de grand livre `recharge:<id>`).
- Le circuit générique `ugc_create_recharge_order` et le minimum ML de 100 000 FCFA n'ont pas été modifiés.

## 2. Tarification des modèles

- Formule serveur unique : `crédits = plafond((coût USD × 620 × 2) / 100)`, minimum 1, marge cible 50 %, aucun frais fixe.
- `studio_pricing_config` corrigé : `target_margin_percent: 50`, `processing_cost_usd: 0`, `usd_to_xof: 620`, `credit_value_xof: 100`.
- `studio_pricing_settings` aligné sur `0.5000 / 620 / 100 / 0`.
- Exemples vérifiés : 0,40 USD → 5 crédits (4,96) ; 2,50 USD → 31 (31) ; 9,35 USD → 116 (115,94) ; coût 0 → refusé.
- Aucun coût fournisseur n'a été modifié.

## 3. Catalogue : vérification et publication sécurisée

### Constat en lecture seule avant migration

- 928 modèles commerciaux : **710 brouillons**, **218 publiés**, **0 vérifié** (`verified_at` vide sur les 952 configurations runtime ; 0 job runtime).
- Les 218 publiés n'ont aucun test réel réussi ; `video-editing` en contient **25**.
- 973 modèles IA : 903 `available`, 70 `unverified` ; dans le périmètre commercial : 25 avec accès non disponible et 8 `coming_soon`.
- 14 catégories ouvertes (plus `3d` fermée), toutes avec au moins un publié avant correction, donc aucune n'était vide.

### Après application prévue des migrations

- Démotion automatique des 218 non vérifiés : **0 publié, 0 vérifié, 928 en attente/brouillon**.
- Les **25 publiés de `video-editing`** sont rétrogradés (le plafond de 20 est aussi garanti par le déclencheur et la fonction d'entretien).
- Aucune publication automatique sur simple configuration tarifaire ; un modèle non vérifié ne peut plus être publié, même par SQL direct.
- Catégories vides masquées par `studio_shop_categories()` et par l'écran (`StudioShop`).
- Aucune génération payante de test n'a été lancée. Pour rendre des modèles opérationnels, il faudra un test réel réussi avec autorisation explicite.

## 4. Runtime

- `public.studio_runtime_issue_quote` : refuse `billing <> 'metered'`, coût nul/négatif, modèle non vérifié ou non publié ; calcule avec `studio_credits_for_margin`.
- `public.studio_runtime_start` : refuse le mode abonnement (`subscription_not_available`), exige `billing = 'metered'`, un devis vérifié et des crédits > 0 ; contrôle toujours le solde et réserve via `apply_wallet_delta` ; isolation par `user_id = auth.uid()` et idempotence via clé/requête et devis.
- Edge `studio-runtime` : `core.ts` et `handler.ts` ne permettent plus la branche `free` ; mesure du coût et cache refusent tout modèle non `metered`.
- `studio_runtime_finish` / `studio_runtime_expire` existants : capture ou libération par clés de grand livre idempotentes (`studio:capture:<job>`, `studio:release:<job>`), déjà couvertes par les tests.

## 5. Anciens abonnements neutralisés

- Avant : 4 plans `saas_ugc.ugc_plans` actifs, 4 plans `public.reelora_plans` actifs, 4 souscriptions actives sur 5, 0 commande et 0 achat.
- Migration : tous les plans Studio/UGC et `reelora_plans` passent `active = false` ; les souscriptions actives passent `status = 'cancelled'` ; aucune suppression de ligne historique.
- Déclencheur `ugc_subscriptions_offer_guard` : interdit toute nouvelle souscription active sur une offre fermée.
- Le Studio passe en mode crédits uniquement (`studio_billing_mode = credits`) et `studio_runtime_start` refuse l'ancien mode abonnement.
- SORAHNEX Grow (`saas_business`) n'est pas touché.

## 6. Ordre de déploiement restant (non appliqué)

1. Appliquer `supabase/migrations/20261222120000_studio_credits_50_single_library.sql`.
2. Appliquer `supabase/migrations/20261222180000_studio_phase2_isolated_purchase_runtime_catalog.sql`.
3. Exécuter `artifacts/studio-runtime/publish.sql` (publication de l'artefact Edge SQL).
4. Déployer l'Edge Function `studio-runtime` avec l'artefact `studio-runtime-62014c00174f51d502cbd041bb3ac360a82ce653a4c2b41ea2b53ccb5f3aecf5` (90 092 caractères, 19 tranches). La version active en production est encore l'ancienne version 40.
5. Vérifier le runtime et les RPC de paiement ; ne fusionner sur `main` qu'après validation (la politique Netlify `auto-main` déclencherait la production).

Migrations Edge paiement : aucune nouvelle source Edge nécessaire ; les fonctions Edge paiement appellent les RPC SQL corrigées. Vérifier leur version déployée après la migration si elles avaient été déployées avant.

## 7. Tests exécutés

- `npx vitest run tests/studio-*.test.*` : **65 fichiers, 623 tests passés**, dont :
  - `tests/studio-phase2.test.ts` : 12 tests statiques et calculs ;
  - `tests/studio-phase2-database.test.ts` : 4 tests PGlite exécutant réellement les deux migrations sur un schéma minimal (packs 50/150/350, recharge 70 crédits, idempotence, confirmation admin unique, paiement en ligne unique et prix de base, refus gratuit, solde insuffisant, isolation, plafond 20, rétrogradation 25→20, catégories vides, plans/souscriptions).
- `npx vitest run tests/saspay-*.test.*` : **10 fichiers, 421 tests passés** (mocks, aucun paiement réel).
- `npx tsc -b` : OK.
- `npm run typecheck:edge` : OK.
- `node scripts/build-studio-runtime.mjs --check` : OK.
- `npm run check:edge-imports` : OK.
- `npm run build` : OK.
- Non exécuté : application réelle en production, déploiement Edge/Netlify, tests payants fournisseur.
