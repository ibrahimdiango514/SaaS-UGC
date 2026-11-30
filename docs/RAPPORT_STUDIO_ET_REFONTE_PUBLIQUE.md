# Rapport — refonte publique et monteur Studio

Branche : `feat/refonte-publique-sorahnex` (aucune fusion, aucun déploiement).

## Limites — à lire avant le reste

1. **Aucune génération MuAPI réelle n'a été lancée.** Aucune clé n'a été utilisée, aucun crédit consommé. Le bouton
   « Vérifier la configuration » valide la saisie et construit le payload typé ; il ne déclenche pas la génération.
2. **Le devis en crédits n'est pas calculé côté serveur.** L'interface affiche « À confirmer par le serveur avant la
   génération » : aucun nombre de crédits n'est inventé, et aucun montant monétaire n'apparaît.
3. **Aucun rendu sur téléphone physique.** Les captures viennent d'un Chromium headless en 360 × 740 et 1440 × 900.
4. **4 fichiers de tests restent rouges (17 tests) et l'étaient déjà avant ce travail** (23 tests rouges sur `d0b09cf`) :
   `tests/auth-experience.test.tsx` (5), `tests/edge-pin-reachable.test.ts` (6, le clone n'a pas de référence `main`),
   `tests/landing.test.tsx` (3) et `tests/ui.test.tsx` (3), ces deux derniers décrivant l'ancienne vitrine remplacée.
   Ils n'ont pas été touchés : hors périmètre, et les corriger reviendrait à réécrire des attentes métier existantes.
5. **Pas de preview vérifiée.** Rien n'a été déployé. Une preview Netlify ne peut venir que d'un build de l'hébergeur
   sur cette branche ; je ne l'ai pas déclenchée et je ne l'ai donc pas contrôlée.
6. Node installé en v24.22.1 alors que `engines` demande `>=22 <23` : avertissement seulement, `npm ci` et le build passent.

## État du dépôt au départ

- `feat/refonte-publique-sorahnex` existait sur origin, tête `d0b09cf0da0bbe6de7fcaa8789c7d36ab072f4d0`.
- `studio/verification-refonte` était **absente** de `git ls-remote` : aucun travail Studio antérieur à reprendre.

## Ce qui a été fait

- **Catalogue** : `scripts/build-studio-catalogue.mjs` lit les deux endpoints publics (sans clé) et écrit
  `public/catalogue/sorahnex-studio.json` + `sorahnex-studio-coherence.json`. Le script échoue si un modèle n'est
  classé nulle part ou si les totaux divergent.
- **Classement** : 18 catégories dans `src/studio/catalogue/taxonomy.json` — les 10 catégories propriétaire
  (Texte→image, Texte→vidéo, Image→vidéo, Vidéo→vidéo, Retouche d'images, Montage vidéo, Outils vidéo, Audio IA,
  Génération 3D, Modèles LLM) plus effets vidéo, avatars/lipsync, enrichissement de données, SEO, publication réseaux,
  LoRA/personnalisation, modération, exécution de code.
- **Monteur unique** : `/app/studio` monte `src/studio/MonteurCreation.tsx` (liste + recherche + tri + catégories +
  fiche + durée réelle + champs obligatoires + payload typé + crédits). L'ancien `GenerationStudio` reste joignable à
  `/app/studio/generation`.
- **Accueil** : `src/pages/Home.tsx` présente deux espaces visuellement distincts (Studio = plateau magenta/rose/orange,
  Grow = tableau de bord violet/orange), sur fond noir, avec CTA et textes de séparation.
- **Correctif trouvé par la capture 360 px** : la colonne des catégories imposait 2 682 px de large au grid, ce qui
  coupait tout le contenu à droite. `min-w-0` sur la colonne + remontée de la fiche à l'écran après sélection sous
  1280 px. Vérifié après correction : colonne 295 px, carte à 323 px pour une fenêtre de 360 px, fiche visible à
  `top = 188 px` après le clic.

## Tableau de cohérence du catalogue

| Mesure | Valeur |
| --- | --- |
| Modèles renvoyés par l'API publique | 874 |
| Modèles stockés dans le fichier | 874 |
| Modèles classés | 874 |
| Modèles en « Autres » | 0 |
| Fiches détaillées manquantes | 0 |
| Champs obligatoires inventés | 0 |
| Durée minimale/maximale/pas | 289 |
| Durée par choix (enum) | 70 |
| Sans contrôle de durée | 515 |
| Modèles sans champ obligatoire déclaré | 30 |
| Paramètres tableau | 395 |
| Paramètres entier | 698 |

Répartition : texte→image 85, texte→vidéo 124, image→vidéo 209, vidéo→vidéo 92, retouche 92, montage 57, outils vidéo 22,
audio 30, 3D 10, LLM 172, effets 10, avatars 23, données 33, SEO 30, réseaux 10, LoRA 30, modération 3, code 9.

## Vérifications exécutées

| Commande | Résultat |
| --- | --- |
| `npx tsc -b --pretty false` | exit 0 |
| `npm run build` | exit 0 (`✓ built in 15.88s`) |
| `npx vitest run tests/studio-catalogue.test.ts tests/home.test.tsx tests/studio-v2.test.ts tests/workspace-separation.test.tsx` | 4 fichiers, 0 échec |
| `npx vitest run` (suite complète) | 272 fichiers : 268 verts, 4 rouges ; 4158 tests : 4141 verts, 17 rouges (les 4 fichiers ci-dessus, déjà rouges sur `d0b09cf`) |
| Captures | 8 PNG dans `artifacts/captures/` — landing publique, sélecteur d'espaces, monteur (liste et fiche), en 1440 × 900 et 360 × 740 |

Les captures sont prises avec Supabase intercepté au niveau du navigateur : aucune écriture, aucune requête
fournisseur, aucune clé. Les données affichées sont des fixtures de rendu.

## Fichiers ajoutés ou modifiés

- `scripts/build-studio-catalogue.mjs`, `public/catalogue/*`
- `src/studio/catalogue/{taxonomy.json,types.ts,payload.ts}`, `src/studio/MonteurCreation.tsx`
- `src/App.tsx`, `src/pages/Home.tsx`
- `tests/studio-catalogue.test.ts` (nouveau), `tests/home.test.tsx`, `tests/studio-v2.test.ts`,
  `tests/workspace-separation.test.tsx`
- `artifacts/captures/*.png`
