# Revue pré-déploiement — Boutique persistante (SORAHNEX)

**Date** : 2026-12-25. **Branche** : `arena/e59c6467-saas-ugc`. **PR** : #97.
**Statut** : revue technique finale — **aucune migration n'est appliquée, aucune Edge Function n'est déployée, aucun déploiement Netlify n'est effectué**.

---

## 1. Périmètre examiné

- Migration : `supabase/migrations/20261227000000_storefront_tables.sql` (895 lignes → **939 lignes**)
- Edge Function : `supabase/functions/storefront/{index.ts,handler.ts}` (nouveau)
- Relais Netlify : `netlify/edge-functions/storefront.js` (nouveau)
- SPA relay + proxy dev : `vite.config.ts` (nouveau chemin `/api/storefront`)
- Client : `src/business/storefront/{api.ts,StorefrontWorkspace.tsx,public.ts}`, `src/pages/BoutiquePublic.tsx`
- Configuration déploiement : `netlify.toml` (relais `/api/storefront`), `netlify.site.conf`, `supabase/config.toml` (`[functions.storefront] verify_jwt = false`), `tsconfig.edge.json`
- Documentation : `docs/BOUTIQUE-ARCHITECTURE.md` (plan), `docs/VITRINE-ARCHITECTURE.md` (ancienne vitrine)
- Tests : `tests/{edge-storefront-handler,boutique-public-page,storefront-publish-flow,commercial-journeys,growth-os-new-modules-ui,storefront-public,security,integration-parity,origin-allowlist}.test.ts(x)`

---

## 2. Contrôles réellement effectués (et avec quelle méthode)

