# SORAHNEX Connect — Réseaux sociaux Zernio : Phase 4 (finalisation fonctionnelle)

> **Suite :** Phase 5 — préparation commerciale et validation finale
> (audit sécurité multi-entreprises, matrice de coûts, protocole de tests
> réels, liste de déploiement groupé) → [`zernio-phase5.md`](./zernio-phase5.md).

**Date :** 29 décembre 2026 · **Branche :** `arena/99928e98-saas-ugc` · **PR :** #101 (non fusionnée)
**Statut :** code prêt à accueillir les premières entreprises après déploiement —
**Edge non déployée, migrations non appliquées** (20261228230000 / 20261228240000),
aucun achat, aucune fusion. Clé plateforme `ZERNIO_API_KEY` **conservée telle quelle**
(secret serveur Supabase déjà configuré) : aucune nouvelle clé générée, aucune clé
demandée aux entreprises clientes.

Suite de : `zernio-phase2.md` (intégration initiale) et `zernio-phase3.md` (sections A–E,
tests réels d'authentification). Ce document met à jour les points que la Phase 3
laissait ouverts (commentaires, validation, adaptations, gardes).

---

## 1. Inventaire précis — trois familles, opérations réelles par plateforme

Source unique : `src/connect/social-platforms.ts` (parité serveur verrouillée par
`tests/zernio-inventory.test.ts`). Vérifié le 29/12/2026 sur la documentation officielle
v2 : guide « Connecting accounts », page `/platforms`, références `create-post`,
`validate-post`, `create-comment-reply`, `create-comment-private-reply`,
`get-post-metrics`, `create-post-retry`. La liste des 16 slugs ci-dessous est
recoupée par la doc métriques, qui énumère exactement les mêmes valeurs.

| Famille | Plateforme (slug) | Opérations réellement prises en charge (Zernio v2) | Limites affichées à l'utilisateur |
|---|---|---|---|
| Réseau social | Facebook Pages (`facebook`) | Publication texte/image/vidéo/lien, programmation, statistiques, commentaires (lecture+réponses), Messenger (boîte de réception) | Choix des Pages dans l'écran Zernio |
| Réseau social | Instagram (`instagram`) | Publication photo/vidéo/Reels/Stories, programmation, statistiques, commentaires, DM, réponse privée à un commentaire | **Média requis** ; compte Business/Créateur ; réponse privée : 1× par commentaire, sous 7 jours (Meta) |
| Réseau social | TikTok (`tiktok`) | Publication vidéo, programmation, statistiques, commentaires | **Média requis** ; statistiques détaillées via compte Business |
| Réseau social | LinkedIn (`linkedin`) | Publication texte/image/vidéo, programmation, statistiques, commentaires (réponses avec mention d'auteur possible) | Choix des organisations à la connexion |
| Réseau social | X (`twitter`) | Posts, fils, sondes, programmation, statistiques, commentaires | **Crédits X prépayés requis** (402 sinon) |
| Réseau social | Pinterest (`pinterest`) | Épingles image, programmation, statistiques | Une image par épingle (exigée par le réseau — garde locale) ; choix du tableau |
| Réseau social | Threads (`threads`) | Posts texte/image/vidéo, programmation, statistiques, commentaires | — |
| Réseau social | Bluesky (`bluesky`) | Posts texte/visuels, programmation, statistiques, commentaires (pièce jointe aux réponses) | Connexion par identifiants (mot de passe d'application), pas d'OAuth classique |
| Réseau social | Snapchat (`snapchat`) | — | ❌ **Bêta fermée** : jamais proposé à la connexion (UI + serveur 422) |
| Réseau social | Reddit (`reddit`) | — | ❌ **Indisponible** (blocage des applications tierces) : jamais proposé (UI + 422) |
| Publication | YouTube (`youtube`) | Vidéos et Shorts, titre + visibilité (public/privé/non répertorié), programmation, statistiques de chaîne, commentaires | **Média requis** |
| Publication | Google Business Profile (`googlebusiness`) | Posts de fiche d'établissement, programmation | Formats propres à Google uniquement ; pas de statistiques exposées ici |
| Messagerie | WhatsApp Business (`whatsapp`) | Conversations clients (boîte de réception, réponses confirmées) | Numéro professionnel requis ; **frais par conversation** ; pas de publication |
| Messagerie | Telegram (`telegram`) | Messages dans canaux/groupes, programmation | Flux par identifiants du canal (pas d'OAuth classique) |
| Messagerie | Discord (`discord`) | Messages dans les salons, programmation | Salons définis à la connexion |
| Messagerie | Slack (`slack`) | Messages dans les canaux, programmation | Canaux choisis à la connexion |

Corrections Phase 4 par rapport à la Phase 3 : LinkedIn **prend en charge les
commentaires** (réponses + `mentionAuthor`, doc officielle) — l'inventaire Phase 3
disait le contraire ; Pinterest reste en « média requis » comme garde locale (le réseau
exige une image par épingle) même si la doc Zernio ne cite que Instagram/TikTok/YouTube.

## 2. Parcours OAuth finalisé

- **Connexion** : `connect.start` crée la connexion Zernio `{platform, profileId,
  hostedSelection: true}` du profil du workspace et ouvre l'`authUrl` officielle
  (champs de repli `url`/`hostedUrl`/`selectionUrl` lus par défense pour les flux par
  identifiants Bluesky/Telegram). Fenêtre popup ; la sélection de compte/page/
  organisation/tableau se fait dans l'écran hébergé Zernio (l'alternative non hébergée
  `POST /v2/connections/{id}/complete` existe dans la doc mais n'est pas utilisée :
  la sélection hébergée suffit et évite de réimplémenter les sélecteurs de chaque réseau).
- **Retour OAuth** : `redirectUrl` pointe désormais sur
  `/app/business/connect?tab=social` — l'utilisateur atterrit dans l'espace social,
  qui resynchronise ses comptes à l'ouverture.
- **Détection automatique** : après l'ouverture, le panneau surveille la liste des
  comptes (6 s × 10, via l'Edge qui resynchronise Zernio) et bascule en section B avec
  un message de confirmation dès que le compte apparaît (ou que la reconnexion aboutit).
  Le bouton « Actualiser les comptes » reste disponible en secours.
- **Reconnexion** : les comptes en `needsReconnection` sont signalés en section B avec
  bouton **Reconnecter** (même parcours) ; ils sont **désactivés dans le compositeur**
  (ainsi que les comptes déconnectés) au lieu d'échouer à l'envoi.
- **Déconnexion** : `DELETE /v2/accounts/{id}` (asynchrone, clé d'idempotence fraîche),
  statut local passé à `disconnected`, confirmée par l'utilisateur ; multi-comptes
  gérables un par un.
- **Isolation workspaces** : un profil Zernio par workspace (`externalId` = workspace_id),
  comptes vérifiés côté serveur avant chaque opération mutante (publication, validation,
  déconnexion, métriques par compte, réponse de boîte de réception, réponse à un
  commentaire). Voir §8.

Reste à prouver après déploiement (impossible en sandbox sans comptes sociaux de test
appartenant à un humain) : la fin de parcours complète avec un vrai compte jetable —
protocole §11, étape 3 du document Phase 3 toujours valide.

## 3. Commentaires — câblés (section E), avec leurs limites réelles

Endpoints officiels v2 vérifiés le 29/12/2026 (`POST /comments/{id}/replies`,
`POST /comments/{id}/private-replies`, id composite
`{accountId}:{platformPostId}:{platformCommentId}`) :

- **Lecture** (`zernio.comments.list`) : par compte connecté (contrôle d'appartenance),
  avec filtre publication optionnel (vos posts publiés via SORAHNEX). Les paramètres de
  liste (`accountId`, `postId`) sont confirmés par la documentation et les diffs publics
  du SDK `@zernio/node` ; la page de référence dédiée n'a pas pu être récupérée —
  revalidation prévue au premier test réel (l'écran affiche l'erreur réelle le cas échéant).
- **Réponse publique** (`zernio.comments.reply`) : `{text}` + `Idempotency-Key`,
  `confirmed: true` exigé serveur. Garde d'appartenance : le premier segment de l'id
  composite (décodé) doit être un compte du workspace, sinon 404 — un id deviné d'une
  autre entreprise ne peut pas être utilisé.
- **Réponse privée** (`zernio.comments.privateReply`, Facebook/Instagram) : mêmes gardes,
  confirmation renforcée dans l'UI (Meta : une fois par commentaire, sous 7 jours, un
  400 consomme la réponse — aucun retry aveugle n'est proposé).
- **Limites dites à l'écran** : accès « Inbox » requis côté plan Zernio ; les commentaires
  publicitaires TikTok (`{adId}:tiktok:…`) sont refusés proprement (404) plutôt que
  d'échouer mal ; les réponses imbriquées de certains réseaux s'affichent en lecture.

## 4. Publications — vérifiées et complétées

- **Compositeur** : texte commun + **texte propre par destination** (`customContent`
  officiel, nouveau), médias par lien HTTPS ou téléversement presigné (max 10),
  destinations multiples (comptes utilisables uniquement), modes publier / programmer
  (date + fuseau) / brouillon, **confirmation explicite** avant création, `confirmed:true`
  revérifié serveur.
- **Vérification préalable** : bouton « Vérifier avant envoi » →
  `POST /v2/posts/validations` (même corps, ne crée rien) : problèmes bloquants et
  avertissements par destination, compteurs de caractères par réseau — affiché avant la
  confirmation d'envoi.
- **Avertissements Zernio** de la réponse de création (`warnings` : texte proche d'une
  limite, quota média…) affichés après envoi, au lieu d'être perdus.
- **Garde média** : Instagram/TikTok/YouTube exigent un média (doc), Pinterest aussi
  (exigence du réseau) — refus local clair avant confirmation, et le serveur revérifie.
- **Calendrier éditorial** : grille mensuelle des programmations/brouillons datés.
- **Statuts/erreurs/relances** : historique avec badges, erreurs sanitisées, actualisation
  unitaire, **relance officielle** `POST /v2/posts/{id}/retries` (destinations échouées
  uniquement, garde 409). Suivi temps réel par webhooks signés (voir §8).
- **Non exposés dans l'UI** (existent chez Zernio, volontairement non câblés plutôt que
  bâclés) : `platformOptions` par plateforme (réglages fins TikTok/YouTube/Instagram…),
  `scheduledFor` par destination, `customMedia` par destination, files d'attente
  (`queuedFromProfile`), approbation (`requiresApproval`). Rien n'est présenté comme
  disponible alors qu'il ne l'est pas.

## 5. Statistiques et messagerie — terminées dans leurs limites documentées

- **Statistiques** (`zernio.analytics.posts`) : portée unique conforme à la doc —
  `accountId` (si un compte est filtré, après contrôle d'appartenance) ou `profileId` +
  `platform` éventuel, fenêtre `fromDate`/`toDate`, `limit` borné. L'écran distingue les
  comptages de vos enregistrements SORAHNEX (filtrés réseau/compte/période) des métriques
  réellement renvoyées par Zernio (une métrique non rapportée par un réseau vaut `null`
  côté Zernio et n'est jamais estimée ici). Limites par plateforme : §1.
- **Messagerie** : boîte de réception (`GET /v2/conversations`) + réponses
  (`POST /v2/messages`) avec **garde d'appartenance ajoutée en Phase 4** : la conversation
  doit exister dans la boîte du profil du workspace appelant (recherche bornée à 100
  conversations actives) avant tout envoi. WhatsApp fonctionne ainsi en conversations
  clientes (pas en publication).

## 6. Studio — transfert direct sans téléchargement manuel

Trois points d'entrée, tous vers le compositeur avec confirmation humaine :

- **MonteurCreation** : URL signée Storage du rendu → handoff.
- **VideoStudio** : `preview_url` du job terminé (URL distante HTTPS).
- **GenerationStudio** (ajout Phase 4) : bouton « Publier sur les réseaux » sur le
  résultat de génération dès qu'une URL HTTPS est disponible.

Correctifs Phase 4 : le handoff ne court-circuite plus la détection du service
(bug du `return` anticipé introduit en Phase 3 — l'écran restait bloqué en
« Vérification… » en arrivant de Studio ; test de régression `zernio-phase4`), et un
média non-HTTPS (aperçu local `blob:`…) est écarté **et dit à l'utilisateur** au lieu
d'être silencieusement perdu à l'envoi. Aucun téléchargement manuel n'est requis sur
ces trois parcours.

## 7. Business Grow et Agent IA

- **Pilotage** : chaque publication créée/actualisée/relancée est mirée dans les
  enregistrements du module (`bg2_social_posts`, déduplication `zernio:<postId>`),
  mise à jour aussi par les webhooks `post.*` (vérifié dans le code du handler),
  et journalisée (`bgc_sync_runs`). Section D expose les résultats filtrés.
- **Agent IA** : `preparer_publication_sociale` ne crée qu'un **brouillon**
  (texte, réseaux souhaités, date souhaitée, média) — relecture et confirmation dans
  Connect avant tout envoi ; le serveur refuse toujours toute création sans
  `confirmed: true` explicite de l'utilisateur. Nouveauté Phase 4 :
  **« Analyser mes réseaux sociaux (lecture seule) »** résume vos enregistrements
  sociaux (nombre, statuts, médias) sans rien écrire ni publier ; le détail chiffré
  reste en section D. L'agent peut proposer des calendriers via les brouillons datés —
  jamais d'envoi autonome.

## 8. Sécurité — contrôles effectués

- **Isolation des profils** : un profil Zernio par workspace (`externalId`), lookup par
  `externalId` uniquement ; aucune liste « tous profils » côté produit.
- **Permissions** : JWT vérifié à la main (JWKS) sur l'Edge ; `workspace_id` jamais pris
  du corps webhook (signature + routage `externalId`, repli compte→workspace en base) ;
  RPC `bgc_*` scopés (`bg_require_workspace`) ; RLS FORCE (migrations préparées).
- **Gardes d'appartenance avant tout appel Zernio mutatif** : publication, validation,
  déconnexion de compte, métriques par compte, réponse de boîte de réception (nouveau),
  réponse à un commentaire publique/privée (segment compte de l'id composite, nouveau).
- **Confirmations** : serveur (`confirmed: true`) pour publication, brouillon distant,
  réponses boîte de réception et commentaires ; confirmation explicite dans l'UI partout.
- **Webhooks** : Standard Webhooks v2 — HMAC-SHA256, fraîcheur ±300 s, comparaison à
  temps constant, déduplication par id d'événement (`bgc_webhook_seen`), corps tronqués
  gérés par relecture à l'identifiant.
- **Secrets** : clé plateforme uniquement en secret d'environnement Edge ; jamais dans le
  code, le frontend, Git, les logs ou les réponses (erreurs sanitisées, troncature).
  Contrôle par test automatisé : aucun `sk_…`, aucun appel direct `api.zernio.com`
  dans `src/` (suite `zernio-phase4` + garde Phase 2 conservée).
- **Note d'exploitation** : la clé ne se lit pas depuis le SQL (`vault.decrypted_secrets`
  ne la contient pas — sonde Phase 4 : 0 ligne, requête 401 nettoyée) : elle n'existe
  que côté Edge, comme prévu. Rotation toujours conseillée (la clé a transité par la
  conversation du 28/12/2026 lors de sa configuration initiale).

## 9. Documentation corrigée

- **PR #97** : les docs Boutique la décrivaient comme ouverte ; elle est **fusionnée
  depuis le 28/12/2026** (vérifié via GitHub). Corrigé dans
  `BOUTIQUE-PRE-DEPLOIEMENT.md` (statut, § post-merge, garde-fous) et
  `BOUTIQUE-ARCHITECTURE.md`.
- **Rapport Phase 3 actualisé** : les commentaires y étaient « non câblés » (câblés en
  Phase 4, §3), LinkedIn y était sans commentaires (corrigé, §1), les métriques y
  ignoraient les filtres serveur (portée documentée en Phase 4, §5). Pointeur ajouté
  en tête de `zernio-phase3.md`.

## 10. Tests — réels vs locaux (transparence)

**Tests réels exécutés** (appels effectifs à l'API Zernio, lecture seule) :
- Phase 3 (29/12/2026) : `GET /v2/profiles` → 200 (authentification confirmée),
  `GET /v2/operations` → 200, `GET /v2/accounts` → 200 (vide), `GET /v2/platforms` → 404
  (réponse nettoyées ensuite). Ces résultats restent la preuve d'authentification.

**Phase 4 — aucun nouvel appel réel** : la clé n'étant lisible ni depuis le SQL ni
depuis la sandbox, une sonde sans clé a reçu un 401 (nettoyée) ; par conception, les
écritures Zernio (profil, OAuth, publication) ne peuvent être prouvées qu'après
déploiement de l'Edge (qui lit le secret côté serveur) avec des comptes de test.
Elles sont préparées au §11 — **rien n'est présenté comme testé réel alors qu'il ne l'a pas été**.

**Vérifications locales (29/12/2026)** : `tsc --noEmit` ✅ · `typecheck:edge` ✅ ·
`npm run build` ✅ · **220 tests / 13 fichiers** (ciblés Connect/Zernio/Phase4 :
`connect-phase0` 11, `zernio-logic` 13, `zernio-inventory` 7, `zernio-phase4` 6,
`security` 19, `integration-parity` 8, `studio-preview-coverage` 3 ; Studio/Agent :
`muapi` 61, `business-agent-socle` 32, `studio-pricing` 21, `studio-phase2` 30,
`studio-media-capabilities` 9) · harnais de routes **73/73** · captures **16/16**.

## 11. Blocages restants avant activation commerciale

1. **Déploiement** (autorisation requise) : appliquer les migrations
   20261228230000 + 20261228240000, déployer l'Edge `sorahnex-connect`, créer le
   webhook Zernio et poser `ZERNIO_WEBHOOK_SECRET`.
2. **Comptes sociaux de test** (humain requis) : unattendu en sandbox — un compte
   Facebook/Instagram jetable pour valider OAuth complet, sélection de Page, publication
   réelle, webhook `post.published`, retry, et revalider la forme des métriques (§5)
   et les paramètres de liste des commentaires (§3).
3. **Plan Zernio** : vérifier les inclusions (Inbox, Analytics) du plan de la clé
   plateforme ; budgets à surveiller (comptes connectés facturés, crédits X prépayés,
   conversations WhatsApp, budget de calcul analytique 429).
4. **Rotation de la clé** plateforme (décision administration) puis mise à jour du secret.
5. **Synchros planifiées** (pg_cron) : décision séparée, déjà notée en Phase 0.

En l'état, l'intégration est **prête à être déployée et accueillir les premières
entreprises dès les étapes 1–2 validées** ; aucun parcours client ne dépend d'une
nouvelle clé à fournir par les entreprises.
