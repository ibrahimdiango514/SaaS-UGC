# Rapport de préparation finale — 30 décembre 2026

**Verdict : PAS ENCORE PRÊT pour le lancement commercial.**

Cause unique et explicite : les validations payantes chez MuAPI n'ont pas été
autorisées (refus du 30 décembre). Tout ce qui est préparable techniquement sans
aucune génération payante est terminé, mesuré et prouvé dans ce rapport. Aucun
`start` n'a été lancé, aucun crédit MuAPI consommé, aucun statut de vérification
ou de publication modifié artificiellement (`studio_runtime_jobs` = 0).

Le déblocage restant est une seule décision : autoriser les générations de
validation (coût estimé plus bas). La procédure légitime est déjà codée en base
et dans le runtime (§1.6) : elle publiera automatiquement les modèles validés,
à raison de 20 maximum par catégorie.

---

## Volet 1 — Studio : préparation technique gratuite terminée

### 1.1 État mesuré du catalogue (30 déc., après attestation d'accès de 03:39 UTC)

- **999 modèles** synchronisés depuis le catalogue MuAPI (synchro publique
  toutes les ~6 h, dernière à 00:17 UTC).
- **Accès compte authentifié : 999/999 `available`** — l'attestation officielle
  (`access` du worker, 03:39:54 UTC) a résolu les 96 `unverified` antérieurs :
  le catalogue authentifié visible par le compte MuAPI contient désormais les
  999 modèles. `still_unverified = 0`.
- **Intégrations : 943 `integration_prepared` / 56 `blocked`** (réévaluation
  complète du 30 déc., OpenAPI officiel du jour + catalogue authentifié,
  `paid_requests: 0`).
- **Runtime : 940 configurations préparées, tarifées et activées** ; 3 refusés
  faute de prix fournisseur (§1.4) ; 0 vérifiée.
- **Vérifiés : 0. Publiés : 0. Opérationnels : 0.** C'est le verrou
  `PAID_VALIDATION_PENDING` — structurel et légitime : il ne peut être levé que
  par une génération réelle réussie, jamais par une écriture manuelle.

`ready_runtime` = 940 modèles satisfont **toutes** les couches techniques
(intégration préparée, accès confirmé, endpoint confirmé, schéma validé,
contrat de sortie déclaré, prix fournisseur présent, configuration runtime
activée). Il ne leur manque que la validation réelle payante.

| Catégorie commerciale | Total | Préparés | Ready runtime | Vérifiés | Opérationnels |
|---|---:|---:|---:|---:|---:|
| video-from-image | 221 | 217 | 217 | 0 | 0 |
| video-generation | 128 | 126 | 126 | 0 | 0 |
| video-editing | 104 | 102 | 101 | 0 | 0 |
| image-editing | 105 | 101 | 99 | 0 | 0 |
| llm | 98 | 93 | 93 | 0 | 0 |
| image-generation | 89 | 86 | 86 | 0 | 0 |
| text-assistant | 78 | 64 | 64 | 0 | 0 |
| other | 88 | 72 | 72 | 0 | 0 |
| audio | 31 | 28 | 28 | 0 | 0 |
| lipsync-avatar | 17 | 17 | 17 | 0 | 0 |
| lora | 17 | 15 | 15 | 0 | 0 |
| training | 13 | 12 | 12 | 0 | 0 |
| image-to-3d | 7 | 7 | 7 | 0 | 0 |
| text-to-3d | 3 | 3 | 3 | 0 | 0 |
| **Total** | **999** | **943** | **940** | **0** | **0** |

Objectif commercial ~10–20 modèles fonctionnels par catégorie : le vivier
techniquement prêt dépasse 10 partout sauf `image-to-3d` (7 modèles existent
chez le fournisseur) et `text-to-3d` (3) — limite d'offre fournisseur, pas un
défaut de préparation. La publication automatique plafonne à 20/catégorie.

