# Boutique en ligne persistante (commande privée de la vitrine)

Statut : **implémentation en cours** (2026-12-25) — socle persistance + Edge Function + page publique + workspace owner + 35 tests ; migration et déploiement en attente d'autorisation explicite (cf. §8).
Périmètre : remplace la vitrine partagée par fragment d'URL (`/boutique/<slug>#<charge>`)
par un espace en ligne **persistant, public, dépubliable et isolé par entreprise**.
Le lien fragment existant reste en place temporairement mais n'est plus la solution finale.

---

## 1. Ce qu'on ne fait pas (et pourquoi)

- **Aucune donnée stockée sur un serveur de partage** — la vitrine fragment encode déjà
  publiquement tout le catalogue dans l'URL. Elle devient un simple point d'entrée
  temporaire ; la vraie vitrine est servie par le backend.
- **Aucune commande non validée par le serveur** — les quantités et les totaux sont
  revérifiés et recalculés dans la fonction Edge, jamais depuis le client.
- **Aucun paiement réel connecté** — aucun système de paiement n'est activé, conformément
  à la consigne. L'architecture accepte une intégration de paiement (Mobile Money /
  Orange Money / Free Money / cartes) plus tard, sans le câbler maintenant.
- **Aucune fuite** — pas de coût interne, pas de stock serré, pas d'email interne,
  pas de session, pas d'identifiant d'entreprise dans les réponses publiques.

## 2. Architecture (résumé)

```
Entrepreneur                       visiteur public
   │                                  │
   ▼                                  ▼
Business Grow (owner)              SPA publique /boutique/<slug>
   │                                  │
   ▼                                  ▼
Écritures owner      ──►  Edge Function `storefront`  ◄──►  LECTURE PUBLIQUE
  (JWT + workspace)        public (no JWT)                   (slug + published)
   │                           │                            (order.create public)
   ▼                           ▼
Tables saas_business.storefronts / storefront_products /
storefront_orders / storefront_order_status_history
```

- **Nouvelle fonction Edge `storefront`** (`verify_jwt = false` au niveau gateway —
  le JWT n'est vérifié que pour les actions owner, par la fonction elle-même, avec
  le même motif `auth/v1/user`). Elle gère :
  - actions publiques (aucun JWT) : `storefront.public.get`, `storefront.public.orders.create` ;
  - actions owner (JWT + membership) : `storefront.get`, `storefront.publish`,
    `storefront.unpublish`, `storefront.identity.save`, `storefront.products.list` /
    `storefront.products.save` / `storefront.products.setStatus` / `storefront.products.delete`,
    `storefront.image.upload` / `storefront.image.list` / `storefront.image.delete`,
    `storefront.orders.list` / `storefront.orders.get` / `storefront.orders.status`.
- **Nouvelle migration** `supabase/migrations/<ts>_storefront_tables.sql` avec :
  - tables : `storefronts` (1 par workspace), `storefront_products`, `storefront_orders`,
    `storefront_order_status_history`,
  - RLS : owner-write (workspace membership, pattern `bg_assert_workspace_access`),
    LECTURE PUBLIQUE uniquement via SECURITY DEFINER (pas de policy publique),
  - slug unique global (`lower(slug)`), contraintes d'identité vérifiables à l'exécution.
