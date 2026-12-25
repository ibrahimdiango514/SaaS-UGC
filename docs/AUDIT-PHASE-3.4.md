# SORAHNEX Studio — Phase 3.4 : audit d'intégration et préparation à la validation réelle

Date : 24 décembre 2026. Branche : `freebuff/66852835040aaa83923ebdbe`. Base : commit `c6fd5b1`.

## 0. Périmètre et restrictions respectées

- Aucun déploiement. Aucune migration appliquée. Aucune fusion de PR.
- Aucun débit réel. Aucune génération payante.
- Aucune modification des données commerciales de production.
- Tous les résultats de devis, Extend, crédits et fournisseur décrits ici sont **SIMULÉS**.
  Ils ne constituent pas une validation fournisseur réelle.
- Seule la migration `20261224120000_studio_pricing_snapshot.sql` est **ajoutée au dépôt**.
  Elle n'est pas appliquée en production.

## 1. Incohérences trouvées et corrections réalisées

| # | Constat | Correction |
|---|---|---|
| 1 | `handler.ts` appelait la RPC `studio_pricing_snapshot()`, absente de toutes les migrations. L'Edge retombait silencieusement sur `DEFAULT_SETTINGS`. Un changement de marge, de taux ou de valeur du crédit aurait divergé entre l'affichage Edge et la base. | Migration additive `20261224120000_studio_pricing_snapshot.sql` : lit `saas_ugc.studio_pricing_settings`, réservée à `service_role`, aucune écriture. |
| 2 | `assessment()` dans `core.ts` ne bloquait pas sur `verified_at` / `verified_hash`, alors que `studio_runtime_issue_quote`, `studio_runtime_start` et `studio_publication_guard` l'exigent. Un modèle non vérifié était annoncé opérationnel puis refusé au devis. | `assessment()` ajoute `PAID_VALIDATION_PENDING` si `verified_at` est absent ou si `verified_hash ≠ spec_hash`. Tests `studio-catalogue-publication` et `studio-runtime` mis à jour vers la règle de la base. |
| 3 | `TERMINAL` dans `src/studio/runtime/client.ts` ignorait `expired`, statut produit par `studio_runtime_expire`. Le polling continuait indéfiniment. | `expired` ajouté aux statuts terminaux. Libellés et tons ajoutés dans `MonteurCreation`, `StudioRuntimeGeneration` et `format.ts`. `PAID_VALIDATION_PENDING` n'est plus présenté comme « sans blocage ». |
| 4 | `extension_candidates` renvoyait des modèles compatibles sans repasser par `assessment()`. Un modèle non vérifié pouvait apparaître dans le panneau puis être refusé par `extension_quote`. | Le handler filtre les candidats par `assessment(full, ctx.plan).operational` avant exposition. |
| 5 | `MESSAGES` ne couvrait pas `QUOTE_EXPIRED`, les erreurs de source Extend ni les erreurs fournisseur. L'utilisateur recevait le message générique. | Messages français ajoutés : `QUOTE_EXPIRED`, `SOURCE_TOO_LARGE`, `SOURCE_TOO_LONG`, `SOURCE_DURATION_UNKNOWN`, `SOURCE_FORMAT_UNSUPPORTED`, `INVALID_EXTENSION_SECONDS`, `INVALID_EXTENSION_KIND`, `VIDEO_FIELDS_REQUIRED`, `PROVIDER_NOT_CONFIGURED`, `PROVIDER_TIMEOUT`, `PROVIDER_REQUEST_FAILED`, `PROVIDER_RESPONSE_INVALID`, `SUBMISSION_UNCERTAIN`, `PARAMETER_INVALID`, `PRIVATE_UPLOAD_REQUIRED`, `FILE_UNAVAILABLE`. |
| 6 | `MonteurCreation.refreshLibraryFiles()` ne lisait qu'une page de 100 médias. Résultat vidéo ancien introuvable → action Extend masquée. | Pagination jusqu'à 5 pages (500 médias) avant arrêt. |
| 7 | `preuves/devis-complets-863-modeles.csv` contient des colonnes `credits_*` calculées avec une ancienne grille (487 lignes différentes de la règle 50 % actuelle). | Aucune donnée de preuve modifiée. Le fichier est documenté comme historique : ses coûts min/max servent d'hypothèses, ses colonnes de crédits ne font pas foi. La grille `grille-credits-modeles-marge50.csv` et la formule serveur font foi. |
| 8 | Bundle compilé / artefacts de publication à vérifier après chaque modification du handler. | Bundle reconstruit : `studio-runtime-f40b9ec4d8add1ea6fed4ca6de721bddf0dbb3e08e6f16f79f2daabdb1b7a026`, 93 101 caractères, 20 tranches. `scripts/build-studio-runtime.mjs --check` OK. |

