# Passation — refonte publique et monteur Studio

Document unique de reprise. Tout le travail est sur **une seule branche** :
`feat/refonte-publique-sorahnex`. Rien n'a été fusionné dans `main`, rien n'a été déployé.

## 1. État Git

| Élément | Valeur |
| --- | --- |
| Branche de travail | `feat/refonte-publique-sorahnex` |
| Tête fonctionnelle | `cdbc63b` — `feat(studio): unifier le monteur autour du catalogue complet et séparer les espaces` |
| Commit de passation | celui qui ajoute ce fichier (dernier de la branche) |
| Base | `main` = `714ceaa` (merge #65, landing 3D immersive) |
| PR | #66, ouverte, **non fusionnée** |
| Branches utiles | `feat/refonte-publique-sorahnex` uniquement ; `main` reste la référence publiée |

Commits de la branche :

1. `ee2c726` — landing de conversion (remplace l'expérience 3D routée) ;
2. `b6c8b8d` — connexion et inscription harmonisées ;
3. `d0b09cf` — sélecteur « Choisissez votre espace » (Studio / Grow) ;
4. `cdbc63b` — monteur Studio unique + catalogue complet ;
5. commit de passation — thème unifié, tests verts, ce document.

**Déjà sur `main`** : la landing 3D immersive (`ad56173`, #65) et tout l'historique antérieur. Rien de la refonte publique
(landing de conversion, auth simplifiée, sélecteur d'espaces, monteur) n'y est encore.

## 2. État de chaque espace

### Landing publique (`/`)

`src/pages/LandingPublic.tsx`. Hero, section « Le vrai problème », deux cartes Studio/Grow, CTA unique
« Créer ma première vidéo » vers `/inscription`, pied de page légal. Aucune offre commerciale, aucun prix.

**Visuels validés manquants** : `landing-hero-ugc.webp`, `auth-inscription.webp`, `auth-connexion.webp`,
`espace-studio.webp` n'existent ni dans le dépôt, ni dans l'historique Git, ni dans les pièces jointes de la session.
Ils n'ont donc **pas** été intégrés et **aucune image de remplacement n'a été générée**. Le hero et les emplacements
Studio/auth restent en CSS pur. Pour les brancher : déposer les quatre fichiers dans `public/landing/visuels/`
(WebP < 250 Ko) puis remplacer les blocs `aria-hidden` correspondants.

### Connexion (`/connexion`) et inscription (`/inscription`)

`src/pages/Login.tsx` et `src/pages/Signup.tsx`, enveloppe `src/components/AuthShell.tsx`. Connexion : e-mail, mot de
passe, lien « Mot de passe oublié ? », lien « Créer un compte ». Inscription : formulaire unique (nom, e-mail, mot de
passe, confirmation, acceptation des conditions), puis écran « Vérifiez votre e-mail » si Supabase exige une
confirmation. Le parcours propriétaire reste servi par `/proprietaire/connexion` mais n'est plus exposé publiquement.

### Choix d'espace (`/app`)

`src/pages/Home.tsx`. Deux cartes visuellement distinctes (Studio = plateau magenta/rose/orange, Grow = tableau de bord
violet/orange), sur fond noir profond, avec rappel « crédits séparés, données isolées ».

### Studio (`/app/studio`)

- `src/studio/MonteurCreation.tsx` : monteur unique (recherche, tri, 18 catégories, fiche modèle, durée, champs
  obligatoires, payload typé, crédits affichés sans montant monétaire).
- `public/catalogue/sorahnex-studio.json` : **874 modèles**, tous classés, 0 « Autres », 0 fiche manquante. Généré par
  `scripts/build-studio-catalogue.mjs` depuis les deux endpoints publics, sans clé.
- **Crédits non configurés** : l'écran affiche « À confirmer par le serveur avant la génération ». Aucun devis serveur
  n'est appelé, aucune génération n'est déclenchée.
- L'ancien générateur reste joignable à `/app/studio/generation`.

### Grow (`/app/business`)

`src/business/BusinessGrow.tsx` et ses modules (CRM, ventes, finance, stock, assistant). Inchangé fonctionnellement ;
uniquement repeint aux couleurs du thème.

### Agent IA (`/app/agent/conversation`)

`src/agent/` — espace de conversation et ses panneaux. Inchangé fonctionnellement ; uniquement repeint.

### Thème

Thème unique issu de la landing : violet `#8B2BFF`, magenta `#E0248F`, rose `#FF5FA8`, orange `#FF8A3D` en accent
ponctuel, fonds noirs profonds. Jetons définis dans `tailwind.config.js` (`brand`, `rose`, `magenta`, `gris`, `ink`,
`panel`, `panel2`, `line`). L'ancien gris ardoise est remplacé par `gris` (neutre chaud) ; l'ancien cyan par `brand`.

- Contrôle : `node scripts/audit-theme.mjs`
- Occurrences hors thème **avant** : **2 423** (1 810 `slate-*`, 502 `cyan-*`, 28 `sky-*`, 30 hexadécimaux, 53 `rgba`).
- Occurrences hors thème **après** : **0**.

## 3. Ce qui n'est pas fait

| Point | État |
| --- | --- |
| Génération MuAPI réelle | **Non exécutée** : aucune clé, aucun crédit consommé. Le bouton « Vérifier la configuration » ne génère pas. |
| Crédits configurés | **Non** : aucun prix, aucun barème chargé ; l'UI annonce un devis à confirmer côté serveur. |
| Devis serveur | **Non branché** : aucune fonction de chiffrage appelée par le monteur. |
| Rendu sur téléphone réel | **Non vérifié** : captures Chromium 360 × 740 et 1440 × 900 seulement. |
| `studio_enabled` | **Décision du propriétaire** : non modifié, ni en base ni dans les Edge Functions. |
| Visuels validés | **Manquants** (voir plus haut) : ni intégrés, ni régénérés. |
| Validation visuelle par le propriétaire | À refaire sur les captures de `artifacts/captures/theme-*.png`. |

## 4. Commandes

```bash
npm ci                      # dépendances (lockfile conservé)
npx tsc -b --pretty false   # typecheck, attendu : exit 0
npm run build               # build production (tsc -b + vite build)
npx vitest run              # suite complète : 272 fichiers, 4 158 tests
node scripts/audit-theme.mjs # 0 occurrence hors thème attendu
npm run dev                 # serveur local (0.0.0.0:5173)
node scripts/build-studio-catalogue.mjs  # régénère le catalogue public (sans clé)
```

`tests/edge-pin-reachable.test.ts` a besoin de la référence `main` dans le clone. Un clone superficiel échoue : cloner
avec l'historique complet (`fetch-depth: 0` en CI, ou `git fetch origin main:refs/heads/main`) puis relancer.