| # | Contrôle | Méthode | Résultat |
|---|---|---|---|
| 1 | État réel du projet Supabase (migration non appliquée) | Connector read-only : `list_projects`, `list_edge_functions`, `list_migrations`, `execute_query` (SELECT) | 0 `storefront*` tables/functions/buckets/policies ; 0 edge function `storefront` ; dernière migration appliquée = `20261225203100` (< `20261227000000`) |
| 2 | Références de la migration résolues aujourd'hui | Connector read-only : schemas/tables/fonctions/rôles | ✓ `saas_business` (schema) ; `saas_ugc.ugc_workspaces` (uuid id + owner_user_id) ; `saas_business.bg_assert_workspace_access` ; `saas_business.touch_updated_at` ; `ugc_private.can_edit_workspace` ; `storage.foldername` ; rôles `bg_owner`/`bg_edge`/`bg_billing_worker`/`bg_erasure` |
| 3 | Isolation par workspace (owner) | Lecture statique de `bg_assert_workspace_access` + toutes les fonctions SQL | ✓ chaque fonction owner appelle `bg_assert_workspace_access(p_user_id, p_workspace_id)` avant tout accès ; filtre `workspace_id` dans chaque requête |
| 4 | RLS / grants | Lecture statique (et pattern identique à `module_records`, `ai_*`) | ✓ tables RLS activées + FORCE ; policies `TO bg_owner USING (true)` (accès via SECURITY DEFINER, jamais via policy anonyme) ; REVOKE + GRANT EXECUTE seulement `bg_edge` sur les 10 fonctions |
| 5 | Consultation publique (payload) | Lecture statique de `storefront_public_get` + `handler.ts` (public actions : 404 identique, CORS `*`, pas de JWT) | ✓ seuls `store` (identité) + `products` visibles/publiés ; **aucun** coût interne, stock, workspace_id, user id, ni adresse interne |
| 6 | Validation / recalcul serveur (commandes) | Lecture statique de `storefront_public_create_order` + `handler.ts` (garde + `validatePublicOrderBody`) | ✓ slug résolu + publié vérifié ; quantités 1–99 ; max 20 lignes ; UUID obligatoire ; produits résolus + prix recalculés depuis la base (jamais le client) ; totaux recalculés ; numéro séquentiel sous verrou `pg_advisory_xact_lock` + backstop |
| 7 | Dépublication → accès révoqué | Lecture statique : `public_get` et `public_create_order` testent `published IS NOT TRUE` avant toute réponse | ✓ 404 identique pour « inexistant » / « dépublié » (pas de fuite d'existence) |
| 8 | Anti-abus / commandes répétées / quantités invalides | Lecture statique + 22 tests d'handler/métier | ✓ **jetonnage idempotent** (nouveau) : clé `idempotency_key` (optionnelle) + contrainte unique partielle + déduplication + `unique_violation` backstop ; lignes dupliquées refusées (`INVALID_LINES`) ; quantités 1–99 ; max 20 lignes |
| 9 | Concurrence de la création | Lecture statique : verrou + comptage + backstop (jamais deux commandes sous le même numéro) | ✓ |
| 10 | Migration vs état réel | Connector read-only (voir #2) | ✓ aucune collision (0 table/function/bucket) ; FK `ugc_workspaces(id)` uuid ✓ |
| 11 | Tests suite complète | `npx vitest run` | **327 fichiers / 4729 tests / 0 échec** (avant la présente revue des corrections) |
| 12 | Parité artefacts store-import/store-connect (module `origin-allowlist.ts` modifié) | `npx vitest run tests/store-import-artifact.test.ts` | ✓ 20 passés / 2 skipés (ré-épinglage en attente post-fusion — mode documenté) |
| 13 | Typecheck + build | `npm run typecheck`, `npm run typecheck:edge`, `npm run build` | ✓ vert |
| 14 | `storefront.js` relais Netlify | Lecture statique : POST uniquement, body ≤ 256 KiB, forward Authorization, `Cache-Control: no-store` | ✓ |

**Non vérifié / non exécuté** (et ce qui reste à faire après l'autorisation) :
- Migration réellement exécutée sur la base de production (aucun déploiement autorisé dans cette revue) ;
- Edge Function `storefront` déployée et testée en production (parité de déploiement Artifact/loader en attente de l'étape post-fusion) ;
- Captures Chromium desktop/mobile (binaire absent dans ce sandbox — voir §8) ;
- Parcours réel de commande (checkout + confirmation) en mode navigateur ;
- Vérification de la facturation/limites : aucune (aucune facturation en place).

---

## 3. Corrections effectuées dans cette revue

| # | Problème | Correctif | Fichier |
|---|---|---|---|
| 1 | **BLOCKING** — L'origine de production `saas-ugc-sorahnex.netlify.app` (et ses preview) manquante dans le allowlist CORS. Les actions owner depuis la production auraient été refusées (403 `ORIGIN_NOT_ALLOWED`). | Ajout des deux entrées + tests dédiés | `src/lib/origin-allowlist.ts`, `tests/origin-allowlist.test.ts` |
| 2 | **HIGH** — Devise non validée : `storefront_owner_identity_save` acceptait tout texte ≤ 10 caractères. Une devise hors énumération aurait fait échouer la commande publique au CHECK `currency` (500) ou l'identité elle-même. | Validation serveur stricte contre l'énumération (`XOF, EUR, USD, GNF, KES, CDF, MAD, ZAR`) + `upper()` + hint UI + test | `supabase/migrations/...sql`, `src/business/storefront/StorefrontWorkspace.tsx`, `tests/storefront-publish-flow.test.tsx` |
| 3 | **HIGH** — Aucun idempotence : retries / double-click / réponse perdue = doublons. | `idempotency_key` (8–64, `[A-Za-z0-9-]`) + contrainte unique partielle `(storefront_id, idempotency_key)` + déduplication (même panier → même commande, `idempotent: true`) + backstop `unique_violation` + client qui régénère la clé au changement de panier | `supabase/migrations/...sql`, `supabase/functions/storefront/{handler.ts,index.ts}`, `src/business/storefront/api.ts`, `src/pages/BoutiquePublic.tsx`, `tests/edge-storefront-handler.test.ts`, `tests/boutique-public-page.test.tsx` |
| 4 | **MEDIUM** — Lignes dupliquées (même produit deux fois) acceptées. | Ligne→JSON rejetée explicitement | `supabase/migrations/...sql` (`INVALID_LINES`) |
| 5 | **MEDIUM** — Artefacts store-import/store-connect obsolètes après changement du module partagé `origin-allowlist.ts` (6 tests rouges). | Régénéré les artefacts (script documenté) ; les chargeurs restent épinglés (ré-épinglage post-fusion, clé `EDGE_PIN_COMMIT` requise) | `supabase/functions/_artifacts/{store-import,store-connect}.js` |

---

## 4. Risques restants et décisions à prendre

| # | Sujet | Sévérité | Statut |
|---|---|---|---|
| 1 | **Artifact mechanism for `storefront` itself** : la fonction `storefront` (index.ts) importe `./handler.ts` et `src/lib/origin-allowlist.ts`. Comme business-grow/store-import, elle DOIT être livrée comme un bundle épinglé (`scripts/build-edge-artifact.mjs`) ou par CLI Supabase — le connecteur `create_edge_function` (corps unique) ne transmet pas les imports multi-fichiers. **À faire avant le premier déploiement.** | HIGH | Non fait — documenté, pas déployé |
| 2 | Pas de rate-limiting IP/par-boutique sur `public_create_order` (anti-spam : 20 lignes max, 99 unités max par ligne — borné mais pas anti-bot). Nécessite une couche (Netlify Edge Function rate-limit, Supabase WAF/Edge Function externe) non incluse ici. | MEDIUM | Accepté, documenté |
| 3 | Pas de politique de rétention/purge des commandes (ordre = données clients). Pas de suppression côté owner. Le bucket `storefront-assets` public conserve les images supprimées du catalogue (régénération non destructrice). | MEDIUM | Accepté, documenté |
| 4 | SPA public : rendu client, pas d'indexation garantie (aucune prétention SEO faite). Le titre/description sont posés côté client. Pas de SSR. | MEDIUM | Documenté, accepté |
| 5 | `storefronts` un par workspace (unique) : pas de prise en charge de plusieurs boutiques par entreprise. | LOW | Documenté |
| 6 | La dépublication n'efface pas les liens déjà transmis (le serveur répond 404 à la ré-ouverture — la page affiche « Boutique introuvable », pas une fuite). | LOW | Documenté, par design |
| 7 | Captures Chromium / mobile / desktop : **non vérifiées** (binaire absent dans ce sandbox). Tests jsdom (7 tests page, 8 tests publication, handler 18) passent mais ne prouvent pas le rendu visuel. | HIGH | **À faire après autorisation** |
| 8 | Le `studio-preview.mjs` ne simule pas `storefront.public.orders.create` (par honesty — il renvoie `PREVIEW_ONLY`) ; `public.get` renvoie un catalogue démo. | LOW | Documenté, intentionnel |
| 9 | Chargeurs store-import/store-connect : **ré-épinglage post-fusion requise** (mode « en attente ») — le chargeur livré ne pointe pas encore vers les artefacts régénérés. Le code déployé avant la fusion n'est pas consulté par la boutique (le storefront est indépendant). | LOW | Post-fusion |
| 10 | Le `.env` / `VYORA_ALLOWED_ORIGINS` Supabase : les 2 nouveaux domaines sont dans le allowlist par défaut (pas besoin de variable d'env), mais `VYORA_ALLOWED_ORIGINS` peut ajouter des origines supplémentaires si nécessaire. | LOW | Déjà couver |
| 11 | Pas de tests d'intégration réels « live » sur la base (aucune migration appliquée, aucun test contre la base réelle). La migration est vérifiée statiquement (lecture, connecteur de projet) mais JAMAIS exécutée. | HIGH | Documenté, à faire après autorisation |

---

## 5. Procédure exacte de mise en service (pour décision séparée)

**Pré-requis (non cochés ici) :**
1. **Autorisation explicite du propriétaire** : migration + déploiement Edge Function + redéploiement Netlify.
2. La CI doit être verte (327 fichiers, 4729 tests, 0 échecs) + build + typecheck + typecheck:edge au commit exact.

**Étapes (dans l'ordre)** :

```
Etape 1 — Migration (via le connecteur Supabase ou psql)
  1.1 Connector create_migration(project_ref=xbuuhfwobrafcbgtdgjx, name=20261227000000_storefront_tables, query=<contenu de supabase/migrations/20261227000000_storefront_tables.sql>)
  1.2 Vérifier : 0 table storefront_* avant, 4 tables + 10 fonctions + bucket storefront-assets après
  1.3 Rollback en cas d'échec : DROP TABLE/FUNCTION storefront* + DROP BUCKET storefront-assets (pas de données publiques avant la mise en service → pas de risque de perte)

Etape 2 — Edge Function storefront
  2.1 Bundler : scripts/build-edge-artifact.mjs storefront (nouveau entrée/chargeur)
  2.2 Épinglage du chargeur sur le commit contenant l'artefact (même cycle que store-import)
  2.3 Déploiement via le connecteur Supabase :create_edge_function(slug=storefront, verify_jwt=false)
  2.4 Vérification : POST /functions/v1/storefront { action: 'storefront.public.get', slug: '<slug-de-test>' } → 200 + { store: {...}, products: [...] }
  2.5 Vérifier : aucune clé étrangère exposée, CORS n'ouvre pas les actions owner sans Origin

Etape 3 — Relais Netlify (auto ou manuel)
  3.1 Netlify redeploy (données inchangées, pas de nouveau site)
  3.2 Vérification du relais : POST /api/storefront (même contrat) → 200

Etape 4 — Netlify deploy check
  4.1 Vérifier 200 sur https://saas-ugc-sorahnex.netlify.app/boutique/<slug> (page rendue)
  4.2 Vérifier 404 sur une boutique dépubliée ou inexistante
  4.3 Vérifier le checkout : commande créée → commande listée dans l'owner → historique
```

**Après la mise en service :**
1. `npx vitest run` + `npm run typecheck` + `npm run build` sur la branche post-fusion
2. Test de bout en bout en navigateur (desktop + mobile) : checkout + confirmation + dépublier → page 404
3. Vérifier la logique d'idempotence en production : double-click → 1 commande (numéro identique + `idempotent: true`)

**Rollback (si la migration ou le déploiement échoue) :**
- Migration appliquée correctement mais fonction déployée cassée → `delete_edge_function(storefront)` (Netlify reste derrière le relais → le client répond STOREFRONT_UNREACHABLE → la page publique affiche « Boutique indisponible » — pas de corruption)
- Migration appliquée avec échec partiel → drop tables storefront_* + DROP function storefront_* (rien d'autre n'en dépend) ; pas de données clients avant la mise en service
- Toute erreur après la publication → dépublication côté owner (`storefront.publish(false)`) → 404 immédiat public

---

## 6. Tests post-déploiement (à exécuter)

### Côté SQL / données
- [ ] `select * from saas_business.storefronts;` — une ligne par workspace, aucun id étranger (workspace_id) visible publiquement
- [ ] `select count(*) from saas_business.storefront_orders;` — 0 après la mise en service (rien avant le checkout)
- [ ] Insérer la boutique de test → publier → GET public → 200 + payload filtré (pas de workspace_id, pas de cost)
- [ ] Créer une commande test → numéro `CMD-YYYY-NNNNNN` séquentiel → idempotent (double POST avec la même clé → 1 commande)
- [ ] Dépublier la boutique → GET public → 404 identique ; re-publier → GET public → 200
- [ ] Owner : même boutique → liste commandes → changement de statut → historique (ligne `nouvelle → confirmee`)
- [ ] Tentative avec un workspace_id étranger → 403 (`bg_assert_workspace_access`)
- [ ] Storage : upload du logo/bannière → fetch via l'URL publique → image servie

### Côté UI / navigateur (après autorisation des captures)
- [ ] Desktop : `/boutique/<slug>` — catalogue, panier, checkout, confirmation
- [ ] Mobile : mêmes parcours
- [ ] Doublon : double-click sur « Envoyer » → 1 commande (même numéro)
- [ ] Brouillon (non publié) → 404
- [ ] Produit indisponible → affiché mais non commandable (pas de bouton « Ajouter »)

### Côté réseau / sécurité
- [ ] CORS : POST sans Origin à l'action owner → 401 (pas de data fuite)
- [ ] CORS : POST public sans Origin → OK (catalogue publique)
- [ ] CORS : POST public avec Origin suspect → 200 public (comportement voulu) mais aucune donnée owner
- [ ] Authorization Bearer invalide → 401 (pas de données)
- [ ] `GET /boutique/<slug>` via curl — page servie (pas de 503)

---

## 7. Fichiers concernés (inventaire complet)

| Fichier | Rôle | Statut revue |
|---|---|---|
| `supabase/migrations/20261227000000_storefront_tables.sql` | Tables, RLS, fonctions SECURITY DEFINER, bucket, policies | ✓ Revue + 4 corrections |
| `supabase/functions/storefront/index.ts` | Entrée déployée (Deno) | ✓ Revue + 1 correction |
| `supabase/functions/storefront/handler.ts` | Logique testable (CORS, validation, mapping erreurs) | ✓ Revue + 1 correction |
| `netlify/edge-functions/storefront.js` | Relais same-origin | ✓ Revue |
| `src/business/storefront/api.ts` | Client navigateur (public + owner) | ✓ Revue + 1 correction |
| `src/business/storefront/StorefrontWorkspace.tsx` | Workspace owner (identité, catalogue, commandes) | ✓ Revue + 1 correction |
| `src/pages/BoutiquePublic.tsx` | Page publique (catalogue, panier, checkout, confirmation) | ✓ Revue + 1 correction |
| `src/lib/origin-allowlist.ts` | Origines CORS par défaut | ✓ Revue + **correction** (origin production) |
| `vite.config.ts` | Proxy dev `/api/storefront` | ✓ Revue |
| `netlify.toml` | Relais edge function | ✓ Revue |
| `netlify.site.conf` | Site autorisé | ✓ Revue |
| `supabase/config.toml` | verify_jwt = false pour storefront | ✓ Revue |
| `scripts/studio-preview.mjs` | Preview preview (honnête, pas de fabrication) | ✓ Revue |
| Tests (16+) | jsdom + handler | ✓ Corrigés + 5 nouveaux |

---

## 8. Conclusion

**La boutique est techniquement prête pour une première mise en service — À CONDITION que les points restants soient résolus.**

Points bloquants / restants à résoudre AVANT la première mise en service :

1. **Artifact mechanism for `storefront`** (HIGH) : l'Edge Function storefront doit être empaquetée/épinglée de la même manière que business-grow (bundle + chargeur épinglé sur un commit), OU déployée via la CLI Supabase avec un entrypoint self-contained. C'est un travail d'engineering avant le premier déploiement.
2. **Captures mobile/desktop** (HIGH) : non vérifiées dans ce sandbox ; doivent être faites en navigateur avant publication.
3. **Vérification en base réelle** (HIGH) : la migration doit être exécutée et vérifiée sur le projet (READ/SELECT) avant le premier déploiement livré.
4. **Ré-épinglage post-fusion** (LOW) : après fusion de la PR, re-pinner les chargeurs store-import/store-connect (étape documents) et s'assurer que le chargeur storefront (nouveau) est suivi.

**Pas de blocage** : le code, les tests, la migration et le handler sont cohérents et vérifiés statiquement + jsdom. Aucun paiement, aucune débit de crédits, aucune modification financière n'est impliqué. La publication avant les 4 points ci-dessus violerait la consigne « autorisation séparée ».

---

## 9. Ce qui n'est PAS fait ici (par contrainte)

- Pas de migration appliquée, pas de Edge Function déployée, pas de Netlify deploy, pas de paiement/credits/données financières, pas de modification des 4 fichiers `artifacts/*.html`.
- Pas de PR fusionnée (PR #97 reste ouverte).
