# SORAHNEX Connect — Phase 2 : intégration Zernio (réseaux sociaux)

> État au 29 décembre 2026 (branche `arena/99928e98-saas-ugc`, PR #101 — non
> fusionnée). **Code préparé et testé localement ; aucune migration appliquée,
> aucun déploiement, aucun achat.** Le systeme reste en mode « non configuré »
> honnête tant que la clé plateforme n'est pas ajoutée par l'utilisateur et
> la fonction déployée au déploiement final groupé.

## 1. Architecture retenue (vérifiée sur la documentation officielle Zernio v2)

- **Une seule clé API plateforme** : `ZERNIO_API_KEY` (secret serveur
  Supabase Edge), lue uniquement par l'Edge Function `sorahnex-connect`.
  Jamais dans le frontend, le code public ou les logs (test automatisé :
  aucun appel `api.zernio.com` depuis `src/`, aucune clé dans le dépôt).
- **Un profil Zernio par entreprise** : `externalId = workspace_id`
  (unique côté Zernio → création idempotente). Les profils sont gratuits et
  illimités en facturation à l'usage ; ce sont les **comptes connectés** qui
  sont facturés par Zernio (voir §5).
- **Connexion des comptes** : `POST /v2/connections {platform, profileId,
  hostedSelection: true}` → `authUrl` ouvert dans le navigateur du client.
  Les écrans de sélection supplémentaires (Pages Facebook, organisations
  LinkedIn, boards Pinterest) sont hébergés par Zernio.
- **Publications** : `POST /v2/posts` + header `Idempotency-Key` (UUID par
  publication logique, persisté dans `bgc_social_posts.external_id`).
  IMMÉDIAT (`publishNow`), PROGRAMMÉ (`scheduledFor` + `timezone`), ou FILE
  du profil (`queuedFromProfile`). Instagram/TikTok/YouTube exigent un média.
- **Webhooks v2** (Standard Webhooks) : signature HMAC-SHA256 de
  `{webhook-id}.{webhook-timestamp}.{body}`, secret `whsec_…`
  (`ZERNIO_WEBHOOK_SECRET`), fraîcheur ±300 s, déduplication sur l'id
  d'événement. Routage par `data.profile.externalId` (= workspace_id).
  Événements suivis : `post.published/.failed/.partial/.platform.*`,
  `account.connected/disconnected`, `message.received`.
- **Miroir Business Grow** : chaque publication est recopiée dans
  `module_records` (`bg2_social_posts`, `dedupe_key = zernio:<postId>`) pour
  être retrouvable dans le pilotage sans appeler Zernio à chaque lecture.

## 2. Ce qui est livré dans le code

| Pièce | État |
|---|---|
| Registre (`src/connect/registry.ts`) | Zernio passé en `backend_pending`, type `aggregator` (aucun champ marchand) |
| Panneau « Réseaux sociaux » (`src/businessgrow/SocialZernio.tsx`) | Comptes par plateforme, compositeur (texte, médias par lien ou téléversement Zernio, destinations, programmation), confirmation avant envoi, publications + relance, statistiques, boîte de réception avec réponse confirmée |
| Edge `sorahnex-connect` (actions `zernio.*`) | `status`, `profile.ensure`, `accounts.list/disconnect`, `connect.start`, `posts.create/list/refresh/retry`, `media.prepare/complete`, `analytics.posts`, `inbox.conversations/reply`, webhook `zernio.webhook` |
| Logique pure (`logic.ts`) + tests | Signature webhooks, corps de publication, slugs — 8 tests unitaires |
| Migration `20261228240000` | **Préparée, non appliquée** : `bgc_social_accounts`, `bgc_social_posts`, RPC scopés workspace, RLS forcée |
| Studio | Bouton « Publier sur les réseaux » sur les résultats (MonteurCreation, VideoStudio) → brouillon transféré au compositeur Connect |
| Agent IA (Business Grow) | Opération rapide « Préparer une publication sociale » → brouillon `bg2_social_posts` ; **jamais de publication sans confirmation** de l'utilisateur dans Connect |

Garde-fou serveur : l'Edge refuse toute création de publication et toute
réponse de boîte de réception sans `confirmed: true`. Les comptes
sélectionnés sont revérifiés comme appartenant au workspace avant l'appel
Zernio.

## 3. Où ajouter la clé API — procédure exacte (action utilisateur)

La clé se crée sur **votre** compte Zernio, puis se dépose côté serveur
Supabase. Ni l'une ni l'autre n'est faite par le code.

