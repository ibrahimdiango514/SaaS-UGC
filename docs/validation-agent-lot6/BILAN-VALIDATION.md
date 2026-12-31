# Bilan de validation — Lot 6 : Connect, Zernio, boutiques et services (préparation vérifiée)

Date : 2026-12-29 · Branche : `arena/99928e98-saas-ugc` (PR #101) · Chemin : écran SORAHNEX Connect (`src/businessgrow/Connect.tsx`, `SocialZernio.tsx`) et Edge `sorahnex-connect`. Dernier lot du plan (`docs/architecture/CARTOGRAPHIE-ET-PLAN-PLATEFORME.md`).

## Activation : toujours NON faite (inchangé, volontaire)

- **Aucune migration appliquée** : `20261228230000_sorahnex_connect_phase0.sql` (registre `bgc_connections`, journal `bgc_sync_runs`, déduplication webhooks, coffre Vault par connexion) et `20261228240000_sorahnex_connect_zernio.sql` (`bgc_social_accounts`, `bgc_social_posts`) restent **préparées, relues, non appliquées**.
- **Aucun déploiement** : l'Edge `sorahnex-connect` n'est pas déployée. `ZERNIO_API_KEY` est présent côté serveur ; `ZERNIO_WEBHOOK_SECRET` est toujours absent (les webhooks Zernio répondront 503 `webhook_not_configured` proprement, jamais un faux succès).
- Checklist d'activation inchangée (en tête de `index.ts`) : appliquer les 2 migrations → poser `ZERNIO_WEBHOOK_SECRET` → déployer → vérifier les grants (`backend_pending` côté interface tant que ce n'est pas fait).
- Aucune publication, connexion ou écriture réelle n'a été tentée pendant ce lot.

## Ce qui a été vérifié et corrigé (3 écarts d'honnêteté + 1 défaut réel)

