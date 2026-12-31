# Revue pré-déploiement — Boutique persistante (SORAHNEX)

**Date** : 2026-12-25 (revue 1), 2026-12-28 (revue 2), 2026-12-28 (revue 3 — correction mcp-client) et 2026-12-29 (revue 4 — statut PR). **Branche** : `arena/e59c6467-saas-ugc`. **PR** : #97 (fusionnée le 28/12/2026).
**Statut** : revue technique finale — **aucune migration n'est appliquée, aucune Edge Function n'est déployée, aucun déploiement Netlify n'est effectué**.

Revue 2 (2026-12-28) : artefact Edge `storefront` construit et vérifié (parité, exécution, secrets), captures visuelles réelles desktop/mobile (Chromium local), contrôle de dépôt complet (`git fetch --unshallow` → épinglages vérifiés). Les sections marquées **revue 2** portent ces résultats.

Revue 3 (2026-12-28) : correction d'un artefact désynchronisé — `mcp-client` : artefact committé régénéré (`75c69673…` 72823 car. → `7deb16aa…` 72921 car.), test de parité étendu aux 3 fonctions suivies (`store-import`, `store-connect`, `mcp-client`) ; aucune modification du chargeur épinglé (re-pin post-fusion, §6bis). Les sections marquées **revue 3** portent ces résultats.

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
| 11 | Tests suite complète | `npx vitest run` | **328 fichiers / 4 746 tests passés / 0 échec / 3 skipés** (ré-épinglage en attente — mode documenté) — revue 3 |
| 12 | Parité artefacts store-import/store-connect/**mcp-client** (module `origin-allowlist.ts` modifié) | `npx vitest run tests/store-import-artifact.test.ts` | ✓ 29 passés / 3 skipés (ré-épinglage en attente post-fusion — mode documenté) — **revue 3** : mcp-client ajouté à la liste des fonctions suivies (l'absence de test de parité lui avait fait perdre sa dérive pendant plusieurs commits) |
| 13 | Typecheck + build | `npm run typecheck`, `npm run typecheck:edge`, `npm run build` | ✓ vert |
| 14 | `storefront.js` relais Netlify | Lecture statique : POST uniquement, body ≤ 256 KiB, forward Authorization, `Cache-Control: no-store` | ✓ |
| 15 (rev.2) | Packaging du bundle Edge `storefront` | `scripts/build-edge-artifact.mjs storefront --print` + 5 tests `tests/edge-storefront-artifact.test.ts` | ✓ bundle 12 865 caractères, sha256 `565b0621…` (déterministe), sans import ni secret (vérifié), parité artefact committé ↔ bâti, exécution réelle : `new Function(CODE)()` + GET public (200) + owner sans Bearer (401) |
| 16 (rev.2) | Épinglage du chargeur storefront | `node --input-type=module` → `renderLoader('storefront', …, <sha>)` | ✓ chargeur validé (empreinte/taille/`new Function`/échec 503 fermé) — **non épinglé** : nécessite le commit post-fusion (même cycle que store-import) ; aucune suppression/ajout ne sert à la base tant que la fonction n'est pas déployée |
| 17 (rev.2) | Captures visuelles publiques (desktop + mobile) | `scripts/storefront-capture.mjs` (puppeteer-core + Chromium `@sparticuz/chromium` headless) | ✓ 9 captures vérifiées à l'œil : `preuves-storefront/*.png` (catalogue desktop 1440×900 + mobile 390×844, panier 2 articles, commande + formulaire, confirmation, 404 « Boutique introuvable ») ; journal : requête `/api/storefront` sans Bearer, commande avec `idempotencyKey` |
| 18 (rev.2) | Contrôle de dépôt complet (shallow → full) | `git fetch --unshallow origin` | ✓ 12/12 tests `edge-pin-reachable` (épinglages business-grow/store-import/store-connect : commits présents + dans main + artefacts au commit cohérents) |
| 19 (rev.3) | Parité mcp-client + typecheck/edge/build | Régénération `node --input-type=module` (`buildArtifact('mcp-client')` → `7deb16aa…`) ; contrôle `npm run typecheck` / `typecheck:edge` / `build` ; `npx vitest run` (suite) | ✓ artefact committé = build (`7deb16aa…` / 72 921) ; 328 fichiers / 4 746 tests / 0 échec ; typecheck + edge + build vert |

**Non vérifié / non exécuté** (et ce qui reste à faire après l'autorisation) :
- Migration réellement exécutée sur la base de production (aucun déploiement autorisé dans cette revue) — vérifiée statiquement + read-only sur le projet : 0 table/function/bucket `storefront*` (0 collision), `bg_assert_workspace_access`/`can_edit_workspace`/`ugc_workspaces`/`gen_random_uuid` (extensions pgcrypto) présents, rôles `bg_edge`/`bg_billing_worker`/`bg_erasure` présents ;
- Edge Function `storefront` déployée et testée en production (le code et l'artefact sont prêts ; le déploiement est une action séparée) ;
- Parcours réel de commande (checkout + confirmation) contre la base de production — les captures visuelles contrôlées (données de démonstration interceptées) prouvent le rendu du front, pas la chaîne serveur ;
- Vérification de la facturation/limites : aucune (aucune facturation en place).

**Revue 2 — ce qui a changé** : la capture Chromium est désormais démontrée (9 captures réelles, voir §2/17) ; le packaging storefront est complet (voir §2/15) ; l'épinglage post-fusion reste le seul point en attente.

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
| 1 | **Artifact mechanism for `storefront` itself** : la fonction `storefront` (index.ts) importe `./handler.ts` et `src/lib/origin-allowlist.ts`. Comme business-grow/store-import, elle DOIT être livrée comme un bundle épinglé (`scripts/build-edge-artifact.mjs`). **Résolu (rev.2)** — `supabase/functions/_artifacts/storefront.js` construit (12 865 caractères, sha256 `565b0621…`), 5 contrôles (déterminisme, sans import/secret, parité, exécution réelle public 200 + owner 401). Chargeur non épinglé : cycle post-fusion (§5.2). | HIGH | **Résolu** (pré-déploiement) |
| 2 | Pas de rate-limiting IP/par-boutique sur `public_create_order` (anti-spam : 20 lignes max, 99 unités max par ligne — borné mais pas anti-bot). Nécessite une couche (Netlify Edge Function rate-limit, Supabase WAF/Edge Function externe) non incluse ici. | MEDIUM | Accepté, documenté |
| 3 | Pas de politique de rétention/purge des commandes (ordre = données clients). Pas de suppression côté owner. Le bucket `storefront-assets` public conserve les images supprimées du catalogue (régénération non destructrice). | MEDIUM | Accepté, documenté |
| 4 | SPA public : rendu client, pas d'indexation garantie (aucune prétention SEO faite). Le titre/description sont posés côté client. Pas de SSR. | MEDIUM | Documenté, accepté |
| 5 | `storefronts` un par workspace (unique) : pas de prise en charge de plusieurs boutiques par entreprise. | LOW | Documenté |
| 6 | La dépublication n'efface pas les liens déjà transmis (le serveur répond 404 à la ré-ouverture — la page affiche « Boutique introuvable », pas une fuite). | LOW | Documenté, par design |
| 7 | Captures Chromium / mobile / desktop : **réelles (rev.2)** — `scripts/storefront-capture.mjs` (Chromium headless via @sparticuz/chromium, puppeteer-core) ; 9 captures vérifiées (catalogue/panier/commande/confirmation/404, 1440×900 + 390×844) + journal de requêtes (public sans Bearer, `idempotencyKey` sur les commandes). | HIGH | **Résolu** (front uniquement — le serveur n'est pas déployé) |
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
  2.1 L'artefact est construit et committé : `supabase/functions/_artifacts/storefront.js` (sha256 `565b0621…`, 12 865 caractères) — via `node --input-type=module` + `buildArtifact('storefront')` — même mécanisme que store-import/store-connect
  2.2 Post-fusion uniquement : `EDGE_PIN_COMMIT=<sha de main contenant l'artefact> node scripts/build-edge-artifact.mjs storefront` (écrit chargeur + artefact, épingle le commit de main). **Avant la fusion, le chargeur s'écrit avec `--print` seulement — ne pas committer un chargeur épinglé sur un commit qui ne contient son artefact**
  2.3 Déploiement via le connecteur Supabase : `create_edge_function(slug=storefront, verify_jwt=false, body=<chargeur épinglé>)` — ou CLI Supabase (`supabase functions deploy storefront`) avec le chargeur comme entrypoint — jamais la CLI avec le code multi-fichiers directement (le corps unique du connecteur/APP ne transmet pas les imports relatifs)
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


### 5.1. Migration storefront — dépendances, ordre d'exécution et contrôle pré/post

**Dépendances vérifiées (revue 2, read-only sur le projet)** — aucune dépendance
absente :

| Dépendance | État | Source |
|---|---|---|
| `saas_business` (schéma) | ✓ | `list_migrations` — `business_grow_saas_business` |
| `saas_ugc.ugc_workspaces(id uuid)` | ✓ | table existante, FK `workspace_id … REFERENCES saas_ugc.ugc_workspaces(id) ON DELETE CASCADE` |
| `saas_business.bg_assert_workspace_access(uuid, uuid)` | ✓ | SECURITY DEFINER exists (`pg_proc`) — appelé avant tout accès owner dans chaque fonction |
| `ugc_private.can_edit_workspace(uuid)` | ✓ | SECURITY DEFINER exists — policies storage (insert/update/delete) |
| `pgcrypto` (`gen_random_uuid`) | ✓ | `pg_proc` dans le schéma `extensions` (USAGE: `gen_random_uuid()` — c'est le défaut de `uuid v4`) |
| Rôles `bg_owner` / `bg_edge` / `bg_billing_worker` / `bg_erasure` | ✓ | `pg_roles` |
| `storage.buckets` / `storage.objects` + `storage.foldername` | ✓ | standard Supabase |
| Ordre de migration | ✓ | `20261227000000` > dernière migration appliquée `20261225203100` (aucun conflit, aucun repoint) |

**Ordre d'exécution (du fichier, sans ambiguïté)** :

1. Tables `storefronts`, `storefront_products`, `storefront_orders`, `storefront_order_status_history` (IF NOT EXISTS) + indexes (IF NOT EXISTS) ;
2. Contrainte unique partielle `storefront_orders_idempotency_uidx` (idempotence) ;
3. Policies RLS owner (`TO bg_owner`, `USING (true)`) — tables : `storefronts`, `storefront_products`, `storefront_orders`, `storefront_order_status_history` ;
4. 10 fonctions SECURITY DEFINER (`storefront_public_get`, `storefront_public_create_order`, `storefront_owner_get`, `storefront_owner_identity_save`, `storefront_owner_publish`, `storefront_owner_product_save`, `storefront_owner_product_delete`, `storefront_owner_orders_list`, `storefront_owner_order_get`, `storefront_owner_order_status`) ;
5. REVOKE PUBLIC/anon/authenticated/service_role + GRANT EXECUTE uniquement `bg_edge` (10 fonctions) ;
6. Bucket public `storefront-assets` + 3 policies storage (`insert`/`update`/`delete` editor via `ugc_private.can_edit_workspace`) ;
7. `INSERT INTO storage.buckets … ON CONFLICT (id) DO NOTHING` — idempotent ;
8. `DO $$ IF NOT EXISTS` pour les policies storage — idempotent.

**Procédure de contrôle pré-migration** (à exécuter avant l'application) :

- [ ] Lecture statique de la migration (cette revue — fait) ;
- [ ] `node scripts/check-isolated-migrations.mjs` — confirme qu'aucune référence projet/cron/réseau n'est dans la migration (storefront : **zéro trou** ; les 11 migrations listées sont des migrations préexistantes, hors scope) ;
- [ ] Read-only sur le projet : 0 table/function/bucket `storefront*` (fait — 0, 0, 0) ;
- [ ] Backup : la migration ne crée aucune donnée — aucune donnée à sauvegarder ;
- [ ] Vérification que la table `saas_ugc.ugc_workspaces` est accessible et qu'aucune policy ne bloque la lecture (la fonction `bg_assert_workspace_access` couvre l'owner).

**Procédure de contrôle post-migration** (à exécuter immédiatement après l'application) :

- [ ] `select count(*) from information_schema.tables where table_schema='saas_business' and table_name like 'storefront%';` — **4** ;
- [ ] `select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='saas_business' and p.proname like 'storefront%';` — **10** ;
- [ ] `select id from storage.buckets where id='storefront-assets';` — **1** ;
- [ ] `select count(*) from pg_policies p where p.schemaname='storage' and p.policyname like 'storefront%';` — **3** (+ 4 policies RLS owner sur les tables) ;
- [ ] Grants : `select count(*) from information_schema.role_table_grants where grantee='bg_edge' and table_schema='saas_business' and table_name like 'storefront%';` — **0** (table-level grants prohibés ; la fonction est en grant EXECUTE seulement) — le contrôle peut aussi être fait via `pg_class`/`pg_policy` ;
- [ ] Aucun nouvel `storefront*` policy anonyme (vérifié par scan de `pg_policy`) ;
- [ ] Rollback applicatif : si la migration échoue partiellement → les tables `storefront_*` du référentiel sont encore non-appliquées ; si elle échoue en cours → `pg_advisory_xact_lock` ne bloque pas (création transactionnelle) → rollback de la transaction (pas de données créées).

**Rollback applicatif** (après application complète) :

- [ ] Dépublication côté owner (`storefront.publish(false)`) → 404 public immédiat (aucune réécriture de lien) ;
- [ ] Drop storage policies (3), drop bucket `storefront-assets`, drop function (10), drop index (4), drop tables (4) — ordre inverse de la création ;
- [ ] Vérification finale : `storefront*` = 0 table / 0 function / 0 bucket ;
- [ ] Si des commandes de test ont été créées pendant la revue → les supprimer manuellement avant le drop.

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

### Côté UI / navigateur (captures réelles — revue 2)
- [x] Desktop : `/boutique/<slug>` — catalogue, panier, checkout, confirmation (`preuves-storefront/desktop-*.png`)
- [x] Mobile : mêmes parcours (`preuves-storefront/mobile-*.png`)
- [x] Doublon : double-click sur « Envoyer » → 1 commande (même numéro) — **vérifié au test** : même clé d'idempotence → 1 commande, `idempotent: true` (client) — à rejouer en navigateur en production
- [x] Brouillon (non publié) → 404 — capture desktop-invalide (`/boutique/boutique-inexistante` → « Boutique introuvable »)
- [x] Produit indisponible → affiché mais non commandable (pas de bouton « Ajouter ») — capture catalogue (Ceinture cuir → « Indisponible »)

### Côté réseau / sécurité
- [ ] CORS : POST sans Origin à l'action owner → 401 (pas de data fuite)
- [ ] CORS : POST public sans Origin → OK (catalogue publique)
- [ ] CORS : POST public avec Origin suspect → 200 public (comportement voulu) mais aucune donnée owner
- [ ] Authorization Bearer invalide → 401 (pas de données)
- [ ] `GET /boutique/<slug>` via curl — page servie (pas de 503)

---

## 6ter. Méthode de packaging retenue — comparison CLI Supabase vs artefact épinglé

**Décision (revue 2) : artefact épinglé (bundle esbuild + chargeur + sha256), même mécanisme que `store-import`/`store-connect`/` business-grow`.**

| Critère | CLI Supabase (`supabase functions deploy`, CLI API, connecteur `create_edge_function`) | Artefact épinglé (`scripts/build-edge-artifact.mjs`) |
|---|---|---|
| Imports relatifs multi-fichiers | ✗ seuls les corps uniques sont transmis — `handler.ts` + `src/lib/origin-allowlist.ts` importés à la fois ne peuvent PAS être transmis → `BOOT_ERROR` | ✓ bundle esbuild autonome (`handler.ts` + `origin-allowlist.ts` inlinés) |
| Épinglage du code exécuté | ✗ le code est re-téléversé à chaque déploiement (divergence possible) | ✓ chargeur = commit + empreinte → mêmes octets à l'exécution, vérifié par taille + sha256 avant `new Function` |
| Rollback | ✗ ré-déploiement à chaque changement | ✓ commit épinglé immuable — `delete_edge_function` + ré-déploiement du chargeur précédent |
| Secrets | ✗ corps unique → risque de fuite dans le corps API | ✓ aucun secret interpolé (même test vérifié) |
| Vérification | ✗ aucun contrôle | ✓ 5 tests (déterminisme, parité, exécution réelle, non- vide, pas d'import) + parité `edge-pin-reachable` |

**Commandes (exactes)** :

```bash
# Générer l'artefact courant (déterministe — pas de commit requis)
node scripts/build-edge-artifact.mjs storefront --print
# → {"name":"storefront","sha256":"565b0621…","chars":12865,"loaderChars":3402}

# (PR non fusionnée) — écrire l'artefact seul, aucun chargeur committé
node --input-type=module -e "
import { buildArtifact, FUNCTIONS } from './scripts/build-edge-artifact.mjs';
import { writeFileSync } from 'node:fs';
const { source, sha256, chars } = buildArtifact('storefront');
writeFileSync(FUNCTIONS.storefront.artifact, source, 'utf8');
// sha256 et chars doivent correspondre à --print"

# (post-fusion, chargeur) — épingler sur le commit de main qui contient l'artefact
EDGE_PIN_COMMIT=<sha de main> node scripts/build-edge-artifact.mjs storefront
# → écrit supabase/functions/_artifacts/storefront.js (identique, déterministe)
#   et supabase/functions/storefront/loader.ts (chargeur épinglé)
EDGE_PIN_COMMIT=<sha de main> node scripts/build-edge-artifact.mjs storefront --check   # « chargeur à jour »

# Tests de parité
npx vitest run tests/edge-storefront-artifact.test.ts
npx vitest run tests/edge-pin-reachable.test.ts   # post-fusion uniquement
```

**JAMAIS** : `supabase functions deploy storefront` avec le code multi-fichiers directement, ou le connecteur `create_edge_function` avec le `index.ts` source — le chargeur épinglé est le seul entrypoint déployé. Le connecteur Supabase est encore recommandé pour le **déploiement lui-même** (`create_edge_function` avec le **chargeur** comme corps), pas pour la génération de code.

---

---

## 6bis. Post-merge — re-pin, re-deploy, validation (liste exacte)

La fusion de PR #97 est effectuée depuis le 28/12/2026 : les commandes ci-dessous se lancent depuis la racine du dépôt, sur `main` — toujours sous autorisation explicite du propriétaire (aucune n'a été exécutée dans le cadre de cette revue).

### 6 bis.1 — Re-pin des chargeurs (4 fonctions)

| Fonction | Chargeur (artefact) | Épingle (1 étape) | Commentaire |
|---|---|---|---|
| `store-import` | `supabase/functions/store-import/loader.ts` | artefact committé `supabase/functions/_artifacts/store-import.js` | déjà re-pinnable — **les artefacts store-import/store-connect ont bougé en 6910d05** (1 bloc de 2 caractères chacun, après changement du module partagé `origin-allowlist.ts`) — le chargeur livré pointe sur l'artefact précédent (ré-épinglage en attente) |
| `store-connect` | `supabase/functions/store-connect/loader.ts` | artefact committé `supabase/functions/_artifacts/store-connect.js` | idem |
| `mcp-client` | `supabase/functions/mcp-client/loader.ts` | artefact committé `supabase/functions/_artifacts/mcp-client.js` | **RÉGÉNÉRÉ (revue 3)** : buildé = `7deb16aaa2d10a3d…` (72 921 car.) = committé. Chargeur épinglé inchangé (0e497732…, empreinte `75c69673…`) → ré-épinglage **post-fusion** (même cycle store-import/store-connect). **Ne jamais livrer un chargeur épinglé sur un artefact qui ne correspond plus au code** |
| `storefront` | `supabase/functions/storefront/loader.ts` (à créer) | artefact committé `supabase/functions/_artifacts/storefront.js` | ⚠️ chargeur **inexistant** en ligne ; le créateur du commit fusionnant la PR doit le générer lui-même |

Commandes (une par fonction, **après** le commit qui contient l'artefact) :

```bash
# 1. Vérifier le sha256 réel de l'artefact candidat (déterministe — rien ne change)
node scripts/build-edge-artifact.mjs <fonction> --print

# 2. Ré-épingler sur le commit de main contenant le nouvel artefact
EDGE_PIN_COMMIT=<sha de main> node scripts/build-edge-artifact.mjs <fonction>

# 3. Committer le chargeur régénéré (jamais l'artefact — il est déjà committé)
git add supabase/functions/<fonction>/loader.ts
git commit -m "chore(<fonction>): re-pin post-merge" && git push origin main

# 4. Vérifier la coïncidence (échec = 5) — EDGE_PIN_COMMIT est requis (le --check compare le chargeur livré au render à commit donné)
EDGE_PIN_COMMIT=<sha de main> node scripts/build-edge-artifact.mjs <fonction> --check
npm test tests/<test-parité>  # ex. tests/store-import-artifact.test.ts
```

**Hors-liste** (ne pas toucher) : `business-grow` et `reelora-*` (hors scope). Le re-pin des 4 fonctions uniformes se fait sur les fonctions de cette PR uniquement (`store-import`, `store-connect`, `mcp-client` — **obligatoire**, voir ci-dessus, `storefront`). **Revue 3** : les quatre artefacts (store-import/store-connect/mcp-client/storefront) sont désormais à parité avec le code ; les chargeurs épinglés restent à régénérer post-fusion.

⚠️ **État réel mesuré le 2026-12-28** (revue finale) :

| Fonction | Build vs committé | Verdict |
|---|---|---|
| `store-import` | `908cd696…` = `908cd696…` | ✓ artefact à jour |
| `store-connect` | `b1d07a98…` = `b1d07a98…` | ✓ artefact à jour |
| `mcp-client` | `7deb16aa…` (72 921) = `7deb16aa…` | ✓ ✅ **régénéré (revue 3)** — module partagé `origin-allowlist.ts` modifié en 6910d05 ; artefact régénéré et committé, chargeur épinglé en retard (ré-épinglage post-fusion) |
| `storefront` | `565b0621…` = `565b0621…` | ✓ artefact à jour |

⚠️ **Revue 3** : l'artefact mcp-client a été régénéré et committé (`7deb16aa…`), il est à parité avec le code. Le chargeur épinglé reste en retard (il pointe sur `0e497732…`/`75c69673…`) — le re-pin complet (régénération du chargeur + commit + redéploiement) est donc **obligatoire post-fusion**, pas optionnel. ⚠️ Le runtime n'est **pas** cassé : le chargeur déployé télécharge l'artefact tel qu'il était au commit épinglé (`0e49773…`), qui matchait son empreinte — le dépôt ne reproduisait juste pas l'artefact déployé.

### 6 bis.2 — Déploiement (action explicite)

```bash
# storefront — première version
supabase functions deploy storefront --project-ref xbuuhfwobrafcbgtdgjx
# (connecteur Supabase préféré : create_edge_function(slug='storefront', verify_jwt=false, body=<chargeur épinglé>))

# store-import / store-connect / mcp-client — ré-déployer sur le chargeur régénéré/épinglé
supabase functions deploy store-import --project-ref xbuuhfwobrafcbgtdgjx
supabase functions deploy store-connect --project-ref xbuuhfwobrafcbgtdgjx
supabase functions deploy mcp-client --project-ref xbuuhfwobrafcbgtdgjx
```

> Ordre strict : fusion → ré-épinglage (après que le commit de main contient l'artefact) → migration → déploiement Edge → déploiement Netlify → tests réels. La migration **précède** le déploiement de l'Edge Function, sinon la fonction s'exécuterait contre un schéma absent.

### 6 bis.3 — Validation post-merge (check-list)

- [ ] Migration appliquée : `select count(*) from saas_business.storefronts;` (0 lignes au départ, puis 1 après création owner) ; `select count(*) from storage.buckets where id='storefront-assets';` (=1)
- [ ] `storefront` répond 200 sur un slug publié (read-only)
- [ ] `storefront.owner` sans Bearer → 401, absent depuis la page publique
- [ ] Re-pins cohérents : `npx vitest run tests/edge-pin-reachable.test.ts tests/store-import-artifact.test.ts tests/edge-storefront-artifact.test.ts` (0 skip si chargeurs à jour)
- [ ] Re-tests : `npx vitest run` + `npm run typecheck` + `npm run build`
- [ ] **Netlify redeploy** (front servi — `https://saas-ugc-sorahnex.netlify.app/boutique/<slug>` → page 200)

### 6 bis.4 — Rollback post-merge

| État | Action |
|---|---|
| Migration partiellement appliquée | Drop tables `storefront_*` + `storefront_order_status_history` + function `storefront_*` + bucket `storefront-assets` (pas de données publiques avant mise en service) |
| Edge déployé mais échec | `supabase functions delete storefront --project-ref …` → la page affiche « Boutique indisponible » (relais → 502/STOREFRONT_UNREACHABLE) |
| Re-pin raté | Revert le commit de chargeur, ne pas redéployer |
| Déploiement front (Netlify) cassé | Rollback Netlify au déploiement précédent (dashboard) |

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
| `supabase/functions/_artifacts/storefront.js` | Bundle Edge `storefront` (déterministe, sans secret) | ✓ **Revue 2** (12 865 caractères, sha256 `565b0621…`) |
| `scripts/storefront-capture.mjs` | Captures visuelles réelles (Chromium headless) | ✓ **Revue 2** (9 captures, voir §2/17) |
| `scripts/build-edge-artifact.mjs` | Générateur d'artefacts (`storefront` ajouté) | ✓ **Revue 2** |
| `tests/edge-storefront-artifact.test.ts` | Parité + exécution du bundle | ✓ **Revue 2** (5 tests) |
| Tests (16+) | jsdom + handler | ✓ Corrigés + 5 nouveaux (rev.2) |

---

## 8. Conclusion (revue 2)

**La boutique est techniquement prête pour une première mise en service — À CONDITION que les points restants soient résolus par le propriétaire.**

Résolu en revue 2 (2026-12-28) :
- **Packaging storefront** (HIGH) — bundle esbuild déterministe (12 865 caractères, sha256 `565b0621…`), sans import ni secret, parité artefact ↔ bâti, exécution réelle (`new Function` → public 200 + owner 401). Chargeur non écrit volontairement : le cycle épingle sur le commit post-fusion, jamais sur la branche de travail.
- **Captures mobile/desktop** (HIGH) — 9 captures RÉELLES produites et vérifiées à l'œil : catalogue 1440×900/390×844, panier (2 articles = 2 lignes), commande + formulaire, confirmation, 404 d'une boutique inexistante ; journal navigateur : requêtes `/api/storefront` sans Bearer et `idempotencyKey` sur les commandes. Script committable : `scripts/storefront-capture.mjs`.
- **Contrôle de dépôt complet** — `git fetch --unshallow origin` → 12/12 `edge-pin-reachable` (épinglages vérifiés au commit réel, contenu lu via `git show`).

Restant AVANT la mise en service (action séparée, par le propriétaire) :
1. **Migration réelle** (live base) — vérifier dépendances (fait, read-only) puis appliquer `20261227000000_storefront_tables.sql`, vérifier après (4 tables, 10 fonctions, bucket `storefront-assets`, policies, grants).
2. **Edge Function storefront** — post-fusion re-pin `EDGE_PIN_COMMIT=<sha de main>`, puis déploiement (connecteur Supabase ou CLI) avec **chargeur épinglé** comme entrypoint + `verify_jwt = false`.
3. **Vérification de bout en bout** (post-déploiement) — commande de test → idempotence réelle (double POST même clé → 1 commande) → dépublier → 404 public.
4. **Netlify** — redéployer le front (relais `/api/storefront` actif, SPA servie).

**Pas de blocage** : le code, les tests (4737 ✓ / 2 skip / 0 échec), la migration et le handler sont cohérents et vérifiés statiquement + réellement (captures). Aucun paiement, aucune facturation, aucune débit de crédits, aucune modification financière n'est impliqué. Le déploiement avant la résolution des points 1–4 violerait la consigne « autorisation séparée ».

---

## 9. Ce qui n'est PAS fait ici (par contrainte)

- Pas de migration appliquée (pré-requis : autorisation explicite du propriétaire), pas de Edge Function déployée, pas de Netlify deploy, pas de paiement/credits/données financières, pas de modification des 4 fichiers `artifacts/*.html`.
- PR #97 fusionnée le 28/12/2026 ; toute autre fusion reste soumise à autorisation explicite du propriétaire.
- Pas de ré-épinglage du loader storefront (cycle post-fusion) ; les chargeurs store-import/store-connect restent épinglés sur leur commit existant — **les 4 chargeurs ré-épinglés et redéployés APRES la fusion** (§ post-merge).
