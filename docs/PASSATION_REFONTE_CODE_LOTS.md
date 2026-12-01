# Refonte publique — lots de code livrés (30/11/2026)

Branche : `feat/refonte-publique-sorahnex`, sans fusion dans `main`, sans
déploiement. Point de départ : `772a7b9`.

| Lot | Commit | Contenu |
| --- | --- | --- |
| 1 | `57d45c8` | Studio : un seul écran, catégories en sections, modèles dessous, aperçu central, barre basse, entrées par fichiers, test de bout en bout de la vidéo de référence |
| 1 bis | `e55ba11` | Champs média classés par clé (jamais par description) ; harnais de preview avec un UUID d'espace |
| 1 ter | `6e78aea` | Recherche qui ouvre les résultats, colonne centrale élargie, descriptions « URL » masquées sous un sélecteur de fichier |
| 2-5 | `aeb46f9` | Accueil deux espaces plein écran, message de bienvenue (bibliothèque PROVISOIRE), landing (hero + problème + démonstration + réassurance + CTA), authentification sur un écran avec emplacement visuel |
| Recette | `d88d42d` | Captures 360 px et bureau de la preview de production |
| Correctif | `0bf4c3d` | Compositions décoratives réservées au grand écran (téléphone : le texte d'abord) |
| 6 | `151984a` | Studio refait en **espace de travail** : colonne gauche (catégories en accordéon, modèles dessous, format), centre (aperçu au ratio + entrées média du modèle), barre basse (prompt, durée, résolution, mode, crédits, Générer). Aucune fiche sous la liste |
| 6 bis | `34dc63e` | Landing : quatre visuels d'ambiance réalistes du LOT A (`public/landing/visuels/`), WebP de 30 à 118 Ko, alt descriptif, mention « Illustration générée ». Aucun crédit, aucun prix |
| 6 ter | `b218e50` | Studio sur téléphone : barre basse au-dessus de la navigation mobile, tiroir de catégories avec retour « Aperçu », libellés média sans « URL », plus de faux prompt, format aligné sur la fiche |

## Vérifié

- `npx tsc -b` : 0 erreur ; `npm run build` : succès ; `node scripts/audit-theme.mjs` : 0 occurrence hors thème.
- `npx vitest run` : 278 fichiers, 4215 tests verts.
- Espace de travail du Studio, rendu réellement monté (`tests/studio-espace-travail.test.tsx`, 8 cas) :
  entrée = colonne + centre + barre sans étape ; catégorie ouverte → modèles juste dessous → modèle
  reconfigures centre et barre ; modèle vidéo → zone vidéo qui accepte un fichier (téléversement vérifié) ;
  modèle texte-seul → aucune zone média ; tiroir mobile ouvert/fermé ; format aligné sur la fiche ;
  champs média jamais libellés « URL » ; aucun faux prompt.
- Visuels du LOT A (`tests/landing-visuels-lot-a.test.ts`) : les quatre fichiers existent réellement en WebP et
  pèsent moins de 250 Ko (30 à 118 Ko), alt descriptif et mention présents, aucun crédit ni prix à côté.
- Captures réelles (`artifacts/captures/`) : `/`, `/app`, `/app/studio` en 360 px et 1440 px, `overflowX = 0 px` partout, aucun champ `input[type=url]` dans le Studio.
- Test de bout en bout (`tests/studio-fichiers-bout-en-bout.test.tsx`) : un fichier vidéo choisi est téléversé, la référence `storage://…` remplace toute URL, le runtime la signe, lit le fichier, vérifie son type et transmet le lien signé au fournisseur ; une URL saisie à la main est refusée sans appel fournisseur. Réponses fournisseur simulées.

## Non vérifié

- Génération réelle chez un fournisseur : aucune clé, aucun crédit consommé ici.
- Visuels d'ambiance du LOT A : livrés et branchés (hero, démonstration, cartes Studio et Grow). Ce sont des
  illustrations générées, pas des photos de clients. Les visuels nommés plus tôt (`landing-hero-ugc`,
  `auth-inscription`, `auth-connexion`, `espace-studio`) restent, eux, absents : les écrans de connexion et
  d'inscription gardent leur emplacement marqué.
- Alternatives de visuels : une seule proposition par thème a été rendue ; aucun choix entre variantes n'a été
  proposé ni validé au-delà du brief (réaliste, sans texte ni logo, lumière naturelle ou studio).
- Textes de bienvenue : PROVISOIRES, en attente de validation écrite du propriétaire.