## 2. Matrice de compatibilité vérifiée (audit statique)

| Contrôle | Résultat |
|---|---|
| Catégories commerciales | 14 catégories, 14 entrées dans `buildLibrary`, 9 outils Extend séparés |
| Sélection | 211 modèles uniques, tous avec fiche réelle (205 catalogue + 6 compléments), tous exposés |
| Statuts sélection | 209 `verification` publiés, 2 `soon` (brouillon) : `ocr-recognize-text`, `moderate-video` |
| Paramètres | 0 champ `public_url` / `external_url` ; échantillon de paramètres valide pour les 211 fiches |
| Tarification / coûts | 205/211 modèles couverts par `muapi-modeles-prix-usd.csv` et la grille marge 50 % ; 100 % des crédits de la grille = `ceil(prix_usd × 620 × 2 / 100)`, min 1 |
| Modèles sans instantané | 6 : `nano-banana-3`, `nano-banana-3-edit`, `happywan-prime-spicy-text-to-video`, `happywan-prime-reference-to-video`, `kimi-k3-1-pro-abliterated`, `happywan-prime-extend` |
| Durées vidéo | 72 modèles vidéo ; 54 avec durée déclarée ; plus de 300 combinaisons durée × résolution validées par le schéma réel |
| Devis vidéo (coûts) | 69/72 modèles vidéo avec coûts min/max ; 3 sans devis : 2 happywan-prime + `happywan-prime-extend` |
| Actions frontend | 43 actions utilisées dans `src/`, 0 absente du handler |
| RPC handler → migrations | 68 RPC appelées, 0 absente après ajout de `studio_pricing_snapshot` |
| Bundle / artefacts | Manifeste, loader, `publish.sql`, hash et 20 tranches cohérents ; toutes les actions du handler présentes dans le bundle |
| Contrats SQL / sécurité | `security.test.ts`, `sql-function-contract.test.ts`, `migrations-etat.test.ts` : 37 tests OK |

## 3. Vérification des devis — résultats SIMULÉS

Fichier : `tests/studio-phase34.test.ts`.

- **Tarification** : pour chaque modèle couvert, le calcul backend simulé (`creditsForCost`) correspond à la grille marge 50 % (marge 0,5, frais 0, 620 FCFA/USD, 100 FCFA/crédit).
- **Coût fournisseur** : les coûts utilisés sont ceux des instantanés en lecture seule. Aucun appel réel à `estimate-cost`.
- **Paramètres acceptés** : les 211 fiches produisent un échantillon valide ; les combinaisons durée/résolution des modèles vidéo sont acceptées par `validateMuapiInput`.
- **Durées** : les bornes et options réelles sont reprises des fiches ; aucun plafond 4/8/12/30 s n'est réintroduit.
- **Calcul backend des crédits** : test handler réel avec RPC simulées sur 16 combinaisons (`duration` 4/5/15/30 × `resolution` 480p/720p/1080p/4k). Crédits et prix recalculés côté serveur, montants forgés par le navigateur ignorés.
- **Expiration** : devis expiré → `409 QUOTE_EXPIRED`, message « Le devis a expiré… », aucune réservation, aucune soumission. Test PGlite existant `studio-financial-cycle-simulated` : devis expiré refusé sans réservation.
- **Configurations incomplètes** : modèle non vérifié → `MODEL_NOT_OPERATIONAL` ; modèle hors catalogue → `MODEL_NOT_OPERATIONAL` ; prompt manquant ou paramètre hors bornes → `400 PARAMETER_INVALID` / `PARAMETER_REQUIRED` ; aucun coût fournisseur mesuré.
- **6 modèles sans instantané** : refus ou mesure obligatoire avant publication ; ils ne sont pas déclarés tarifés.

## 4. Vérification Extend — résultats SIMULÉS

Parcours complet simulé (handler réel, RPC et MuAPI simulés) :