### 1.2 Les 56 intégrations bloquées : motifs vérifiés schéma par schéma

Réévaluation du 30 déc. (`assessed=999, prepared=943, failed=0`). Les 56
bloqués se répartissent en causes **réelles et documentées** — aucune n'est
corrigeable gratuitement sans inventer une déclaration fournisseur :

- **34 `RESPONSE_CONTRACT_UNSUPPORTED`** (contrat de sortie non déclaré comme
  URL/texte/résultat dans la fiche officielle). Vérification faite sur chaque
  `output_schema` : champs sans `format: uri` ni déclaration d'URL (ex.
  `output.video` en chaîne simple chez les wan2.7), sorties libres sans champ
  déclaré (any-llm, gpt-5-mini/nano, openrouter-vision), utilitaires de
  modération/transcription sans contrat borné (moderate-*, ocr-recognize-text,
  midjourney-describe), créations d'identifiants non-médias
  (openai-sora-2-pro-characters, seedance-2-omni-reference-train : sortie =
  `character_id`), outils bac-à-sable (9 sandbox-*) et téléchargement
  (youtube-download). Le binder (`families.ts`, `muapi-families-7`) exige une
  déclaration explicite du fournisseur ; un nom de champ ne suffit jamais —
  c'est la règle de preuve du système, maintenue intacte.
- **11 `OPENAPI_OPERATION_UNCONFIRMED`** : endpoint déclaré dans la fiche mais
  opération absente de l'OpenAPI officiel MuAPI du jour (flux-3 dev/texte/
  image-à-image, wan3.0 texte/image, veo-4 image/texte vers vidéo,
  seedance-2.1 image/texte vers vidéo, seedance-2-character, flux-3-omni).
  Non confirmable sans publication fournisseur.
- **10 `EXTERNAL_ACTION_REQUIRED` + `PROVIDER_ACCOUNT_LINK_MISSING`** :
  facebook/instagram/linkedin/pinterest/threads/tiktok/x/youtube-publish,
  youtube-set-thumbnail, youtube-update-metadata. Ce sont des **publications
  sur les comptes sociaux du client** : elles relèvent du périmètre Connect
  (compte lié + confirmation explicite), jamais du pipeline de génération
  Studio. Exclusion correcte du catalogue de génération.
- **1 `SCHEMA_UNSUPPORTED`** : topaz-image-upscale.

`REAL_TEST_PENDING` et `CONSTRAINT_REVIEW_REQUIRED` figurent sur les 56 bloqués
comme sur les 943 préparés : ce sont des marqueurs transverses, pas la cause.

### 1.3 Audits de devis gratuits : 121/121 candidats validés techniquement

Le worker `audit_quotes` du runtime Studio (estimate-cost uniquement, jamais de
génération) a été exécuté sur les **15 pilotes** historiques et sur les **121
candidats de sélection commerciale** (10 premiers par catégorie, ordre
commercial `sort_order`). Chaque audit vérifie : coût mesuré de la
configuration de base, devis serveur complet (crédits, prix XOF), variantes de
paramètres et, pour les modèles vidéo, la **matrice complète durée ×
résolution** — le tout contre le plafond de coût en base.

Résultat final : **121/121 audits `ok=true`**, matrices complètes incluses,
aucune ligne en échec. (La première salve groupée a produit 59
`PROVIDER_HTTP_429` — limitation de débit MuAPI sur les appels estimate-cost,
sans rapport avec les modèles : estimation de base et devis passaient. Les
relances espacées par salves de 12 ont toutes réussi.)

Deux défauts réels trouvés et corrigés par migrations appliquées et vérifiées :

- `flux-1-dev-style-lora-trainer` : plafond 2,50 USD (configuration minimale
  1000 steps) → **10,00 USD** mesurés à 4000 steps (maxima déclarée).
  Migration `20261229160000_studio_trainer_measured_cap.sql`.
