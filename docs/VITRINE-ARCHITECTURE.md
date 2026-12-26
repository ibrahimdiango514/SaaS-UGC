# Vitrine commerciale — audit, limite et proposition d'architecture

**Date** : 2026-12-25. **Branche** : `arena/e59c6467-saas-ugc`.

Ce document n'est pas un plan de déploiement : c'est un audit honnête de ce qui
est réellement implémenté, ce qu'il ne fait pas, et ce qu'il faudrait pour
obtenir une vraie vitrine publique persistante — sans nouveau projet Supabase ni
Netlify.

---

## 1. Architecture actuelle : un lien de photographie, pas une page publique

### 1.1 Ce qui existe

- `/boutique/<slug>` (SPA) lit **uniquement le fragment d'URL** (`#…`) via
  `vitrineDepuisPartage()`. Aucune requête réseau, aucune lecture en base.
- La publication : `StorefrontWorkspace` écrit l'état « publié » dans le record
  `bg_module_storefront_settings` (scopé à l'entreprise, via l'Edge Function).
- Le « Copier le lien » : `lienPublique(pagePayload(), slug)` encode la vitrine
  publiée (titre, description, coordonnées, produits visibles) dans le fragment.
- La page `BoutiquePublic` : affiche l'identifiant, la description, les
  coordonnées, les produits et leur prix. Rendu React (échappement automatique).
- Encodage/décodage stricts (`PAGE_LIMITS` : 160/1000/60 produits), version
  `v: 1`, refus de toute charge malformée ou d'une autre version.

### 1.2 Ce que ca vérifie

- **Création/publication** : ✅ record scopé, écrit par l'Edge Function.
- **Ouverture sans connexion** : ✅ aucune lecture en base, aucun réseau —
  l'aperçu marche pour tout le monde avec le lien.
- **Affichage** : ✅ identité, description, coordonnées publiques, produits
  (nom, description, prix, type), état vide propre.
- **Mobile** : ✅ le CSS est responsive (grille `sm:`/`lg:`, `max-w-4xl`),
  mais aucune vérification visuelle réelle — à tester en production.
- **Encodage** : ✅ montage base64url UTF-8 (pas de `btoa` sur les accents),
  relecture stricte avec bornes.
- **Confidentialité** : ✅ le lien ne contient **que** la vitrine publiée —
  aucun secret, aucun identifiant de session, aucun identifiant de workspace,
  aucun produit décoché, pas de stock, pas de coût, pas de brouillon.
  Choix assumé : les coordonnées publiques (téléphone, e-mail) **font partie**
  du partage — c'est leur objet.

### 1.3 Ce que ca ne fait PAS — et ce n'est pas un bogue d'implémentation

- **Le lien n'est ni révocable ni tracable.** Une fois copié, il affiche la
  photographie qu'il contient, pour toujours, pour qui le reçoit. La
  dépublication dans le workspace change l'état du record, mais **ne vide
  aucun lien déjà transmis**.
- **Il ne se met pas à jour.** Modifier la vitrine après publication ne réécrit
  pas le lien existant : le lien est reconstruit à chaque clic depuis l'état
  courant du record. Le lien copié aujourd'hui, et le lien copié demain, sont
  deux photographies différentes.
- **Le slug est cosmétique.** Il n'est utilisé que dans le chemin de la route
  (`/boutique/<slug>`) ; la charge ne dépend pas de lui. Changer le slug ne
  change rien au contenu.
- **Les URL longues cassent.** Avec 60 produits remplis, la charge atteint
  ~52 Ko → l'URL dépasse 2 000 caractères. Les applications de messagerie et
  les SMS tronquent ou refusent (~1 600–2 000 en pratique). Voir §2.
- **Aucun traçage ni mesure.** Aucune vue, aucun clic, aucune source — et
  c'est un fait assumé de la conception (fragment d'URL), pas une fuite.
- **Aucune prévisualisation côté serveur.** L'image est une photographie, pas
  une page. Aucun SEO, aucune méta, aucune liste d'images.

### 1.4 Verdict honnête

Pour un petit catalogue d'artisan — une poignée de produits, une relation
client établie — c'est un partage simple et fiable, zéro risque de fuite.

Pour un commerce moderne (100 produits, coordonnées à mettre à jour, aperçu
pour des clients inconnus, SEO, publication/édition fréquentes, relecture par
n'importe qui qui reçoit le lien), c'est un **prototype de partage** : il résout
le partage simple, pas la présence commerciale.

---

## 2. Seuil d'URL — courbes réelles

| Contenu | Longueur du fragment | Statut |
|---|---|---|
| Vitrine réaliste (5 produits, texte normal) | ~2,5 ko | ✅ fiable |
| 40 produits remplis | ~35 ko | ⚠️ troncature à la transmission |
| 60 produits remplis | ~52 ko | ❌ non transmis |

La limite mobile (WhatsApp, SMS, mailto) est d'environ 2 000 caractères.
L'interface le signale désormais (bloc d'avertissement + toast à la copie) ;
voir `LIMITE_LIEN_CARACTERES` dans `src/business/storefront/public.ts`.