1. Création vidéo par `quote` → `start` → `status` → succès simulé, capture unique.
2. Résultat enregistré dans la bibliothèque avec `origin = generation`.
3. `extension_candidates` avec la source : seul le modèle Extend vérifié est proposé ; le modèle non vérifié est filtré. Le panneau associe automatiquement `source.fileId`.
4. Le frontend bloque si le fichier source est absent ; le handler renvoie `FILE_NOT_FOUND` pour une source inconnue.
5. `extension_quote` : copie de la source dans `studio-inputs/`, référence `storage://` résolue en URL signée, prompt + durée validés, devis serveur avec `expires_at`.
6. `extension_start` : réservation unique, source liée (`source_file_id`, `parent_job_id`, `extension_seconds`, `extension_kind`), soumission fournisseur unique. Un rejeu avec la même clé ne débite pas et ne soumet pas à nouveau.
7. Succès simulé : fichier `origin = extension` avec `parent_file_id = source.id` ; la vidéo source reste intacte.
8. Erreurs testées : source absente, modèle incompatible (`EXTENSION_NOT_SUPPORTED` / `MODEL_NOT_OPERATIONAL`), durée hors bornes (`400 INVALID_EXTENSION_SECONDS`), devis expiré (`409 QUOTE_EXPIRED`).
9. Échec fournisseur à la soumission : tâche `uncertain`, réservation conservée, aucune capture, aucune nouvelle soumission ; à l'expiration simulée, statut `expired`, crédits restitués.
10. Échec fournisseur au résultat : statut `failed`, restitution intégrale, aucun fichier d'extension.
11. Les tests PGlite existants (`studio-library-extension`, `studio-financial-cycle-simulated`) confirment les mêmes liens et mouvements sur les migrations réelles : réservation, capture, restitution unique, archivage d'une source avec extensions.

## 5. Crédits et sécurité — audit sans modification

| Exigence | Preuve |
|---|---|
| Aucun crédit consommé avant validation serveur | Le devis crée seulement une ligne `studio_runtime_quotes` ; la réservation n'a lieu que dans `studio_runtime_start`, après contrôle du devis, du modèle, du solde et de l'idempotence. Tests simulés + PGlite OK. |
| Aucun montant navigateur fiable | Le handler ignore `credits`, `cost_usd`, `price_xof`, `pricing` envoyés par le client ; `p_credits` n'existe pas dans les appels. Crédits recalculés en base depuis `p_cost` mesuré fournisseur. |
| Aucun double débit | Clé d'idempotence `request_key`, unicité `(user_id, request_key)`, `quote_id` unique, verrou par tâche ; rejeu testé (simulé + PGlite). |
| Remboursement en cas d'échec | `studio_runtime_finish` libère la réservation sur `failed` ; `studio_runtime_expire` libère après expiration ; aucun remboursement après succès. Tests PGlite OK. |
| Isolation utilisateurs | RPC `security definer` avec `auth.uid()`, contrôle `user_id`/workspace, bibliothèque et archives isolées. Tests PGlite OK. |
| Idempotence achats et opérations | Packs/recharge testés en PGlite (`studio-phase2-database`) ; aucune double confirmation. |
| Absence de génération gratuite | `billing = 'metered'`, `max_cost_usd > 0`, `credits >= 1`, coût fournisseur > 0 ; branche `free` refusée côté serveur. |

## 6. Autres outils IA — état conservé

- 3 modèles conservés : `openai-whisper`, `ocr-recognize-text`, `moderate-video`.
- 13 modèles restent bloqués, sans contournement :
  - 10 exigent un compte social connecté ou une publication réseau ;
  - 2 exigent un lien public externe (`youtube-download`, `moderate-image`) ;
  - 1 sans tarif fournisseur fiable (`gemini-omni-audio`) ;
  - 1 inventaire sans fiche publique (documenté dans `other_audit`).
- Total des raisons : 13. La cible de 10 n'est pas atteinte artificiellement.

## 7. Modèles pouvant être soumis à une future vérification réelle

- **205 modèles** disposent d'un coût fournisseur dans l'instantané et d'une grille cohérente.
- **6 modèles** exigent d'abord une mesure de coût : `nano-banana-3`, `nano-banana-3-edit`, `happywan-prime-spicy-text-to-video`, `happywan-prime-reference-to-video`, `kimi-k3-1-pro-abliterated`, `happywan-prime-extend`.
- **8 des 9 modèles Extend** ont un coût connu ; `happywan-prime-extend` doit être mesuré.
- **Aucun modèle ne peut être déclaré opérationnel sans `verified_at`**. L'instantané indique `operational_verified: 0`. La publication exige un test réel réussi et l'empreinte à jour.

## 8. Blocages restants

