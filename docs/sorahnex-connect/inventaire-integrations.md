# SORAHNEX Connect — Inventaire des intégrations possibles et architecture

**Date :** 28 décembre 2026 · **Statut :** recherche et proposition (aucun code de connecteur
écrit, aucune migration appliquée, aucun déploiement) · **Branche :** `arena/99928e98-saas-ugc`
**Règles respectées :** PR #101 non fusionnée, `main` intact (`ef7525d`), aucun déploiement
Netlify production, socle existant réutilisé plutôt que réinventé.

**Ambition :** faire de SORAHNEX la plateforme centrale où une entreprise connecte ses
boutiques, ses outils, ses réseaux sociaux et ses services, puis exploite toutes ces
connexions depuis un seul environnement — **chaque entreprise avec ses propres connexions,
autorisations et données, sans jamais accéder à celles d'une autre.**

---

## 0. Vérification ciblée de Business Grow (état actuel)

| Point vérifié | État constaté |
|---|---|
| Trois espaces | Agent IA / Centre de pilotage (Briefing quotidien + BI) / Toutes les fonctionnalités — navigation par groupes (Vendre, Trésorerie & Marges, Stock & Production, Confiance & Contrôle), vérifiée au harnais et en captures |
| Cohérence des 18 fonctions | Harnais navigateur 70/70 PASS, 20 captures desktop + 6 mobiles ; aucun handler vide, aucun TODO ; chaque formulaire écrit réellement |
| Persistance Supabase | `module_records` + RPC scopés par workspace via l'Edge `business-grow` v54 — **prouvé en conditions réelles** : CRUD complet, téléphones relus après modification, 0 ligne résiduelle |
| Fichiers / pièces jointes | Bucket privé `ugc-assets`, RPC d'enregistrement anti-orphelin, policies par workspace — **prouvé en conditions réelles** : envoi physique, téléchargement signé, suppression ligne + objet, 0 orphelin dans les deux sens |
| Contacts, téléphones, fournisseurs | Normalisation + indicatifs internationaux + doublons bloqués (tests verts + CRUD réel sur 3 catégories) |
| Socle « connecteurs » existant | **Réutilisable, non greenfield** : registre déclaratif `connector-requirements.ts` (PrestaShop et Chariow déjà décrits), Edge `store-connect` / `store-import` en production, actions `integrations.list/request/cancel/disconnect` + `tools.list/resolve` dans le handler, secrets en Supabase Vault (pattern déjà en place), tests existants (chariow-connect, connector-requirements, integration-engine-tokens…) |
| Limites avant commercialisation | (a) les *deploy previews* Netlify de la branche sont **annulés** par Netlify (404 vérifiés) — à corriger dans les réglages Netlify, hors code ; (b) pas encore de **travaux de fond planifiés** pour les synchronisations (pg_cron est disponible dans le projet mais non utilisé pour Business Grow) ; (c) pas encore de **coffre de secrets par entreprise** pour les connecteurs (Vault existe, à spécialiser) ; (d) l'Edge Business Grow suit un cycle d'épinglage particulier — maîtrisé, mais toute nouvelle fonction doit s'y conformer ; (e) les appels IA sont facturés à l'usage (quotas déjà suivis) |

**Conclusion de la vérification ciblée :** aucun blocage majeur pour commercialiser le cœur
Business Grow. Le socle Connect peut partir de l'existant (§5).

## 1. Méthode de classification

- **Groupe 1 — Connectables rapidement :** API publique accessible par clé API générée par
  le marchand lui-même, ou OAuth standard, **sans validation d'entreprise ni revue
  d'application** côté SORAHNEX. Le marchand connecte son compte existant en quelques minutes.
- **Groupe 2 — Connectables sous conditions :** approbation, vérification d'entreprise,
  revue d'application, conditions commerciales ou techniques particulières (tokens
  expirants, IP allowlist, agrégateur à faire passer par un tiers approuvé…).
- **Groupe 3 — Difficiles ou limitées :** accès restreint, absence d'API publique,
  revue d'architecture lourde, ou contraintes incompatibles avec un lancement rapide.

