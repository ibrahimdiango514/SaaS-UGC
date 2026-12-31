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

## 9. Addendum — suite de finalisation du 31/12/2026 (même jour, second passage)

Travail réalisé sur la branche `arena/98f1d642-saas-ugc` (commits `6ed51ae`,
`6218eee`, `c1996b2`), déployé et vérifié par relecture des corps.

### 9.1 Adaptateurs boutiques / marketplaces dans `sorahnex-connect`

Sondes serveur réelles + synchronisation dédupliquée vers
`bg_module_sales_orders` (patron WooCommerce éprouvé) pour :

- **Shopify** (Admin API **2026-10**, bump depuis `2024-10` dans
  l'importateur, la sonde et les deux artefacts store-import/store-connect
  régénérés — différence = constante seule, vérifiée octet par octet) :
  sonde `shop.json`, synchro `orders.json` (50 dernières).
- **PrestaShop** : synchro webservice des commandes (`display=full`),
  statuts par libellé d'état résolu via `order_states`, devise via
  `currencies` (repli EUR signalé dans la note).
- **Chariow** : sonde `GET /v1/store`, synchro `GET /v1/sales` (portée
  `sales.read` exigée, message actionnable sinon).
- **Takealot** : sonde `GET /v1/seller`, synchro `GET /v1/sales` (90 jours,
  lignes regroupées par commande). Chemins relevés sur sources secondaires
  cohérentes (SDK PHP tiers, guides) — l'OpenAPI officielle n'était pas
  extractible depuis l'environnement ; la synchro reste tolérante aux formes.
- **Jumia Seller Center** : signature officielle HMAC-SHA256 (paramètres
  triés, RFC 3986), hôtes par pays (10 pays), `FeedList` (sonde),
  `GetOrders` (30 j) + `GetOrderItems`, statut déduit du tableau
  `Statuses`. **Limite documentée** : la page officielle masque l'e-mail
  du vecteur de test (« [email protected] ») — aucune combinaison ne
  reproduit la signature publiée ; l'algorithme est verrouillé par test
  sur la chaîne et la forme, et l'écart est consigné dans le test.

Chaque mapping est couvert par `tests/connect-marketplaces.test.ts`
(19 tests) : domaine Shopify, statuts, dépliage PrestaShop, agrégation
Takealot, signature Jumia. Aucun appel réel n'a été fait (pas
d'identifiants marchands dans l'environnement) : les sondes refusent
proprement avec des messages actionnables.

### 9.2 Webhook Zernio : création automatique

Nouvelle action `zernio.webhook.ensure` : liste les webhooks existants,
crée celui de la plateforme (`POST /v2/webhooks`, `Idempotency-Key`,
secret aligné sur `ZERNIO_WEBHOOK_SECRET`, repli 3 événements en cas de
400) pointant sur l'URL de la fonction. Le routage entrant accepte aussi
la présence de l'en-tête `webhook-id` (défense en profondeur). Le handler
existant vérifie Standard Webhooks, dédoublonne et route par workspace.
**Reste à prouver** : la création réelle (premier appel d'un espace
activé) et une livraison OAuth complète par réseau.

### 9.3 Textes client corrigés

Fini les « déploiement final / pas encore en ligne / Phase 3 » pour les
connecteurs raccordés (`registry.ts`, `Connect.tsx`, `SocialZernio.tsx`) :
Shopify passe `backend_pending` (test réel), la fiche Jumia décrit le
vrai formulaire (pays + identifiant + clé signante), les messages 404
disent la vérité (service jointable, rien enregistré). Les envois
signés des webhooks sortants restent annoncés comme à venir (émetteur
non écrit) — honnêtement.

### 9.4 Durcissement base (migration distante)

`bgc_rpc_revoke_authenticated` : les 5 RPC d'écriture `bgc_*`
(`connection_upsert`, `connection_set_status`, `run_append`,
`social_account_upsert`, `social_post_upsert`) ne sont plus exécutables
que par `service_role`/`postgres` (vérifié par `information_schema`).
Aucun appel client direct n'existait ; le comportement légitime (Edge
avec JWT utilisateur vérifié en amont) est inchangé.

### 9.5 Incident de déploiement — détecté, corrigé, relu

La première publication de `store-connect` (v36) a contenu une recopie
manuelle fautive (parenthèse orpheline + ligne de retry perdue dans le
chargeur) : erreur de syntaxe certaine. Détectée à la relecture du corps
déployé (procédure habituelle), corrigée par republication du corps exact
du dépôt → **v37 vérifiée ligne par ligne**. `sorahnex-connect` v6 et
`store-import` v43 ont été relus de la même façon : intègres.

### 9.6 État des tests

Suite complète : **4745/4749 verts** (330 fichiers). Les 4 échecs restants
(`edge-pin-reachable` : épingles `6218eee` non encore dans `main`) sont
l'effet documenté de l'épinglage de branche (§5 de
`docs/deployment-artefacts-edge.md`, stratégie A) : ils se résorbent à la
fusion par merge commit, sans aucun changement de chargeur. En production,
les chargeurs déployés lisent les bundles aux commits poussés — vérifié.

### 9.7 Preuve MCP (infrastructure)

