# SORAHNEX Connect — Phase 0 : socle central

> État au 28 décembre 2026 (branche `arena/99928e98-saas-ugc`, PR #101 — **non
> fusionnée**). Aucune migration appliquée, aucun déploiement déclenché :
> tout ce qui suit est en préparation, dans l'attente du **déploiement final
> groupé** autorisé par l'utilisateur.

## 1. Ce qui fonctionne dès aujourd'hui (sans migration ni déploiement)

L'espace **SORAHNEX Connect** est intégré à Business Grow (barre latérale +
barre mobile, URL `/app/business/connect`), avec trois onglets :

- **Découvrir** — le catalogue des 12 connecteurs du registre déclaratif
  (`src/connect/registry.ts`) : WooCommerce, PrestaShop, Telegram, Paystack,
  Flutterwave, webhooks sortants (Make/n8n/Zapier), Chariow, Jumia, Takealot,
  Zernio (Phase 2), Shopify et Etsy (Phase 3), Amazon (évaluation). Chaque
  carte indique honnêtement son état d'activation.
- **Assistant de connexion générique** — guide pas-à-pas propre à chaque
  plateforme, champs validés, **test réel** avant enregistrement :
  - **Telegram** : le test `getMe` est exécuté en direct depuis le navigateur
    (`client_probe`). Le jeton **n'est pas conservé** tant que le coffre
    serveur n'est pas activé — l'interface le dit explicitement.
  - **WooCommerce / PrestaShop / Paystack / Flutterwave** : l'assistant appelle
    le service `sorahnex-connect` ; tant qu'il n'est pas déployé, l'interface
    affiche « sera activé au déploiement final » et **n'enregistre rien**
    (aucun faux succès).
  - **Webhooks sortants** : la configuration (URL + événements) est persistée
    dès aujourd'hui dans `module_records` (`bg2_connect_connections`).
- **Mes connexions** — état persisté par entreprise (métadonnées non
  sensibles uniquement), déconnexion avec confirmation.
- **Journal** — chaque test/connexion/déconnexion/configuration est journalisé
  (`bg2_connect_runs`), visible par l'entreprise concernée.

Persistance : catégories `bg2_connect_connections` / `bg2_connect_runs` via le
chemin prouvé des 18 fonctions (Edge `business-grow`, RPC scopés workspace,
relecture serveur). **Aucun secret ne transite ni ne se stocke côté client** —
invariants verrouillés par `tests/connect-phase0.test.ts` (9 tests).

Vérifications effectuées : `tsc --noEmit` vert, `typecheck:edge` vert, build
vert, harnais de routes **73/73 PASS** (dont le nouvel espace Connect),
captures desktop/mobile dans `captures-phase0/` (13/13 contrôles).

## 2. Ce qui est préparé (non appliqué, non déployé)

### 2.1 Migration `20261228230000_sorahnex_connect_phase0.sql`

Trois tables dans le schéma `saas_business`, RLS forcée, patron identique à
`module_records` (accès uniquement via RPC `SECURITY DEFINER` scopés
workspace avec `bg_require_workspace`) :

| Table | Rôle |
|---|---|
| `bgc_connections` | Registre serveur des connexions (1 ligne par entreprise × fournisseur × libellé). Aucun secret. |
| `bgc_sync_runs` | Journal serveur des actions, erreurs sanitisées (ni clé ni corps distant). |
| `bgc_webhook_events` | Déduplication des webhooks entrants, unique par (workspace, provider, event_key). |

Implications à valider avant application :

- **Purement additive** : aucune table existante n'est modifiée ; aucun effet
  sur les 18 fonctions ni sur les données actuelles.
