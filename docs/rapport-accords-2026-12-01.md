# Exécution des accords du 2026-12-01 — migration appliquée, devis bloqués

**Périmètre respecté** : aucune génération, aucun crédit touché, `studio_enabled` jamais modifié,
aucune activation, rien fusionné dans `main`, rien déployé.

## [ACCORD 1] Migration admin — APPLIQUÉE

Migration `studio_admin_prix_devis_action`, appliquée le 2026-12-01 (UTC) sur le projet
`xbuuhfwobrafcbgtdgjx`. Fichier versionné :
`supabase/migrations/20261201050500_studio_admin_prix_devis_action.sql`.

Contenu, strictement additif :

| Objet | Nature |
| --- | --- |
| `saas_ugc.studio_model_quotes` | nouvelle table (journal des devis : modèle, paramètres envoyés, montant USD, devise, HTTP, résultat, date de lecture). RLS activée, aucun droit `anon`/`authenticated`. |
| `ugc_private.studio_catalog_admin_page(...)` | fonction de lecture interne : prix catalogue, devise, date de lecture du prix, tarif dynamique, motifs, dernier devis, test réel, action attendue. |
| `public.studio_catalog_admin_models(...)` | même signature, même contrôle administrateur (`ugc_private.reelora_assert_admin()`), délègue à la fonction interne. |

Aucune table métier modifiée, aucune ligne écrite, `studio_runtime_configs` (0 ligne) et
`studio_runtime_limits.enabled` (false) inchangés.

### Ce que j'ai vérifié

1. **Pas de base de test disponible** : le projet Supabase accessible est unique. La migration a donc
   été validée en **transaction avec `ROLLBACK`** avant application : création de la table, de la
   fonction interne et de la RPC, puis lecture complète des 878 lignes via un CTE récursif, puis
   annulation. Aucun effet persistant sur cette étape.
2. **Après application**, relecture complète en production (lecture seule) :

| Contrôle | Valeur |
| --- | --- |
| Lignes renvoyées par la RPC | **878** (total serveur) |
| Action « Lancer le devis » (prix publié, non vérifié) | **412** |
| Action « Prix non publié par le fournisseur » | **458** |
| Action « Annoncé bientôt disponible » | **8** |
| Action « Lancer le test réel » / « Activer » | **0 / 0** |
| Lignes portant au moins un motif de blocage | **878** |
| Lignes avec prix catalogue | **415** |
| Lignes dans `studio_model_quotes` | **0** |

3. **Contrôle administrateur conservé** : la RPC publique exige toujours un JWT administrateur
   (`not_authenticated` confirmé en SQL hors session admin) ; seule la fonction interne, non exposée,
   a pu être appelée pour les mesures.
4. **Interface** : colonnes Prix fournisseur / Devis vérifié / Lu le / Motifs / Action, chaque ligne
   portant soit un bouton (« Lancer le devis », « Lancer le test réel », « Activer ») soit une
   explication non actionnable (« Prix non publié par le fournisseur », « Annoncé bientôt »), avec le
   détail « À faire » de chaque motif. Les boutons sont volontairement désactivés tant que la campagne
   de devis n'est pas autorisée : aucun bouton ne prétend faire une action non raccordée.

## [ACCORD 2] Devis `estimate-cost` — NON EXÉCUTÉS, blocage technique

**0 devis lancé, 0 USD constaté** : je ne peux pas atteindre MuAPI, et ce n'est pas un choix.

| Vérification | Résultat |
| --- | --- |
| `GET https://api.muapi.ai/api/v1/models` depuis l'environnement d'exécution | `http=000` (TLS coupé), re-testé le 2026-12-01 |
| `GET https://xbuuhfwobrafcbgtdgjx.supabase.co/rest/v1/` | `http=000` |
| Clé `MUAPI_API_KEY` en base | **absente** : `vault.secrets` ne contient que 3 jetons internes (worker, santé fournisseurs, réconciliation paiements) ; la clé MuAPI reste un secret Edge, illisible en SQL |
| Fonction `video-quote` (devis serveur sans génération) | déployée mais `verify_jwt=true` : aucun JWT ni clé anon ne m'est accessible |
| Fonction `reelora-video` | `verify_jwt=true`, même blocage |

Les 20 devis restent donc à lancer par un canal qui sort sur Internet : l'application (session
administrateur) ou un job serveur. Échantillon inchangé, prêt à exécuter :
sync-lipsync, latent-sync, creatify-lipsync, kling-v1-avatar-pro, kling-v2-avatar-pro,
seedance-pro-i2v-fast, vidu-q2-turbo-start-end-video, vidu-q2-reference,
seedance-2.5-intl-omni-reference-4k, seedance-2.5-spicy-image-to-video-4k, wan2.2-5b-fast-t2v,
grok-imagine-extend, hunyuan-fast-text-to-video, seedance-2.5-intl-text-to-video-4k,
seedance-2.5-spicy-text-to-video-4k, mmaudio-v2-video-to-video, video-background-remover,
seedance-2.5-intl-video-edit-4k, seedance-2.5-intl-video-extend-4k, seedance-2-watermark-remover.
Coût d'appel : non documenté par MuAPI, 0 USD attendu (endpoint de devis, pas de génération) — **non
constatable ici**, puisque aucun appel n'a eu lieu.

## [ACCORD 3] Activation — AUCUNE

- Modèles activés : **0**. `studio_enabled` = 0 sur 878 lignes.
- Tests réels réussis : **0** (`ugc_provider_cost_events` vide, aucune configuration vérifiée).
- `studio_runtime_limits.enabled` = `false`, non modifié ; `studio_runtime_configs` = 0 ligne.
- Aucune activation en bloc, aucun basculement global : la règle « devis vérifié + test réel réussi +
  décision administrateur » reste la seule voie.

## Tableau de cohérence

| Indicateur | Valeur | Source |
| --- | --- | --- |
| Total MuAPI | **878** | dernière sync serveur 2026-12-01T00:17:05Z |
| Total catalogue Studio | **874** | `public/catalogue/sorahnex-studio.json` (2026-11-30T03:07Z) |
| Total administration | **878** | `studio_ai_models` + RPC admin |
| Prix publiés | **415** | `ugc_video_models.cost_usd` |
| Prix vérifiés par devis | **0** | `studio_model_quotes` vide |
| Tests réels réussis | **0** | `studio_runtime_configs` vide |
| Modèles avec action affichée | **878** (412 devis · 458 prix non publié · 8 bientôt) | RPC admin |
| Modèles activés | **0** | `studio_enabled` |

## Points non vérifiés

1. Aucun appel MuAPI (catalogue ou devis) depuis mon environnement : egress `http=000`.
2. Aucun coût réel d'`estimate-cost` constaté : aucun appel exécuté.
3. Les 415 prix restent des prix catalogue non vérifiés par devis.
4. Le catalogue Studio reste à 874 : la régénération par script exige MuAPI.
5. La migration n'a pas été testée sur une base de test séparée (projet unique) ; validation faite en
   transaction annulée puis relecture en production.
6. Les boutons d'action devis/test/activation sont affichés désactivés : aucune fonction serveur
   d'action n'est raccordée dans cette livraison.