- `happywan-prime-spicy-text-to-video` : la matrice 2–45 s × 480p→4K dépasse
  l'ancien plafond (15,525 USD) dès 25 s/4K ; maximum mesuré 45 s/4K =
  **28,4625 USD**. Plafond relevé à la mesure.
  Migration `20261229170000_studio_happywan_measured_cap.sql`, puis ré-audit
  complet `ok=true` (176 lignes de matrice, 0 échec).

Configurations maximales aussi mesurées conformes à leur plafond :
seedance-pro-t2v-fast 12 s/1080p = 0,72 ; pixverse-v5.5-i2v 10 s/1080p +
`multi_clip:false` = 1,32 ; flux-3-video-extend 20 s/1080p+audio = 8,40 ;
neuraldaredevil 4096 tokens = 0,0002. Le schéma pixverse exige désormais le
champ `multi_clip` (dérive fournisseur détectée gratuitement : sans lui,
estimate-cost répond `COST_CALC_FAILED`).

### 1.4 Prix : 940 modèles tarifés, 3 exclus faute de prix fournisseur

`add-image-watermark`, `add-video-watermark`, `gemini-omni-character` :
intégration préparée et schéma technique valides, mais `provider_pricing`
**NULL** dans la fiche synchronisée et aucune configuration runtime — la
préparation refuse fail-closed (`provider_pricing_missing`). Aucun prix n'est
inventé ; ils rejoindront le catalogue si MuAPI publie leur tarif.

### 1.5 Parcours Studio réel (session client jetable, supprimée après test)

- `models` → 200, `total=0`, `items=[]` : le catalogue commercial publié est
  vide, honnêtement.
- `catalog_published` → 200, `scanned=999`, `models=[]` : 0 modèle ne passe
  encore la règle d'assessment complète.
- `quote` sur un pilote pourtant `ready_runtime` → **409
  `MODEL_NOT_OPERATIONAL`** : aucun prix inventé, aucun chemin de génération
  ouvert pour un modèle non validé.
- Nettoyage vérifié : 0 utilisateur, 0 compte client, 0 job Studio résiduel.

### 1.6 Vérifié gratuitement vs confirmation payante restante (par modèle)

Pour chacun des 121 candidats audités et des 940 `ready_runtime` :