- **Coffre Vault — le point de vigilance.** Supabase Vault n'isole **pas** les
  secrets par entreprise : `service_role` peut tout lire. L'isolation est donc
  construite explicitement dans la migration :
  - secrets nommés `bgc_<connection_id>_<kind>` — l'id de connexion appartient
    à exactement un workspace (FK), donc chaque secret est rattachable à une
    seule entreprise ;
  - trois fonctions `bgc_vault_set/get/purge` sont les **seules** voies
    d'accès ; `EXECUTE` accordé uniquement à `service_role`, `REVOKE` total
    pour `public`/`anon`/`authenticated` — le navigateur ne peut jamais les
    appeler ni lire Vault ;
  - chaque fonction re-vérifie l'existence de la ligne de connexion avant
    tout accès ;
  - révocation = purge physique des secrets + statut `disconnected`.
- **Synchro idempotente** : réutilise l'existant prouvé — écritures dans
  `module_records` via `bg_create_scoped_module_record` avec
  `dedupe_key = '<provider>:<external_id>'` (index unique déjà en place).
  Aucun doublon possible sur une resynchronisation.
- **pg_cron** : proposition commentée dans la migration (synchro toutes les
  15 min via `pg_net` → Edge). Non activée : décision séparée au déploiement.

### 2.2 Edge Function `sorahnex-connect` (zéro import, HTTP pur)

Actions écrites et typecheckées, **pas encore déployées** :

- `connector.test` — sondes réelles : WooCommerce (`/wp-json/wc/v3/products`),
  PrestaShop (`/api/shops`), Telegram (`getMe`), Paystack (`/balance`),
  Flutterwave (`/transactions`). Jumia/Takealot/Chariow renvoient honnêtement
  « sonde à confirmer sur la documentation officielle » plutôt qu'un endpoint
  deviné.
- `connector.save` — sonde, puis inscription au registre + dépôt des secrets
  au coffre Vault (jamais côté navigateur).
- `connector.disconnect` — purge Vault + statut révoqué.
- `connector.sync` — WooCommerce : commandes → `bg_module_sales_orders`
  (mappage de statuts WC → statuts internes, lignes, `dedupe_key`), borne de
  50 commandes par passage.
- `webhook.receive` — Paystack (HMAC-SHA512) et Flutterwave (`verif-hash`) :
  signature vérifiée sur le corps brut, événement dédupliqué via
  `bgc_webhook_seen`, journalisé. Le paiement est confirmé par relecture chez
  le PSP avant tout marquage (Phase 1 pour l'écriture trésorerie).
- Authentification : `verify_jwt = false` (les webhooks PSP n'ont pas de JWT),
  mais toute action navigateur exige un JWT **vérifié dans la fonction via le
  JWKS du projet** (signature + expiration). Garde anti-SSRF minimale sur les
  URL saisies par les marchands (HTTPS public uniquement, timeout).

## 3. Déploiement final groupé — checklist (autorisation requise à chaque étape)

1. Relire et autoriser la migration `20261228230000` (schéma §2.1).
2. L'appliquer en production (outil SQL Supabase), puis smoke-test des RPC et
   du coffre sur un workspace de test jetable.
3. Déployer l'Edge Function `sorahnex-connect` ; vérifier les grants EXECUTE
   du rôle Edge (`service_role` prévu ici ; le patron historique `bg_edge`
   est l'alternative — trancher, ne pas ouvrir les deux).
4. Tester de bout en bout avec de vrais comptes de test : une boutique
   WooCommerce de test, un bot Telegram, les modes test Paystack/Flutterwave.
5. Activer pg_cron (synchros planifiées) si validé.
6. Seulement ensuite : fusion de la PR #101 et déploiement Netlify production
   — **une seule fois, groupé**, comme convenu.

## 4. Phases suivantes

- **Phase 1** : synchro continue WooCommerce/PrestaShop (produits, stocks,
  clients → CRM), écriture trésorerie des webhooks PSP vérifiés, Jumia/
  Takealot après confirmation officielle des endpoints, envoi effectif des
  webhooks sortants signés (HMAC).
- **Phase 2** : Zernio (réseaux sociaux) derrière la couche d'abstraction —
  prototype sur les 2 comptes gratuits, puis pilote.
- **Phase 3** : Shopify (parcours Custom App marchand, prototype IP allowlist
  obligatoire), Etsy wizard.
