# Rapport final — SORAHNEX Studio

Date : 22 décembre 2026  
Branche : `freebuff/66852835040aaa83923ebdbe`  
Pull Request : https://github.com/ibrahimdiango514/SaaS-UGC/pull/93  
Prévisualisation : https://pv-66852835040a-a37l-3e88e74e-d843-4118-b3db-ef198e7f1d8b.freebuff.site/

> **Portée de ce rapport.** Le sandbox ne contient aucun identifiant Supabase ni clé de déploiement. L'audit en base réelle, l'application de la migration, le déploiement de l'Edge Function et un test de génération réelle n'ont donc pas pu être exécutés. Les chiffres de catalogue ci-dessous viennent du catalogue statique du dépôt (`public/catalogue/sorahnex-studio.json`, 878 modèles) et de la grille de preuve recalculée (`preuves/grille-credits-modeles-marge50.csv`). Ils ne remplacent pas une revérification en base.

---

## 1. Diagnostic des catégories en double

- Deux systèmes coexistaient : l'ancienne taxonomie à 18 entrées (`src/studio/catalogue/taxonomy.json` / `MonteurCreation.tsx`) et la taxonomie commerciale du serveur (`studio_shop_categories`, clés `image-generation`, `image-editing`, etc.).
- Le monteur et la boutique n'utilisaient pas les mêmes clés ni les mêmes libellés. Un même modèle pouvait apparaître dans deux sections, ou dans aucune.
- Le monteur affichait aussi des catégories vides (d'où les « 0 modèle » visibles) et un lien « Bibliothèque » vers `/app/studio/catalogue`, route qui redirige vers la boutique.
- Une navigation concurrente restait visible : entrée « Abonnement Studio » / solde avec plan mensuel dans `Layout.tsx`, route `/app/abonnement` et page `Subscription.tsx` encore présente.
- Les packs 50/150/350 étaient déjà dans le frontend, mais le calcul de crédits restait à 60 % + 0,01 USD dans `src/lib/studioCredits.ts` et `supabase/functions/_shared/studio-credits.ts`, alors que `studio-runtime/pricing.ts` était déjà à 50 %. Les deux formules pouvaient diverger.

## 2. Architecture finale de navigation

- **Une seule bibliothèque de catégories** : `src/studio/catalogue/categories.ts` expose les 14 catégories canoniques. Leurs IDs sont les clés commerciales utilisées par la base et le runtime.
- Le classement d'un modèle est dérivé de sa catégorie fournisseur réelle (`canonicalCategoryOf`), avec priorité aux catégories déjà canoniques.
- `/app/studio` (monteur) et `/app/studio/boutique` (boutique) lisent la même bibliothèque. Le monteur pointe vers la boutique et n'a plus de lien vers l'ancien chemin.
- Toute catégorie sans modèle est masquée dans le monteur ; la première catégorie non vide s'ouvre automatiquement.
- `/app/abonnement` redirige vers `/app/credits`. La page `Subscription.tsx` est supprimée. Le bloc solde de `Layout.tsx` ne montre plus de plan ni de quota mensuel, seulement le solde et les boutons d'achat de crédits.
- Les onglets contextuels de `StudioShell` (Projets, etc.) ne sont pas une seconde bibliothèque de catégories.

## 3. Catégories actives

Les 14 catégories officielles sont définies dans `taxonomy.json` et `categories.ts` :

1. Text-to-Image (`image-generation`)
2. Image Editing (`image-editing`)
3. Text-to-Video (`video-generation`)
4. Image-to-Video (`video-from-image`)
5. Video Editing & Extend (`video-editing`)
6. Audio & Voice (`audio`)
7. Lipsync & Avatars (`lipsync-avatar`)
8. Image-to-3D (`image-to-3d`)
9. Text-to-3D (`text-to-3d`)
10. LoRA Training (`training`)
11. Text Generation (`text-assistant`)
12. LLM & Assistants (`llm`)
13. LoRA Styles & Faces (`lora`)
14. Other Tools (`other`)

En production, seules les catégories ayant au moins un modèle publié et opérationnel seront visibles. La migration `20261222120000_studio_credits_50_single_library.sql` publie jusqu'à 20 modèles prêts par catégorie via `ugc_private.studio_publish_ready_selection(20)`.

## 4. Modèles opérationnels par catégorie

Chiffres du catalogue statique du dépôt (878 modèles, 871 avec tarif publié). La colonne « publiés en prod » ne peut pas être vérifiée sans accès à la base.

| Catégorie | Clé | Modèles au catalogue | Tarif publié | Exemple (coût USD → crédits) |
|---|---|---:|---:|---|
| Text-to-Image | `image-generation` | 85 | 85 | Flux 2 Flex — 0,09 $ → 2 crédits |
| Image Editing | `image-editing` | 91 | 89 | Seedream 5.5 Layer — 0,60 $ → 8 crédits |
| Text-to-Video | `video-generation` | 124 | 124 | Seedance 2.5 Intl Text To Video 4k — 9,35 $ → 116 crédits |
| Image-to-Video | `video-from-image` | 209 | 209 | Seedance 2.5 Intl First Last Frame 4k — 9,35 $ → 116 crédits |
| Video Editing & Extend | `video-editing` | 93 | 92 | Seedance 2.5 Intl Video Edit 4k — 9,35 $ → 116 crédits |
| Audio & Voice | `audio` | 31 | 30 | Minimax Speech 2.6 Hd — 0,65 $ → 9 crédits |
| Lipsync & Avatars | `lipsync-avatar` | 17 | 17 | Ltx 2.5 Fast Audio To Video — 1,30 $ → 17 crédits |
| Image-to-3D | `image-to-3d` | 7 | 7 | Meshy V7 Image To 3d — 1,72 $ → 22 crédits |
| Text-to-3D | `text-to-3d` | 3 | 3 | Meshy 6 Text To 3d — 0,50 $ → 7 crédits |
| LoRA Training | `training` | 13 | 13 | Flux 2 Klein 4b Style Lora Trainer — 4,50 $ → 56 crédits |
| Text Generation | `text-assistant` | 34 | 34 | Openai Sora 2 Pro Characters — 0,10 $ → 2 crédits |
| LLM & Assistants | `llm` | 96 | 94 | Claude Sonnet 4 6 — 1,00 $ → 13 crédits |
| LoRA Styles & Faces | `lora` | 17 | 17 | Minimax H3 Image To Video Lora — 0,15 $ → 2 crédits |
| Other Tools | `other` | 58 | 57 | Creators Profile — 1,50 $ → 19 crédits |

Chaque fiche modèle dans la boutique et le monteur affiche : nom, aperçu visuel, catégorie, description, paramètres disponibles (champs obligatoires et optionnels), tarif en crédits et disponibilité. Le fournisseur et les détails techniques ne sont pas exposés dans l'écran client.

## 5. Modèles bloqués et raisons

- **8 modèles « Bientôt »** dans le catalogue statique : `flux-3-image-to-image`, `wan3.0-image-edit`, `flux-3-omni`, `seedance-2.1-image-to-video`, `flux-3-dev`, `flux-3-text-to-image`, `wan3.0-text-to-image`, `seedance-2.1-text-to-video`.
- **7 modèles sans tarif publié** (affichés « Tarif non disponible », non générables) : `add-image-watermark`, `gemini-omni-character`, `gemini-omni-audio`, `suno-voice-clone`, `gpt-6-luna`, `gpt-6-sol`, `add-video-watermark`.
- **Modèles `billing='free'` ou coût ≤ 0** : refusés à la publication (`PRICING_REQUIRED`) et au devis (`MODEL_NOT_OPERATIONAL`) depuis cette branche.
- **Historique** : les chiffres antérieurs (928 inventoriés, 872 préparés, 56 bloqués, 869 tarifés, 848 disponibles, 218 publiés) n'ont pas pu être revérifiés en base. Les causes de blocage réelles en production restent à confirmer après application de la migration.

## 6. Coûts fournisseurs

- Le coût de référence par modèle est dans `preuves/grille-credits-modeles-marge50.csv` (878 lignes : coût USD, tarif publié oui/non, crédits recalculés).
- Le coût réellement facturé est obtenu au moment du devis par l'API d'estimation du fournisseur (`estimate-cost`) avec les paramètres exacts (résolution, durée, nombre de résultats, options).
- Exemples de coûts fournisseurs et crédits correspondants : 0,09 $ → 2 ; 0,25 $ → 4 ; 0,50 $ → 7 ; 1,00 $ → 13 ; 2,50 $ → 31 ; 9,35 $ → 116.
- Aucun appel fournisseur réel n'a été fait pendant cette phase.

## 7. Crédits par modèle et paramètres

- **Formule unique** : `crédits = plafond((coût USD × 620 × 2) / 100)`, soit 1 crédit = 100 FCFA et 1 USD = 620 FCFA, marge 50 %, sans frais de traitement fixe, plancher 1 crédit.
- **Écart signalé** : la mission donne 0,25 USD → 7 et 0,50 USD → 13, ce qui ne correspond ni à la formule ni à 1 USD → 13. Avec la formule retenue : 0,25 → 4, 0,50 → 7, 1,00 → 13. La formule a été appliquée.
- Source unique côté client : `src/lib/studioCredits.ts` (1 crédit ≈ 0,0806451613 USD de coût fournisseur). Côté serveur : `supabase/functions/_shared/studio-credits.ts` et `studio-runtime/pricing.ts`.
- Le devis dynamique est calculé par le runtime (`quote`) à partir du modèle et de tous les paramètres (résolution, qualité, durée, nombre de résultats, options). Le client ne choisit jamais le montant débité. Une empreinte des paramètres empêche de réutiliser un devis avec d'autres paramètres.
- Vidéos : les durées supportées par modèle sont décrites dans `preuves/dynamiques-regime-modeles.csv` (durée min/max, pas, durées proposées, champ de résolution, prix de base). Le devis est recalculé pour chaque durée demandée.
- Grille 50 % : 871 modèles tarifés, crédits de 1 à 116, moyenne 9,54.

## 8. Tarifs définitifs des packs

Politique : aucun abonnement mensuel, aucun plan gratuit, aucune génération gratuite, vente de crédits uniquement.

| Pack | Crédits | Prix FCFA | Valeur commerciale | Marge brute estimée* | Statut |
|---|---:|---:|---|---:|---|
| Essentiel | 50 | 5 000 | 100 FCFA / crédit | 2 500 FCFA (50 %) | Configuré (code, README, migration) |
| Créateur (recommandé) | 150 | 15 000 | 100 FCFA / crédit | 7 500 FCFA (50 %) | Configuré (code, README, migration) |
| Studio | 350 | 35 000 | 100 FCFA / crédit | 17 500 FCFA (50 %) | Configuré (code, README, migration) |

\* Marge si tous les crédits sont consommés ; au tarif de gros de 1 USD = 620 FCFA et 1 crédit ≈ 0,080645 USD. Sans remise sur les packs. Les quantités et prix sont ceux déjà présents dans la configuration du dépôt ; ils ne sont pas inventés. La base de production doit encore être alignée par la migration (non appliquée). Aucun ancien pack (27/95/265 crédits ou offres d'abonnement Studio) ne reste dans le code produit.

## 9. Corrections frontend

- `src/studio/catalogue/categories.ts` : nouveau mapping canonique à 14 catégories.
- `src/studio/catalogue/taxonomy.json` : taxonomie réécrite.
- `src/studio/MonteurCreation.tsx` : catégories canoniques, masquage des catégories vides, ouverture de la première non vide, aperçu avec catégorie et description, lien unique vers la boutique.
- `src/studio/shop/StudioShop.tsx` : libellés normalisés, badge « Gratuit » supprimé, « Tarif non disponible » / « Bientôt » conservés.
- `src/lib/studioCredits.ts` : passage à 50 %, frais 0.
- `src/App.tsx` : `/app/abonnement` redirige vers `/app/credits`.
- `src/components/Layout.tsx` : bloc solde simplifié, plus d'abonnement mensuel.
- `src/pages/StudioPricing.tsx` : lien vers l'historique des générations.
- `src/pages/Subscription.tsx` : supprimé.
- `README.md` : règle de calcul et tableau des packs mis à jour.

## 10. Corrections backend

- `supabase/functions/_shared/studio-credits.ts` : formule ×2 à 50 %, plancher 1, frais 0.
- `supabase/functions/studio-runtime/core.ts` : `billing='free'` n'est plus publiable ; les modèles gratuits sont marqués non tarifés ; `credits: null` dans le catalogue client.
- `supabase/functions/studio-runtime/handler.ts` : refus de `billing='free'` ou d'un coût ≤ 0 au devis ; calcul via `creditsForCost`.
- `supabase/functions/studio-runtime.edge.js` et `artifacts/studio-runtime/*` : régénérés.
- `supabase/migrations/20261222120000_studio_credits_50_single_library.sql` : marge 0,5, frais 0, packs 50/150/350, fonction de calcul refusant un coût ≤ 0, 14 catégories, désactivation des modèles gratuits, publication des modèles prêts (≤ 20 par catégorie).
- Extend : déjà présent dans le runtime (`quoteRuntimeExtension`, `startRuntimeExtension`, actions `extension_*`) et dans `src/studio/runtime/Library.tsx` ; compatible avec les devis dynamiques et les modèles déclarant l'extension. Comportement non vérifié en production.
- Créations, stockage et historique : le runtime existant enregistre les jobs, paramètres, coût, statut et fichiers dans `ugc-assets` avec des URL signées et une isolation par espace de travail (RLS). Non revérifié en base.

## 11. Résultats des tests

Commandes exécutées dans le sandbox et résultats observés :

- `npx tsc -b` : OK.
- `npm run typecheck:edge` : OK.
- `npm run build` : OK (12,5 s).
- `npm run check:edge-imports` : OK.
- `node scripts/build-studio-runtime.mjs --check` : OK.
- `node scripts/build-universal-validation.mjs --check` : OK.
- Tests ciblés Studio (13 fichiers, 152 tests) : verts. Couvre crédits, catalogue, publication, boutique, runtime, politique, UX, parcours par famille.
- Autres suites impactées (28 fichiers, 609 tests) : vertes (paiement, landing, accueil, crédits, UI, séparation des espaces, devis).
- 3 fichiers de tests corrigés après refus du gratuit et bibliothèque unique : 30 tests verts.
- Suite complète `npx vitest run` : non terminée dans la limite de 5 minutes du sandbox ; aucun résultat global complet, donc aucune conclusion sur les fichiers restants.
- Aucune génération payante réelle, aucun paiement réel.

Tests adaptés : `studio-catalogue.test.ts`, `studio-catalogue-complet.test.ts`, `studio-credits.test.ts`, `studio-credits-marge60.test.ts`, `studio-devis-dynamique.test.ts`, `studio-journey-families.test.ts`. Le refus des générations gratuites est désormais testé.

## 12. Lien de prévisualisation

Preview du build local (serveur `vite preview` sur le port 3000, page publique) :

https://pv-66852835040a-a37l-3e88e74e-d843-4118-b3db-ef198e7f1d8b.freebuff.site/

La page répond HTTP 200 (titre « SORAHNEX — Create. Evolve. Grow. »). L'application authentifiée (Studio, boutique, crédits) nécessite une session Supabase et n'a pas été testée dans la prévisualisation. Le serveur de production n'a pas été modifié ni déployé.

## 13. Pull Request

https://github.com/ibrahimdiango514/SaaS-UGC/pull/93

Branche source : `freebuff/66852835040aaa83923ebdbe` → base `main`.

## 14. Blocages restants

1. **Accès Supabase absent dans le sandbox** : audit réel du catalogue en base impossible. Les chiffres historiques (928/872/56/869/848/218) restent à revérifier.
2. **Migration non appliquée** : la base doit être alignée (marge, packs, catégories, refus du gratuit, publication des modèles prêts). Sans cela, la production garde son ancien état.
3. **Edge Function non déployée** : l'artéfact local est prêt, mais `npx convex deploy` n'est pas applicable ici et aucune clé Supabase n'est disponible pour déployer `studio-runtime`.
4. **Génération réelle et Extend non testés** : uniquement couverts par des mocks ; il faut un test contrôlé avec un modèle payant en environnement de préproduction.
5. **Catalogue statique** : la sélection de 20 modèles par catégorie et la liste des modèles bloqués en production dépendent de l'état réel de `studio_commercial_models` / `catalog_published`.
6. **Suite de tests complète** : non terminée dans le délai du sandbox ; à lancer en CI ou localement sans limite de 5 minutes.
7. **Paiement réel** : aucun paiement n'a été effectué ; le parcours d'achat des packs doit être validé en préproduction.