1. Aucun accès authentifié à la base ni au backend déployé dans cet environnement : aucun devis ni rendu fournisseur réel observé. Tous les tests Phase 3.4 sont simulés ou PGlite.
2. Migration `20261224120000_studio_pricing_snapshot.sql` non appliquée. Tant qu'elle ne l'est pas, l'Edge garde le repli `DEFAULT_SETTINGS` pour l'affichage de marge.
3. Bundle Edge reconstruit mais non déployé ; `artifacts/studio-runtime/publish.sql` doit être publié par une procédure administrateur séparée.
4. Production : `verified_at = 0` sur les configurations ; aucun modèle publié vérifié. Les 211 modèles restent en vérification ou bientôt.
5. Migrations lot16/17 de quotas toujours non appliquées en production (documenté dans `docs/MIGRATIONS_STATUS.md`).
6. `studio_extension_candidates` en SQL ne vérifie pas directement `verified_at` ; il s'appuie sur le déclencheur de publication et le filtre `assessment` du handler. Le durcissement SQL pourra être ajouté dans une migration ultérieure, sans risque financier actuel (`studio_runtime_start` exige `verified_at`).
7. 6 modèles sans instantané de coût et 3 modèles vidéo sans devis de durée/résolution.
8. La colonne de crédits de l'ancien instantané `devis-complets` ne doit pas être utilisée pour la facturation.

## 9. Procédure de validation dans un environnement contrôlé

Aucune étape ci-dessous n'a été exécutée sur la production.

1. **Préparer un environnement isolé** (projet de test ou PGlite pour le SQL). Ne jamais exécuter sur la production sans autorisation écrite.
2. **Revoir et appliquer la migration** `20261224120000_studio_pricing_snapshot.sql` dans cet environnement. Vérifier que `studio_pricing_snapshot()` répond aux 4 clés attendues et que seul `service_role` y accède.
3. **Vérifier le bundle** : `node scripts/build-studio-runtime.mjs --check` doit afficher le nom du manifeste (`studio-runtime-f40b9ec4…`). Publier ensuite `artifacts/studio-runtime/publish.sql` et le loader selon la procédure existante.
4. **Préparer un compte de test** en mode crédits, avec un petit solde plafonné, et un seul modèle candidat dont la fiche est complète.
5. **Étapes gratuites** : `admin_validation_estimate` (ou `estimate-cost` seul) pour mesurer le coût ; vérifier le plafond, les crédits via la formule 50 % et la réponse de `admin_pricing` / `studio_pricing_snapshot`.
6. **Devis** : `catalog_quotes` puis `quote` avec des combinaisons durée/résolution. Vérifier `quote_id`, `expires_at`, crédits, `pricing`, et l'absence de réservation avant `start`. Réessayer avec des champs `credits`/`cost_usd` forgés : ils doivent rester ignorés.
7. **Validation payante contrôlée** (après accord explicite et budget) : `admin_validation_start` avec `confirm: true`, puis `admin_validation_result`. Vérifier un seul débit, la capture sur succès, la restitution sur échec, et `verified_at`/`verified_hash` écrits uniquement après un vrai succès.
8. **Extend contrôlé** : générer une vidéo courte, vérifier la source dans la bibliothèque, `extension_candidates(source_file_id)`, `extension_quote`, `extension_start`, puis le lien `parent_file_id`. Tester successivement source absente, modèle incompatible, devis expiré et échec fournisseur.
9. **Contrôles finaux** : `studio_runtime_financial_anomalies()` doit être vide ; le solde et le journal doivent respecter la conservation des crédits ; la bibliothèque source reste intacte après archivage.
10. **Clôture** : archiver les médias de test, révoquer la clé de test, consigner les résultats réels séparément des résultats simulés.

## 10. Résultats des tests exécutés

- `npx tsc -b` : OK (code 0).
- `npx vitest run tests/studio-*.test.ts tests/studio-*.test.tsx` : **69 fichiers, 689 tests OK**.
- Tests Phase 3.4 : `tests/studio-phase34.test.ts` (14 tests) + `tests/studio-phase34-ui.test.tsx` (2 tests) OK.
- `npx vitest run tests/security.test.ts tests/sql-function-contract.test.ts tests/migrations-etat.test.ts` : 37 tests OK.
- `node scripts/build-studio-runtime.mjs --check` : OK (20 tranches, hash vérifié).
- `npm run build` : OK.

Tous les tests fournisseur, crédits et Extend sont **simulés** ou exécutés en PGlite local. Aucun résultat réel de production n'est affirmé.