## 2. Marketplaces et boutiques en ligne

| Plateforme | Connexion | Validation requise | Données exploitables | Groupe |
|---|---|---|---|---|
| **WooCommerce** | Clé API (consumer key/secret) générée par le marchand dans son WordPress, permissions lecture/écriture par clé | **Aucune** — auto-service immédiat (HTTPS + permalinks lisibles requis) | Produits, commandes, clients, stocks, paiements → CRM, stock, Pilotage | **1** |
| **PrestaShop** | Clé Webservice (32 caractères) activée par le marchand, permissions fines par ressource | **Aucune** — auto-service dans le back-office | Produits, commandes, clients, stocks, fournisseurs | **1** (déjà amorcé dans le code : import existant) |
| **Chariow** | Clé API marchand (plateforme déjà supportée par le socle actuel) | Aucune | Catalogue, commandes (import existant) | **1** (existant) |
| **Jumia** | Clés API générées dans le Seller Centre du marchand, **une paire par pays** (OAuth 2.0 selon les sources) | Compte vendeur vérifié chez Jumia (inscription commerciale normale) ; pas de revue d'application SORAHNEX identifiée | Produits, prix par pays, commandes, stocks multi-entrepôts, expéditions | **1** (à prototyper : documentation officielle éparse, endpoints par pays à confirmer) |
| **Takealot** (Afrique du Sud) | Clé API unique générée par le propriétaire du compte dans le Seller Portal | **Aucune** au-delà du compte vendeur | Offres/prix/stocks, ventes, retours, transactions et balances | **1** |
| **Shopify** | Deux voies : (a) **custom app** créée/guidée chez le marchand — **sans approbation**, données clients protégées incluses ; (b) **public app** App Store — revue Shopify + revue données protégées niveau 1/2 | (a) Aucune revue, mais setup guidé chez le marchand, **tokens offline expirants** (nouveauté déc. 2026) à renouveler, et **IP allowlist** exigée pour les custom apps installées hors organisation éditrice (progressif nov. 2026 → janv. 2027) ; (b) revue complète | Produits GraphQL/REST, commandes, clients, stocks, webhooks natifs | **2** (démarrer par (a), viser (b) ensuite ; point dur : l'allowlist IP face aux egress partagés de l'hébergeur Edge — à prototyper) |
| **Etsy** | OAuth 2.0 + PKCE, jeton 1 h / refresh 90 j | **Seller App** : créée par le marchand sous son compte Etsy, approbation **automatique en quelques minutes**, limitée à sa boutique — voie « wizard marchand » viable sans approbation SORAHNEX. **Commercial Access** (app multi-marchands SORAHNEX) : revue manuelle, et les nouvelles Personal Apps sont fermées → voie incertaine pour un nouvel entrant | Listings, inventaire, commandes/reçus, clients (selon scopes) | **2** (via wizard Seller App ; ne pas dépendre de Commercial Access au départ) |
| **Amazon Seller Central (SP-API)** | OAuth + rôles par application | **Revue d'architecture Amazon** (démonstration, questionnaire PII détaillé, réponses sous 5 jours), listing obligatoire sur l'Appstore pour les apps publiques, évaluation de sécurité pour les données clients restreintes, compte vendeur **Professionnel** requis | Commandes, inventaires, paiements, rapports | **3** — conditions incompatibles avec un déploiement rapide ; à reconsidérer seulement sur demande commerçants confirmée |

**Lecture commerçants :** WooCommerce et PrestaShop couvrent l'essentiel des boutiques
auto-hébergées (très répandues en Afrique francophone), Jumia/Takealot les marketplaces
locales où les vendeurs génèrent eux-mêmes leurs clés, Chariow est déjà là. Shopify —
la plateforme des marchands qui grandissent — passe par la voie custom app guidée,
puis l'App Store. Amazon est explicitement différé.

## 3. Outils connectables rapidement (Groupe 1, hors e-commerce)

