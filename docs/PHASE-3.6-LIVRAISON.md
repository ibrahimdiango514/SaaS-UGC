# SORAHNEX Studio — Phase 3.6 (livraison locale)

Date : 2026-12-25. Branche : `freebuff/66852835040aaa83923ebdbe`.
Aucun déploiement, aucune migration en production, aucune génération payante et aucun débit réel n’ont été exécutés.

## 1. Fonctionnalités terminées

### Interface `/app/studio/generation`
- La route `/app/studio/generation` ouvre désormais l’espace complet `MonteurCreation` (et non plus l’écran mono-modèle `StudioRuntimeGeneration`).
- Les liens profonds existants restent acceptés : `?model=<id>`, `?categorie=<clé>`, `?prompt=<texte>`, `?apercu=1`.
- La barre latérale globale de l’application est masquée sur `/app/studio` et `/app/studio/generation`, pour ne pas doubler la bibliothèque de catégories du Studio.
- L’espace rendu comprend : les 14 catégories, la recherche catégories/modèles, la sélection commerciale réelle, les paramètres dynamiques, le prompt et les exemples, l’import privé d’images/vidéos/audio, les durées/résolutions/formats réels, le devis serveur, le bouton de génération, la progression, les états réussite/échec, le téléchargement, la réutilisation des réglages, l’historique, l’accès à la bibliothèque et Extend sur les résultats vidéo compatibles.
- L’écran `StudioRuntimeGeneration` est conservé (tests et secours), mais n’est plus la route de génération.

### URL ZIP HTTPS du LoRA Trainer
- `declaredPublicLink` reconnaît maintenant les champs `dataset`/`data` déclarés « Dataset Zip URL » avec une description d’archive ZIP (les 7 trainers de la sélection).
- Ces champs ne sont plus bloqués : le Studio affiche un champ « URL ZIP du jeu de données » et transmet l’URL dans les paramètres du devis.
- Contrôle client aligné sur le serveur (`isPublicHttpsUrl` miroir de `isHttpsInput`) : HTTPS uniquement, hôte public, sans identifiants ni port explicite, plages privées/loopback/métadonnées/locales refusées. Le serveur reste l’autorité finale.
- Les autres champs média restent des imports privés `storage://` sans URL saisissable.

### Tarification
- Nouvelle migration additive `supabase/migrations/20261225120000_studio_phase36_measured_prices.sql`, non appliquée :
  - aligne les cinq divergences sur les devis locaux mesurés le 2026-12-07 :
    - `pixverse-v5.5-i2v` : 0,30–1,32 USD → 4 crédits minimum ;
    - `ltx-2-19b-lipsync` : 0,098–0,195 USD → 2 crédits minimum ;
    - `runway-aleph-v2v` : 0,90 USD → 12 crédits ;
    - `flux-3-video-extend` : 1,25–8,40 USD → 16 crédits minimum ;
    - `flux-1-dev-style-lora-trainer` : 2,50 USD → 31 crédits ;
  - aucun prix n’est inventé : toutes les valeurs viennent de `preuves/devis-complets-863-modeles.csv` et `livrables/pilote-3.5/lot-pilote.json` ;
  - ne touche ni `verified_at`, ni `verified_hash`, ni `enabled` ;
  - corrige `studio_shop_models` pour afficher « Dès » à partir du coût **minimum** mesuré (`credit_pricing->>'min_cost_usd'`) et non du plafond (`max_cost_usd`). Exemple : un Extend à 1,25–8,40 USD affichait 105 crédits au lieu de 16.

### Schémas de sortie vides et coûts manquants
- `assessment` ajoute `RESPONSE_CONTRACT_UNSUPPORTED` lorsqu’un `output_schema` est présent mais ne déclare aucun contrat de sortie exploitable (sortie vide ou ambiguë). Aucun champ de sortie n’est inventé.
- Les 3 fiches à sortie statique vide (`nano-banana-3`, `nano-banana-3-edit`, `ltx-2.3-video-extend`) restent en `verification`, avec un contrat non inventé.
- Les 6 modèles sans coût confirmé (`nano-banana-3`, `nano-banana-3-edit`, `happywan-prime-spicy-text-to-video`, `happywan-prime-reference-to-video`, `happywan-prime-extend`, `kimi-k3-1-pro-abliterated`) restent non opérationnels (`PRICING_REQUIRED` / `PAID_VALIDATION_PENDING`) et hors génération payante.

