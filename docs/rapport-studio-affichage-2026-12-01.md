# Studio — affichage du catalogue et garde-fou de solde (2026-12-01)

Périmètre appliqué : la **dérogation écrite pour l'affichage** est respectée (catalogue,
catégories, prix publiés, « Prix non publié », « Bientôt », visible sans solde). La
**dépense reste bloquée** : aucun appel fournisseur sans solde vérifié et positif.

## 1. Chiffres

| Élément | Valeur constatée | Source |
| --- | --- | --- |
| Modèles fournisseur connus | **878** | lecture production (2026-12-01T04:47:27Z) |
| Catalogue admin | **878** | même lecture |
| Catalogue public embarqué (`sorahnex-studio.json`) | **874** | fichier du dépôt, non régénéré |
| Prix publiés | **415** | `ugc_video_models` (inchangés) |
| Prix non publiés | **463** | 878 − 415 |
| Devis vérifiés | **0** | `studio_model_quotes` vide |
| Tests réels réussis | **0** | aucun appel fournisseur possible depuis l'atelier |
| Modèles activés | **0** | `studio_enabled` = 0 sur 878 |
| Modèles bloqués | **878** | `REAL_TEST_PENDING` 878, `CONSTRAINT_REVIEW_REQUIRED` 878 + motifs techniques |
| Solde fournisseur | **inconnu** | `ugc_provider_balance` : 0 ligne |

Écart 874 / 878 : `seed-audio-1.5-stem-separation`, `seed-audio-1.5-text-to-audio`,
`seed-audio-1.5-video-dubbing`, `seed-audio-1.5-video-translation` — présents en base et
dans `artifacts/catalogue-modeles/modele-studio-prix-usd.csv`, absents du JSON public.
La régénération reste **à faire par le propriétaire** (`scripts/build-studio-catalogue.mjs`,
réseau requis : l'atelier n'a pas d'accès sortant).

## 2. Affichage livré

- **Lecture serveur paginée** `public.studio_catalogue_page(...)` : renvoie total, items
  (identifiant, nom, catégorie, prix, devise, date de lecture du prix, indicateur « Bientôt »),
  curseur et décompte par catégorie. Lecture seule, `security definer`, exécution réservée
  aux comptes authentifiés (aucun accès anonyme).
- **Écran dédié** `/app/studio/catalogue` (`src/studio/CatalogueComplet.tsx`), ouvert depuis
  le Studio par le lien « Tout le catalogue ». Il charge **toutes** les pages (878), affiche
  le total, le nombre de prix publiés, les entrées en préparation, une recherche et un filtre
  par catégorie. Aucun solde n'y est requis ni lu.
- **Prix** : `0,40 $` quand publié ; **« Prix non publié »** quand absent ou nul — jamais `0 $`.
- **Disponibilité** : **« Bientôt »** tant que l'entrée n'est pas connectée ; « Disponible »
  seulement après connexion réelle.
- L'écran de création garde son invariant : **crédits uniquement**, aucun montant monétaire
  (test `studio-monteur-direct` toujours vert).

## 3. Garde-fou de solde durci

`supabase/functions/_shared/generation-guard.ts` — `balanceGate(sonde, coût)` refuse :

- solde illisible, absent ou non numérique → `PROVIDER_BALANCE_UNAVAILABLE` ;
- **solde ≤ 0**, même quand le coût estimé est nul → `PROVIDER_BALANCE_INSUFFICIENT` ;
- solde positif inférieur au coût estimé → `PROVIDER_BALANCE_INSUFFICIENT`.

Les deux refus renvoient le texte unique **« Génération temporairement indisponible,
recharge en cours. »**. Le garde-fou est branché dans `reelora-video` **avant** tout envoi
au fournisseur ; le bundle (`reelora-video.bundle.ts`, `.edge.js`) est régénéré et le test de
parité passe.

## 4. Tests de refus sans réseau

`tests/generation-balance-guard.test.ts` — **5 tests verts** : solde inconnu, illisible,
`NaN`, **nul**, négatif, inférieur au coût, puis les seuls cas autorisés (solde ≥ coût) et le
libellé exact du message. Aucun réseau, aucun appel fournisseur.

## 5. Qualité

- `npx tsc -b` : 0 erreur · `tsc -p tsconfig.edge.json` : 0 erreur
- `node scripts/audit-theme.mjs` : 0 occurrence hors thème
- `npx vitest run` : **284 fichiers / 4246 tests verts** (281/4233 avant)
- `npm run build` : OK

## 6. Non fait / non vérifié (à trancher par le propriétaire)

1. **Migration non appliquée** : `20261201060000_studio_catalogue_public.sql` est écrite mais
   pas exécutée en production (aucun accord écrit pour une nouvelle migration). Tant qu'elle
   n'est pas appliquée, l'écran affiche « Le catalogue complet ne peut pas être chargé pour le
   moment » — aucune donnée n'est inventée à la place.
2. **Catalogue public toujours à 874** : régénération par le propriétaire, puis passage des
   tests de cohérence de 874 à **878** avec preuve qu'aucun modèle n'est perdu.
3. **Activation** : 0 modèle activé. L'[ACCORD 3] (un modèle à la fois, devis vérifié + test
   réel réussi et tracé) n'est pas contourné ; aucune bascule globale.
4. **Solde** : inconnu (0 ligne), aucune valeur affichée à sa place.
5. **Crédits** : formule `ceil((coût + 0,01) × 620 ÷ 0,30 ÷ 100)` et valeur **100 FCFA par
   crédit = provisoire**, à confirmer ; prix non publié → aucun crédit.
6. **Déploiement** : `reelora-video` doit être redéployée pour que le refus durci soit actif
   en production. Non fait (consigne : ne pas déployer).
