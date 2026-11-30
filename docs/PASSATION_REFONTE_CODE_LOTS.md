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

## Vérifié

- `npx tsc -b` : 0 erreur ; `npm run build` : succès ; `node scripts/audit-theme.mjs` : 0 occurrence hors thème.
- `npx vitest run` : 276 fichiers, 4192 tests verts.
- Captures réelles (`artifacts/captures/`) : `/`, `/app`, `/app/studio` en 360 px et 1440 px, `overflowX = 0 px` partout, aucun champ `input[type=url]` dans le Studio.
- Test de bout en bout (`tests/studio-fichiers-bout-en-bout.test.tsx`) : un fichier vidéo choisi est téléversé, la référence `storage://…` remplace toute URL, le runtime la signe, lit le fichier, vérifie son type et transmet le lien signé au fournisseur ; une URL saisie à la main est refusée sans appel fournisseur. Réponses fournisseur simulées.

## Non vérifié

- Génération réelle chez un fournisseur : aucune clé, aucun crédit consommé ici.
- Visuels définitifs : les quatre visuels validés (`landing-hero-ugc`, `auth-inscription`, `auth-connexion`, `espace-studio`) ne sont pas dans le dépôt ; les emplacements sont marqués et attendent les fichiers.
- Textes de bienvenue : PROVISOIRES, en attente de validation écrite du propriétaire.