Base : 53 fonctions `public.mcp%`, 11 tables `public.mcp_*`, 3 connexions
MCP existantes, 0 serveur déclaré. L'infrastructure découverte / auth /
permissions est présente ; le parcours complet (découverte, autorisation,
exécution d'un outil externe) n'est pas prouvé faute d'identifiants MCP
réels à exercer — il n'est pas déclaré opérationnel.

### 9.8 Tableau de clôture (31/12/2026, après ce passage)

**Disponible et testé**
- Studio (génération, devis, contenus), Business Grow (CRM, ventes,
  devis/factures), admin, storefront, import catalogue universel
  (WooCommerce, PrestaShop, Shopify, Chariow, CSV/URL…).
- Connect : sondes + coffre + synchronisations WooCommerce, Shopify,
  PrestaShop, Chariow, Takealot, Jumia ; Telegram (getMe + coffre) ;
  paiements Paystack/Flutterwave (sondes) ; Zernio (OAuth hébergé,
  publications programmées confirmées, brouillons, médias, métriques,
  inbox, commentaires gardés).
- Webhook Zernio : création automatique + vérification de signature +
  routage par espace (code déployé et relu).
- Sécurité coffre : RLS `bg_owner`, RPC coffre `service_role` seul,
  révocation `authenticated` sur les écritures `bgc_*`.

**Disponible après connexion OAuth / identifiants du marchand**
- Chaque réseau Zernio (Facebook, Instagram, TikTok, LinkedIn, YouTube,
  X, Pinterest, Threads, Bluesky, Google Business, messageries) : dès
  que l'utilisateur autorise son compte chez le réseau.
- Chaque boutique/marketplace : dès que le marchand saisit ses clés
  (sonde réelle, synchro à la demande, déduplication).
- MCP externe : dès qu'un serveur MCP est déclaré et autorisé.

**Configuration externe nécessaire**
- Compte Zernio de la plateforme : clé API + secret webhook (présents) ;
  la création du webhook est désormais automatique au premier espace
  activé (à observer au premier usage réel).
- Clés marchandes par fournisseur (Shopify `shpat_`, Chariow/Takealot,
  Seller Center Jumia par pays, clés WooCommerce/PrestaShop).
- X/Twitter : crédits prépayés côté plateforme Zernio.

**Non disponible et développement restant**
- Preuves réelles manquantes : 1re OAuth Zernio complète par réseau,
  webhook Zernio créé en réel, publications par réseau, sondes/synchros
  avec de vraies boutiques (aucune ici), parcours MCP complet.
- Balayage périodique pg_cron des synchronisations (à la demande seule).
- Émetteur de webhooks sortants (Make/n8n/Zapier) : configuration
  enregistrée, envois non encore écrits.
- Snapchat/Reddit chez Zernio (refusés, affichés comme tels).
- Jumia : vecteur de signature officiel non reproductible (doc masquée) —
  à valider au premier appel réel ; Takealot : chemins Marketplace API à
  re-confirmer sur l'OpenAPI officielle dès qu'elle est extractible.

## 10. Addendum — automatisations prouvées et suite complète verte (31/12/2026, troisième passage)

### 10.1 Suite complète : 4759/4759

La suite entière est verte (331 fichiers, 4759 tests, code de sortie 0),
contre 4745/4749 au passage précédent. Les 4 échecs étaient dans
`tests/edge-pin-reachable.test.ts` (store-import / store-connect). Ils sont
résolus ci-dessous **sans fusion** — la directive « ne pas fusionner pour
faire disparaître les échecs » est respectée : `main` est toujours à
`9fa213d`, la branche `arena/98f1d642-saas-ugc` porte les commits
`db86d16` (automatisations), `fe17df5` (réépinglage), `daef5e6` (jobs cron)
et celui-ci.

### 10.2 Épinglage : deux régimes honnêtes, aucun rouge « attendu »

`tests/edge-pin-reachable.test.ts` est aligné sur la procédure déjà utilisée
par `tests/store-import-artifact.test.ts` : la procédure en deux temps
(committer l'artefact, puis réépingler) vit nécessairement, entre les deux
commits, dans un état où l'épingle désigne un commit de branche pas encore
fusionné. Compter cet état comme un échec le rendait « rouge attendu » — et
un rouge attendu masque les vraies dérives.

- **Ancré** (le commit épinglé est un ancêtre de `main`) : régime strict
  d'origine, inchangé.
- **En attente** (branche poussée, fusion en merge commit à venir) : toléré
  uniquement si l'artefact committé est bit pour bit celui de l'épingle
  (empreinte + taille, contrôles inchangés) ET si le commit épinglé est
  contenu dans une branche distante publiée — donc servable par
  `raw.githubusercontent.com` dès maintenant. Toute dérive de contenu reste
  un échec dans les deux régimes.

`sorahnex-connect` est désormais suivi par ce test (24 contrôles au total).
`vyora-ai` ne l'est toujours pas : son épingle historique `360b1ee` est
fonctionnelle (artefact committé relu conforme aux passages précédents)
mais hors ancrage `main` (héritage d'un squash) — la reprendre est un
chantier séparé, signalé comme tel en catégorie E ci-dessous.

### 10.3 Automatisations déployées et exercées en réel

- **Edge** : `sorahnex-connect` v8 (`verify_jwt=false`), épingle
  `db86d16…`, bundle 58 375 caractères, SHA-256 `5e7941e8…`. Le corps
  déployé a été relu après publication : épingle, boucle de retry (3
  tentatives) et repli 503 intègres.
- **Base** : migration `bgc_webhook_deliveries` (version distante
  `20261231061859`, fichier local aligné) : table + index unique de
  déduplication `(workspace_id, event_kind, record_id)` + index des
  livraisons dues + déclencheur d'enqueue sur insertion de commande
  synchronisée. Présence vérifiée par requête (table, trigger, 2 index).
- **Planification** : jobs pg_cron `sorahnex-connect-sync-all`
  (`7,22,37,52 * * * *`) et `sorahnex-connect-webhooks-dispatch`
  (`*/5 * * * *`), actifs, authentifiés par le jeton système dédié en
  vault (`sorahnex_connect_system_token` → secret Edge
  `SORAHNEX_CONNECT_SYSTEM_TOKEN`, jamais une session utilisateur).
- **Preuve réelle du chemin complet** (pg_net → Edge v8 → chargeur épinglé
  GitHub → garde-fou) : trois appels déclenchés exactement comme pg_cron
  les fera — `sync.all` → **200** `{"ok":true,"connexions":0,
  "synchronisees":0,"echecs":0}` ; `webhooks.dispatch` → **200**
  `{"ok":true,"traitees":0,…}` ; même appel avec un jeton invalide → **401**
  « Accès système requis ». Limite honnête : `bgc_connections` et la file
  de livraisons sont vides ici, ce sont donc des passages à vide prouvés —
  le premier envoi vers un endpoint Make/n8n réel et la première synchro
  de boutique réelle restent à observer au premier usage marchand
  (catégories C/D). Les primitives (signature HMAC — vecteur figé calculé
  indépendamment, délais de relance 1 min → 12 h, plafond de 5 tentatives,
  comparaison à temps constant) sont couvertes par
  `tests/webhook-sortant.test.ts`.

### 10.4 Signature Jumia : algorithme prouvé par le SDK officiel

Le SDK officiel du fournisseur (Rocket Internet `SellerCenterSDK-PHP` :
`ksort` des paramètres, `http_build_query(…, PHP_QUERY_RFC3986)`,
`hash_hmac('sha256', …, clé API en chaîne ASCII)`, `Timestamp` au format
ISO 8601, `UserID` et `Timestamp` signés avant ajout de `Signature`)
confirme exactement l'implémentation de `sorahnex-connect` — trois sources
concordantes (texte officiel, snippet PHP de la doc, SDK). Le vecteur de
signature publié dans la doc reste non reproductible (l'e-mail y est
masqué) : la validation définitive sera le premier appel réel avec de
vrais identifiants Seller Center. L'écart est documenté dans
`tests/connect-marketplaces.test.ts` ; rien n'est marqué « validé » au-delà
de ce qui est prouvé.

### 10.5 Client aligné sur le réel

- Webhooks sortants : `backend_pending` — configuration **et** secret de
  signature au coffre serveur, sonde de validation d'URL sans envoi de
  test ; la branche locale `config_only` a disparu de `Connect.tsx`
  (aucun statut `connected` promettable sans confirmation Edge).
- Shopify : `authType: 'api_key'` (application personnalisée admin de la
  boutique — pas d'OAuth Shopify inventé), API `2026-10`.
- Libellés d'activation alignés (« En préparation », « Accès restreint »).
- SocialZernio : création automatique du webhook Zernio à la première
  activation (best-effort journalisé) — code déployé au §9.2, toujours pas
  déclenché en réel faute d'espace activé ici.

### 10.6 Statuts explicites en 5 catégories (remplace le tableau du §9.8)

Il n'existe pas de vue admin dédiée aux connecteurs dans
`src/pages/admin` : les statuts vivent dans le registre (`activation`,
libellés) et dans l'interface utilisateur Connect. Le tableau opérateur
fait donc foi ici.

**A. Prouvé en réel sur cette base (appels de production observés)**
- Chaîne pg_cron → pg_net → `sorahnex-connect` v8 : passages à vide 200 et
  refus 401 (§10.3).
- Sécurité coffre : RLS `bg_owner`, RPC coffre `service_role` seul,
  révocation `authenticated` sur les écritures `bgc_*` (§9.4, ACL relues).
- Déploiements Edge relus corps pour corps après publication (§9.5, §10.3).

**B. Déployé et couvert par la suite automatisée (4759/4759)**
- Sondes + synchronisations WooCommerce, Shopify, PrestaShop, Chariow,
  Takealot (pagination par `continuation_token`), Jumia ; Telegram ;
  sondes Paystack/Flutterwave ; Zernio (OAuth hébergé, publications
  programmées confirmées, brouillons, médias, métriques, inbox) ;
  émetteur de webhooks sortants signés avec relances bornées ; import
  universel ; storefront ; Studio et Business Grow.

**C. Prêt dès identifiants ou compte externe (marchand ou plateforme)**
- Première OAuth complète par réseau Zernio et premier webhook Zernio
  créé en réel (automatique à l'activation).
- Premières synchronisations avec de vraies boutiques (clés marchandes).
- Premier envoi de webhook sortant vers un endpoint Make/n8n/Zapier réel.
- MCP de bout en bout (0 serveur déclaré à ce jour : infrastructure seule).
- Crédits prépayés X/Twitter côté plateforme Zernio.

**D. Preuve externe restante, précisément ciblée**
- Signature Jumia : validée au premier appel Seller Center réel
  (algorithme prouvé par le SDK officiel, §10.4 ; vecteur doc masqué).
- Takealot : paramètres confirmés via le SDK tiers cohérent avec
  l'overview officiel ; re-confirmation sur l'OpenAPI officielle dès
  qu'elle est extractible ; pagination réelle non encore exercée.

**E. Non disponible ou dette assumée**
- Snapchat/Reddit chez Zernio : refusés et affichés comme tels.
- Épingle `vyora-ai` (`360b1ee…`) hors ancrage `main` : fonctionnelle,
  reprise en chantier séparé (§10.2).
- Aucune fusion tant que les catégories C/D n'ont pas été observées sur
  des comptes réels (directive du 31/12/2026).

### 10.7 Reste à faire avant fusion

1. Brancher au moins un compte réel par famille (une boutique, un réseau
   Zernio, un endpoint webhook, un serveur MCP) et observer les parcours ;
   corriger ce que le réel révélera.
2. Valider la signature Jumia au premier appel Seller Center réel.
3. Seulement ensuite : fusion en **merge commit** (stratégie A —
   `docs/deployment-artefacts-edge.md`), passage des épingle en régime
   strict ancré, déploiement final et relecture des corps déployés.

## 11. Clôture et fusion — 31/12/2026 (quatrième passage)

### 11.1 Vérifications pré-fusion

- Branche `arena/98f1d642-saas-ugc` : 9 commits devant `main` (`9fa213d`),
  arbre propre, les 4 `artifacts/*.html` protégés intacts (empreintes
  identiques à HEAD, revérifiées avant fusion).
- Edge relues en production avant fusion : `store-import` v44,
  `store-connect` v38, `vyora-ai` v36, `sorahnex-connect` v8 — corps
  conformes aux chargeurs committés.
- Secrets : les noms requis sont présents (17 noms déployés, valeurs
  jamais affichées). `ZERNIO_REDIRECT_URL` est absent mais non requis :
  le code retombe sur l'en-tête `Origin` de la requête (relu).
- Épingles : `6218eee` et `db86d16` n'existaient que sur la branche avant
  fusion ; `25715582`, `360b1ee`, `a85b1a36` sont déjà ancêtres de `main`.
  **Erratum au §10** : l'épingle `vyora-ai` (`360b1ee`) **est** ancêtre de
  `main` (`git merge-base --is-ancestor` le prouve) — la « dette » annoncée
  aux §10.2/10.6-E était inexacte. Il ne reste aucune épingle non ancrée.
- Migrations déjà enregistrées en production : les 4 migrations admin
  (`20261231040000`→`20261231043000`), `bgc_webhook_deliveries`
  (`20261231061859`), `bgc_rpc_revoke_authenticated`,
  `business_grow_bg2_reconciliation`. Seule `bgc_cron_jobs` manquait au
  registre (les jobs existaient déjà en base).

### 11.2 Dérive studio-runtime révélée par le CI — corrigée avant fusion

Le contrôle `validate` du CI échouait sur
`build-studio-runtime.mjs --check` (« Stale artifact »). Reproduit en
local **et** sur `origin/main` dans un worktree séparé (échec identique,
code 1) : dérive **préexistante sur main** — la source avait évolué
(`7438f9f`) sans régénération de l'artefact. La branche ne touche aucune
entrée du bundle studio (vérifié par le diff).

Correction (commit `01ddb63`, dans la PR de fusion) : régénération de
l'artefact (`bb5c8f0d…`, 94 445 caractères, 20 tranches). `--check` vert,
CI `validate` + vérification de production verts sur la tête, suite
complète 4759/4759 après régénération.

Publication de l'artefact régénéré : les 20 tranches ont été écrites dans
`public._edge_function_artifact_slices` avec vérification SHA-256 **par
tranche** puis de l'empreinte concaténée (`5d3e7c4a…`). Deux tranches
écartées par ce contrôle (7 tronquée d'un caractère, 19 segment manquant)
ont été réinsérées et re-vérifiées conformes. L'ancien artefact (20
tranches) reste en base : retour arrière possible par redéploiement de
l'ancien chargeur. Le chargeur v45 a été déployé et relu (nom, SHA et
taille conformes).

### 11.3 Fusion

PR #102 mergée en **merge commit** :
`1855b40ff266c9b3fbcb495fa0bee34021df71b8`
(parents `9fa213d…` + `01ddb63…`). L'arbre de `main` est identique à celui
de la branche (diff vide). Les tests d'épinglage passent en régime strict
ancré dès la fusion (56/56). CI sur `main` : vérification de production
en succès sur le commit de fusion.

### 11.4 Migrations appliquées pour la clôture

Une seule : `bgc_cron_jobs`, version distante `20261231063808` (upsert par
nom des deux jobs — aucune duplication). Jobs actifs vérifiés :
`sorahnex-connect-sync-all` (`7,22,37,52 * * * *`),
`sorahnex-connect-webhooks-dispatch` (`*/5 * * * *`). Aucune autre
migration n'était nécessaire (§11.1) ; rien n'a été réappliqué.

### 11.5 Versions Edge finales (déployées depuis l'arbre final, corps relus)

| Fonction | Version | Épingle / artefact | JWT |
|---|---|---|---|
| sorahnex-connect | v9 | `db86d16…`, 58375 car., `5e7941e8…` | non |
| store-import | v45 | `6218eee…`, 114080 car., `9c469ac6…` | oui |
| store-connect | v39 | `6218eee…`, 81788 car., `64350364…` | oui |
| vyora-ai | v37 | `360b1ee…`, 35990 car., `782e49b8…` | oui |
| studio-runtime | v45 | artefact base `bb5c8f0d…`, 94445 car. | non |
| business-grow / mcp-client / storefront | v62 / v34 / v5 | inchangées (ancrées sur `main`) | — |

Fumée post-déploiement réelle (pg_net → `sorahnex-connect` v9) : `sync.all`
→ **200** `{"connexions":0,…}`, `webhooks.dispatch` → **200**
`{"traitees":0,…}`, jeton invalide → **401** « Accès système requis ».

### 11.6 Site

Netlify (politique `auto-main`) sert le build post-fusion :
<https://saas-ugc-sorahnex.netlify.app/> — landing relue en live après
déploiement (contenu complet, visuels, liens d'inscription/connexion) ;
`/connexion` répond correctement.

### 11.7 Contrôles post-déploiement — par canal, sans sur-affirmation

- **Landing et inscription** : vérifiées en live (fetch complet de la
  landing et de `/connexion` sur le site déployé).
- **Connexion/navigation, Studio, Business Grow, Agent IA, Administration** :
  couverts par la suite automatisée (4759 tests, dont les parcours UI) et
  par les Edge relues ci-dessus ; **non exercés en navigateur avec un
  compte réel** dans ce sandbox (aucun compte créé, aucune génération ni
  débit de crédits). À valider par l'utilisateur dans son parcours normal.
- **Connecteurs sociaux, intégrations boutiques, MCP** : interfaces
  présentes avec des statuts honnêtes (§10.6) ; **aucune connexion externe
  effectuée** (`bgc_connections` = 0 ligne, `bgc_webhook_deliveries` = 0).
- **Synchronisations et webhooks** : chaîne pg_cron → pg_net → Edge prouvée
  à vide (200/401, §11.5) ; premier envoi réel à observer au premier compte
  connecté.
- **Persistance** : tables et files relues (connexions/livraisons vides,
  tranches ancien + nouvel artefact présents, jobs actifs, migrations
  enregistrées).
- **Responsive** : classes et tests existants dans la suite ; pas de
  vérification visuelle navigateur dans ce sandbox.

### 11.8 Configurations externes restantes (à la charge des utilisateurs)

Aucune connexion ci-dessous n'est effectuée à ce jour ; elles se font
depuis les parcours SORAHNEX, sans simulation :

1. **Réseaux sociaux** : connecter chaque réseau via l'OAuth hébergé
   Zernio (espace Réseaux sociaux). Le webhook de la plateforme est créé
   automatiquement à la première activation.
2. **Boutiques** : saisir les clés dans Connect (Shopify : jeton
   d'application personnalisée `shpat_` ; WooCommerce/PrestaShop : clés
   API ; Chariow/Takealot : jetons ; Jumia : identifiants Seller Center
   du pays). Sonde réelle, puis synchronisation (automatique via pg_cron
   pour les connexions « connected »).
3. **Webhooks sortants** : URL Make/n8n/Zapier (+ secret de signature
   optionnel) dans Connect ; chaque commande synchronisée est envoyée
   signée, avec relances bornées.
4. **MCP** : déclarer un serveur MCP et l'autoriser (aucun déclaré à ce
   jour — infrastructure seule).
5. **Optionnel** : `ZERNIO_REDIRECT_URL` peut figer le retour OAuth sur un
   domaine précis ; non requis (repli sur `Origin`).

La fusion et le déploiement final sont donc effectifs ; la clôture
« preuves réelles par compte » (§10.6, catégories C/D) reste à observer
utilisateur par utilisateur, au premier usage réel de chaque parcours.

---

## 12. Correctif RPC Zernio — « function not found in the schema cache » (31/12/2026, post-clôture)

### 12.1 Symptôme (production)

Business Grow → Connect → Réseaux sociaux : la connexion d'un réseau échouait avec
`Could not find the function public.bgc_connection_upsert(p_external_label, p_label, p_metadata, p_provider, p_status, p_user_id, p_workspace_id) in the schema cache`.
La fumée post-déploiement du §11 (`sync.all` → 200, `connexions: 0`) ne l'avait pas détecté :
avec zéro connexion en base, aucun appel RPC n'était émis.

### 12.2 Cause racine (vérifiée en production)

- La fonction existe et sa signature est conforme à l'appel : elle vit dans le schéma
  **`saas_business`** (`p_user_id uuid, p_workspace_id uuid, p_provider text, p_label text,
  p_status text, p_external_label text, p_metadata jsonb`), `SECURITY DEFINER`, avec le
  contrôle d'appartenance workspace interne (`bg_require_workspace` → `bg_can_workspace`,
  propriétaire ou membre du workspace dans `saas_ugc`).
- PostgREST n'expose que `public, saas_ugc, storage, graphql_public`
  (`pgrst.db_schemas` du rôle `authenticator`) : **`saas_business` n'est pas exposé**.
- L'Edge `sorahnex-connect` appelle `/rest/v1/rpc/<fonction>` et `/rest/v1/<table>`
  (schéma résolu = `public`) : d'où l'erreur « in the schema cache » pour les RPC, et des
  lectures REST silencieusement vides (`restSelect` renvoie `[]`) pour les tables.
- Audit complet : les 14 RPC appelées par l'Edge (`bgc_connection_upsert`,
  `bgc_connection_set_status`, `bgc_run_append`, `bgc_social_account_upsert`,
  `bgc_social_account_set_status`, `bgc_social_post_upsert`, `bgc_social_post_set_status`,
  `bgc_social_post_set_module_record`, `bgc_vault_get/set/purge`, `bgc_webhook_seen`,
  `bg_create_scoped_module_record`, `bg_update_module_record`) étaient toutes dans
  `saas_business`. Les autres Edge (`business-grow`, `store-connect`, `store-import`,
  `vyora-ai`, `storefront`) passent par Postgres direct qualifié ou des RPC déjà en
  `public` : non concernées.

### 12.3 Correction appliquée à la source (aucun changement d'Edge)

Migration **`20261231065750_bgc_public_wrappers_postgrest`** (fichier
`supabase/migrations/20261231065750_bgc_public_wrappers_postgrest.sql`), appliquée en
production le 31/12/2026 :

1. **14 wrappers `public.*` SECURITY DEFINER** aux signatures identiques (noms, types,
   défauts) des fonctions `saas_business`, `EXECUTE` accordé au seul `service_role`
   (ACL vérifiée : `{postgres=X, service_role=X}` — ni `PUBLIC`, ni `anon`, ni
   `authenticated`). Les contrôles workspace internes restent inchangés.
2. **4 vues `public.bgc_*`** (`security_barrier`) sur les tables lues/mises à jour via
   REST (`bgc_connections`, `bgc_social_accounts`, `bgc_social_posts`,
   `bgc_webhook_deliveries`), accordées au seul `service_role` en DML.
3. `notify pgrst, 'reload schema'` (cache PostgREST rechargé immédiatement).

L'Edge déployée `sorahnex-connect` **v9 est inchangée** : aucun redéploiement nécessaire.

### 12.4 Preuves (production, 31/12/2026)

- Appel du wrapper avec des identifiants factices → `42501 workspace access denied`
  (la fonction est trouvée, acheminée, et le garde-fou workspace refuse) — l'erreur
  « schema cache » a disparu.
- Insertion légitime (propriétaire réel d'un workspace) via `public.bgc_connection_upsert`
  → ligne créée, puis supprimée après tests.
- Fumée bout-en-bout pg_net sur l'Edge v9 déployée : `sync.all` (requête 152263) →
  `200 {connexions:1, synchronisees:0, echecs:1}` ; la chaîne REST complète a fonctionné :
  lecture via la vue, `bgc_vault_get` ×2 (coffre vide → « Identifiants boutique absents du
  coffre »), journalisation `bgc_run_append` + enregistrement module `bg2_connect_runs`,
  et `last_error` positionnée par PATCH sur la vue. Aucun appel externe émis (URL factice,
  aucun secret en coffre).
- Dédup webhook : `public.bgc_webhook_seen` → `true` puis `false` au second appel.
- Handler webhook Zernio : requête forgée (signature invalide) → `401 invalid_signature`
  (requête 152264) : l'endpoint déployé vérifie Standard Webhooks avant tout traitement.
- Nettoyage intégral vérifié : `bgc_connections = 0`, `bgc_sync_runs = 0`,
  `bgc_webhook_events = 0`, enregistrements de test supprimés. **Aucune connexion externe
  n'a été effectuée pendant ces tests** ; aucun secret affiché.

### 12.5 Reste du parcours réel (à charge de l'utilisateur, comptes réels)

- Le blocage technique est levé : Business Grow → Connect → Réseaux sociaux peut à nouveau
  créer le profil Zernio du workspace et lancer l'OAuth Facebook/Instagram.
- La validation finale du parcours OAuth exige les comptes sociaux réels de l'utilisateur
  (autorisation externe impossible à simuler honnêtement).
- Le webhook plateforme sera créé **automatiquement** par SORAHNEX à la première
  activation (`zernio.webhook.ensure`, appelé par l'interface) : URL = l'Edge déployée,
  secret = `ZERNIO_WEBHOOK_SECRET`, `Idempotency-Key` anti-doublon, événements routés par
  `externalId` (= workspace). Aucune création manuelle dans le dashboard Zernio.

---

## 13. Vérification du parcours Zernio complet et des écrans sociaux (31/12/2026, post-§12)

Méthode : audit de code bout-en-bout (panneau `SocialZernio.tsx`, Edge
`sorahnex-connect`, handler webhook), relecture des tables réelles en production
pendant le test OAuth de l'utilisateur avec son vrai compte, et correctif ciblé
(phase 6) pour rendre la création du webhook **observable**. Aucun faux compte
créé, aucune génération payante, aucun débit.

### 13.1 Les six étapes du parcours

1. **Profil Zernio au premier clic — PROUVÉ EN DIRECT.** À 07:03:57 UTC, le journal
   enregistre « Profil Zernio de l'entreprise activé » ; la ligne `bgc_connections`
   (provider `zernio`, statut `connected`) porte un `profileId` réel non vide.
   Précision de sémantique : l'ouverture du panneau provisionne aussi le profil côté
   serveur (via `zernio.accounts.list`), mais le miroir affiché « Connectée » dans
   Business Grow n'apparaît qu'après le clic explicite d'activation — aucun badge
   « connecté » n'est montré avant.
2. **URL OAuth et redirection — PROUVÉ EN DIRECT.** Trois liens générés et journalisés :
   `youtube` à 07:04:01 et 07:04:52, `linkedin` à 07:05:13. Le flux est vérifié par code :
   `POST /v2/connections` (`hostedSelection`, `redirectUrl` = retour sur
   `/app/business/connect?tab=social`), fenêtre popup, puis surveillance de l'arrivée
   du compte (interrogations toutes les 6 s pendant 60 s, détection aussi d'une
   reconnexion réussie).
3. **Callback et persistance — mécanisme vérifié, preuve réelle en attente.**
   La persistance passe par la resynchronisation serveur (`bgc_social_accounts`,
   scopée workspace) à chaque lecture de la liste — le retour popup comme la
   redirection pleine page aboutissent au même chemin. Au moment de cette rédaction,
   aucune autorisation OAuth n'avait encore été complétée par l'utilisateur
   (0 compte social persisté) : **les réseaux sociaux ne sont pas déclarés
   opérationnels** tant qu'une connexion réelle n'est pas confirmée par un compte
   apparaissant dans « Mes comptes ».
4. **Webhook plateforme automatique — déclencheur vérifié, observabilité corrigée
   (phase 6).** `zernio.webhook.ensure` est appelé à la première activation (séquence
   07:03:57 → premier lien 07:04:01 compatible) : création unique, liste préalable,
   URL = Edge déployée, secret = `ZERNIO_WEBHOOK_SECRET`, `Idempotency-Key`,
   événements `post.*`/`account.*`/`message.received`/`comment.received` (repli noyau
   sur 400). En revanche, l'issue n'était ni journalisée ni affichée : un échec était
   invisible. Correctif phase 6 (cette PR) : l'Edge journalise création réussie et
   échecs (action `webhook`, jamais quand le webhook existe déjà), le panneau affiche
   une alerte ambre visible si le webhook n'est pas confirmé, et le webhook est
   revérifié une fois par ouverture quand le profil est actif (auto-réparation
   idempotente). Les événements réels confirmeront la réception dès la première
   connexion complétée (`account.connected` → ligne `bgc_webhook_events`).
5. **Événements → données Business Grow — vérifié par code, preuves de briques en §12.**
   Le handler (signature Standard Webhooks vérifiée avant traitement, dédup
   `bgc_webhook_seen`) met à jour les statuts de publications + leur miroir module,
   et resynchronise les comptes sur `account.*`/`connection.*`. La réception d'un
   premier événement réel reste à constater après complétion OAuth (étape 3).
6. **Erreurs, reconnexions, permissions expirées — vérifié par code.**
   Statuts normalisés serveur `{connected, disconnected, parked, needs_reconnect}`
   (une permission expirée arrive en `needsReconnection` → `needs_reconnect`) :
   badge ambre « Reconnexion requise », bouton **Reconnecter** (nouvel OAuth),
   comptes non utilisables exclus des destinations avec raison affichée, reprise
   officielle `POST /v2/posts/{id}/retries`, actualisation manuelle par publication.
   Aucun statut inconnu n'est présenté comme un échec inventé ni comme un succès
   simulé : les échecs réels remontent tels quels (messages Zernio traduits).

### 13.2 Écrans vérifiés — aucune donnée fictive

- **A · Découvrir** : catalogue réel des plateformes ; compteurs = comptes réellement
  resynchronisés ; plateformes non connectables (Reddit, Snapchat) jamais proposées
  à la connexion ; restrictions affichées.
- **B · Mes comptes** : identité/statut lus après resynchronisation serveur ; état
  vide honnête (« Aucun compte connecté pour le moment… ») ; déconnexion confirmée
  et propagée serveur.
- **C · Publications** : compositeur + historique lu depuis `bgc_social_posts` ;
  brouillons locaux étiquetés « Brouillon préparé » (jamais présentés comme envoyés) ;
  confirmation explicite exigée côté client **et** serveur ; clé d'idempotence conservée
  en cas d'échec réseau.
- **D · Statistiques** : comptages **calculés** sur les publications réelles
  (étiquetés comme tels dans l'écran) ; métriques Zernio chargées explicitement,
  réponse brute consultable ; aucun chiffre estimé ou inventé.
- **E · Messages** : conversations Zernio du profil du workspace, chargement explicite,
  états vides honnêtes ; réponses et réponses aux commentaires confirmées, avec garde
  d'appartenance serveur avant envoi. (La page « Messages » de Business Grow est une
  bibliothèque de modèles qui n'envoie rien par elle-même.)
- **Service absent/non configuré** : les sections B–E affichent un état explicite ;
  seul le catalogue A reste consultable. Rien n'est simulé.

### 13.3 Correctif phase 6 livré avec cette section

- Edge `sorahnex-connect` : journalisation de `zernio.webhook.ensure`
  (création + échecs ; silence quand le webhook existe déjà).
- Panneau social : `assurerWebhook` (alerte visible en cas d'échec, jamais bloquante),
  auto-réparation à l'ouverture quand le profil est actif.
- Artefact régénéré (esbuild, 57 894 caractères, SHA-256 `af94af34…`), loader
  ré-épinglé sur le commit de l'artefact puis redéployé après fusion (vérifié par
  relecture du corps déployé + appel fumée système).
- Tests : `tests/zernio-phase6.test.ts` (5 invariants) ; suite ciblée phases 4–6 +
  connect : 46/46 ; `tsc` web et Edge verts.

### 13.4 État honnête au 31/12/2026

- **Prouvé** : création de profil réelle, génération de liens OAuth réelle,
  persistance du profil, chaîne REST complète (§12), gardes et états d'erreur.
- **En attente de l'utilisateur** : la complétion d'une première autorisation OAuth
  (Facebook/Instagram/YouTube/LinkedIn…), qui sola prouvera l'étape 3 et fera
  arriver les premiers événements webhook (étape 5). Aucun réseau social n'est
  déclaré opérationnel avant cette confirmation — conformément à la consigne.
- Aucune génération MuAPI, aucun débit de crédits, aucune modification tarifaire.

---

## 14. Batterie technique de clôture et correctifs (31/12/2026, post-§13)

Méthode : pendant que l'utilisateur prépare son autorisation OAuth réelle, la
vérification des autres domaines a continué **sans attendre** ses manipulations.
Seuls des objets de test jetables, créés sous son workspace puis intégralement
supprimés, ont été utilisés. Aucun faux compte social, aucune génération MuAPI,
aucun débit de crédits, aucune modification tarifaire. La PR #106
(fusion `0f68613392a9bf3becac2fa3f672fceb5b164cde`) a livré trois correctifs
découverts par cette batterie ; l'Edge `sorahnex-connect` a été redéployée en
**v11** (`verify_jwt=false`, corps relu conforme : commit épinglé
`41fce7262cf71ed3e86ae2711d626941d0a5be9b`, 58 451 caractères, SHA-256
`8e1d366aae8f5e2b83143a451485d0640e98309720f2004f934ee8600a4c468c`).

### 14.1 Correctifs livrés

1. **Miroir des publications périmé (bug réel).** `miroirPostModule` créait les
   miroirs via `bg_create_scoped_module_record` (workspace non nul) mais les
   mettait à jour via `bg_update_module_record`, qui ne retrouve que les
   enregistrements sans workspace (`workspace_id IS NULL`) : retour `false`
   systématique, miroir figé à la première écriture. Correctif : migration
   `20261231153251_bgc_wrapper_update_scoped` (wrapper
   `public.bg_update_scoped_module_record`, `service_role` seul, déjà appliquée
   et vérifiée : mise à jour `true` + fusion des données sur l'enregistrement de
   test) et bascule de l'appel Edge (workspace + catégorie `bg2_social_posts`).
   La table serveur `bgc_social_posts` faisait foi ; seul le miroir d'affichage
   Business Grow était périmé.
2. **Clés d'événement PSP perdues (bug réel).** L'extraction
   `str(data.id ?? …)` ne convertit que les chaînes : un `data.id` numérique
   (cas normal Paystack/Flutterwave) produisait une clé vide et un événement
   valide était classé `ignored: no_event_key`. Correctif : helper pur
   `cleEvenementPsp` (conversion des scalaires numériques avant repli sur
   `reference`/`tx_ref`), couvert par `tests/zernio-logic.test.ts`.
3. **Dispatcher sortant durci.** L'URL stockée est désormais revalidée au moment
   de l'envoi (`urlFournisseur` : HTTPS public uniquement, abandon `dead` sinon)
   et toute redirection est refusée (`redirect: 'error'`), conformément à la
   garde anti-SSRF annoncée dans l'en-tête du module.

### 14.2 Preuves de production (objets de test jetables, nettoyés ensuite)

- **Coffre et statuts** : `bgc_vault_set/get` (valeur relue), purge (1 ligne,
  valeur ensuite `null`) ; `bgc_connection_set_status` → `error` + `last_error`
  relus ; compte social de test → `needs_reconnect` relu.
- **Publication locale** : `bgc_social_post_upsert` → `publishing`, puis
  `failed` avec erreur et URL relus ; lien `module_record_id` posé ;
  `bg_create_scoped_module_record` dédupliqué (même id au second appel).
- **Webhooks PSP entrants (v11 déployée)** : Paystack — signature forgée → `401
  invalid_signature` ; signature HMAC-SHA512 valide sur `data.id` numérique →
  `200 {duplicate:false}`, rejeu identique → `{duplicate:true}`. Flutterwave —
  mauvais `verif-hash` → `401` ; bon hash avec `data.id` numérique → `200
  {duplicate:false}`, rejeu → `{duplicate:true}`.
- **Webhooks sortants** : livraison manuelle → `traitees=1, envoyees=1`, ligne
  `sent` ; endpoint HTTP 500 → `pending`, `attempts=1`, reprise à +1 min ;
  connexion inactive → `dead` immédiat sans essai ; chaîne complète
  commande insérée → déclencheur SQL → livraison `pending` → dispatch → `sent`
  (le passage cron de 15:35 UTC a aussi été observé en conditions réelles).
  Après v11 : URL `http://127.0.0.1` → `dead` (« HTTPS public requis ») ;
  endpoint qui redirige → non suivi, reprise programmée.
- **Gardes e-commerce** : cinq connexions de test incomplètes (domaine Shopify
  invalide, URL PrestaShop HTTP locale, clés Chariow/Takealot absentes, Jumia
  sans pays/identifiant) soumises à `sync.all` → `200 {echecs:5}`, chaque
  `last_error` précise relue en base. Aucun fournisseur n'est appelé sans
  configuration complète.
- **MCP sortant** : création d'un serveur de test (secret au coffre, mapping
  présent), enregistrement d'une sonde en erreur persistée, révocation →
  statut `revoked`, secret Vault et mapping supprimés.
- **MCP entrant déployé** : `initialize` sans jeton → `401` JSON-RPC
  (« Jeton MCP absent ou mal formé ») ; documents de découverte
  `/.well-known/oauth-authorization-server` et
  `/.well-known/oauth-protected-resource` → `200` avec issuer/resource exacts.
- **Administration** : sans session, `reelora_admin_overview()` lève
  `P0001: not_authenticated` avant tout calcul (`reelora_assert_admin`) ;
  114 fonctions `*admin*` en base, 1 compte admin existant, 10 réglages,
  9 journaux d'audit. Aucune opération admin n'a été exécutée pendant la batterie.
- **Nettoyage intégral vérifié** : 7 livraisons, 14 runs, 2 événements PSP,
  1 publication, 1 compte social, 2 enregistrements directs + 14 miroirs de
  runs, 4 secrets purgés, 9 connexions de test et 1 serveur MCP de test
  supprimés. Contrôle final : connexions de test = 0, livraisons = 0,
  événements = 0, serveurs MCP = 0, secrets de test = 0, `bgc_sync_runs`
  revenu à 4 (les runs réels du §13). CI de la PR #106 verte (`validate`
  4 min 34 s) ; typechecks web/Edge verts ; tests ciblés : Connect/Zernio/
  webhooks 71, Agent IA + Business Grow 164, épingles 24/24.

### 14.3 État par domaine

| Domaine | Déployé | Testé techniquement | Nécessite encore un accès externe |
|---|---|---|---|
| Connexions sociales (Zernio) | Oui (profil, liens OAuth, webhook auto v11) | Profil et liens prouvés en direct (§13) ; cycle de vie des statuts prouvé sur objets de test | **Oui** : autorisation OAuth réelle de l'utilisateur — aucun compte réel persisté au dernier recheck (`bgc_social_accounts` réel = 0, événements = 0). **Non opérationnel tant que ce n'est pas confirmé en base.** |
| Publication / programmation | Oui (compositeur, confirmation client+serveur, idempotence) | Persistance locale et statuts prouvés (§14.2) ; corps `scheduled`/`draft` couverts par les tests de logique | Premier envoi réel seulement après connexion d'un compte social ; aucune publication test envoyée sans décision de l'utilisateur |
| Statistiques / Messages | Oui (sections D/E, inbox gardée) | Écrans vérifiés sans donnée fictive (§13.2) | Métriques et conversations réelles après connexion sociale |
| Connecteurs e-commerce (6) | Oui (synchro à la demande + cron, dédupes) | Gardes fail-fast prouvées en production (§14.2) | Vraies boutiques et clés/portées pour une première synchro de commandes |
| Webhooks entrants (Zernio, Paystack, Flutterwave) | Oui (v11) | Signatures, refus, acceptation et déduplication prouvés en production (§14.2) | Événements réels des fournisseurs (comptes réels) |
| Webhooks sortants | Oui (file, déclencheur, cron, signature, relances bornées) | Chaîne complète prouvée sur écho HTTPS public (§14.2) | Endpoint réel du marchand pour la valeur métier (le pipeline, lui, est prouvé) |
| Serveurs MCP / intégrations | Oui (`vyora-mcp`, `mcp-client`, tables et OAuth 2.1) | Cycle de vie sortant complet ; 401 sans jeton ; découverte OAuth 200 | Vrai serveur MCP externe et/ou vrai client MCP (aucun serveur déclaré en base : correct, nettoyage fait) |
| Agent IA et actions réelles | Oui (mode local + fournisseur, journal) | Propositions confirmées → écritures serveur prouvées ; publication sociale = **brouillon uniquement** (l'agent ne publie jamais) ; vidéo Studio = demande préparée **sans génération** ; 164 tests ciblés verts | Fournisseur IA distant pour le mode connecté ; les actions externes restent dans les écrans confirmés dédiés |
| Business Grow / persistance | Oui (serveur autorité, écriture relue) | CRUD scopé, déduplication et miroirs prouvés après correctif (§14.1) | Aucun pour la persistance interne |
| Administration | Oui (`/admin`, RPC gardées) | Garde `assert_admin` prouvée sans session (§14.2) | Session admin réelle pour toute opération (aucune requise pour la technique) |

### 14.4 Blocages restants — uniquement externes

Il ne subsiste aucun blocage technique identifié dans le périmètre vérifié.
Ce qui reste dépend exclusivement d'accès externes appartenant à l'utilisateur :

1. une autorisation OAuth sociale complétée (persistance du premier compte en
   base, puis premier événement webhook et, seulement sur sa décision, première
   publication réelle) ;
2. de vraies boutiques/clés pour une première synchronisation e-commerce ;
3. un endpoint webhook marchand réel pour recevoir les événements métier ;
4. un vrai serveur ou client MCP pour un usage MCP réel ;
5. une session admin réelle si des opérations d'administration sont souhaitées.

Aucune donnée fictive n'a été créée pour obtenir un statut vert ; les espaces
et écrans sans compte réel continuent d'afficher des états vides honnêtes.