| Catégorie | Outils | Mode de connexion | Notes honnêtes |
|---|---|---|---|
| Messagerie instantanée | **Telegram Bot API** | Token instantané via BotFather | Aucune approbation. Contrainte produit : un bot ne peut pas initier la conversation, l'utilisateur démarre |
| Messagerie | **WhatsApp via agrégateur** (voir §4 : Zernio inclut un canal WhatsApp) | Connexion du numéro chez l'agrégateur | L'accès **direct** Meta Cloud API démarre sans vérification (plafond 250 clients/jour) mais exige vérification d'entreprise Meta + gabarits approuvés pour passer à l'échelle → **Groupe 2 en direct, Groupe 1 via agrégateur** |
| Collaboration | Slack, Discord | OAuth standard / token de bot | Modèle d'application interne classique, aucune revue lourde |
| Stockage / documents | Dropbox | Clé/secret d'application du marchand | Simple |
| | Google Drive | OAuth Google | Scopes basiques (`drive.file`) non sensibles ; des scopes larges exigeraient la vérification Google → rester sur les scopes minimaux (Groupe 1 borné) |
| Productivité / données | Notion, Airtable | Intégration créée par le marchand, pages/bases partagées ; jetons personnels Airtable | Auto-service complet, zéro revue |
| Automatisation | **Webhooks sortants SORAHNEX** vers Zapier / Make / Pipedream / n8n | URL webhook signée (HMAC) configurée par l'entreprise | Aucune validation chez personne ; c'est le connecteur universel de départ |
| Paiements / facturation | **Paystack**, **Flutterwave** | Clés API du marchand (dashboard, clés test/live), webhooks signés | La vérification d'entreprise (KYC) est celle **du marchand chez son PSP**, pas une procédure SORAHNEX. Devises NGN, GHS, KES, UGX, TZS, ZAR, USD — particulièrement pertinentes en Afrique. Stripe : même mécanique (Groupe 1) mais couverture zone moindre |
| Paiements mobiles directs | Orange Money, MTN Mobile Money (accès direct) | Contrat partenaire avec l'opérateur | **Groupe 3 en direct** ; via agrégateurs PSP multi-moyens (type agrégateurs panafricains) → Groupe 2 à évaluer au cas par cas |
| Email / marketing | Brevo, Resend, Mailchimp | Clés API instantanées | Auto-service |
| CRM / commercial | HubSpot | OAuth standard | Modèle d'app classique sans revue lourde pour les scopes courants |
| Téléphonie / SMS | Twilio | Clés API instantanées | Coût à l'usage chez Twilio, à répercuter |
| Flux / documents | Imports programmés (SFTP, CSV/JSON déposés), Google Sheets en lecture | OAuth borné ou dépôt de fichier | Sheets : rester sur les scopes de lecture simples |

**Principe retenu :** privilégier les connecteurs où le marchand reste propriétaire de ses
clés et où SORAHNEX n'a ni revue d'application à passer ni dépendance à une validation Meta/Google.

## 4. Réseaux sociaux et publications — Zernio et alternatives

### Zernio (solution étudiée en priorité) — existe, sérieux, adapté au multi-tenant

- **Ce que c'est :** API unifiée de publication/programmation sur 16 plateformes sociales
  (Instagram, TikTok, X, LinkedIn, Facebook, Threads, YouTube, Pinterest, Bluesky, Reddit,
  Snapchat, Discord, WhatsApp, Telegram, Slack, Google Business) + réseaux publicitaires,
  inbox unifiée (DM/commentaires), analytique, webhooks, SDK officiels (Node, Python…) et
  même un **serveur MCP hébergé en OAuth** (intéressant pour notre Agent IA).
- **Modèle multi-client :** « profils » clients avec clés dédiées — conçu pour être embarqué
  dans un SaaS. Inscription gratuite sans carte ; **2 comptes sociaux gratuits** par compte.
- **Tarifs publiés (par compte connecté, dégressif) :** 3e–10e compte 6 $/mois, 11e–100e 3 $,
  101e+ 1 $ ; publications illimitées incluses ; appels X (Twitter) refacturés au coût réel
  sans marge ; limites API 600 req/min dès le 3e compte. Exemple de l'éditeur : 100 clients
  × 3 comptes ≈ **518 $/mois, soit ~5,18 $/client/mois** — à répercuter dans nos offres.
