# SORAHNEX Connect × Zernio — Phase 5 : préparation commerciale et validation finale

> **Nature de cette phase** : audit de sécurité multi-entreprises, matrice de
> coûts officielle, parcours utilisateur complet, connexions entre espaces,
> protocole de tests réels et liste consolidée de déploiement groupé.
> **Aucune opération de production n'a été déclenchée** : pas de
> migration appliquée, pas d'Edge déployée, pas de publication réelle,
> pas d'achat. Les deux seuls correctifs de code de cette phase sont
> locaux (dépôt, branche `arena/99928e98-saas-ugc`), en attente du
> déploiement groupé autorisé.
>
> Référence fonctionnelle : Phase 4 (`zernio-phase4.md`, commit `e5edbb9`,
> PR #101). Tarifs relevés sur la page officielle le 29/12/2026.

---

## 1. État déploiement vérifié (lecture seule, 29/12/2026)

| Élément | État constaté |
|---|---|
| Projet Supabase | `xbuuhfwobrafcbgtdgjx` |
| Secret `ZERNIO_API_KEY` | **Présent** (plateforme, côté serveur uniquement ; valeur jamais reproduite). Rotation recommandée avant ouverture commerciale (la clé a transité par l'historique de la session) : générer une nouvelle clé chez Zernio, mettre à jour le secret, révoquer l'ancienne. |
| Secret `ZERNIO_WEBHOOK_SECRET` | **Absent** → le handler webhook répond `503 webhook_not_configured` (échec fermé, aucun traitement sans secret). À créer après déploiement de l'Edge (voir §7). |
| Edge `sorahnex-connect` | **Non déployée** (absente de la liste des fonctions distantes). |
| Edge `business-grow` | v55 ACTIVE (`verify_jwt=true`). Aucun changement Phase 5 ne la concerne : pas de redéploiement nécessaire. |
| Autres Edge actives | `studio-runtime` v42, `storefront` v3, `mcp-client` v30, `store-connect`/`store-import` présentes — inchangées par cette phase. |
| Migrations Connect | `20261228230000` et `20261228240000` **non appliquées** : aucun objet `bgc_*` en base (vérifié : tables et fonctions absentes), aucune ligne correspondante dans `schema_migrations`. |
| Migrations BG2 (Business Grow) | Objets présents en base (109 fonctions `bg_*`, dont `bg_module_validate`, `bg_journal_append`, `bg_is_my_workspace`, `bg_agent_source`, `bg_business_snapshot`) mais **non enregistrées** dans `schema_migrations` (application directe antérieure). Ne pas réappliquer sans vérification d'idempotence (voir §7). |
| Dernière migration enregistrée | `20261228170315_mcp_business_tools`. |

## 2. Sécurité multi-entreprises — audit systématique

### 2.1 Principe d'isolation (inchangé, revérifié)

- **Un profil Zernio par entreprise** : `externalId = workspace_id`, lookup
  par `externalId` uniquement, création idempotente. Le `profileId` n'est
  **jamais** fourni par le client : il est dérivé côté serveur du JWT
  (`sub` → workspace via RPC gardée), sur toutes les actions.
- **Clé plateforme unique** `ZERNIO_API_KEY` côté serveur ; aucun appel
  Zernio depuis le navigateur (vérifié par test : aucune URL
  `api.zernio.com` dans le panneau ni l'agent).
- **Base** : RLS `ENABLE` + `FORCE` sur les 5 tables `bgc_*` ; RPC
  `authenticated` re-vérifient `bg_require_workspace` (6 RPC sur les deux
  migrations) ; RPC sensibles (Vault, webhook dedup, changements de
  statut service) en `service_role` uniquement, `REVOKE` pour les autres
  rôles ; `UNIQUE (workspace_id, zernio_account_id)` sur les comptes
  sociaux miroir.

### 2.2 Audit par opération

| Opération | Garde serveur | Verdict |
|---|---|---|
| `zernio.status` / `profile.ensure` | JWT + profil dérivé de `externalId=workspace_id` | ✅ |
| `zernio.accounts.list` | Profil du workspace uniquement ; resync écrit dans le miroir du workspace | ✅ (voir correctif F1) |
| `zernio.connect.start` | Slug en liste blanche (422 sinon) ; `profileId` serveur ; retour `?tab=social` | ✅ |
| `zernio.accounts.disconnect` | `compteAppartientWorkspace` (404 sinon), DELETE Zernio à clé d'idempotence fraîche, statut local `disconnected`, journal | ✅ |
| `zernio.posts.create` | `confirmed:true` exigé (403 sinon) **et** chaque destination vérifiée (`compteAppartientWorkspace` par compte) | ✅ |
| `zernio.posts.validate` | Même garde par destination ; ne crée rien chez Zernio | ✅ |
| `zernio.posts.list` | Requête REST filtrée `workspace_id` | ✅ |
| `zernio.posts.refresh` / `retry` | Post local relu **avec** `workspace_id` (`lirePostLocal`) ; retry officiel `POST /v2/posts/{id}/retries` | ✅ |
| `zernio.analytics.posts` | Scope unique + garde compte du workspace | ✅ |
| `zernio.inbox.conversations` | `profileId` dérivé serveur (jamais du corps) | ✅ |
| `zernio.inbox.reply` | Confirmation explicite + conversation dans la boîte du profil du workspace (404 sinon) | ✅ |
| `zernio.comments.list` | Garde compte du workspace | ✅ |
| `zernio.comments.reply` / `privateReply` | Confirmation + garde sur le compte décodé de l'id composite `{accountId}:{postId}:{commentId}` | ✅ |
| `zernio.media.prepare` / `complete` | URLs presignées Zernio (capacité temporaire) ; clé serveur. Pas de rattachement workspace nécessaire : l'URL n'est exploitable que le temps du téléversement, et Zernio copie le fichier à la publication confirmée | ✅ accepté (R2) |
| Webhook Zernio | HMAC-SHA256 Standard Webhooks, fenêtre ±300 s, dédup par id d'événement, résolution workspace par `profile.externalId` puis repli `accountId`→miroir ; workspace non résolu = ignoré en 200 sans effet | ✅ |
| Webhook PSP (`webhook.receive`) | Connexion résolue par paramètre d'URL + rattachement workspace vérifié | ✅ |
| RPC `bgc_*` authenticated | `bg_require_workspace(user, workspace, true)` dans chaque fonction d'écriture | ✅ |
| RPC Vault / statuts service | `GRANT service_role` uniquement ; re-vérification de la ligne `bgc_connections` avant accès Vault | ✅ |

**Conclusion** : aucune action ne permet à un workspace d'accéder aux
comptes, publications, commentaires, conversations ou secrets d'un autre —
ni en lecture (profil dérivé serveur, filtres `workspace_id`), ni en
écriture (gardes d'appartenance + confirmations avant chaque envoi).
Les identifiants forgés (accountId/conversation/commentaire d'une autre
entreprise) débouchent sur 404 explicites.

### 2.3 Correctifs Phase 5 (code local, non déployé)

- **F1 — Les déconnexions ne se propageaient jamais (réel).**
  `zernioListerComptes` filtrait `status=connected` côté Zernio : un compte
  déconnecté/expiré/en pause disparaissait de la liste au lieu de
  s'afficher « à reconnecter », et son miroir local restait figé sur
  `connected` (le webhook `account.*`, qui resynchronise via la même
  fonction, ne pouvait donc jamais écrire autre chose). Le panneau gérait
  pourtant ces états depuis la Phase 4 — code mort en pratique.
  **Correctif** : la liste n'impose plus le filtre ; les statuts Zernio
  sont normalisés vers le vocabulaire local (`connected`, `disconnected`,
  `parked`, `needs_reconnect` — aligné sur le CHECK SQL) dans
  `statutCompteNormalise` ; le panneau exclut aussi `parked` des
  destinations, libelle chaque état de compte en français et affiche un
  badge par statut (Connecté/Déconnecté/En pause/Reconnexion requise).
- **F2 — Le brouillon de l'Agent IA n'arrivait pas prérempli dans le
  compositeur (réel).** `preparer_publication_sociale` créait
  l'enregistrement brouillon, mais le compositeur ne se préremplit que
  depuis la clé `localStorage sorahnex.socialDraft` (handoff Studio).
  **Correctif** : `deposerBrouillonCompositeur` écrit cette clé aux deux
  points d'exécution de l'agent (opérations rapides + propositions du
  chat) ; le compositeur affiche une bannière « Publication préparée par
  l'Agent IA » et continue d'écarter tout média non-HTTPS avec message.
  Aucun envoi automatique : la confirmation humaine et `confirmed:true`
  restent exigées.

### 2.4 Risques résiduels documentés (acceptés ou différés)

- **R1 — Plafond de liste** : `limit=100` comptes par profil, sans
  pagination. Au-delà, des comptes ne seraient pas listés. Non corrigé
  (curseur Zernio non vérifié) ; à traiter si un client dépasse 100 comptes.
- **R2 — `media.prepare/complete`** non rattachés à un workspace : URLs
  presignées à durée limitée, clé serveur ; risque marginal accepté.
- **R3 — `bgc_social_post_set_status`** clé par `zernio_post_id` seul
  (service_role uniquement) : les ids Zernio sont globalement uniques ;
  risque théorique seulement si un id existait dans deux workspaces.
- **R4 — Comptes supprimés chez Zernio** : le DELETE est asynchrone (202) ;
  après F1, un compte supprimé disparaît simplement de la liste ; sa ligne
  miroir historique n'est pas purgée (conservée pour l'historique).
- **R5 — Rotation de la clé plateforme** recommandée avant lancement (§1).

## 3. Coûts et limites commerciales — matrice Zernio (officielle, 29/12/2026)

Source : page tarifaire officielle Zernio et page WhatsApp pricing
(officielles, lues le 29/12/2026). **Modèle usage-based : aucun plan à
fonctionnalités verrouillées.** Toutes les fonctions sont incluses dans
le même modèle (publications illimitées, Analytics illimité, Inbox
commentaires + DM, webhooks illimités) — **il n'existe pas d'abonnement
supérieur à souscrire pour activer Inbox ou Analytics**. Le coût marginal
d'une entreprise = ses comptes sociaux connectés (+ messages au-delà du
gratuit, + X au prix coûtant, + numéro WhatsApp/Meta si applicable).

### 3.1 Matrice des coûts par fonctionnalité

| Fonctionnalité | Inclus / gratuit | Payant | Limites | Statut |
|---|---|---|---|---|
| Comptes sociaux connectés | 2 premiers comptes gratuits (par compte Zernio) | Gradué par compte-mois : **$6** du 3ᵉ au 10ᵉ, **$3** du 11ᵉ au 100ᵉ, **$1** au-delà de 100 — facturé **par jour-compte UTC** dès la connexion, arrêt le lendemain de la déconnexion | Parking possible au-delà de 100 comptes/30 jours ; Enterprise sur mesure > 2 000 comptes | ✅ vérifié |
| Publications / programmations | Illimité, inclus au compte | Inclus | Média requis IG/TikTok/YouTube/Pinterest ; X : voir ci-dessous | ✅ vérifié |
| Analytics (statistiques par publication) | Illimité, inclus au compte | Inclus | 1 scope par requête ; fenêtre ≤ 366 j ; synchro opt-in (défenseur de coût) | ✅ vérifié |
| Inbox commentaires (liste + réponses) | Illimité, inclus au compte | Inclus | Réponse privée Meta : 1 seule par commentaire/7 j | ✅ vérifié |
| Inbox messages (conversations + réponses) | **10 000 messages envoyés/mois gratuits** | **$1 / 10 000** au-delà ; automations Zernio > 2 000/mois : $2/1 000 (non utilisées par SORAHNEX) | Compte 1 message par destinataire de diffusion | ✅ vérifié |
| Webhooks | Illimités, inclus | Inclus | — | ✅ vérifié |
| X (Twitter) | — | **Répercuté au prix coûtant, zéro marge Zernio** ; solde prépayé dès $5 (jamais expirant, non remboursable) ; synchro Analytics/Inbox X **opt-in** | Publication → `402` si solde insuffisant | ✅ vérifié |
| WhatsApp — numéro dédié (Zernio) | Sandbox gratuit (test uniquement, 1 n° bloqué) ; numéro propre (Embedded Signup) : pas de frais de numéro Zernio | Numéro dédié dès **$3/mois** (US $3 ; autres pays $3–$30 selon pays/type, affiché avant achat) ; appels : carrier à la minute + enregistrement optionnel $0,004/min | KYC possible selon pays ; appels initiés bloqués dans certains pays (dont US) | ✅ vérifié |
| WhatsApp — frais Meta | **1 000 premiers messages de service/mois/numéro gratuits** | Templates + service au-delà : tarifs Meta par pays/catégorie, **facturés directement sur le WABA du client** (Zernio ne marque rien) ; appels sortants : tarif Meta/min par pays | Moyen de paiement requis sur le WABA, sinon templates bloqués | ✅ vérifié |
| Snapchat | — | — | Bêta fermée (non connectable) | ⛔ indisponible |
| Reddit (tiers) | — | — | Temporairement indisponible pour les tiers | ⛔ indisponible |

### 3.2 Coût Zernio par entreprise — exemples chiffrés

| Profil client | Comptes | Calcul | Coût Zernio/mois |
|---|---|---|---|
| Micro (Facebook + Instagram) | 2 | 2 gratuits | **$0** |
| Petite entreprise | 5 | 3 × $6 | $18 |
| PME multi-réseaux | 10 | 8 × $6 | $48 |
| Agence / PME étendue | 15 | 8 × $6 + 5 × $3 | $63 |
| Groupe | 25 | 8 × $6 + 15 × $3 | $93 |
| Messages (60 000 envoyés/mois) | — | (60 000 − 10 000) / 10 000 × $1 | $5 |
| WhatsApp dédié US | 1 numéro | forfait mensuel | $3 (+ frais Meta directs du client) |
| X actif | — | coût API X réel, prépayé | variable, au coûtant |

### 3.3 Scénarios de tarification SaaS (proposition commerciale)

Le coût Zernio étant **par jour-compte**, la facturation SaaS mensuelle
d'avance avec marge couvre la variance de branchement/débranchement.
Proposition (à valider par la direction) :

- **Plan de base** : SORAHNEX Connect inclus avec **2 comptes sociaux**
  (coût Zernio $0) — publications, statistiques, inbox et réponses
  illimitées dans la limite des 10 000 messages gratuits.
- **Comptes supplémentaires** revendus avec marge sur le gradué Zernio,
  p. ex. $8 (3ᵉ–10ᵉ), $4 (11ᵉ–100ᵉ), $1,50 (101ᵉ+) par compte/mois.
  Exemple : client à 10 comptes → coût $48, facturé $64 (marge $16) ;
  client à 25 comptes → coût $93, facturé $124 (marge $31).
- **Messages au-delà du quota inclus** : $1,50 / 10 000 (coût $1) —
  poste marginal pour la quasi-totalité des PME.
- **X et WhatsApp** : répercutés **au coûtant** (+ frais de gestion
  éventuels), solde prépayé client ; jamais inclus en illimité.
- **Point de vigilance** : les comptes suspendus (`parked`, ex. plafond
  dépassé) continuent d'être facturés par Zernio tant qu'ils restent
  connectés — prévoir l'alerte client quand un compte passe en pause
  (le panneau l'affiche désormais, F1).

## 4. Expérience utilisateur — parcours d'une nouvelle entreprise

Parcours vérifié dans le code et les captures locales (16/16, §8) ;
chaque étape dégrade proprement si le service n'est pas encore en ligne
(message explicite, rien n'est simulé ni envoyé) :

1. **Découverte** — Connect → onglet « Réseaux sociaux », catalogue des
   16 plateformes par famille (réseaux sociaux / plateformes de
   publication / messagerie) avec opérations réelles par plateforme ;
   Snapchat (bêta fermée) et Reddit (indisponible tiers) affichés non
   connectables.
2. **Connexion** — « Connecter mon compte » → OAuth hébergé Zernio
   (sélection de compte côté Zernio) → retour sur `?tab=social` ;
   le panneau surveille l'arrivée du compte (10 × 6 s) avec message
   d'attente honnête en cas de délai.
3. **Multi-comptes** — chaque compte listé avec avatar, @handle et
   badge par statut réel (F1) : déconnecté/en pause = non sélectionnable
   comme destination, raison affichée, reconnexion en un clic.
4. **Création / programmation** — compositeur multi-destinations :
   texte commun ou `customContent` par compte, médias HTTPS ou
   téléversement (fichier → URL presignée), validation Zernio préalable
   (`POST /v2/posts/validations`, issues et `warnings` affichés),
   destinations limitées aux comptes utilisables, **confirmation
   explicite** avant tout envoi ; programmation ou publication immédiate.
5. **Commentaires et messages** — section commentaires (liste par compte,
   réponse publique, réponse privée Meta avec avertissement « une seule
   fois ») et boîte de réception (conversations + réponses confirmées).
6. **Statistiques** — compteurs locaux réels + métriques Zernio par
   portée (compte / réseau / période), sans estimation inventée ;
   filtre par compte jusqu'aux destinations (portée unique documentée).
7. **Reconnexion après expiration/révocation** — badge
   « Reconnexion requise », bouton de reconnexion (nouveau flux OAuth),
   déconnexion propre (DELETE Zernio + statut local + journal).
8. **Messages d'erreur** — `messageErreurEdge` relaie les messages
   serveur en français ; cas explicites : service pas encore en ligne
   (404 → « rien n'a été envoyé »), média non-HTTPS écarté avec
   explication, compte non utilisable désactivé avec raison, échecs
   Zernio traduits côté Edge pour les codes connus, sinon message
   Zernio relayé. Reste un point d'attention : le `402` X (solde) et
   certains libellés Zernio peuvent arriver en anglais — acceptable,
   à franciser si le support client le demande.

## 5. Connexions avec les autres espaces

- **Studio → Connect** ✅ : `MonteurCreation`, `VideoStudio` et
  `GenerationStudio` appellent `envoyerVersReseauxSociaux` (brouillon
  localStorage + navigation `?tab=social`) ; le compositeur préremplit,
  écarte proprement un média non-HTTPS, et la confirmation humaine
  reste obligatoire. Rien n'est publié depuis Studio.
- **Business Grow (suivi)** ✅ : publications suivies dans le journal
  d'activité et l'historique des publications (miroir `bg2_social_posts`
  alimenté par les webhooks `post.*` : statuts publiés/échoués/partiels,
  URLs publiées, erreurs).
- **Agent IA** ✅ corrigé (F2) : `analyser_reseaux_sociaux` en lecture
  seule (aucun envoi) ; `preparer_publication_sociale` prépare un
  brouillon déposé dans le compositeur — l'agent **ne publie jamais**,
  chaque envoi exige la confirmation explicite de l'utilisateur et
  `confirmed:true` côté serveur.
- **Garantie confirmation humaine** ✅ triple verrou : UI (bouton de
  confirmation + aperçu des destinations), Edge (403 sans
  `confirmed:true` sur publication et réponses), Zernio (validation
  préalable sans création).

## 6. Protocole de tests réels — deux workspaces (à exécuter après déploiement autorisé)

**Préconditions** : déploiement groupé du §7 terminé ; deux workspaces
de test distincts (A et B) ; comptes sociaux de test dédiés (pages/comptes
jetables, jamais les comptes clients réels) ; autorisation explicite pour
chaque publication de test. **Aucune publication réelle n'a lieu dans le
cadre de cette phase.**

1. **Création des profils** — ouvrir Connect → Réseaux sociaux dans A
   puis dans B ; vérifier chez Zernio deux profils distincts
   (`externalId` = chaque workspace). Critère : aucun profil partagé.
2. **Connexions indépendantes** — connecter un réseau différent dans
   chaque workspace (ex. A : Facebook de test ; B : Instagram de test
   avec média). Critère : chaque panneau ne liste que son compte ;
   badges `connected`.
3. **Publication de test par entreprise** — publier un contenu de test
   neutre dans A (avec confirmation), vérifier réception sur le compte
   de test A et statut `published` au journal ; idem dans B. Critère :
   aucun contenu croisé.
4. **Commentaires** — poster un commentaire de test sur chaque
   publication ; y répondre (publique des deux côtés ; privée Meta en
   option sur Facebook). Critère : chaque réponse part du bon compte.
5. **Statistiques** — vérifier les métriques de la publication de test
   dans chaque workspace (portée compte). Critère : valeurs du bon compte.
6. **Webhooks et isolation** — provoquer un événement dans A (publication
   B…) ; vérifier que le miroir/journal de A avance et que celui de B
   ne change pas ; rejouer un événement (dédup). Critère : aucune
   propagation croisée.
7. **Tests négatifs inter-workspaces** (console/réseau du navigateur A,
   JWT de A) : tenter `posts.create` vers le compte de B, `comments.list`
   et `inbox.reply` avec les identifiants de B. Critère : **404/403 sur
   chaque tentative**, rien n'est envoyé.
8. **Déconnexion / reconnexion** — déconnecter le compte de A : badge
   « Déconnecté », destinations bloquées ; reconnecter (OAuth) : badge
   « Connecté », compte à nouveau sélectionnable. Expirer/révoquer côté
   réseau si possible : badge « Reconnexion requise ».
9. **Nettoyage** — supprimer les publications et comptes de test ;
   conserver les captures et journaux comme preuve.

## 7. Liste consolidée de déploiement groupé (à autoriser séparément)

Ordre recommandé — **rien de tout ceci n'a été exécuté** :

1. **Migrations** (dans cet ordre ; `240000` dépend de `230000`) :
   - `20261228230000_sorahnex_connect_phase0.sql` — tables
     `bgc_connections`, `bgc_sync_runs`, `bgc_webhook_events`, vues Vault,
     RPC gardées, RLS FORCE.
   - `20261228240000_sorahnex_connect_zernio.sql` — tables
     `bgc_social_accounts`, `bgc_social_posts`, RPC miroir/statuts, RLS FORCE.
   - ⚠️ Migrations BG2 (`…120000`, `…130000`, `…220000`) : objets déjà en
     base mais non enregistrés dans `schema_migrations` — **ne pas
     réappliquer** sans vérification d'idempotence ; les enregistrer
     manuellement dans `schema_migrations` si nécessaire.
2. **Edge Function** : déployer `sorahnex-connect`
   (`verify_jwt=false` déjà déclaré dans `supabase/config.toml` — JWT
   vérifié dans la fonction via JWKS, webhooks par HMAC).
   `business-grow`, `studio-runtime`, `storefront`, `mcp-client` :
   inchangées, aucun redéploiement Phase 5.
3. **Secrets** :
   - `ZERNIO_API_KEY` : présent — rotation recommandée (§1) avant lancement.
   - `ZERNIO_WEBHOOK_SECRET` : **à créer** — enregistrer d'abord le webhook
     chez Zernio (POST `/v2/webhooks`, URL
     `https://xbuuhfwobrafcbgtdgjx.supabase.co/functions/v1/sorahnex-connect/zernio/webhook`,
     événements `post.*`, `account.*`, `connection.*`), copier le secret
     de signature renvoyé (une seule fois) dans le secret Supabase.
     Sans lui, le webhook répond 503 (comportement actuel voulu).
4. **Frontend** : déployer le build courant (panneau social Phase 4 +
   correctifs Phase 5). L'URL de retour OAuth est relative
   (`/app/business/connect?tab=social`) : aucun réglage par origine requis.
5. **Vérification post-déploiement (humaine, autorisée)** : `zernio.status`
   → `configured:true` ; événement `webhook.test` reçu et journalisé ;
   connexion d'un compte de test ; publication de test confirmée ;
   chargement du protocole §6.

## 8. Vérifications exécutées (locales, cette phase)

| Contrôle | Résultat |
|---|---|
| `tsc` (typecheck) | ✅ |
| `typecheck:edge` | ✅ |
| `npm run build` | ✅ |
| Suite complète | 4 558 tests passés, 3 ignorés ; **15 échecs dans `edge-pin-reachable.test.ts` uniquement** — commit épinglé absent de ce clone (`git cat-file` : objet introuvable), échec environnemental préexistant, sans rapport avec cette phase |
| Tests Zernio ciblés (phase0/3/4/5, logique, inventaire) | ✅ 42/42 (dont 5 nouveaux Phase 5 : propagation des statuts, exclusion `parked`, pont Agent IA, absence d'URL Zernio côté client) |
| Harnais de routes Business Grow | ✅ 73/73 |
| Captures Connect | ✅ 16/16 (les captures régénèrent les `artifacts/*.html` protégés : restaurés aussitôt, dépôt propre) |
| Anti-fuite | aucune clé API dans le diff ; `artifacts/*.html` inchangés |

## 9. Blocages réels avant ouverture commerciale

1. **Autorisation de déploiement explicite** : migrations `230000`/`240000`,
   Edge `sorahnex-connect`, création de `ZERNIO_WEBHOOK_SECRET`,
   enregistrement du webhook Zernio, déploiement frontend.
2. **Rotation de `ZERNIO_API_KEY`** recommandée (action humaine chez Zernio).
3. **Comptes sociaux de test** (humain) pour exécuter le protocole §6 :
   OAuth, publication, commentaires, métriques et webhooks réels
   jamais encore exercés de bout en bout — tout ce qui précède est
   vérifié en local/captures, **pas** présenté comme test réel.
4. **Décision tarifaire** sur les scénarios du §3.3 (grille SaaS,
   refacturation X/WhatsApp au coûtant ou avec frais de gestion).
5. **Différé assumé** : synchros planifiées pg_cron (hors périmètre —
   les statuts publications arrivent par webhook ; les métriques se
   lisent à la demande), pagination comptes > 100 (R1).

---

*Phase 5 livrée en code local uniquement : correctifs F1 (statuts de
compte propagés) et F2 (pont Agent IA → compositeur), tests de
régression, ce rapport. Aucun déploiement, aucune migration appliquée,
aucune publication réelle.*
