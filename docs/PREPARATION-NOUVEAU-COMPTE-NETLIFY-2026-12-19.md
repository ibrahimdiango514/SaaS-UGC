# Préparation au nouveau compte Netlify — rapport unique

**Date :** 2026-12-19, mise à jour 2026-12-21
**Phase :** préparation uniquement
**Nouveau site autorisé :** `saas-ugc-sorahnex` (`388937f9-75b8-4ace-ad9b-d43b14f251c9`)
**Politique de déploiement :** `auto-main` (chaque fusion sur `main` publie)
**Déploiements effectués pendant cette phase : 0**
**Build refusé par la garde (0 crédit, 0 déploiement) : 1** (nouveau site, avant bascule)
**Deploy Previews / builds distants déclenchés : 0**
**Générations ou jobs payants déclenchés : 0**

Ce document est la checklist unique de mise en production. Il remplace toute
procédure antérieure pour la bascule vers le nouveau compte Netlify.

---

## 1. Dépôts concernés

### 1.1 Dépôt réellement déployé

| Élément | Valeur mesurée |
| --- | --- |
| Dépôt | `ibrahimdiango514/SaaS-UGC` |
| Rôle | Frontend React/Vite, configuration Netlify, relais Edge Netlify, Edge Functions Supabase et migrations |
| Branche principale | `main` |
| Commit de référence | `a061aab043b6b3f61bd5d80dd95bb4a966355761` (`a061aab`) |
| Parent | `94ea5e4` |
| PR #89 | Fusionnée (squash) dans `main` |
| Sous-modules | Aucun (`.gitmodules` absent) |

Ce dépôt participe à lui seul au déploiement du frontend et au contenu du
projet Supabase. Aucun autre dépôt n'est nécessaire pour construire ou servir
SORAHNEX Studio.

### 1.2 Autres dépôts GitHub du compte

Les 13 autres dépôts sont des forks de projets tiers, des projets sans rapport
ou des essais (par exemple `freellmapi`, `Open-Generative-AI`, `WanGP`,
`city-life-game`, `sbc-ai-agency-v2-dashboard`). Aucun n'est importé par le
build, ni connecté à Netlify, ni requis pour le déploiement. `freellmapi` est
une dépendance de service externe éventuelle (via `FREE_LLM_API_BASE_URL`), pas
une dépendance de dépôt : il ne faut pas le connecter à Netlify.

Conclusion : **un seul dépôt à connecter au nouveau Netlify**, `SaaS-UGC`,
branche `main`.

### 1.3 Branches et PR non fusionnées

Aucune branche n'a été fusionnée, supprimée ou modifiée pendant cette phase.
Les PR ouvertes sont anciennes (pour l'essentiel antérieures au 16 décembre) et
leur contenu est déjà repris ou dépassé par `main` ; elles ne doivent pas être
fusionnées en bloc :

- PR ouvertes : #71, #70, #68, #67, #53, #50, #49, #48, #31, #13, #12, #11,
  #10, #9.
- Branches locales ou distantes en avance sur `main` (travail ancien, non
  fusionné) : `feat/etape1-credits-modeles`, `feat/etape2-studio`,
  `feat/etape3-landing`, `fix/landing-sans-3d`, `fix/recharge-saaspay`,
  `freebuff-base`, `freebuff/muapi-reprise`, `sorahnnex/reconcile-main`,
  `freebuff/85fbf35e60bfb549d4130230`, `origin/develop`, et les nombreuses
  branches `arena/*` (dont deux doivent rester en place pour les chargeurs
  épinglés : `arena/0188834f-saas-ugc` et `arena/0820df15-saas-ugc`).

Aucun travail utile de `main` n'est perdu. Les mises à jour récentes (Studio,
Extend, bibliothèque, catalogue, tests, documentation 3D) sont toutes dans
`a061aab`.

---

## 2. Configuration Netlify

### 2.1 Fichier `netlify.toml`