- **Ce que Zernio ne contourne pas (et ne promet pas de contourner) :** les plafonds des
  plateformes s'appliquent toujours (ex. Instagram 100 publications API/24 h, TikTok
  ~15 vidéos/jour, caps Meta). La différence clé : **c'est Zernio l'application approuvée**
  chez Meta/TikTok ; le marchand connecte ses comptes en OAuth via Zernio — **SORAHNEX n'a
  pas de Meta App Review à passer**. Point à confirmer au prototypage : le statut exact
  TikTok (« audit ou publications privées » chez les éditeurs) côté Zernio.
- **Risques :** éditeur récent (maturité à éprouver), dépendance fournisseur, coûts X
  variables. Parade : brancher Zernio **derrière notre couche d'abstraction** (§5), prototype
  sur les 2 comptes gratuits avant tout engagement.

### Comparateurs (conditions publiées)

| Solution | Modèle tarifaire public | Lecture pour SORAHNEX |
|---|---|---|
| **Ayrshare** | Par profil client : 149 $ (1) → 299 $ (10) → 599 $ (30) | Mature et pensé pour l'embarquement, mais le coût par profil explose à l'échelle multi-clients |
| **Upload-Post** | 24 $/5 profils, dégressif | Pas cher au départ ; TikTok absent du tier gratuit, limites à vérifier |
| **bundle.social / Postproxy / Outstand** | Au volume de publications | Adapté si l'usage est faible ; plafond de posts pénalisant pour des commerçants actifs |
| **Postiz** | Cloud 29–99 $/workspace (canaux plafonnés) ; édition open-source AGPL auto-hébergeable | API publique + webhooks + MCP existent. Mais : le Cloud n'est pas tarifé par client embarqué, et l'auto-hébergement nous ferait porter les **approbations plateformes** (Meta/YouTube/TikTok : des semaines) → alternative de repli, pas le choix de départ |
| Buffer / Later / Hootsuite (accès directs) | Pas d'API publique SaaS viable | **Groupe 3** pour notre usage d'embarquement |

### Accès directs Meta / TikTok / X pour SORAHNEX — non recommandés en première ligne

Meta (Instagram/Facebook/Threads) : App Review + vérification d'entreprise + revue pour
chaque permission ; TikTok : audit d'application, contenus privés par défaut sans audit ;
X : tiers API payants à l'usage. Ce sont des **Groupes 2/3** avec des délais et des
contraintes de conformité réels. **Aucune restriction plateforme ne sera contournée** :
la voie légitime est l'agrégateur approuvé (Zernio), qui porte ces approbations.

## 5. Architecture commune proposée (« SORAHNEX Connect »)

Pas de collection de bricolages : un socle unique, chaque connecteur n'étant qu'une
**déclaration + un adaptateur** branchés sur le socle. Le socle réutilise l'existant
(registre déclaratif des champs, Edge `store-connect`/`store-import`, actions
`integrations.*` du handler, Vault, patron RPC scopés + `dedupe_key`).

### Principes
1. **Registre central en code.** Chaque intégration = un `ConnectorDefinition` :
   identifiant, libellés, catégorie, type d'auth (`api_key`, `oauth2`, `key_pair`,
   `webhook`), descripteurs de champs (le format existant : url, bearer-key, api-key,
   shop-domain), scopes demandés, **capacités** (`products.read`, `orders.read`,
   `stock.write`, `posts.schedule`…), guide de configuration pas-à-pas, groupe (1/2/3).
   Le coût marginal d'un nouveau connecteur = une entrée + un adaptateur, pas un écran.
2. **Secrets en Vault, jamais ailleurs.** Les clés/jetons vivent dans Supabase Vault sous
   des noms namespacés par entreprise (`bgc_<workspaceId>_<provider>_<kind>`), lus
   uniquement par l'Edge (service role) ou des RPC restreints. Le navigateur ne voit
   jamais un secret : seulement l'état (« connecté », « expiré », libellé du compte).
