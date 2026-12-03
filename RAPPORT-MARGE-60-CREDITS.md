# Rapport — crédits à 60 %, packs et administration

**Hash** : `5e0e674` — branche `feat/refonte-catalogue-arena` (commit local, **non poussé**, rien fusionné, rien déployé).

## Ce qui est fait

1. **Grille à 60 %** — `preuves/grille-credits-modeles-marge60.csv`, généré par
   `scripts/grille-credits-marge60.mjs` depuis `preuves/muapi-modeles-prix-usd.csv`.
   Formule : `crédits = plafond((prix USD + 0,01) ÷ ((1 − 0,60) × 100 ÷ 620))`,
   minimum 1. Coût par crédit : `0,0645161290 USD`. **878 modèles**, 871 prix
   publiés, **7 « Prix non publié »** sans aucun crédit, aucun doublon.

2. **Calcul serveur** — `studio_credit_price` (migration additive
   `20261203120000_studio_credits_marge60.sql`) applique la même formule et
   refuse une marge hors `[0, 100[`. Le module partagé
   `supabase/functions/_shared/studio-credits.ts` passe du diviseur 0,30
   (marge 70 %) à **0,40** (marge 60 %).

3. **Packs et curseur** — trois packs **sans remise** : Essentiel 5 000 = 50,
   Créateur 15 000 = 150, Studio 35 000 = 350 crédits, soit **100 FCFA le crédit**
   partout. Curseur libre **dès 5 000 FCFA**, qui affiche en direct
   « crédits = montant FCFA ». La page refuse une grille serveur en remise
   (bandeau « Grille serveur non alignée », boutons désactivés) et dit clairement
   que le paiement n’est pas branché : **aucun encaissement, aucun bouton de
   paiement actif**.

4. **Administration** — nouvel écran `StudioModelCredits` (onglet « Tarifs vidéo ») :
   crédits par génération et par modèle, prix publié ou **« Prix non publié »**
   (saisie refusée sans prix), et **date + auteur** de la dernière modification
   (journal `studio_model_credit_changes`, RPC `studio_admin_set_model_credits`).
   Toute modification invalide la validation payante antérieure.

5. **Périmètre** — aucune table, aucun portefeuille, aucune règle de SORAHNEX Grow.
   Aucune clé, aucun montant encaissé, `studio_enabled` inchangé.

## Ce qui est vérifié

- `npx tsc -b` : **0 erreur**.
- `npm run build` : **OK**.
- `node scripts/audit-theme.mjs` : **0 hors thème**.
- `node scripts/audit-migrations.mjs` : **0 bloquant** (1 attention : état de la base non fourni).
- `vitest` : `studio-credits-marge60` **14/14**, `saspay-pages` **13/13**
  (dont **curseur 5 000 → 50 et 15 000 → 150 crédits, identiques aux packs**),
  `studio-credits`, `studio-pricing`, `saspay-pricing-ui` : **tous verts**.
- **État réel de la base (lecture seule, 2026-12-03)** : 878 modèles MuAPI,
  **0 activé**, marge cible déjà à 60, curseur 5 000 → 350 000 (pas 1 000),
  packs encore **27 / 95 / 265** crédits, journal `studio_model_credit_changes`
  **absent**. Rien n’a été écrit : la migration n’est pas appliquée.

## Ce qui reste bloqué

- **Captures 360 px et desktop** (curseur à 5 000 et 15 000 FCFA, packs, écran
  administrateur) : **non prises**. `/app/credits` est derrière `ProtectedRoute`,
  aucune session n’est disponible et aucun compte de test n’a été créé (le
  propriétaire n’a pas donné d’identifiants).
- **Migration non appliquée** : les valeurs de crédits en base restent celles
  d’avant (packs 27/95/265, vérifié en lecture seule) tant que la migration n’est
  pas exécutée. En attendant, l’écran affiche la grille à 50/150/350 et
  **bloque toute commande** (bandeau rouge « Grille serveur non alignée »,
  boutons désactivés) : aucune remise ne peut être vendue.
- **Écriture des crédits par modèle en base** : non faite (aucune session
  administrateur, aucun déploiement).

## Fichiers

`src/lib/studioCredits.ts`, `src/pages/StudioPricing.tsx`,
`src/pages/admin/StudioModelCredits.tsx`, `src/pages/Admin.tsx`, `src/lib/api.ts`,
`supabase/functions/_shared/studio-credits.ts`,
`supabase/migrations/20261203120000_studio_credits_marge60.sql`,
`scripts/grille-credits-marge60.mjs`, `preuves/grille-credits-modeles-marge60.csv`,
tests `studio-credits-marge60`, `studio-credits`, `saspay-pages`, `saspay-pricing-ui`.