**Ce n'est pas un bogue bloquant : c'est une contrainte de l'architecture.**
Le seul remède complet est le backend (§3).

---

## 3. Proposition d'architecture : vitrine publique persistante

### 3.1 Contraintes

- Zéro nouveau projet Supabase / Netlify.
- Réutiliser `business-grow` (déjà déployé), `bg_module_*`, et la route
  `/boutique/<slug>`.
- Aucun paiement, aucune génération payante, aucune dépense.

### 3.2 L'idée : un slug stable, servi par l'Edge Function

Au lieu d'encoder la vitrine dans le fragment, on encoderait **uniquement le
slug** (`/boutique/<slug>`). La page `/boutique/<slug>` ferait un GET public
à l'Edge Function `business-grow`, qui renverrait la vitrine publiée par slug —
jamais un autre champ, jamais un record de l'espace de l'utilisateur.

```
GET /api/business-grow
  X-Workspaces-slug: <slug>
  → { workspaceName, headline, description, contactEmail, contactPhone,
      publishedAt, products: [{ name, description, price, kind }] }
```

- **Clé d'indexation** : `bg_module_storefront_settings` déjà scopé
  (`workspace_id`, `slug` unique par espace).
- **Flux de publication** : même UX que aujourd'hui (bouton « Publier »,
  « Dépublier »), mais la page publique se rafraîchit automatiquement —
  modifier le titre se répercute au prochain chargement de la page.
- **Un lien ne devient plus une photographie** : c'est une photo **partagée
  avec le temps**. Un ancien lien cesse de fonctionner dès la dépublication.
- **Traçage** : une vue simple sur `publishedAt` + compteur de vues
  (optionnel — jamais de données personnelles).

### 3.3 Ce qu'il faut ajouter (architecture proposée)

1. **SQL** : contrainte `UNIQUE (workspace_id, slug)` sur
   `bg_module_storefront_settings` + fonction `bg_public_storefront_by_slug`
   SECURITY DEFINER, qui :
   - lit uniquement le record où `published = true` ;
   - renvoie la même forme que la charge actuelle (`ChargeDeVitrine`) ;
   - en cas de record absent ou non publié → `null` (page d'attente).
   - rate-limit (ex. 60 lectures/minute par IP) — à côté, à prévoir si
     la page devient publique.
2. **Edge Function** : action `storefront.public` — GET, public (pas de JWT),
   avec `Cache-Control: public, max-age=60`. Doit garantir :
   - aucun identifiant de workspace ne sort (pas de `id`, pas de
     `workspace_id`) ;
   - seuls les produits actifs et sélectionnés (`visibleProductIds`) sont retournés ;
   - aucun coût, aucun stock, aucun note, aucun identifiant de produit interne.
3. **Page publique `/boutique/<slug>`** : remplace la lecture du fragment par
   un GET à `/api/business-grow?action=storefront.public&slug=<slug>`.
   En développement local, le relais Netlify proxifie `/api/*` vers Supabase.
4. **Lien de partage** : `/boutique/<slug>` sans fragment, affiché dans le
   workspace comme URL stable, avec « Dernière publication le {date} ». Le
   bouton « Copier le lien » ne copie plus une photographie mais une adresse
   courte et stable.
5. **Tests** : contrat page publique (GET 404 sans publier, 200 publié),
   contrat SQL (slug non publié → null, slow-rate-limit), idempotence
   (plusieurs lectures = plusieurs appels, jamais de réplication).

### 3.4 Ce que cela ne changerait pas

- Les coordonnées publiques restent publiques (par design).
- Le catalogue exportable en HTML reste disponible pour les relations
  fermées (pas de backend requis).
- La dépublication garde-t-elle les liens précédents fonctionnels ? Non —
  c'est **voulu** et c'est le comportement attendu d'une vraie page publique.

### 3.5 Ce que cela ne remplacerait pas

- Un site web complet avec SEO, blog, et boutique en ligne : c'est un second
  lot de travail, explicitement hors périmètre.
- Une CDN ou un hébergement CDN : non nécessaire.

---

## 4. Ce que je recommande aujourd'hui

**Maintenir la solution actuelle (fragment d'URL) pour les catalogues
modestes**, avec les corrections de §1 et de ce document, et **suivre le
plan de §3 comme prochain lot** quand le module sera stable.

Pour qu'une vitrine ait la **même stabilité une page publique réelle** dès
aujourd'hui, les étapes minimales sont :

1. Conserver l'état publié comme clé d'accès (current : publication en
   record).
2. Rendre l'URL de partage **stable** (`/boutique/<slug>`) au lieu d'une photo.
3. Réduire les produits visibles pour garder les liens courts.
4. Prévoir le backend `storefront.public` dès la prochaine itération.