3. **Isolation stricte.** Toute connexion porte `workspace_id` ; lecture/écriture via les
   RPC scopés existants et RLS par workspace (patron déjà prouvé). Une entreprise ne peut
   ni lister ni deviner les connexions d'une autre.
4. **États de vie gérés :** `pending` (OAuth en cours) → `active` → `expired` (refresh
   échoué) → `error` (échec de synchro) → `disconnected` (révocation = purge Vault +
   statut). Journal de chaque tentative (voir §5.3).
5. **Anti-corruption layer.** Nos écrans et l'Agent parlent un modèle interne unique
   (produit, commande, client, publication…) ; chaque adaptateur traduit vers/depuis
   le fournisseur. Changer ou retirer un fournisseur (ex. Zernio) ne touche pas le reste.
6. **Agent IA sous consentement.** Les capacités des connecteurs actifs sont exposées
   comme outils (`tools.list` existant), **uniquement** pour les connecteurs de
   l'entreprise et dans les scopes autorisés. Toute action d'écriture externe suit le
   patron actuel : proposition → **confirmation explicite** → exécution → historique.

### 5.1 Données (proposition — DDL non appliqué, autorisation requise avant migration)

- `bg_connector_connections` : `id`, `workspace_id`, `provider`, `status`,
  `external_account_label`, `scopes`, `metadata` (non sensible), `last_sync_at`,
  `last_error`, horodatages. RLS : membres du workspace lisent, les éditeurs écrivent.
- Secrets → **Vault** (aucune colonne secrète en table applicative).
- `bg_connector_sync_runs` : journal — connexion, déclencheur (manuel/cron/webhook),
  compteurs (lus/créés/mis à jour/ignorés), statut, message d'erreur **sanitisé**
  (jamais de secret ni de payload sensible).
- `bg_connector_webhook_events` : identifiant externe + hash du payload pour
  **déduplication** des webhooks (les fournisseurs livrent en double, Amazon/X le savent).
- Synchronisation des produits/commandes/clients : écriture dans `module_records` via les
  RPC scopés existants avec `dedupe_key = <provider>:<external_id>` → idempotence native,
  aucun nouveau silo de données, et tout devient immédiatement visible en CRM/Pilotage.

### 5.2 Exécution

- **OAuth** : Edge dédiée (extension de `store-connect`) — `start` (URL d'autorisation,
  state signé lié au workspace), `callback` (échange du code, dépôt en Vault, création
  de la connexion). Clés `api_key` : saisie dans le wizard, **sonde de validation**
  immédiate (le pattern `connect-probe-compat` existe déjà), puis Vault.
- **Synchronisation planifiée** : pg_cron (déjà présent dans le projet) appelle l'Edge
  `sync` par connexion active ; backoff exponentiel ; échecs répétés → statut `error`
  visible dans l'interface, jamais de perte silencieuse.
- **Webhooks entrants** : endpoint Edge unique, routage par fournisseur, vérification de
  signature propre à chacun (HMAC Paystack, `verif-hash` Flutterwave, secret Shopify,
  webhook Zernio…), déduplication puis traitement.
- **Webhooks sortants** (génériques) : URLs signées HMAC configurables par entreprise
  (Zapier/Make/n8n) sur les événements internes (commande importée, stock bas…).

### 5.3 Interface « SORAHNEX Connect »

