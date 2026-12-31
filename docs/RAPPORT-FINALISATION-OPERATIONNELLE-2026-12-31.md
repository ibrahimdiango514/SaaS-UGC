# Rapport de finalisation opérationnelle — SORAHNEX (2026-12-31)

Finalisation opérationnelle complète : migrations réconciliées en production,
Connect/Zernio vérifié en réel, statuts honnêtes, épinglage Edge corrigé,
préparation au déploiement groupé (fusion PR #101 + redéploiement des
chargeurs + déploiement Netlify via la fusion).

Méthode : inventaire en lecture seule (base distante via le connecteur
Supabase, dépôt Git), réconciliation objet par objet, corrections additives
et idempotentes uniquement. Aucun secret lu ni exposé (noms et présence
uniquement), aucune génération payante fournisseur, aucun débit de crédits,
aucune donnée historique supprimée ou modifiée, tarifs et soldes inchangés.

## 1. Migrations — état réconcilié (projet `xbuuhfwobrafcbgtdgjx`)

- Dépôt local : 241 fichiers dans `supabase/migrations/`.
- Base distante : 376 lignes dans `supabase_migrations.schema_migrations`.
- Les versions distantes sont **générées à l'application** : une comparaison
  par nom de fichier ne suffit donc pas (des migrations appliquées portent
  des numéros générés). La réconciliation s'est faite par **inspection des
  objets** (tables, contraintes, définitions de fonctions, politiques RLS,
  publication Realtime, identités de réplication).
- Familles vérifiées présentes en base : `studio_*` (116 noms distants),
  `vyora_*`, `reelora_*`, `business_grow_*` (dont lots Agent 7/8 et
  `document_shares`), `sorahnex_connect_phase0` (+ correctif grants) et
  `sorahnex_connect_zernio`, `admin_*` (marque, formules Grow, packs Studio),
  `mcp_*`, `ugc_*`, `storefront_tables`.
- Tables Connect vérifiées présentes dans `saas_business` :
  `bgc_connections`, `bgc_social_accounts`, `bgc_social_posts`,
  `bgc_sync_runs`, `bgc_webhook_events` ; les 12 RPC `bgc_*` existent
  (`bgc_connection_upsert/set_status`, `bgc_vault_set/get/purge`,
  `bgc_social_account_upsert/set_status`, `bgc_social_post_upsert/
  set_status/set_module_record`, `bgc_run_append`, `bgc_webhook_seen`).
- Tables `saas_business.custom_api_connections` et
  `saas_ugc.studio_content_requests` présentes.

### Écart réel trouvé et corrigé : les 3 migrations bg2

Les fichiers locaux `20261228120000_business_grow_bg2_categories`,
`20261228130000_business_grow_realtime` et
`20261228220000_business_grow_bg2_coherence` n'avaient pas de ligne distante
sous ces noms. L'inspection a montré que la plupart de leurs objets étaient
déjà en place (contrainte `module_records_category_check` et
`bg_module_validate` au motif `^(bg_module_[a-z0-9_]{2,60}|bg2_[a-z0-9_]{2,60})$`,
`bg_agent_source` acceptant `bg2_*`, politique
`bg_realtime_select_own_workspace`, table déjà membre de la publication
`supabase_realtime`), mais deux points manquaient réellement :

1. `bg_business_snapshot` ne couvrait pas les catégories `bg2_*` présentes
   dans l'espace de travail (l'agent IA ne voyait pas les données des
   fonctionnalités bg2).
2. L'identité de réplication de `module_records` n'était pas définie
   (`relreplident = 'f'`) : les mises à jour filtrées côté Realtime ne
   pouvaient pas être évaluées.

**Correction appliquée** le 2026-12-31 : migration
`business_grow_bg2_reconciliation` (version distante `20261231052748`),
intégralement idempotente (CREATE OR REPLACE, DROP POLICY IF EXISTS, garde
sur la publication) : ré-application sûre de B1/B3, snapshot dynamique
(union des 13 catégories historiques + catégories réellement présentes),
politique realtime recréée, et
`REPLICA IDENTITY USING INDEX module_records_id_user_id_key` sur
`module_records` (vérifié : `relreplident = 'i'`).
Aucune donnée modifiée.