| Propriété | Statut atteint gratuitement | Reste à prouver (payant) |
|---|---|---|
| Fiche fournisseur, endpoint, schéma d'entrée | ✅ Déclarés et confirmés (OpenAPI + fiche) | — |
| Contrat de sortie déclaré (URL/texte/JSON) | ✅ Binder fondé sur déclarations | Format réel de la réponse |
| Accès compte MuAPI | ✅ 999/999 attestés | — |
| Coût mesuré (estimate-cost) + devis serveur + crédits | ✅ Audités, matrices ≤ plafond | Coût facturé réel = devis (à confirmer au fil de l'eau) |
| Configuration runtime (paramètres, quotas, garde-fous) | ✅ Préparée et activée (940) | Comportement en génération réelle |
| Génération réelle (durée, qualité, livraison du média) | ❌ Non prouvée | **Validation payante requise** |
| Publication commerciale | ❌ Volontairement bloquée | Automatique après validation (≤20/catégorie) |

Procédure légitime déjà codée : `admin_validation_candidates` →
`admin_validation_estimate` → `admin_validation_quote` →
`admin_validation_start` (confirmation explicite requise) →
`admin_validation_result` vérifie le job réussi (sorties ≥ 1, coût ≤ plafond,
accès confirmé) et écrit `verified_at`/`verified_hash` →
`studio_publish_ready_selection(≤20)` publie, gardée par
`studio_publication_guard`. Aujourd'hui elle retournerait 0 — honnêtement.

Coût d'une validation future (configurations minimales mesurées) :
15 pilotes ≈ **5,80 USD** ; les 121 candidats, somme des coûts de base
mesurés ≈ **31,5 USD** (hors modèles matriciels tarifés à leur ligne minimale).

---

## Volet 2 — Agent IA

- Lots 7 (16 outils, recherche web avec citations) et 8 (18 outils génériques
  d'écriture 41 catégories + découverte/devis Studio en lecture) : déployés en
  production (`business-grow` v60, `vyora-ai` v35, `sorahnex-connect` v5,
  épinglés `360b1ee`, fumée pg_net → 401 handlers).
- Parité Edge↔socle rétablie (`360b1ee`) ; harnais `agent-lot8-generiques`
  16/16 ; suites Agent/Studio du jour : 77/77 vertes.
- **Consigne agent renforcée (commit `205fc02`)** : si le seul blocage d'un
  modèle est `PAID_VALIDATION_PENDING`, l'agent doit dire « prêt
  techniquement, en attente de validation réelle », sans jamais le présenter
  comme utilisable ni annoncer de prix. Bundle régénéré
  (sha256 `7d347469…1cdb`) — repin + redéploiement inclus dans le déploiement
  final groupé (§5).
- Découverte Studio réelle aujourd'hui : 0 modèle `operational` → l'agent
  répond honnêtement qu'aucun modèle n'est encore utilisable. C'est le
  comportement voulu, pas un défaut.

## Volet 3 — Business Grow

- 3 espaces, 18 modules métier : harnais de routes **88/88 PASS**.
- Suites complètes post-Lot 8 : 4689 tests, seuls échecs = 16 épingles
  structurels pré-fusion (résolus à la fusion par la procédure documentée).
- P3 authentifiée réelle : isolation A/B prouvée (403 inter-espaces), contact
  persisté, devis de partage testé en transaction rollback, nettoyage vérifié.

## Volet 4 — Connect / Zernio / intégrations externes

- `sorahnex-connect` v5 déployé ; `zernio.status` réel :
  `{configured:true, reachable:true}`.
- Les 10 actions MuAPI de publication sociale restent — à juste titre — hors
  Studio : elles passeront par Connect avec compte lié et confirmation, comme
  Zernio. Aucune n'est présentée comme une génération.

---

## 5. Ce qui reste avant le lancement commercial

1. **Autorisation des validations payantes** (décision utilisateur, refusée le
   30 déc.). Volontairement non exécutée ici.
2. Lancer le flux `admin_validation_*` sur la sélection (pilotes d'abord,
   ~5,80 USD), vérifier les preuves, laisser la publication automatique
   s'appliquer (≤20/catégorie, garde `studio_publication_guard`).
3. Repin des 3 loaders Edge sur la tête fusionnée + redéploiement
   (`business-grow`, `vyora-ai`, `sorahnex-connect`) avec fumée 401 — inclut la
   consigne agent du commit `205fc02`.
4. Fusion PR #101 puis **unique déploiement Netlify groupé** (aucun déploiement
   intermédiaire, conformément à la consigne).

## 6. Preuves (30 déc. 2026)

- Migrations appliquées : `20261229160000_studio_trainer_measured_cap`,
  `20261229170000_studio_happywan_measured_cap` (plafonds revérifiés en base,
  `verified_at` toujours null).
- Audits gratuits : pg_net ids 146995–147009 (pilotes), 147012–147132 (salve
  121), 147139–147205 (relances espacées + ré-audit happywan post-correction).
- Attestation d'accès : id 147208 (`available=999, still_unverified=0`).
- Réévaluation d'intégrations : id 147212 (`assessed=999, prepared=943,
  failed=0, paid_requests=0`, runtime `enabled=940`).
- Parcours jetable : ids 147216/147217/147218 (`models` total=0,
  `catalog_published` scanned=999/0, `quote` 409) ; résidus vérifiés à 0.
- Commits : `205fc02` (plafond trainer + consigne agent + bundle),
  `20be0d2` (plafond happywan). PR #101 ouverte, tête `20be0d2` avant ce
  rapport. Aucune fusion, aucun déploiement Netlify.