1. **Créer la clé chez Zernio** : inscrivez-vous sur
   [zernio.com](https://zernio.com/) (inscription gratuite), puis
   **Dashboard → API keys → Create API key**. Copiez la clé immédiatement :
   format `sk_` + 64 caractères hexadécimaux ; Zernio ne la réaffiche jamais.
2. **Déposer le secret côté Supabase** (au moment du déploiement final) :
   - CLI : `supabase secrets set ZERNIO_API_KEY=sk_…` (projet lié), ou
   - Dashboard Supabase → votre projet → **Edge Functions → Secrets** →
     *Add new secret* : nom `ZERNIO_API_KEY`, valeur votre clé.
3. **(Après déploiement de la fonction)** créer l'endpoint webhook dans
   Zernio (Dashboard → Webhooks, ou `POST /v2/webhooks`) :
   - URL : `https://<PROJECT_REF>.supabase.co/functions/v1/sorahnex-connect?action=zernio.webhook`
   - Événements : `post.published`, `post.failed`, `post.partial`,
     `post.platform.published`, `post.platform.failed`,
     `post.platform.deleted`, `account.connected`, `account.disconnected`,
     `message.received`.
   - Copiez le `secret` (`whsec_…`) renvoyé à la création dans un second
     secret Edge nommé `ZERNIO_WEBHOOK_SECRET`.
4. Vérifier via l'onglet « Réseaux sociaux » : l'état passe de « pas encore
   configuré » à « prêt » ; l'activation crée le profil et liste les comptes.

Tant que l'étape 2 n'est pas faite, `zernio.status` répond
`configured: false` et l'interface l'explique — aucun blocage des autres
connecteurs.

## 4. Points à confirmer au premier test réel (avec la clé)

Le code est écrit contre la documentation v2, mais ces points seront
confirmés par un appel réel avant commercialisation :

- paramètres exacts de `GET /v2/metrics/posts` (statistiques) ;
- forme exacte des conversations `GET /v2/conversations` (boîte de réception) ;
- comportement de `hostedSelection` pour chaque plateforme (retour après OAuth) ;
- la relance d'une publication échouée est implémentée par **republication**
  (nouvelle clé d'idempotence) plutôt que par un endpoint dédié.
  Si Zernio expose un endpoint retry officiel, l'adopter à ce moment-là.

## 5. Coûts et restrictions (à connaître avant activation)

- **Tarification Zernio (publique, à revalider)** : profils gratuits en
  facturation à l'usage ; comptes sociaux facturés par compte connecté
  (2 premiers comptes gratuits, puis ~6 $/compte pour 3–10, dégressif
  ensuite) ; appels X refacturés au coût réel, prépayés. **Aucun achat
  n'a été fait** : l'activation commerciale suppose votre autorisation et
  une décision sur la répercussion dans les offres SORAHNEX.
- **Reddit** : temporairement indisponible chez Zernio (Reddit bloque les
  applications tierces). Le panneau l'affiche et désactive la connexion.
- **X (Twitter)** : publication refusée (402) sans crédits prépayés côté
  plateforme Zernio.
- **Instagram / TikTok / YouTube** : média obligatoire (refusé proprement
  dans le compositeur avant l'envoi).
- **Facebook / Instagram / LinkedIn** : parcours OAuth officiels Zernio
  (aucune validation Meta/TikTok contournée — ce sont les applications
  approuvées de Zernio qui opèrent, dans la limite des plateformes).
- **Limites plateformes héritées** : chaque réseau garde ses propres
  plafonds (longueur, formats vidéo, fréquences) ; Zernio renvoie des
  `warnings` et erreurs par plateforme, affichés tels quels.

## 6. Parcours final visé (après déploiement + clé)

1. L'entreprise active « Réseaux sociaux » dans Connect → profil Zernio créé.
2. Elle connecte ses comptes (OAuth guidés, sélection Pages/orgs chez Zernio).
3. Elle publie/programme depuis Connect, depuis un contenu Studio (bouton
   « Publier sur les réseaux »), ou relit un brouillon préparé par l'Agent IA.
4. Les statuts reviennent par webhook ; Business Grow retrouve les
   publications via le miroir `bg2_social_posts` ; les échecs se relancent
   en un clic ; la boîte de réception répond depuis SORAHNEX.


---

**Phase 3 (29 décembre 2026).** L’espace Réseaux sociaux est restructuré en sections A–E et l’inventaire passe aux 16 plateformes officielles (dont Google Business Profile et les canaux WhatsApp/Telegram/Discord/Slack ; Reddit et Snapchat non connectables). Tests réels lecture seule exécutés (authentification Zernio confirmée). Voir `zernio-phase3.md` dans ce dossier.