| Réglage | État vérifié |
| --- | --- |
| Base directory | Racine du dépôt (vide) |
| Branche de production | `main` uniquement |
| Commande de build | `sh scripts/netlify-build-guard.sh && npm ci && npm run build` |
| Répertoire de publication | `dist` |
| Commande `ignore` | `sh scripts/netlify-ignore.sh` |
| Node | `22` (`NODE_VERSION`), `NPM_FLAGS=--no-audit --no-fund` |
| Scanner de secrets | Actif ; seules les clés publiques/verrou sont omises (`SECRETS_SCAN_OMIT_KEYS`) |
| Relais Edge Netlify | `/api/business-grow` → `netlify/edge-functions/business-grow.js` ; `/api/reelora-video` → `netlify/edge-functions/reelora-video.js` |
| Redirection SPA | `/*` → `/index.html` status 200 |
| En-têtes | `index.html` sans cache ; `/assets/*` immuable ; `nosniff`, `DENY`, referrer strict, permissions restreintes |
| `.netlify/state.json` | Non versionné ; `.netlify/` est dans `.gitignore` |

Les deux relais Edge pointent vers `https://xbuuhfwobrafcbgtdgjx.supabase.co`.
Le projet Supabase ne change pas.

### 2.2 Identité du site autorisé (basculée le 2026-12-21)

`netlify.site.conf` est la seule source d'identité lue par les deux rideaux de
la garde. État actuel :

- site autorisé (unique) : `388937f9-75b8-4ace-ad9b-d43b14f251c9`
  (`saas-ugc-sorahnex`) — **nouveau compte Netlify** ;
- anciens sites refusés nommément : `vyora-ugc` (`fc88d197-…`),
  `saas-ugc` (`8d485fbd-…`) et `sorahnex` (`78ab3ad8-0541-40f6-927c-b049c605b2f7`) ;
- `POLITIQUE_DEPLOIEMENT=auto-main` : chaque fusion sur `main` publie
  automatiquement, sans variable temporaire ;
- `PREMIER_DEPLOIEMENT` est retiré : la garde est fermée par défaut.

La bascule a été faite avec le script prévu :

```sh
sh scripts/netlify-autoriser-site.sh 388937f9-75b8-4ace-ad9b-d43b14f251c9 saas-ugc-sorahnex
```

Le script **ajoute** l'ancien site à la liste de refus au lieu d'écraser la
première entrée (les trois anciens sont conservés), refuse de basculer vers
n'importe quel site déjà écarté, et remet toujours le nouveau site en politique
`manuel` par défaut : la politique `auto-main` est ensuite déclarée
explicitement par PR.

### 2.3 Références à l'ancien compte traitées

| Référence | Traitement |
| --- | --- |
| `netlify.site.conf` : `78ab3ad8-…` | Reste en place tant que le nouveau Site ID n'est pas connu. À basculer par le script ci-dessus. Les anciens sites restent refusés nommément. |
| `.github/workflows/production-check.yml` : repli `https://sorahnex.netlify.app` | **Retiré.** Sans la variable de dépôt `SORAHNEX_SITE_URL`, la mesure s'arrête avec un message explicite au lieu de viser l'ancien hébergement. |
| `scripts/audit-origins.mjs` : valeur par défaut `vyora-saas-ugc.netlify.app` | Outil d'audit uniquement. Ne pas l'utiliser sans `ORIGINE_PRODUCTION=<nouvelle URL>`. Aucun effet sur le déploiement. |
| `src/lib/origin-allowlist.ts` et `supabase/functions/_shared/saspay/http.ts` | Listes de repli historiques. Les origines réellement autorisées viennent des secrets CORS Supabase ; aucune modification n'est nécessaire avant la bascule. |
| `netlify.toml`, workflows CI, frontend | Aucun identifiant de l'ancien compte, aucune URL Netlify codée en dur. |

---

## 3. Variables d'environnement

Aucune valeur secrète n'est écrite dans ce document ni dans le dépôt.

### 3.1 À recréer sur le nouveau site Netlify

| Nom | Rôle | Contexte | Obligatoire |
| --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | URL du projet Supabase `xbuuhfwobrafcbgtdgjx` | Build (figé dans le bundle) | Oui |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Clé publiable du projet Supabase | Build (figée dans le bundle) | Oui |
| `VITE_SITE_URL` | Origine publique exacte du nouveau site, sans `/` final | Build (figée dans le bundle) | Oui |
| `VYORA_BUILD_ENABLED` | Opt-in de build de la garde | Build + Runtime | Oui pour publier (`true`) |