### Extend
- Les 9 modèles Extend réels restent hors navigation et accessibles uniquement depuis un résultat vidéo ou la bibliothèque.
- Le parcours source → candidats → devis → lancement → résultat lié et les refus (source absente, format/taille/durée, devis expiré, modèle non opérationnel) restent couverts par les tests simulés existants.

## 2. Bundle Edge

- Reconstruit après modification de `supabase/functions/studio-runtime/core.ts`.
- Manifeste : `studio-runtime-4d29a85abdefd70b78c9829d6bba11cf758ed1f2f28e55ed4edd1aabc64d8954`.
- `artifacts/studio-runtime/{manifest.json,loader.ts,publish.sql}` et `supabase/functions/studio-runtime.edge.js` sont alignés.
- `node scripts/build-studio-runtime.mjs --check` passe.

## 3. Blocages restants (aucun contournement)

1. **Validation fournisseur réelle** : aucun modèle n’a de `verified_at` ou de test payant réel. Aucun modèle ne doit être activé ou publié sans validation réelle autorisée.
2. **3 schémas de sortie vides** : à vérifier sur la fiche live et par un test réel avant activation ; la sortie n’est pas déduite du nom du modèle.
3. **6 modèles sans coût confirmé** : nécessitent une mesure `estimate-cost` autorisée et une migration revue avant activation (voir `livrables/pilote-3.5/plan-mesure-couts.csv`).
4. **8 modèles Extend non validés** : seuls les modèles opérationnels renvoyés par `extension_candidates` sont proposés en réel ; seul `flux-3-video-extend` appartient au lot pilote.
5. **Migration et bundle non déployés** : la nouvelle migration et le nouveau bundle Edge ne sont pas appliqués en production.
6. **Instantanés historiques** : `preuves/grille-credits-modeles-marge50.csv` (prix public 2026-12-03) et `preuves/devis-complets-863-modeles.csv` (devis 2026-12-07) sont conservés tels quels ; le devis serveur et la migration sont l’autorité.

## 4. Instructions de déploiement (à exécuter uniquement après autorisation explicite)

1. **Revue** : relire `supabase/migrations/20261225120000_studio_phase36_measured_prices.sql` et vérifier l’ordre des migrations dans un environnement isolé.
2. **Migrations** : appliquer les migrations revues dans l’environnement contrôlé, puis vérifier `studio_shop_models` et `studio_runtime_configs` pour les 5 modèles. Ne pas modifier `verified_at`, `verified_hash` ni `enabled`.
3. **Secrets Edge** (noms uniquement, jamais de valeur dans le dépôt) : `MUAPI_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (ou secrets déjà configurés du projet `xbuuhfwobrafcbgtdgjx`), `x-reelora-worker-token` selon la procédure existante.
4. **Bundle Edge** : publier `artifacts/studio-runtime/publish.sql` avec le loader et le manifeste `studio-runtime-4d29a85abdefd70b78c9829d6bba11cf758ed1f2f28e55ed4edd1aabc64d8954`, puis vérifier que la fonction `studio-runtime` importe ce manifeste.
5. **Front** : `npm ci && npm run build`, puis déployer `dist` sur le site existant. Vérifier `/app/studio/generation` en compte de test (aucune génération payante) : 14 catégories, recherche, import privé, lien ZIP LoRA, devis, historique, bibliothèque.
6. **Validation contrôlée** : suivre `docs/PILOTE-PHASE-3.5.md` §9 avec un budget plafonné et une autorisation écrite. Activer un modèle uniquement après un vrai test réussi et vérifier `studio_runtime_financial_anomalies()` vide.
7. **Contrôles** : aucun double débit, soldes conservés, RLS active, `source_file_id` intact après Extend, remboursement en cas d’échec.

## 5. Vérifications locales

Commandes exécutées avant commit :
- `npx tsc -b`
- `npx vitest run tests/studio-*.test.ts tests/studio-*.test.tsx tests/secrets-guard.test.ts`
- `npm run build`
- `node scripts/build-studio-runtime.mjs --check`
- `node scripts/pilote-3.5.mjs --verifier`

Les tests sont hors ligne ou simulés : ils ne constituent pas une validation fournisseur.