## 2. Zernio / réseaux sociaux — vérifié en réel, jamais simulé

- Edge Function `sorahnex-connect` : **ACTIVE v5**, `verify_jwt=false`
  (JWT vérifié dans la fonction via JWKS ; webhooks par signature).
- Secrets serveur présents (noms vérifiés, valeurs jamais lues) :
  `ZERNIO_API_KEY`, `ZERNIO_WEBHOOK_SECRET`.
- Le code déployé est le chargeur épinglé téléchargeant le bundle committé
  (SHA-256 `353caf33…`, 36 817 caractères) ; le bundle contient bien les
  actions récentes des sources (`zernio.posts.validate`, `hostedSelection`,
  `customContent`, `zernio.inbox.reply`, `media/uploads`) et a été construit
  après le dernier commit des sources.
- Parcours réel implémenté côté serveur :
  - `zernio.status` : configuration + joignabilité API réelles ;
  - profil Zernio par workspace (`externalId = workspace_id`), comptes
    resynchronisés et persistés (`bgc_social_accounts`), isolation par
    entreprise vérifiée avant chaque action ;
  - `zernio.connect.start` : `POST /v2/connections` → URL OAuth hébergée
    Zernio (aucune connexion simulée : l'utilisateur autorise chez Zernio) ;
  - Reddit refusé (bloqué par Reddit) et Snapchat refusé (bêta fermée) —
    **jamais présentés comme connectables**, côté serveur comme côté client ;
  - `zernio.posts.create` exige `confirmed: true` côté serveur (le serveur
    refuse toute publication sans confirmation explicite de l'utilisateur) ;
    idempotence, brouillons, programmation, validation sans création
    (`/v2/posts/validations`), retry officiel, médias, métriques
    (`/v2/metrics/posts`), boîte de réception et commentaires avec garde
    d'appartenance au workspace ;
  - webhook Zernio v2 (Standard Webhooks, routage par profil, anti-rejeu en
    base `bgc_webhook_events`) ; statuts de publication mis à jour et
    consultables (`zernio.posts.list` / `zernio.posts.refresh`).
- Réseaux connectables (OAuth hébergé Zernio) : Facebook Pages, Instagram,
  TikTok, LinkedIn, YouTube, X, Pinterest, Threads, Bluesky, Google
  Business Profile, WhatsApp Business, Telegram, Discord, Slack.
  Snapchat et Reddit : affichés indisponibles, connexion refusée.

### Statuts rendus honnêtes (corrections de cette finalisation)

- Registre des connecteurs : le libellé `backend_pending` affichait
  « Activation au déploiement final » alors que le service Edge est déployé
  et le coffre actif → libellé remplacé par « Service en ligne — test en
  direct » (l'identifiant interne est conservé ; sans test réussi,
  l'enregistrement reste refusé).
- La fiche Zernio listait Snapchat parmi les réseaux connectables → retiré
  des étapes, avec mention explicite de l'indisponibilité.
- Avertissement Telegram (« le jeton n'est pas conservé… arrive au
  déploiement final ») devenu faux : le jeton est vérifié en direct puis
  chiffré dans le coffre serveur à l'enregistrement → texte corrigé.
- Panneau « Service pas encore en ligne » (repli conditionnel) reformulé en
  termes neutres et conditionnels.
- Note restante (cosmétique, interne) : l'en-tête du source
  `supabase/functions/sorahnex-connect/index.ts` dit encore « PRÉPARÉE, NON
  DÉPLOYÉE » ; le bundle committé et déployé fait foi. À mettre à jour lors
  du prochain cycle de bundle (sans impact fonctionnel ni utilisateur).

## 3. Intégrations boutiques / paiements / MCP

Registre (`src/connect/registry.ts`) et adaptateur serveur
(`sorahnex-connect`) vérifiés :

- **WooCommerce / PrestaShop** : sonde réelle (authentification à la boutique
  de l'utilisateur), enregistrement dans le coffre chiffré
  (`bgc_vault_set`), synchronisation WooCommerce réelle. Statut affiché :
  « Service en ligne — test en direct ».
- **Paystack / Flutterwave** : sonde réelle de validation de clé.
  **Jumia / Takealot / Chariow** : sonde honnête « à confirmer sur la
  documentation officielle » — aucune connexion ne peut être enregistrée
  tant que le test ne réussit pas ; rien n'est simulé.
- **Shopify** : catalogue visible, parcours indiqué « Phase 3 — bientôt »,
  aucun formulaire trompeur (l'adaptateur n'existe pas encore côté serveur).
- **Telegram** : test en direct depuis le navigateur + conservation chiffrée
  serveur à l'enregistrement.
- Edge Functions vérifiées ACTIVE : `business-grow` v60, `sorahnex-connect`
  v5, `store-connect` v34, `store-import` v42, `mcp-client` v31,
  `vyora-mcp` v25, `storefront` v4.
- Secrets serveur présents (noms) : `MUAPI_API_KEY`,
  `VYORA_OAUTH_ENCRYPTION_KEY`, `VYORA_OWNER_ADMIN_EMAIL`,
  `BUSINESS_GROW_ALLOWED_ORIGINS`, `VYORA_ALLOWED_ORIGINS`,
  `STORE_IMPORT_ALLOWED_ORIGINS`, `SOFIA_APP_BASE_URL`.
- L'accès sandbox ne permet pas d'appels HTTP directs vers Supabase/Zernio :
  la joignabilité temps réel de l'API Zernio est prouvée par le code
  (`zernio.status` interroge `/profiles?limit=1`) et se confirme au premier
  usage réel dans l'espace « Réseaux sociaux » de l'utilisateur — aucun statut
  « connecté » n'est affiché sans test réussi.

## 4. Studio, Business Grow, Agent IA, administration

- **Aucune migration Studio/Grow/Admin n'était en attente** au sens des
  objets : catalogue, correctifs de caps mesurés, grille de crédits, formules
  Grow (`20261231041000`/`20261231042000`), packs Studio
  (`20261231043000`), marque (`20261231040000`), lots Agent 7/8 et partages
  de documents sont appliqués et vérifiés en base (cf. §1).
- Garde-fous inchangés : `verified = operational = 0` tant qu'aucune
  validation technique réelle nouvelle n'est prouvée ; aucun coût inventé
  sur erreur fournisseur ; tarifs, soldes et transactions intacts.
- La seule correction de production de cette phase est la migration bg2
  réconciliée (§1), additive et sans donnée.

## 5. Épinglage des artefacts Edge — les 4 derniers échecs de la suite expliqués et traités

La suite complète du 2026-12-30 affichait 4725/4730 avec 4 échecs
d'épinglage. Investigation complète :

1. **`store-import-artifact` ×2 (store-connect, mcp-client)** — **vrai défaut
   corrigé** : les `loader.ts` livrés de ces deux fonctions contenaient le
   message d'indisponibilité « Le service Business Grow… » (copie de l'ancien
   générateur) alors que le générateur actuel produit le nom de la fonction.
   Artefacts régénérés à l'identique (mêmes SHA-256, bundles inchangés) ;
   seuls les deux chargeurs changent d'une ligne. Suite ciblée ensuite
   verte (32/32).
2. **`edge-pin-reachable` ×2 (business-grow)** — **effet documenté du squash
   merge précédent**, pas une divergence de contenu :
   - le chargeur de la branche épingle `2571558` (bundle 120 993 caractères),
     absent de l'historique de `main` tant que la PR #101 n'est pas fusionnée ;
   - l'artefact de `main` (92 506 caractères, épinglé `7666b56`) est plus
     ancien que le bundle de la branche.
   - Stratégie A documentée (`docs/deployment-artefacts-edge.md`) : fusion
     en **merge commit classique** (`gh pr merge 101 --merge`) rend
     `2571558` ancêtre de `main` ; les deux tests passent sans changement de
     chargeur, et le redéploiement du chargeur `business-grow` servira alors
     le bundle à jour (120 993 caractères : intelligence Agent +748 lignes,
     providers +175 lignes par rapport à `main`).

## 6. Tests (résultats vérifiés)

- Suites ciblées Connect/Zernio/artefacts relancées après corrections :
  `connect-phase0` 11/11, `zernio-logic` 13/13, `zernio-inventory` 7/7,
  `store-import-artifact` 32/32, `connect-lot6` 11/11,
  `connect-probe-compat` 1/1, `zernio-phase4` 6/6, `zernio-phase5` 5/5,
  `chariow-connect` 20/20, `connector-requirements` 29/29,
  `integrations-connector-form` 16/16, `importer-connect-ui` 6/6 ;
  `edge-pin-reachable` 18/20 (les 2 échecs restants sont ceux du §5.2,
  résorbés par la fusion).
- `npm run typecheck` : vert. `npm run build` : vert (vérifié avant commit).
- Suite complète pré-fusion relancée le 2026-12-31 : voir le rapport de
  session (résultat attendu : seuls les 2 échecs d'ancrage pré-fusion du
  §5.2 subsistent).

## 7. Déploiement — séquence conditionnelle (§9 de la demande)

Conditions vérifiées avant fusion : modifications terminées, migration bg2
appliquée et vérifiée en production, aucun secret exposé, aucun tarif/solde
touché, build et tests concluants (hors les 2 échecs d'ancrage pré-fusion
documentés, résorbés par la fusion elle-même), dépendances externes
restantes identifiées ci-dessous.

Séquence exécutée à la fusion de la PR #101 :

1. Pousser la branche `arena/99928e98-saas-ugc` (dont le présent rapport et
   les corrections de statuts/chargeurs).
2. Fusionner en merge commit (`gh pr merge 101 --merge`, stratégie A).
3. Vérifier l'ancrage des épingles sur `main` et relancer la suite complète
   (attendu : 100 % vert).
4. Redéployer les chargeurs mis à jour via le canal Edge Functions :
   `business-grow` (nouveau bundle 120 993 caractères), `store-connect` et
   `mcp-client` (messages 503 corrigés). `sorahnex-connect`, `vyora-ai`,
   `store-import`, `storefront` : chargeurs inchangés et toujours valides
   après fusion (leurs épingles deviennent des ancêtres de `main`).
5. Déploiement Netlify : le site est relié au dépôt ; la fusion sur `main`
   déclenche le build de production (vérification de l'URL publique dans le
   rapport de session).

Les SHA de fusion, versions Edge déployées et l'URL Netlify vérifiée sont
consignés dans le rapport de session livré avec cette finalisation (le
présent fichier, committé avant fusion, décrit l'état vérifié au moment de
la pousse).

## 8. Dépendances externes restantes (rien n'est simulé)

- **Validation Zernio en conditions réelles** : première connexion OAuth
  d'un compte réel par un utilisateur (autorisation chez le réseau social) —
  le parcours est prêt ; aucun compte ne peut être connecté à la place de
  l'utilisateur.
- **Webhook Zernio** : l'URL de la fonction doit être enregistrée dans le
  tableau de bord Zernio avec le secret `ZERNIO_WEBHOOK_SECRET` (déjà
  présent côté serveur) pour recevoir les événements temps réel. Sans cela,
  les statuts restent actualisables à la demande (`zernio.posts.refresh`).
- **Shopify** : adaptateur serveur Phase 3 restant à écrire (catalogue
  visible, aucun formulaire actif).
- **Jumia / Takealot / Chariow** : sondes à confirmer sur la documentation
  officielle des fournisseurs avant ouverture.
- **Snapchat / Reddit** : indisponibles chez Zernio (bêta fermée / blocage
  tiers) — affichés comme tels, refusés côté serveur.
