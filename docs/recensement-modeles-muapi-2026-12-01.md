# Recensement MuAPI ↔ Studio ↔ administrateur — état réel au 2026-12-01

**Statut du document : constat de lecture seule.** Aucune génération, aucun crédit consommé,
aucun `studio_enabled` modifié, aucune écriture en base.

## 1. Appel direct MuAPI : bloqué, et pourquoi

| Tentative | Résultat |
| --- | --- |
| `GET https://api.muapi.ai/api/v1/models` depuis l'environnement d'exécution | **échec réseau** (`http=000`) ; DNS résolu, TCP ouvert, poignée de main TLS coupée |
| `GET https://xbuuhfwobrafcbgtdgjx.supabase.co/rest/v1/` (Edge Functions) | **échec réseau** (`http=000`) |
| `GET https://api.github.com` (témoin) | 200 — seuls les dépôts de paquets et GitHub sortent |

Conséquence : **je n'ai pas pu appeler MuAPI en direct**, ni `POST /api/v1/models/{name}/estimate-cost`.
Aucune donnée de ce document n'est présentée comme « à jour » : ce sont les **dernières lectures
faites côté serveur** (Edge Functions, clé en secret), horodatées ci-dessous. Le bouton
« Synchroniser » de l'administration, lui, tourne côté serveur et n'est pas concerné par ce blocage.

## 2. Sources réellement lues (UTC)

| Donnée | Origine | Horodatage |
| --- | --- | --- |
| Catalogue MuAPI (878 références) | `saas_ugc.studio_ai_catalog_syncs` (sync serveur, clé en secret) | **2026-12-01T00:17:05Z** |
| Tarifs catalogue (415 modèles tarifés, USD) | `saas_ugc.ugc_video_models.cost_usd` (sync serveur) | **2026-12-01T04:15:19Z** |
| Drappeau `dynamic_pricing`, catégories, champs | `saas_ugc.studio_ai_models.metadata` / `input_fields` | lecture SQL 2026-12-01T04:34Z |
| Motifs de blocage d'intégration | `saas_ugc.studio_model_integrations.blockers` | lecture SQL 2026-12-01T04:34Z |

## 3. Tableau de cohérence

| Indicateur | Valeur | Commentaire |
| --- | --- | --- |
| Total MuAPI (dernière sync serveur) | **878** | `studio_ai_catalog_syncs.model_count` |
| Total Studio (catalogue public du dépôt) | **874** | `public/catalogue/sorahnex-studio.json`, généré 2026-11-30T03:07Z |
| Total administrateur | **878** | `saas_ugc.studio_ai_models` |
| Modèles avec prix publié | **415** | `cost_usd` non nul, devise USD |
| Modèles avec prix **vérifié par devis** | **0** | aucun `estimate-cost` enregistré, 0 `ugc_provider_cost_events` |
| Modèles sans prix publié | **463** | image, texte, audio, 3D, la plupart des Lora/Training |
| Tarification dynamique (drapeau MuAPI) | **863 oui / 15 non** | `metadata.dynamic_pricing` |
| Tarification dynamique **confirmée par devis** | **0** | aucun devis exécuté |
| Modèles activés dans le Studio (`studio_enabled`) | **0** | activation jamais prononcée |
| Intégrations préparées / bloquées | **619 / 259** | `studio_model_integrations.status` |
| Fiches techniques récupérées (HTTP ok) | **878 / 878** | `studio_ai_model_details.status='ok'` |

### Pourquoi 874 et non 878

Quatre modèles sont arrivés chez MuAPI **après** la génération du catalogue public utilisé par le
Studio (synchro de 18:17Z) :

- `seed-audio-1.5-stem-separation` — Audio to Audio
- `seed-audio-1.5-text-to-audio` — Text to Audio
- `seed-audio-1.5-video-dubbing` — Video to Audio
- `seed-audio-1.5-video-translation` — Video to Video

Ils sont présents dans l'administration (878) et dans le CSV, avec leur **nom technique** seul :
MuAPI ne publie pas encore de nom commercial pour ces quatre entrées. Ils n'ont aucun prix
publié, donc ils ne sont pas exploitables en l'état.