- **Relais Netlify** `/api/storefront` (même motif que `/api/business-grow`) : POST uniquement,
  forward vers `storefront`, aucune authentification exigée par le relais lui-même
  (la fonction Edge est l'arbitre).
- **Page publique** : `/boutique/:slug` (SPA), chargée via la fonction Edge publique ;
  rendu mobile-first, panier + checkout + confirmation, SEO/OG injecté côté client,
  pages d'erreur propres (404/dépublié).
- **Manager** : nouvel onglet « Boutique » dans Business Grow, remplacé par `StorefrontWorkspace`
  enrichi : identité (logo/bannière/couleurs), catalogue (photos, catégories, statuts),
  publication, commandes (liste/détail/historique de statuts/actions).

## 3. Modèle de données (détaillé dans la migration)

### `storefronts` (1 par workspace, slug unique global)
`id uuid (pk)` · `workspace_id uuid unique not null FK` · `slug text unique not null`
(slugify, 3–60, alphanumériques + `-`) · `name text` (nom public) · `headline text` · `description text`
· `logo_path text` (storage path) · `banner_path text` (storage path) · `contact_email text` · `contact_phone text`
· `colors jsonb` `{ primary, accent }` (validation hex) · `presentation jsonb`
`{ currency }` · `published boolean default false`
· `published_at timestamptz` · `created_at timestamptz` · `updated_at timestamptz`.

### `storefront_products`
`id uuid (pk)` · `storefront_id uuid FK not null` · `name text` · `description text`
· `price_xof numeric(14,2) null` (null = prix sur demande) · `category text` ·
`image_paths text[]` (max 10, chemins publics) · `status text` ('visible' | 'hidden')
· `availability text` ('available' | 'unavailable') · `created_at` · `updated_at`.
Limite : 500 produits par boutique. Index sur `(storefront_id, status)`.

### `storefront_orders`
`id uuid (pk)` · `workspace_id uuid` (isolation) · `storefront_id uuid FK` · `number text unique`
(numéro stable `CMD-<année>-<seq>`, séquence par workspace) · `status text`
('nouvelle' | 'confirmee' | 'en_preparation' | 'expediee' | 'livree' | 'annulee')
· `customer_name text` · `customer_email text` · `customer_phone text`
· `customer_address text` (adresse/lieu — libre) · `customer_note text`
· `items jsonb` (`[{ product_id, name, quantity, unit_price, subtotal }]` –
  `unit_price`/`subtotal` recalculés côté serveur) · `total_xof numeric(14,2)` (recalculé
  serveur, jamais reçu du client) · `currency text default 'XOF'`
· `created_at timestamptz` · `updated_at timestamptz` · `created_via text default 'public_checkout'`.
Limite : 20 lignes par commande.

### `storefront_order_status_history`
`id uuid (pk)` · `order_id uuid FK on delete cascade` · `status text` · `note text` ·
`created_at timestamptz`.
Chaque changement de statut = une ligne, y compris la création (status initial `nouvelle`).

### Storage
Nouveau bucket public `storefront-assets` (photo produits, logo, bannière) :
lecture publique, écriture owner uniquement (membres du workspace, path
`${workspace_id}/${storefront_id}/${uuid}.${ext}`) — même motif que `ugc-assets`
mais avec lecture publique. 50 Mo max, liste MIME close (images).

## 4. Endpoints publics (aucun JWT)

### `storefront.public.get`
`{ slug }` → resolve par slug (normalisé). Si inexistant OU `published=false` →
`{ error: { code: 'NOT_FOUND' } }` avec un message public neutre (pas de fuite
sur l'existence/la publication). Sinon :
`{ store: { name, headline, description, logoUrl, bannerUrl, colors, contactEmail, contactPhone, currency, publishedAt, productCount, categories },
   products: [{ id, name, description, price, category, images, availability, status }] }`
— **jamais** : stock, coût, identifiants, `workspace_id`, `storefront_id`,
commandes, coordonnées internes.

### `storefront.public.orders.create`
`{ slug, customer: { name, email, phone, address?, note? }, lines: [{ productId, quantity }] }`
— jamais de montant client. Serveur :
1. resolve slug + contrôle `published=true` (sinon 404) ;
2. validation stricte (longueur, quantité 1–99, lignes ≤ 20, name/email/phone/address
   bornés) ;
3. resolve les produits (status visible, prix serveur) ; produit absent/masqué/rupture
   ou sans prix → refus clair du produit ;
4. recalcul total depuis prix serveur (`unit_price × quantity`, somme) ;
5. insertion commande + historique `nouvelle` (transaction) ;
6. réponse publique : numéro, total recalculé, statut initial, date — aucune donnée interne.

Chaque ordre n'est jamais marqué payé : aucun paiement n'existe dans le schéma public.

## 5. Endpoints owner (JWT + membership, pattern existant)

- `storefront.get` → identité complète (incl. produits + commandes + historique) ;
- `storefront.identity.save` → maj identité (name/headline/description/logo/banner/email/phone/colors/presentation) — publie l'ancienne date de publication ;
- `storefront.publish` / `storefront.unpublish` → publie/dépublie (re-vérification published_at, unpublished = 404 public) ;
- `storefront.products.list` / `.save` / `.archive` / `.setStatus` (visible/hidden) / `.setAvailability` ;
- `storefront.orders.list` / `.get` → liste commandes avec statuts + noms clients (données owner) ;
- `storefront.orders.status` → changement de statut (jamais de saut permis sauf historique),
  écrit la ligne d'historique (initial created = nouvelle) ; jamais via un bug de chevron.

## 6. Frontend

### Page publique `BoutiquePublic.tsx` (réécrite)
- fetch `storefront.public.get` (via relais Netlify `/api/storefront`), fallback direct ;
- état de chargement réseau propre (skeleton), état d'erreur clair, error pages propres
  (404 / dépublié) ;
- responsive mobile-first (grid auto-fill 2/3 colonnes, drawer mobile possible) ;
- navigation par catégories (filtré), recherche texte, détail produit (photos, description, prix) ;
- panier local (session, pas persisté) : qty, sous-total, total ;
- checkout : coordonnées + adresse/lieu (libre), confirmation (numéro + recap, via state ou localStorage) ;
- SEO client : `document.title` + injection `<meta name="description">`, canonical, OG/Twitter meta
  (OG image = banner ou logo), `robots` via meta `noindex` pour brouillons/dépubliés ;
- statuts visuels : « indisponible », « prix sur demande » ;
- partage WhatsApp / Facebook / Instagram via `navigator.share` puis fallbacks `wa.me` / `https://www.facebook.com/sharer/sharer.php?u=` / Instagram story copy-link.
- **Aucune** prétention d'indexing : le rendu client n'est pas indexable par tous les robots →
  déclaration honnête dans le rapport.

### Manager `StorefrontWorkspace.tsx` (enrichi, inchangé dans la lecture)
- nouvel onglet « Commandes » : liste (statut, nom client, total, date), détail (lignes, historique de statuts), changement de statut avec note (historique) ;
- identité : logo/bannière upload, couleurs (color picker + hex), publication/dépublication, slug (nom de base slugifiée) ;
- catalogue : photos upload/réordonnées/supprimees (Public storage), statut (visible/hidden), disponibilité ;
- export HTML catalogue (existant) reste un onglet secondaire.

### Client Edge `src/business/storefront/api.ts`
- `publicGet(slug)` : fetch même origine `/api/storefront` (POST — relais), avec
  `{ action: 'storefront.public.get', slug }` ;
- `publicOrderCreate(slug, payload)` : même canal, `{ action: 'storefront.public.orders.create', ... }` ;
- `ownerStorefrontApi` : owner actions via `/api/storefront` (JWT header le cas échéant).

## 7. Lequel des deux anciens flux

Le lien fragment (`/boutique/<slug>#<charge>`) continue de fonctionner (aperçu).
Le bouton « Copier le lien » de la vitrine passe au lien **propre** `/boutique/<slug>`
(stable), et le banner « Le lien est une photographie » disparaît.

## 8. Tests (scénarios requis)

1. Création + publication d'une boutique (owner) ;
2. Accès public sans auth (slug résolu, payload filtré) ;
3. Browse produits (publics, only visible/available) ;
4. Modification produit → public rafraîchi (le nouveau contenu est servi) ;
5. Dépublication → accès révoqué (404, non dé publié) ;
6. Isolation deux entreprises (slug distinct, payload distinct) ;
7. Création publique de commande (recalcul serveur, numéro) ;
8. Refus de montant/quantité falsifié (recalcul serveur, refus de la ligne) ;
9. Visibilité des commandes par le bon owner (JWT alt + autres) ;
10. Rendu mobile/responsive (jsdom + vérifier les classes + layout) ;
11. Métadonnées URL + partage (lien stable, share metadata, noindex brouillon) ;
12. Sécurité des données privées (aucun coût/stock/workspace_id/identifiant exposé).

## 9. Étapes de livraison

1. `docs/BOUTIQUE-ARCHITECTURE.md` (ce fichier) — commit
2. Migration tables + RLS + storage bucket (commit)
3. Edge Function `storefront` (public + owner) + bundle + loader + tests (commit)
4. Client edge (`storefront/api.ts`) + frontend public (Page + composant + checkout + SEO + share) (commit)
5. Manager (`StorefrontWorkspace` enrichi : identité, catalogue, commandes) (commit)
6. Tests + QA + rapport (PR #97 fusionnée le 28/12/2026)

Aucun deploy, aucune action société/crédit/payment — rien de ce plan n'ajoute
une intégration de paiement.