**Politique `auto-main` : ne PAS déclarer** `SORAHNEX_DEPLOY_AUTHORIZED` ni
`SORAHNEX_DEPLOY_AUTHORIZED_NAME` sur le nouveau site. Ces deux variables
temporaires restent réservées à la politique `manuel` (autre site ou repli
d'exploitation). Avec `auto-main`, la fusion sur `main` suffit et aucun verrou
manuel n'est requis pour chaque mise à jour.

Ne pas déclarer `SITE_ID`, `SITE_NAME`, `BRANCH`, `CONTEXT` ni `PULL_REQUEST` à
la main : Netlify les fournit. Ne jamais marquer `VITE_*` ou
`SORAHNEX_DEPLOY_AUTHORIZED_NAME` comme secrètes (le scanner de secrets les
trouverait dans le bundle ou le dépôt).

### 3.2 Variable GitHub à définir

| Nom | Où | Valeur |
| --- | --- | --- |
| `SORAHNEX_SITE_URL` | GitHub → Settings → Secrets and variables → Actions → Variables | `https://<nouveau-site>.netlify.app` |

Sans elle, le workflow de vérification de production refuse désormais de
mesurer un site inconnu.

### 3.3 Secrets Supabase déjà configurés (noms seulement)

Secrets présents sur le projet `xbuuhfwobrafcbgtdgjx` (lus en lecture seule) :
`SUPABASE_*` (injectés), `MUAPI_API_KEY`, `VYORA_OAUTH_ENCRYPTION_KEY`,
`VYORA_OWNER_ADMIN_EMAIL`, `SOFIA_APP_BASE_URL`, `VYORA_ALLOWED_ORIGINS`,
`STORE_IMPORT_ALLOWED_ORIGINS`, `BUSINESS_GROW_ALLOWED_ORIGINS`.

**Points à vérifier avant mise en service** (aucun secret n'a été modifié) :

- `VYORA_PAYMENTS_ALLOWED_ORIGINS` n'apparaît pas dans la liste : à créer avec
  la nouvelle origine pour le paiement.
- `VYORA_SASPAY_SECRET_KEY`, `VYORA_SASPAY_WEBHOOK_SECRET`,
  `FREE_LLM_API_KEY`, `FREE_LLM_API_BASE_URL` et les clés
  `BUSINESS_GROW_<FOURNISSEUR>_API_KEY` n'apparaissent pas dans la liste lue le
  2026-12-19. Vérifier leur présence réelle avant d'ouvrir le paiement ou les
  assistants ; ne rien inventer.

### 3.4 CORS et authentification à mettre à jour au moment de la bascule

Sans ces ajouts, le nouveau domaine fonctionne malgré tout pour une partie des
appels, mais le paiement, les intégrations et les liens e-mail peuvent échouer.

- Secrets Supabase à compléter avec la nouvelle origine exacte, **en conservant
  les anciennes pendant la transition** : `VYORA_ALLOWED_ORIGINS`,
  `STORE_IMPORT_ALLOWED_ORIGINS`, `BUSINESS_GROW_ALLOWED_ORIGINS`,
  `VYORA_PAYMENTS_ALLOWED_ORIGINS`.
- Supabase Auth : mettre `site_url` sur la nouvelle origine et ajouter
  `https://<nouveau-site>.netlify.app/**` à `uri_allow_list` en reprenant
  toute la liste existante (l'API remplace la liste entière).

---

## 4. Infrastructure Supabase (inchangée)

| Élément | Valeur vérifiée le 2026-12-19 |
| --- | --- |
| Projet | `xbuuhfwobrafcbgtdgjx` (`supabase/config.toml` conforme) |
| Nouveau projet créé | Non |
| Migration vers une autre base | Non |
| Modèles publiés / activés | 218 / 218 |
| Catégories commerciales alimentées | 14 |
| `studio_runtime_jobs` | 0 |
| Compte A (`c682ea7f-…`) | 109 crédits disponibles, 0 réservé |
| Fichiers bibliothèque | 1 (`public.vyora_files`) |
| Politiques RLS | 4 sur `public.vyora_files`, 26 sur `storage.objects` |
| Tarification | marge 50 %, 620 FCFA/USD, 100 FCFA/crédit, coût de traitement 0 |
| Dernière migration appliquée | `20261218145728` (`studio_integration_resolution_stability`) |

### 4.1 Edge Functions requises et versions actives

| Fonction | Version | `verify_jwt` |
| --- | --- | --- |
| `studio-runtime` | 40 | false |
| `reelora-video` | 40 | true |
| `business-grow` | 53 | true |
| `store-import` | 39 | true |
| `store-connect` | 31 | true |
| `mcp-client` | 28 | false |
| `universal-catalog` | 17 | true |
| `vyora-ai` | 29 | true |
| `vyora-ai-providers` | 29 | false |
| `vyora-mcp` | 22 | false |
| `vyora-payments` | 20 | true |
| `vyora-saspay-webhook` | 20 | false |
| `vyora-payments-reconcile` | 20 | false |
| `vyora-provider-health` | 24 | false |
| `vyora-provider-discovery` | 17 | true |
| `vyora-oauth` | 17 | false |
| `reelora-health` | 31 | false |
| `reelora-owner-bootstrap` | 23 | false |
| `reelora-video-worker` | 27 | false |
| `video-quote` | 25 | true |
| `vyora-bg-seed` | 20 | false |

Les versions et les sources restent inchangées. Aucun redéploiement d'Edge
Function n'est nécessaire pour le changement de compte Netlify.

### 4.2 Migrations

- La dernière migration locale (`20261218145728_studio_integration_resolution_stability.sql`)
  correspond à la dernière migration appliquée (`20261218145728`).
- Les migrations Studio récentes (bibliothèque/archivage, stabilité catalogue,
  stabilité des résolutions) sont présentes dans l'historique appliqué.
- Quelques lots ont été appliqués sous une version ou un nom différents de leur
  nom de fichier local (par exemple `studio_pricing_markup_categories` ou
  `studio_runtime_unlock_a/b/c`). Aucune migration postérieure à
  `20261218145728` n'existe dans le dépôt.
- Conclusion : **aucune migration en attente identifiée**. Aucune migration n'a
  été appliquée pendant cette phase.

---

## 5. Vérifications locales exécutées

| Vérification | Résultat |
| --- | --- |
| `npm ci --no-audit --no-fund` | OK (Node local 24.22.1 ; le dépôt demande `>=22 <23` ; Netlify utilise Node 22) |
| `npm run typecheck` | OK |
| `npm run typecheck:edge` | OK |
| `npm run check:edge-imports` | OK |
| `node scripts/build-universal-validation.mjs --check` | OK |
| `node scripts/build-studio-runtime.mjs --check` | OK |
| `npm run build` | OK, `dist/` produit |
| Cachet de révision dans `dist/index.html` | Présent (`vyora-revision`) |
| URL Supabase dans le bundle | Présente |
| `node --check` sur les deux relais Edge Netlify | OK |
| Garde sans variables : `netlify-ignore.sh` | Annule (code 0), aucun crédit |
| Garde sans variables : `netlify-build-guard.sh` | Refuse (code 1) |
| Garde avec un site inconnu | Refuse : site non autorisé |
| Garde avec l'identité actuelle et l'autorisation | Autorise (test local uniquement) |
| Suite de tests complète | Voir résultat ci-dessous |
| `tests/netlify-deployment-guard.test.ts` | Voir résultat ci-dessous |

Tests complets : **305 fichiers / 4 490 tests passés, 0 échec** (durée 470 s).

Tests de la garde Netlify (`tests/netlify-deployment-guard.test.ts`) rejoués après
le correctif du script de bascule : **93 tests passés, 0 échec**.

---

## 6. Nouveau compte Netlify

**État : non accessible depuis cet environnement.**

- Aucun `NETLIFY_AUTH_TOKEN` n'est présent dans l'environnement.
- Aucun CLI Netlify authentifié ni fichier local `.netlify` n'existe.
- Aucune intégration Netlify connectée n'est disponible.
- Le compte actif, l'équipe, le nom du nouveau site, son Site ID et son URL
  exacte ne peuvent donc pas être lus.
- Aucun site n'a été créé, aucun projet n'a été connecté, aucun build distant
  n'a été lancé.

Décision d'architecture : **un seul projet Netlify** doit être créé, relié au
dépôt `ibrahimdiango514/SaaS-UGC`, branche `main`. Les autres dépôts ne doivent
pas être connectés.

---

## 7. Checklist unique de mise en production

### A. Dépôts

- [x] Dépôt unique identifié : `ibrahimdiango514/SaaS-UGC`.
- [x] Branche principale : `main`.
- [x] Commit de référence vérifié : `a061aab` (contient la PR #89).
- [x] Dernières modifications récupérées (`git fetch origin --prune`).
- [x] Aucun sous-module.
- [x] Aucune branche fusionnée, supprimée ou écrasée.
- [x] PR ouvertes recensées ; aucune fusion arbitraire.

### B. Configuration

- [x] `netlify.toml` prêt (build, publish `dist`, garde, redirections, en-têtes, Edge Functions).
- [x] `.netlify/` ignoré ; `.netlify/state.json` non versionné.
- [x] Repli de vérification vers l'ancien site retiré du workflow.
- [x] Script de bascule corrigé pour conserver tous les anciens sites refusés.
- [x] `netlify.site.conf` basculé sur le nouveau Site ID (`388937f9-…`), ancien site `sorahnex` ajouté aux refus, politique `auto-main` déclarée.

### C. Infrastructure

- [x] Supabase `xbuuhfwobrafcbgtdgjx` correctement référencé.
- [x] Edge Functions requises recensées avec leurs versions.
- [x] Migrations vérifiées ; aucune migration en attente identifiée.
- [x] Stockage et RLS préservés.
- [x] 218 modèles publiés et activés, 14 catégories, tarifs inchangés.
- [ ] CORS et Auth Supabase à compléter avec la nouvelle origine au moment de la bascule.

### D. Tests

- [x] Installation, typecheck, typecheck Edge, imports Edge, artefacts et build local.
- [x] Garde Netlify testée en local (refus par défaut, site inconnu refusé).
- [x] Suite de tests exécutée (voir §5).
- [ ] Aucun test restant en échec (voir §5).

### E. Nouveau Netlify

- [ ] Compte et équipe identifiés.
- [ ] Projet cible créé (un seul) ou Site ID fourni.
- [ ] Dépôt à connecter confirmé : `SaaS-UGC`, branche `main`.
- [ ] Variables `VITE_*` et `VYORA_BUILD_ENABLED=true` déclarées.
- [ ] Deploy Previews et branch deploys désactivés.
- [ ] Variable GitHub `SORAHNEX_SITE_URL` définie.

### F. Déploiement

- **Déploiements effectués pendant cette mission : 0.**
- **Deploy Previews / builds distants : 0.**
- **Générations ou jobs payants : 0.**
- **État : prêt à déployer, bloqué par l'absence d'accès au nouveau compte et de son Site ID.**
- **Dernière action requise avant publication :** créer/identifier le site sur le
  nouveau compte, relever son Site ID, son nom et son URL, puis exécuter la
  procédure ci-dessous et donner l'autorisation explicite de déployer.

---

## 8. Procédure finale — premier déploiement automatique sur `main`

La bascule d'identité et la politique `auto-main` sont faites dans le dépôt
(PR vers `main`). Il reste à configurer le nouveau site, puis à fusionner une
mise à jour sur `main` pour publier automatiquement.

1. **Déclarer sur le nouveau site** (Site configuration → Environment
   variables) :
   - `VITE_SUPABASE_URL` = `https://xbuuhfwobrafcbgtdgjx.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = clé `sb_publishable_…` du projet
   - `VITE_SITE_URL` = `https://saas-ugc-sorahnex.netlify.app` (confirmer l'URL
     exacte dans Site configuration → General → Domains ; sans `/` final)
   - `VYORA_BUILD_ENABLED` = `true`
   Ne **pas** déclarer `SORAHNEX_DEPLOY_AUTHORIZED` ni
   `SORAHNEX_DEPLOY_AUTHORIZED_NAME` (politique `auto-main`).
2. **Désactiver Deploy Previews et branch deploys** (Site configuration → Build
   & deploy → Deploy contexts) : la garde les refuse déjà, c'est une ceinture en
   plus. Branche de production : `main` uniquement.
3. **Mettre à jour Supabase** avec la nouvelle origine : quatre secrets CORS
   (`VYORA_ALLOWED_ORIGINS`, `STORE_IMPORT_ALLOWED_ORIGINS`,
   `BUSINESS_GROW_ALLOWED_ORIGINS`, `VYORA_PAYMENTS_ALLOWED_ORIGINS`), en
   conservant les anciennes origines, et Auth (`site_url` + ajout à
   `uri_allow_list` complète). Vérifier au préalable les secrets signalés au
   §3.3.
4. **Définir la variable GitHub** `SORAHNEX_SITE_URL` =
   `https://saas-ugc-sorahnex.netlify.app` (Settings → Secrets and variables →
   Actions → Variables).
5. **Fusionner dans `main`** (la PR de bascule, ou toute mise à jour
   normale). Dès que `main` contient `netlify.site.conf` avec
   `POLITIQUE_DEPLOIEMENT=auto-main`, le déploiement de production part seul :
   `ignore` laisse passer, `netlify-build-guard.sh` autorise, `npm ci` et
   `vite build` s'exécutent. Coût : 15 crédits.
6. **Surveiller le journal** : `garde ignore: build autorise`, puis
   `GARDE NETLIFY — build autorisé : site 388937f9-… (saas-ugc-sorahnex),
   branche main, politique auto-main`.
7. **Vérifier** : le HTML servi contient `vyora-revision` = SHA de `main` ;
   `VYORA_SITE_URL=https://saas-ugc-sorahnex.netlify.app node scripts/verify-production.mjs`
   retourne 0 ; exécuter `docs/NETLIFY_POST_DEPLOY_SMOKE_TEST.md`.
8. Ne supprimer ni l'ancien site ni les anciens secrets avant validation
   complète du nouveau site. Retirer les anciennes origines CORS seulement
   après cette validation.

---

## 9. Ce qui reste à faire avant le premier déploiement automatique

1. Déclarer sur le nouveau site `VITE_SUPABASE_URL`,
   `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SITE_URL` et
   `VYORA_BUILD_ENABLED=true` (sans les deux variables temporaires).
2. Désactiver Deploy Previews et branch deploys sur le nouveau site.
3. Mettre à jour Supabase (Auth + CORS) avec la nouvelle origine.
4. Définir la Variable GitHub `SORAHNEX_SITE_URL`.
5. Fusionner la PR de bascule dans `main` : c'est elle qui déclenche le premier
   déploiement de production (15 crédits). Aucune activation manuelle
   supplémentaire n'est nécessaire.

---

## 10. Accès et informations nécessaires (état au 2026-12-21)

| # | Accès / information | Statut | Sert à | Où le prendre |
| --- | --- | --- | --- | --- |
| 1 | Compte Netlify **nouveau** (identifiants ou ajout comme membre) | **Manquant** | Créer et administrer le site | Netlify → Team → Members → Invite |
| 2 | Nom de l'**équipe** Netlify | **Manquant** | Vérifier le pool de crédits et éviter un mélange d'équipes | Netlify → Team settings → General |
| 3 | **Site ID** du nouveau site (UUID) | **Connu :** `388937f9-75b8-4ace-ad9b-d43b14f251c9` | `SITE_ID` dans `netlify.site.conf` | Site configuration → General → Site ID |
| 4 | **Nom exact** du site | **Connu :** `saas-ugc-sorahnex` | `SITE_NAME` dans `netlify.site.conf` | Site configuration → General → Site name |
| 5 | **URL publique** exacte (`https://<nom>.netlify.app`, sans `/` final) | À confirmer : `https://saas-ugc-sorahnex.netlify.app` | `VITE_SITE_URL`, CORS, Auth, `SORAHNEX_SITE_URL` | Site configuration → General → Domains |
| 6 | Droit de modifier les **variables d'environnement** du site | À faire | Déclarer `VITE_*` et `VYORA_BUILD_ENABLED=true` (sans les variables temporaires) | Netlify → Site configuration → Environment variables |
| 7 | Droit **GitHub** : écrire une branche, ouvrir/fusionner une PR vers `main` | À confirmer | Fusionner la bascule `netlify.site.conf` | `ibrahimdiango514/SaaS-UGC` |
| 8 | Droit **GitHub** : modifier les Variables d'Actions | À confirmer | Définir `SORAHNEX_SITE_URL` | Settings → Secrets and variables → Actions → Variables |
| 9 | Droit **Supabase** : secrets Edge Functions + Auth URL Configuration | À confirmer | Ajouter la nouvelle origine (CORS + `site_url`/`uri_allow_list`) | Projet `xbuuhfwobrafcbgtdgjx` (accès propriétaire) |
| 10 | Décision sur les secrets de paiement / IA à contrôler (§3.3) | À confirmer | Paiement et assistants | Supabase → Edge Functions → Secrets |

Les points 3 et 4 sont connus : `netlify.site.conf` est basculé sur ce site.
Sans les points 5 à 9, le premier déploiement automatique ne peut pas être
validé.

### 10.1 Vérification en lecture seule des origines, de l'Auth et des secrets

Aucune de ces valeurs n'a été modifiée. Elles sont à contrôler puis à compléter
**au moment de la bascule**, avec accord :

- **Les quatre origines CORS** (secrets Edge Function, séparés par des virgules,
  origines complètes `https://…`, sans `/` final ni joker) :
  `VYORA_ALLOWED_ORIGINS`, `STORE_IMPORT_ALLOWED_ORIGINS`,
  `BUSINESS_GROW_ALLOWED_ORIGINS`, `VYORA_PAYMENTS_ALLOWED_ORIGINS`.
  - Les trois premiers existaient au relevé du 2026-12-19 ; `VYORA_PAYMENTS_ALLOWED_ORIGINS`
    était absent et doit être créé avec la nouvelle origine.
  - Action cible : **ajouter** la nouvelle origine et **conserver** les
    anciennes pendant la transition.
- **Auth Supabase (GoTrue)** : `site_url` → nouvelle origine ; `uri_allow_list`
  → reprendre la liste complète existante et y ajouter
  `https://<nouveau-site>.netlify.app/**` (l'API remplace toute la liste).
- **Secrets de paiement à contrôler** : `VYORA_SASPAY_SECRET_KEY`,
  `VYORA_SASPAY_WEBHOOK_SECRET`, `SASPAY_SECRET_KEY`, `SASPAY_WEBHOOK_SECRET`.
  Le relevé du 2026-12-19 ne montrait pas `VYORA_SASPAY_*` ; vérifier leur
  présence réelle avant d'ouvrir le paiement. Ne rien inventer.
- **Secrets IA / assistants à contrôler** : `MUAPI_API_KEY` (présent),
  `FREE_LLM_API_KEY`, `FREE_LLM_API_BASE_URL`, `BUSINESS_GROW_<FOURNISSEUR>_API_KEY`
  (absents du relevé). Aucune clé n'est à créer sans décision explicite.
- La vérification se fait par **lecture seule** (`supabase secrets list` ou
  console Edge Functions → Secrets ; `get_auth_config` ou Authentication → URL
  Configuration). Aucune commande d'écriture n'est lancée pendant la préparation.

---

## 11. Commandes exécutées et contrôles locaux (2026-12-21)

```sh
# 1. Bascule d'identité (script prévu)
sh scripts/netlify-autoriser-site.sh 388937f9-75b8-4ace-ad9b-d43b14f251c9 saas-ugc-sorahnex

# 2. Contrôle de la configuration
grep -E '^(SITE_ID|SITE_NAME|POLITIQUE_DEPLOIEMENT|ANCIEN_SITE_ID|ANCIEN_SITE_NAME)=' netlify.site.conf

# 3. Nouveau site sur main, politique auto-main, SANS variable temporaire
SITE_ID=388937f9-75b8-4ace-ad9b-d43b14f251c9 SITE_NAME=saas-ugc-sorahnex \
BRANCH=main VYORA_BUILD_ENABLED=true sh scripts/netlify-build-guard.sh
# -> code 0 : build autorisé ... politique auto-main

# 4. Ancien site sorahnex -> refus
SITE_ID=78ab3ad8-0541-40f6-927c-b049c605b2f7 SITE_NAME=sorahnex BRANCH=main \
VYORA_BUILD_ENABLED=true sh scripts/netlify-build-guard.sh
# -> code 1 : ANCIEN site

# 5. Deploy Preview / branche secondaire -> refus
SITE_ID=388937f9-75b8-4ace-ad9b-d43b14f251c9 SITE_NAME=saas-ugc-sorahnex \
BRANCH=main CONTEXT=deploy-preview VYORA_BUILD_ENABLED=true \
sh scripts/netlify-build-guard.sh
# -> code 1 : contexte refusé

# 6. Test ciblé complet de la garde
npx vitest run tests/netlify-deployment-guard.test.ts
```

Configuration finale sur le nouveau site (Netlify → Site configuration →
Environment variables) :

| Nom | Valeur |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://xbuuhfwobrafcbgtdgjx.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | clé `sb_publishable_…` du projet |
| `VITE_SITE_URL` | `https://saas-ugc-sorahnex.netlify.app` (à confirmer) |
| `VYORA_BUILD_ENABLED` | `true` |

Ne pas déclarer `SORAHNEX_DEPLOY_AUTHORIZED` ni
`SORAHNEX_DEPLOY_AUTHORIZED_NAME` : la politique `auto-main` n'en a pas besoin.

Étapes exactes pour le premier déploiement autorisé :

1. Déclarer les quatre variables ci-dessus sur le nouveau site.
2. Désactiver Deploy Previews et branch deploys (branche de production :
   `main`).
3. Mettre à jour Supabase (CORS + Auth) avec la nouvelle origine.
4. Définir la Variable GitHub `SORAHNEX_SITE_URL`.
5. Fusionner la PR dans `main` : le déploiement de production part seul
   (`ignore` -> `netlify-build-guard.sh` -> `npm ci` -> `vite build`, 15 crédits).
6. Contrôler le journal, le cachet `vyora-revision`, puis
   `VYORA_SITE_URL=https://saas-ugc-sorahnex.netlify.app node scripts/verify-production.mjs`.

---

## 12. Garanties de non-déploiement pendant cette mission (2026-12-21)

| Contrôle | Résultat mesuré le 2026-12-21 |
| --- | --- |
| `netlify.site.conf` modifié | Oui, par le script prévu : nouveau site `388937f9-…`, `sorahnex` ajouté aux anciens, politique `auto-main` |
| Garde sans variables (`netlify-ignore.sh`) | Annule, code 0 |
| Garde sans variables (`netlify-build-guard.sh`) | Refuse, code 1 |
| Nouveau site + `main` + `VYORA_BUILD_ENABLED=true` (sans variable temporaire) | Autorise (politique `auto-main`), aucun déploiement déclenché depuis cet environnement |
| Ancien site `sorahnex` | Refusé (ancien site) |
| Autres anciens sites (`vyora-ugc`, `saas-ugc`) | Refusés |
| Site inconnu | Refusé |
| Branche autre que `main` | Refusée |
| Deploy Preview (`CONTEXT=deploy-preview`, ou `PULL_REQUEST` ≠ `false`) | Refusé |
| Production réelle (`CONTEXT=production`, `PULL_REQUEST=false`) | Acceptée (lue comme « pas de PR ») |
| `PREMIER_DEPLOIEMENT` actif | Non (retiré, ligne commentée) |
| Déploiements / builds distants / migrations / secrets modifiés | 0 |
| Accès Netlify / Supabase / GitHub disponible dans cet environnement | Aucun (`NETLIFY_AUTH_TOKEN`, `.netlify` absents) |

Le dépôt est prêt : seule la fusion sur `main` (après déclaration des variables
et de l'URL sur Netlify) déclenche le déploiement de production.