1. **Webhook sortant « Configurée », plus « Connectée »** : l'assistant `config_only` enregistrait le statut `connected` alors que les envois signés ne démarrent qu'au déploiement. Nouveau statut `configured` (« Configurée ») dans `src/connect/model.ts`, badge du catalogue calculé depuis le statut persisté (plus aucun libellé codé en dur), statut inconnu retombant prudemment sur `test_ok`.
2. **Déconnexion = révocation réelle demandée** : « Mes connexions » retirait seulement le miroir local tout en promettant une révocation. Pour une connexion établie (`connected`), la page demande désormais `connector.disconnect` à l'Edge **avant** le retrait local ; l'Edge sait résoudre la connexion par (workspace, provider) puisque le miroir local ne conserve pas l'id serveur. Le journal écrit exactement le résultat obtenu (révoquée / service absent / échec avec HTTP) — jamais une révocation prétendue non obtenue. Telegram (`test_ok`, jeton jamais conservé) et webhook (`configured`) gardent un retrait local nettement libellé.
3. **Messages réels du fournisseur affichés** : `connector.test` renvoie désormais le `message` de la sonde (l'interface l'affiche au lieu d'un libellé générique) ; un échec d'enregistrement surface le motif serveur (ex. clé plateforme absente, 503) au lieu d'un texte générique.
4. **Défaut réel corrigé (visible dès la Phase 0)** : l'assistant de connexion écrit via sa propre instance de `useRecords` ; la page gardait l'ancienne liste jusqu'au rechargement. `ConnectPage` relit explicitement ses connexions après un enregistrement.

Le reste du parcours était déjà conforme et a été reverrouillé par tests : panneau Zernio à 5 sections (découvrir, comptes, publications confirmées côté serveur `confirmed:true`, statistiques, boîte de réception, commentaires avec réponse privée), garde d'appartenance workspace sur chaque action, Reddit/Snapchat refusés 422 honnêtement, garde anti-SSRF des URL de boutiques, secrets uniquement dans Vault (`service_role` seul), déduplication webhooks, signature PSP/Zernio vérifiée avant tout traitement.

## Cartographie des connecteurs existants (capacités réelles, aucun déployé dans ce lot)

| Surface | État | Capacités vérifiées dans le code |
|---|---|---|
| `sorahnex-connect` (Edge) | Préparée, non déployée | Sondes réelles WooCommerce/PrestaShop/Telegram/Paystack/Flutterwave/Zernio ; coffre Vault par connexion ; synchro WooCommerce idempotente (dédup `woocommerce:<id>`) ; webhooks PSP signés ; Zernio complet (profil, OAuth hébergé, posts/validate/retry, analytics, inbox, commentaires, webhooks v2 signés) |
| Panneau Zernio (`SocialZernio.tsx`) | UI complète, service absent → le dit | États `chargement/absent/non_configure/pret` dérivés de `zernio.status` ; aucun compte fictif ; publication toujours confirmée en deux temps |
| `store-connect` (Edge) | Préparée | Sondes boutiques par référence de credential (`probe/status/connect/disconnect`), mapping, gardes workspace/abonnement |
| `vyora-mcp` / `mcp-client` (Edge) | Préparés | Serveur MCP (handler/core/consentement) et client MCP (accueil/client/exécution) ; branchement agent via `request_connector_read` déjà au catalogue d'outils |
| `storefront` / `store-import` (Edge) | Existants | Boutique hébergée et import de catalogue (hors périmètre de ce lot) |

## Vérifications réellement exécutées

- **Unitaires/intégration** : nouveau `tests/connect-lot6.test.ts` (11 cas : statut `configured` et son cycle, badge sans libellé en dur, révocation avant retrait local, résolution Edge par provider, aucun secret renvoyé) ; suites Connect/Zernio/parité/sécurité : **80/80 PASS** (8 fichiers).
- **Navigateur** (magasin mocké stateful, Edge et Telegram interceptés, **aucun appel réel**) : `scripts/validation-connect-lot6.mjs` — **23/23 PASS** : service absent (404) dit honnêtement sans aucun « Connecter » fictif ; service en ligne (mock) → panneau prêt, vide dit ; webhook → « Configurée » sur la liste **et** sur la carte ; WooCommerce test refusé → enregistrement bloqué, test accepté → « Connectée » + identité `boutique-malite.ml`, déconnexion → `connector.disconnect` capturé (`woocommerce`/`ws-demo`) puis ligne retirée ; Telegram getMe mocké → « Bot vérifié : @boutique_mali_bot », statut « Testée » ; journal avec les trois destins exacts ; persistance après rechargement ; mobile 0 px. Captures : `01-social-service-absent.png` … `05-connect-mobile.png`.
- **Non-régressions** : routes `test-routes-business-grow.mjs` **88/88** ; typecheck et build propres.

## Nature des preuves

- Mock navigateur + tests source/logique : **aucune écriture sur Supabase réel**, aucun appel Zernio/Telegram/WooCommerce réel, aucune clé manipulée.
- La conformité complète des sondes contre de vraies boutiques et de l'API Zernio v2 reste à constater **au déploiement**, sur autorisation explicite, plateforme par plateforme.

## Limites connues (honnêtes)

- `paystack`/`flutterwave` : sonde de clé réelle, mais aucune écriture de paiement n'est déclenchée depuis Business Grow (les webhooks vérifient et journalisent seulement) — inchangé, assumé.
- Jumia/Takealot/Chariow : sondes volontairement non enregistrantes (« reste à confirmer sur documentation officielle ») — l'interface ne peut donc pas les établir tant que l'adaptateur n'est pas confirmé.
- Synchro planifiée (`sync.all`, pg_cron) : décision séparée au déploiement, comme documenté dans l'Edge.
- La déconnexion d'un miroir `connected` créé avant ce lot (serveur injoignable) est journalisée en échec explicite avec consigne de révocation fournisseur — jamais maquillée en succès.
