# SORAHNEX Studio — Phase 3.7 (intégration et préparation du déploiement)

Date : 2026-12-25. Branche : `freebuff/66852835040aaa83923ebdbe`. Commit : `90f0673`.
Aucune fusion de PR, aucune migration en production, aucun déploiement Netlify ou Edge, aucune génération payante et aucun débit réel n’ont été exécutés.

## 1. Dépôt et PR

- Branche poussée sur `origin` : `c6fd5b1..90f0673`.
- PR #93 mise à jour (titre et description) ; elle reste ouverte et non fusionnée.
- Site Netlify autorisé : `saas-ugc-sorahnex` (`388937f9-75b8-4ace-ad9b-d43b14f251c9`), politique `auto-main`.
- Projet Supabase : `xbuuhfwobrafcbgtdgjx`.

## 2. Migration des prix mesurés

Fichier : `supabase/migrations/20261225120000_studio_phase36_measured_prices.sql` (non appliqué en production).

Vérifications faites dans PGlite éphémère avec un schéma minimal :

- migration exécutée deux fois sans erreur (idempotente) ;
- cinq configurations alignées sur les devis locaux :

| Modèle | Coût min–max (USD) | Crédits |
|---|---:|---:|
| `pixverse-v5.5-i2v` | 0,30–1,32 | 4 |
| `ltx-2-19b-lipsync` | 0,098–0,195 | 2 |
| `runway-aleph-v2v` | 0,90–0,90 | 12 |
| `flux-3-video-extend` | 1,25–8,40 | 16 |
| `flux-1-dev-style-lora-trainer` | 2,50–2,50 | 31 |

- `studio_shop_models` renvoie les crédits « Dès » sur le coût minimum mesuré ;
- `enabled`, `verified_at` et `verified_hash` restent inchangés (aucune activation).

À faire avant application : relire la migration dans un environnement isolé complet, vérifier l’ordre après `20261224120000_studio_pricing_snapshot.sql`, sauvegarder la base et relever les soldes.

## 3. Bundle Studio Runtime

- Manifeste : `studio-runtime-4d29a85abdefd70b78c9829d6bba11cf758ed1f2f28e55ed4edd1aabc64d8954`.
- `artifacts/studio-runtime/{manifest.json,loader.ts,publish.sql}` et `supabase/functions/studio-runtime.edge.js` sont alignés.
- `node scripts/build-studio-runtime.mjs --check` passe.

Publication (uniquement après autorisation) : exécuter `artifacts/studio-runtime/publish.sql`, puis déployer `artifacts/studio-runtime/loader.ts` comme fonction `studio-runtime`.

## 4. Netlify et build de production

- `netlify.toml` : build `sh scripts/netlify-build-guard.sh && npm ci && npm run build`, publication `dist`, redirection SPA `/* → /index.html`.
- Garde simulée :
  - `SITE_ID=388937f9-75b8-4ace-ad9b-d43b14f251c9`, `SITE_NAME=saas-ugc-sorahnex`, `BRANCH=main`, `VYORA_BUILD_ENABLED=true` → build autorisé, politique `auto-main` ;
  - `CONTEXT=deploy-preview` → refusé ;
  - sans variables → refusé (rideau build) et annulé (rideau ignore).
- `npm run build` passe localement (`dist/` généré).
- Variables Netlify attendues : `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SITE_URL`, `VYORA_BUILD_ENABLED=true`. Aucune valeur n’est écrite dans ce dépôt.

## 5. Test navigateur du parcours `/app/studio/generation`

Le serveur de développement a été lancé et la route a été ouverte dans un navigateur avec une session et des réponses Supabase **simulées** (aucun appel réel à Supabase, aucun débit).

Points observés :

- 14 catégories affichées ; catégorie Texte vers Image par défaut ;
- import d’une image dans Édition d’image : fichier privé affiché, devis 4 crédits, bouton actif ;
- catégorie Texte vers Vidéo : prompt saisi, devis 8 crédits, génération d’exemple, action « Étendre la vidéo » ;
- panneau Extend : 9 modèles réels, prompt, crédits et lancement, puis entrée dans l’historique ;
- catégorie Entraînement : Flux 1 Dev Style Lora Trainer, champ URL ZIP, refus HTTP, acceptation HTTPS, devis 1 crédit ;
- mobile 390 × 844 : tiroir des catégories avec 14 entrées ;
- aucune erreur de page.

## 6. Blocages restants

1. **Aucun compte de test réel** dans le sandbox : le parcours avec un vrai compte (session Supabase, catalogue publié, devis serveur, crédits, bibliothèque, historique, Extend) n’a pas pu être rejoué contre la production.
2. **Aucune validation fournisseur réelle** : aucun modèle n’a de `verified_at`. Les 15 modèles du lot pilote restent en vérification.
3. **Migration et bundle Edge non déployés**.
4. **3 sorties statiques vides** (`nano-banana-3`, `nano-banana-3-edit`, `ltx-2.3-video-extend`) et **6 modèles sans coût confirmé** restent hors génération payante.
5. **8 modèles Extend hors lot pilote** non validés ; seul `flux-3-video-extend` est dans le lot pilote.

## 7. Ordre de mise en production (après autorisation explicite)

1. Relire et appliquer la migration `20261225120000` dans un environnement contrôlé, puis vérifier `studio_shop_models` et `studio_runtime_configs`.
2. Publier le bundle Edge et vérifier que `studio-runtime` importe le manifeste `4d29a85a…`.
3. Fusionner la PR #93 dans `main` (Netlify `auto-main`) ou déclencher le déploiement ; vérifier la garde dans le journal et le build `dist`.
4. Se connecter avec un compte de test et refaire le parcours `/app/studio/generation` **sans génération payante** : catégories, import, devis, crédits, bibliothèque, historique, Extend.
5. Validation payante séparée uniquement avec accord écrit et budget plafonné (`docs/PILOTE-PHASE-3.5.md` §9).