Nouvel espace dans Business Grow (entrée dédiée + carte sur l'accueil), trois onglets :
**Découvrir** (catalogue des connecteurs groupés par catégorie, avec groupe 1/2/3 affiché
honnêtement et guides pas-à-pas), **Mes connexions** (actives / expirées / en erreur,
boutons Connecter / Reconnecter / Déconnecter, dernière synchro), **Journal**
(historique des synchronisations par connexion). Le wizard de connexion est **générique** :
il rend les champs déclaratifs du registre (réutilisation du formulaire générique existant
d'« import-connect »), exécute la sonde, puis confirme.

## 6. Ordre de développement intelligent proposé

| Phase | Contenu | Pourquoi |
|---|---|---|
| **0 — Socle Connect** | Registre généralisé, tables connexions + journal (migration **sur votre autorisation**), coffre Vault par entreprise, page Connect (Découvrir/Mes connexions/Journal), wizard générique + sonde, états et déconnexion. Zéro nouveau connecteur fournisseur | Tout le reste devient marginal ensuite ; prolonge le socle `store-connect`/`connector-requirements` existant |
| **1 — Quick wins commerçants** | **WooCommerce** (produits/commandes/clients → CRM + Pilotage), **PrestaShop** en synchro continue (l'import existe), **Jumia** (clés vendeur par pays, à prototyper), **Takealot**, **Chariow** en synchro continue, **webhooks sortants** (Zapier/Make/n8n), **Telegram**, **Paystack + Flutterwave** (suivi des paiements dans la trésorerie) | Groupe 1 uniquement : aucune approbation, valeur immédiate pour les commerçants africains et internationaux |
| **2 — Social via Zernio** | Prototype sur 2 comptes gratuits → pilote : programmation de publications (Studio → réseaux), calendrier éditorial, inbox unifiée, métriques ; abstraction anti-corruption dès le jour 1 | Zernio porte les approbations Meta/TikTok ; coût marginal ~1–6 $/compte/mois répercutable |
| **3 — Shopify** | Connecteur **custom app** guidé (wizard marchand, tokens expirants renouvelés par l'Edge, webhooks) ; en parallèle, préparer le dossier **public app** App Store | La voie custom évite la revue au départ ; l'App Store est le levier de diffusion ensuite |
| **4 — Extension** | Etsy (wizard Seller App par marchand), Google Drive/Notion/Airtable/HubSpot selon la demande, WhatsApp direct Meta **seulement si** les volumes le justifient (vérification entreprise) | Valeur prouvée d'abord, complexité ensuite |
| **Différé assumé** | Amazon SP-API (revue d'architecture Amazon), accès directs Meta/TikTok/X, Orange Money/MTN en direct | Groupes 2 lourds / 3 : délais et conformité incompatibles avec le lancement |

## 7. Risques et points à prototyper avant tout engagement

1. **Shopify — IP allowlist vs egress Edge :** les custom apps installées chez d'autres
   organisations exigeront une liste d'IP autorisées (2026-2027) ; les plages sortantes
   des fonctions hébergées sont partagées. Prototype obligatoire avant de promettre Shopify.
2. **Qualité des API de boutiques auto-hébergées :** permalinks WooCommerce, auth de base
   sur HTTP, firewalls d'hébergeurs — le wizard doit **diagnostiquer avant de promettre**
   (la sonde `connect-probe-compat` existante va dans ce sens).
3. **Zernio :** maturité de l'éditeur, statut exact TikTok (« audit ou privé »), coûts X
   à l'usage, limites API. Prototype gratuit + abstraction = sortie toujours possible.
4. **Etsy :** les nouvelles Personal Apps étant fermées, valider la voie « wizard Seller
   App » avec un marchand réel avant de vendre la promesse multi-boutiques.
5. **Jumia :** documentation officielle des endpoints par pays à confirmer sur le terrain
   (sources actuelles : intégrateurs tiers + formation vendeur Jumia).
6. **Modèle économique des connecteurs payants par compte** (Zernio, Twilio…) : à intégrer
   explicitement dans les grilles tarifaires SORAHNEX plutôt qu'à absorber en silence.
7. **Previews Netlify annulés (constaté en §0)** : un réglage Netlify est à corriger pour
   retrouver des URLs de preview automatiques par PR — hors périmètre code, à traiter
   côté configuration du compte Netlify.

## 8. Ce qui n'a pas été fait dans cette étape (règles)

Aucun connecteur codé, aucune migration appliquée en production, aucun déploiement,
PR #101 toujours ouverte et non fusionnée, `main` inchangé. **Prochaine étape sur votre
feu vert :** Phase 0 + prototypes Phase 1 en lecture seule (WooCommerce/PrestaShop) sur
la branche de travail, avec le schéma SQL de la Phase 0 soumis à votre autorisation
préalable avant toute application.