## 4. Pourquoi aucun modèle n'est activable aujourd'hui

Motifs enregistrés côté serveur, tous modèles confondus :

| Blocage | Modèles | Ce qu'il faut faire |
| --- | --- | --- |
| `REAL_TEST_PENDING` | 878 | exécuter un test réel par modèle (hors périmètre : consomme un crédit fournisseur) |
| `CONSTRAINT_REVIEW_REQUIRED` | 878 | revue des contraintes d'entrée du schéma |
| `RESPONSE_CONTRACT_UNSUPPORTED` | 215 | contrat de réponse non raccordable à l'interface |
| `OUTPUT_FORMAT_UNSUPPORTED` | 115 | format de sortie non pris en charge |
| `ENDPOINT_CONFLICT` | 46 | endpoint de fiche incohérent avec le catalogue |
| `UPLOAD_FORMAT_UNSUPPORTED` | 24 | format de fichier d'entrée non pris en charge |
| `SCHEMA_UNSUPPORTED` | 13 | schéma d'entrée non exploitable |
| `OPENAPI_OPERATION_UNCONFIRMED` | 11 | opération absente de l'OpenAPI |

Aucune activation automatique n'a été faite, conformément à la règle « prix vérifié + test réel +
activation explicite ».

## 5. Ce que l'administration affiche déjà, et ce qui bloque l'exigence

Déjà en place : liste complète paginée des 878 références, filtres catégorie/statut, fiche détaillée
(statut HTTP de la fiche, accès au compte, statut d'intégration, changements récents), bouton
« Synchroniser le catalogue public » exécuté côté serveur, rafraîchissement automatique de la liste
après synchronisation (`useCatalogRevision`).

Manque pour l'exigence « prix + devis + action par ligne » :

1. **Les prix ne sont pas exposés par les fonctions de lecture administrateur.**
   `studio_catalog_admin_models` et `studio_catalog_admin_model_detail` ne renvoient aucune colonne
   de prix. Les ajouter demande une **migration SQL en production** : accord écrit requis.
2. **Aucun prix vérifié par devis n'existe en base.** Afficher une colonne « prix vérifié » suppose
   d'appeler `estimate-cost` (serveur, clé secrète) puis de stocker le résultat : écriture + appels
   fournisseur, hors périmètre lecture seule.
3. **Aucune action activer/désactiver par ligne n'est câblée.** Les fonctions serveur existent
   (`studio_catalog_admin_*`), mais l'écriture de `studio_enabled` est interdite sans accord écrit,
   et la règle « test réel avant activation » n'est remplie pour aucun modèle.

## 6. Points non vérifiés

1. Aucun appel MuAPI direct (catalogue ou devis) : egress bloqué. Les 878 références et les 415 prix
   proviennent des dernières synchronisations serveur, pas d'une lecture faite à l'instant.
2. Aucun devis `estimate-cost` exécuté : les montants sont des **prix de base catalogue**, jamais des
   devis calculés pour une durée ou une résolution donnée. La colonne « dynamique confirmée par
   devis » reste donc à 0.
3. Les prix des familles image, texte, audio et 3D ne sont publiés ni par MuAPI ni en base : marqués
   « non publié », aucune estimation inventée.
4. Les 4 modèles `seed-audio-1.5-*` n'ont pas de nom commercial publié (nom technique utilisé).
5. `studio_ai_models.metadata.dynamic_pricing` est le drapeau du fournisseur ; il ne prouve pas à lui
   seul qu'un prix varie sur la durée ou la résolution.
6. Les fonctions `studio_catalog_admin_summary` / `..._models` exigent un JWT administrateur : les
   compteurs ci-dessus sont recalculés directement sur les tables, pas lus depuis l'API d'admin.

## 7. Livrable

`artifacts/catalogue-modeles/modele-studio-prix-usd.csv` — 878 lignes, une par modèle renvoyé par
MuAPI lors de la dernière synchronisation serveur, colonnes : identifiant, nom, catégorie, prix USD,
tarification dynamique, paramètres de prix, statut, source, date de synchronisation.
