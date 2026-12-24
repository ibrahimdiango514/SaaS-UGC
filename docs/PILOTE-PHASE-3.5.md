# SORAHNEX Studio — Phase 3.5 : préparation du lot pilote réel

Date de préparation : 24 décembre 2026. Branche : `freebuff/66852835040aaa83923ebdbe`.
Commit de départ : `a8cd0ac` (PR #93 non fusionnée).

## 0. Périmètre, restrictions et statut

- **Aucun déploiement. Aucune migration appliquée. Aucune génération fournisseur payante.
  Aucun débit de crédits. Aucune fusion.**
- **Aucun appel réseau n'a été fait pour cette phase.** Tous les contrôles sont hors ligne,
  statiques ou simulés. Aucun secret n'est affiché ni recopié : seuls les **noms** de variables
  sont cités.
- Les coûts et crédits de ce rapport viennent des instantanés du dépôt
  (`preuves/muapi-modeles-prix-usd.csv`, `preuves/grille-credits-modeles-marge50.csv`,
  `preuves/devis-complets-863-modeles.csv`, migrations de plafonds). Ce ne sont pas des
  mesures faites aujourd'hui. Le devis serveur fait foi.
- **Aucun modèle n'est déclaré vérifié.** Le lot est au statut `prepare_non_verifie`.
  Un modèle ne devient vérifié qu'après un succès fournisseur réel et l'écriture de
  `verified_at` / `verified_hash` par le backend.
- Livrables : `livrables/pilote-3.5/` ; scripts : `scripts/pilote-3.5.mjs`,
  `scripts/pilote-3.5-mesure.mjs`, `scripts/pilote-3.5-admin.mjs` ; tests :
  `tests/studio-phase35.test.ts`.

## 1. Lot pilote — 15 modèles, 14 catégories

Le lot couvre les 14 catégories de la taxonomie. `video-editing` comporte deux modèles :
un montage vidéo classique (`runway-aleph-v2v`) et le seul Extend du lot
(`flux-3-video-extend`). Aucun des six modèles sans coût mesuré n'entre dans le lot tant que
sa correction n'est pas faite.

| # | Catégorie | Modèle fournisseur | Rôle | Entrées principales | Durée | Coût attendu (USD) | Crédits attendus | Grille publique |
|---|---|---|---|---|---|---|---|---:|
| 1 | image-generation | `gpt-image-2.6-flare-text-to-image` | source image | prompt | — | 0,06 | 1 | 1 |
| 2 | audio | `elevenlabs-v4-turbo` | source audio | prompt, voice_id | — | 0,00144 | 1 | 1 |
| 3 | video-generation | `seedance-pro-t2v-fast` | source vidéo | prompt, résolution, durée | 2–12 s | 0,04–0,24 | 1–3 | 1 |
| 4 | image-editing | `gpt-image-2.6-flare-image-to-image` | édition image | images_list, prompt | — | 0,075 | 1 | 1 |
| 5 | video-from-image | `pixverse-v5.5-i2v` | image → vidéo | images_list, prompt, durée | 5 / 8 / 10 s | 0,30 | 4 | 2 |
| 6 | image-to-3d | `tripo3d-h31-image-to-3d` | image → 3D | image_url | — | 0,30 | 4 | 4 |
| 7 | lipsync-avatar | `ltx-2-19b-lipsync` | lipsync | audio_url, image_url, prompt | — | 0,13 | 2 | 3 |
| 8 | video-editing | `runway-aleph-v2v` | montage vidéo | prompt, video_url | libre | 0,90 | 12 | 3 |
| 9 | video-editing (Extend) | `flux-3-video-extend` | prolongement | prompt, video_url, durée | 5–20 s | 1,25 | 16 | 4 |
| 10 | text-to-3d | `tripo3d-h31-text-to-3d` | texte → 3D | prompt | — | 0,20 | 3 | 3 |
| 11 | training | `flux-1-dev-style-lora-trainer` | entraînement LoRA | dataset (ZIP HTTPS), prompt | — | 2,50 | 31 | 4 |
| 12 | lora | `flux-2-klein-4b-text-to-image-lora` | application LoRA | prompt, lora_list facultatif | — | 0,0104 | 1 | 1 |
| 13 | text-assistant | `neuraldaredevil-8b-abliterated` | assistant texte | prompt, system_prompt | — | 0,0002 | 1 | 1 |
| 14 | llm | `gemini-3-5-flash` | LLM | prompt | — | 0,0001 | 1 | 1 |
| 15 | other | `openai-whisper` | transcription | audio_url | — | 0,012 | 1 | 1 |

- **Total attendu** pour une exécution de chaque configuration : **80 à 82 crédits**,
  soit **5,77914 à 5,97914 USD** de coût fournisseur (l'incertitude vient de
  `seedance-pro-t2v-fast`, mesuré entre 2 s et 12 s). Le compte administrateur doit donc
  disposer d'au moins 100 crédits pour conserver une marge de sécurité.
- Base : `preuves/devis-complets-863-modeles.csv` (instantané du 7 décembre 2026) et, pour
  les modèles sans ligne de durée, la ligne de résolution disponible. La grille publique
  (`grille-credits-modeles-marge50.csv`) est un prix « à partir de » et **ne remplace pas**
  le devis dynamique.
- Écarts d'instantané à contrôler au premier devis réel (`alerte_ecart` dans
  `lot-pilote.json`) : `pixverse-v5.5-i2v` (grille 2 / devis 4),
  `ltx-2-19b-lipsync` (3 / 2), `runway-aleph-v2v` (3 / 12),
  `flux-3-video-extend` (4 / 16), `flux-1-dev-style-lora-trainer` (4 / 31).
- La configuration exacte de chaque modèle, ses dépendances et sa sortie attendue sont dans
  `livrables/pilote-3.5/lot-pilote.json` et `rapport-resultats-attendu.csv`.

### Chaîne de dépendances du pilote

1. `gpt-image-2.6-flare-text-to-image` produit le portrait source. Il alimente :
   `gpt-image-2.6-flare-image-to-image` (`images_list`), `pixverse-v5.5-i2v` (`images_list`),
   `tripo3d-h31-image-to-3d` (`image_url`) et `ltx-2-19b-lipsync` (`image_url`).
2. `elevenlabs-v4-turbo` produit l'audio source. Il alimente `ltx-2-19b-lipsync`
   (`audio_url`) et `openai-whisper` (`audio_url`).
3. `seedance-pro-t2v-fast` produit la vidéo source 5 s / 480p / 16:9. Il alimente
   `runway-aleph-v2v` et `flux-3-video-extend` (`video_url`).
4. `flux-1-dev-style-lora-trainer` exige une **archive ZIP de test accessible en HTTPS
   public** (`dataset`). Le champ `dataset` n'est pas un fichier privé `storage://` : il doit
   être fourni comme URL publique. Le test réel doit confirmer que le schéma live est bien
   traité comme lien externe ; sinon le handler refuse en `PRIVATE_UPLOAD_REQUIRED` ou
   `PARAMETER_INVALID` et il faut corriger avant de dépenser.
5. `flux-2-klein-4b-text-to-image-lora` est testé sans `lora_list` (mode de base). Appliquer
   un LoRA réellement entraîné demande une URL de fichier `.safetensors` et n'est pas couvert
   par ce lot.
6. Dans le Studio réel, remplacer les URL d'exemple des configurations par les références
   `storage://<workspace>/studio-inputs/<fichier>` obtenues via `library_reuse` à partir des
   sorties du pilote. Les URL d'exemple ne servent qu'à la validation de schéma hors ligne et
   au plan `estimate-cost`.

## 2. Identifiants, schémas et matrice des paramètres

- **Identifiants** : les 15 identifiants existent dans la sélection et dans le catalogue
  statique. Ils respectent le motif fournisseur `[A-Za-z0-9._~-]{1,160}`. L'endpoint
  d'estimation attendu est `/api/v1/models/<id>/estimate-cost`. Cette correspondance est
  vérifiée statiquement, **pas** contre l'API en direct dans cette phase.
- **Entrées** : pour chaque modèle, tous les champs `required` existent dans `params`, et la
  configuration de test du lot est valide (types, options, bornes, contraintes de paramètres
  telles que `gpt-image` et `happywan`).
- **Sorties** : les 15 modèles du lot ont une sortie statique non vide (`fichier`). La fiche
  statique est générique pour les modèles texte (`text-assistant`, `llm`) : le protocole
  réel (`muapi_output_text_v1` attendu côté runtime) et le contenu texte doivent être
  contrôlés lors du test réel. Une fiche statique n'est pas une preuve de contrat de sortie.
- **Matrice complète** : `livrables/pilote-3.5/matrice-parametres.csv` (un enregistrement par
  modèle : requis, optionnels, détail des types/options/bornes, durée, entrées média,
  contraintes, configuration test, coût et crédits attendus).

### Durées et paramètres acceptés (faits de fiche)

| Modèle | Durée acceptée | Points de contrôle |
|---|---|---|
| `seedance-pro-t2v-fast` | plage 2–12 s, pas 1 s, défaut 5 s | résolution 480p/720p/1080p ; `camera_fixed` |
| `pixverse-v5.5-i2v` | liste 5 / 8 / 10 s, défaut 5 s | résolution 360p/540p/720p/1080p ; `audio` booléen |
| `flux-3-video-extend` | plage 5–20 s, pas 1 s, défaut 5 s | source vidéo **< 50 Mo et < 15 s** ; sortie 720p/1080p |
| `gpt-image-2.6-flare-*` | aucune durée | `aspect_ratio=auto` impose `resolution=1K` ; `1:1` interdit en 4K |
| `ltx-2-19b-lipsync` | aucune durée dans la fiche | `audio_url` requis ; `image_url` et `prompt` optionnels |
| `runway-aleph-v2v` | libre (fournisseur) | `prompt` + `video_url` requis |
| `flux-1-dev-style-lora-trainer` | aucune durée | `dataset` URL ZIP publique ; `training_steps` 1000–4000 |
| `neuraldaredevil-8b-abliterated` | aucune durée | `max_tokens` 1–4096, défaut 2048 |
| `gemini-3-5-flash` | aucune durée | `image_url`, `system_prompt` optionnels |
| `flux-2-klein-4b-text-to-image-lora` | aucune durée | `lora_list` optionnel (jusqu'à 3 adaptateurs) |
| `openai-whisper` | aucune durée | `audio_url` requis ; `response_format` json/text/srt/verbatim/vtt |
| `elevenlabs-v4-turbo` | aucune durée | `voice_id` parmi `voice_daniel` / `voice_liam` |
| `tripo3d-h31-*` | aucune durée | image ou prompt requis ; qualité texture/géométrie |

Les modèles `happywan-prime-*` et `nano-banana-3*` (hors lot, corrections) sont détaillés
au §3 : `nano-banana-3*` accepte 1K/2K/4K/8K ; les trois HappyWan acceptent 2–45 s et
480p/720p/1080p/4K.

## 3. Modèles sans coût mesuré et vidéos sans devis complet — corrections préparées

### 3.1 Six modèles absents des instantanés de coût

Absents de `preuves/muapi-modeles-prix-usd.csv`, de la grille marge 50 % et de
`preuves/devis-complets-863-modeles.csv` :

| Modèle | Catégorie | Prix public | Lignes de devis | Mesure existante | Sortie statique | Configurations préparées |
|---|---|---:|---:|---|---|---:|
| `nano-banana-3` | image-generation | non publié | 0 | aucune | **vide** | 4 (1K, 2K, 4K, 8K) |
| `nano-banana-3-edit` | image-editing | non publié | 0 | aucune | **vide** | 4 (1K, 2K, 4K, 8K) |
| `happywan-prime-spicy-text-to-video` | video-generation | non publié | 0 | aucune | `fichier` | 7 (durée × résolution) |
| `happywan-prime-reference-to-video` | video-from-image | non publié | 0 | aucune | `fichier` | 7 (durée × résolution, HDR en 4K) |
| `kimi-k3-1-pro-abliterated` | llm | non publié | 0 | aucune | `fichier` | 3 (texte, tokens, multimodal) |
| `happywan-prime-extend` | video-editing | non publié | 0 | bornes 0,375–13,50 USD* | `fichier` | 8 (dont 4K/HDR) |

\* `happywan-prime-extend` possède déjà des bornes mesurées dans
`supabase/migrations/20261216150400_studio_extend_measured_caps.sql` (0,375 USD à 5 s/480p ;
13,50 USD à 45 s/1080p). Ce n'est pas un devis complet : aucune ligne de devis par
durée/résolution n'existe dans l'instantané. C'est le seul des six à avoir une mesure
partielle. Les cinq autres n'ont **aucune** mesure de coût.

### 3.2 Trois modèles vidéo sans devis complet

`preuves/devis-complets-863-modeles.csv` a **0 ligne** pour :

- `happywan-prime-spicy-text-to-video` (2–45 s, 480p/720p/1080p/4K, SDR/HDR selon fiche) ;
- `happywan-prime-reference-to-video` (2–45 s, 480p/720p/1080p/4K ; règle de paramètres :
  HDR uniquement en 4K) ;
- `happywan-prime-extend` (2–45 s, 480p/720p/1080p/4K ; HDR uniquement en 4K ; source
  MP4 ou MOV). Les bornes 0,375–13,50 USD existent déjà mais ne remplacent pas la grille.

### 3.3 Corrections préparées (non exécutées)

1. **Plan de mesure** : `livrables/pilote-3.5/plan-mesure-couts.csv` contient 33
   configurations pour les 6 modèles (schémas validés hors ligne). Le script
   `scripts/pilote-3.5-mesure.mjs` est hors ligne par défaut (`--plan`) et n'appelle
   `estimate-cost` qu'avec `--confirmer-mesure`, après autorisation explicite. Il ne lit
   aucune clé, ne génère rien et n'utilise aucun crédit. L'endpoint `estimate-cost` est le
   même que celui des devis existants ; il est documenté comme gratuit.
2. **Mesure réelle contrôlée** : après autorisation, exécuter le plan et relire chaque coût
   (devise USD, coût > 0, aucune clé de génération ni débit dans la réponse). Écrire le
   résultat dans un fichier hors production (par exemple `preuves/mesures-pilote-3.5.json`).
3. **Correction des prix** : ne jamais inventer de prix public. À partir des mesures
   réelles uniquement :
   - renseigner le coût mesuré et le plafond `max_cost_usd` (qui doit couvrir la
     configuration maximale mesurée) dans une migration additive revue, sur le modèle des
     migrations `20261216150200` / `20261216150400` / `20261216150800` ;
   - stocker `credit_pricing` avec `min_cost_usd`, `max_cost_usd`, `measured_at` ; calculer
     les crédits avec la formule serveur actuelle (marge 50 %, 620 FCFA/USD, 100 FCFA/crédit,
     frais fixes 0) ;
   - pour les 3 modèles vidéo, compléter le devis durée × résolution (min, défaut, max, puis
     toutes les durées si la relation n'est pas linéaire) ; pour `happywan-prime-extend`,
     vérifier si 4K/HDR dépasse 13,50 USD et relever le plafond en conséquence ;
   - ne pas toucher `verified_at`, `verified_hash` ni `enabled` : la validation payante reste
     obligatoire, et aucun modèle ne doit être publié sans test réel réussi.
4. **Corrections de schéma** :
   - `nano-banana-3` et `nano-banana-3-edit` ont une sortie statique vide (`outputs: []`) :
     vérifier la fiche live et le contrat de sortie runtime avant toute activation. Ne pas
     déduire un champ de sortie du nom du modèle.
   - `kimi-k3-1-pro-abliterated` est un modèle texte : vérifier le protocole de sortie texte
     et la déclaration de sortie avant activation.
   - `happywan-prime-extend` : la fiche source exige MP4/MOV ; la contrainte HDR → 4K
     s'applique. Les bornes existantes ne couvrent pas nécessairement 4K/HDR.
5. **Mise à jour des instantanés** : régénérer les CSV uniquement avec les scripts prévus
   (`export-muapi-modeles.mjs` pour le prix public, `grille-credits-marge50.mjs` à partir de
   ce CSV). Tant que le fournisseur ne publie pas de prix public, la grille reste sans prix
   pour ces modèles ; le devis dynamique se base sur `estimate-cost` et les plafonds mesurés.
   Les colonnes de crédits de l'ancien instantané `devis-complets` (marge 60 %) ne doivent
   pas être utilisées.

## 4. Extend — compatibilité avec les vidéos sources

Source prévue du pilote : sortie de `seedance-pro-t2v-fast` (5 s, 480p, 16:9, MP4 attendu).
La vidéo réelle doit être vérifiée dans la bibliothèque : `mime_type = video/mp4`,
`size_bytes < 52 428 800` (50 Mo) et `duration_s` non nul et inférieur à 15 s. Sans
`duration_s`, le contrôle SQL renvoie `SOURCE_DURATION_UNKNOWN`.

| Modèle Extend | Preuve `continuation` | Durée acceptée | Contraintes de source déclarées par la fiche | Compatible avec la source pilote 5 s | Coût / devis |
|---|---|---|---|---:|---|
| `flux-3-video-extend` | oui (2026-12-09) | 5–20 s | `< 50 Mo` et `< 15 s` ; **aucun format imposé par la fiche** | oui, sous réserve taille réelle < 50 Mo | prix 0,25 ; devis 1,25–8,40 ; jeu pilote |
| `seedance-2.5-intl-video-extend` | oui | 4–30 s | aucune contrainte de taille/durée/format dans la fiche ; `last_image` optionnel | oui (aucune limite déclarée) | prix 1,87 ; devis présents |
| `seedance-2.5-video-extend` | oui | 4–30 s | idem ; `last_image` optionnel | oui | prix 1,70 ; devis présents |
| `pixverse-v6-extend` | oui | 1–15 s | aucune contrainte déclarée | oui | prix 0,295 ; devis présents |
| `wan2.2-spicy-video-extend` | oui | 5 / 8 s | aucune contrainte déclarée | oui (5 s acceptée) | prix 0,20 ; devis présents |
| `seedance-2.5-flash-video-extend` | oui | 4–30 s | aucune contrainte déclarée | oui | prix 1,50 ; devis présents |
| `ltx-2.3-video-extend` | oui | 1–20 s | aucune contrainte déclarée ; **sortie statique vide** | oui | prix 0,104 ; devis présents |
| `happywan-prime-extend` | oui | 2–45 s | **MP4 ou MOV** ; HDR uniquement en 4K | oui si MP4/MOV | coût absent ; bornes 0,375–13,50 ; pas de devis complet |
| `seedance-v1.5-pro-video-extend` | oui | 4–12 s | aucune contrainte déclarée | oui (5 s acceptée) | prix 0,34 ; devis présents |

- Les 9 preuves proviennent de `livrables/N-extension-capabilities-2026-12-09.sql` :
  `extension_kind = continuation`, `video_fields = video_url`, `prompt_field = prompt`,
  `duration_field = duration` ; `last_frame_fields` vaut `last_image` pour les Seedance 2.5.
- Seul `flux-3-video-extend` est dans le lot pilote. Les 8 autres ne seront proposés par
  `extension_candidates` qu'après leur validation réelle (`assessment` exige
  `verified_at`) ; le test réel du pilote ne doit donc pas prétendre les avoir testés.
- Détail complet dans `livrables/pilote-3.5/matrice-extend.csv`.
- Limite de source : le déclencheur SQL ne lit que la description de la fiche (motifs
  « under N MB », « under N seconds », « MP4 » et « MOV »). Une contrainte non écrite dans
  la fiche n'est pas inventée ici ; le fournisseur peut néanmoins refuser un fichier, ce que
  le test réel doit révéler.

## 5. Prérequis, dépendances, variables et secrets (noms uniquement)

### 5.1 Technique et données

- Environnement **isolé** ou projet de test, avec toutes les migrations jusqu'à
  `20261224120000_studio_pricing_snapshot.sql` revues et appliquées uniquement dans cet
  environnement après autorisation. En production, cette migration n'est pas appliquée.
  Les migrations lot16/17 de quotas restent non appliquées en production
  (`docs/MIGRATIONS_STATUS.md`).
- Bundle Edge construit et vérifié (`node scripts/build-studio-runtime.mjs --check`) puis
  publié/déployé uniquement dans l'environnement autorisé. Manifeste actuel :
  `studio-runtime-f40b9ec4d8add1ea6fed4ca6de721bddf0dbb3e08e6f16f79f2daabdb1b7a026`.
- `studio_runtime_limits.enabled = true` (sinon `RUNTIME_DISABLED`).
- Intégrations préparées (`integration_prepared`), accès fournisseur `available`,
  endpoint résolu, schéma et protocole acceptés. Les 15 modèles du lot sont des candidats
  à la validation administrateur ; aucun n'est vérifié.
- Compte administrateur avec rôle admin et **assez de crédits** pour la validation
  administrateur : `admin_validation_start` réserve des crédits (> 0), puis les capture au
  succès ou les restitue en cas d'échec. Prévoir au moins 100 crédits pour couvrir les
  80–82 crédits attendus + marge.
- Compte utilisateur de test avec crédits pour la répétition puis, si autorisé séparément,
  le parcours utilisateur payant.
- Archive ZIP de test en HTTPS public pour `flux-1-dev-style-lora-trainer`.
- Sorties du pilote réutilisées dans la bibliothèque par `library_reuse` ; ne jamais coller
  d'URL publique à la place d'un fichier privé dans les champs média.
- Pour Extend : sortie vidéo 5 s de `seedance-pro-t2v-fast` avec `duration_s`, `size_bytes`
  et `mime_type` renseignés ; taille < 50 Mo pour `flux-3-video-extend`.

### 5.2 Variables et secrets — noms seulement, aucune valeur

| Usage | Noms de variables / secrets |
|---|---|
| Edge `studio-runtime` (générations, devis, validation admin) | `MUAPI_API_KEY` (secret fournisseur) ; `SUPABASE_URL`, `SUPABASE_ANON_KEY` ou `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (injectés par Supabase) |
| Worker Edge (`action=worker`) | en-tête `x-reelora-worker-token`, comparé à la RPC `reelora_worker_token` (secret en base) |
| Prévol en lecture seule | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` |
| Validation utilisateur (`studio-runtime-validation.mjs`) | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SORAHNEX_USER_JWT` |
| Aide validation administrateur (`pilote-3.5-admin.mjs`) | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SORAHNEX_ADMIN_JWT` |
| Mesure `estimate-cost` (`pilote-3.5-mesure.mjs`) | aucune clé lue ni requise ; mode réseau uniquement avec `--confirmer-mesure` |
| Vérification authentifiée en lecture (`verify-authenticated.mjs`) | `SORAHNEX_SUPABASE_URL`, `SORAHNEX_PUBLISHABLE_KEY`, `SORAHNEX_TEST_EMAIL`, `SORAHNEX_TEST_PASSWORD` |
| Frontend (public, figé au build) | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SITE_URL` |

Aucune valeur de secret ne doit être écrite dans ce dépôt, dans un argument de commande,
dans un journal ou dans `livrables/pilote-3.5/`. Les scripts fournis n'impriment ni jeton,
ni clé, ni URL signée.

## 6. Procédure de test authentifiée (à exécuter seulement après autorisation explicite)

État actuel : **aucune étape réelle ci-dessous n'a été exécutée**.

### Étape 0 — Contrôles hors ligne (faits dans cette phase)

```bash
node scripts/pilote-3.5.mjs --verifier
node scripts/pilote-3.5-mesure.mjs --plan
node scripts/pilote-3.5-admin.mjs --plan
npx tsc -b
npx vitest run tests/studio-phase35.test.ts tests/secrets-guard.test.ts tests/studio-phase34.test.ts
node scripts/build-studio-runtime.mjs --check
```

### Étape 1 — Lecture seule et prévol (aucune dépense)

1. `prevol-pilote-20261210.mjs --attendu <n>` avec `SUPABASE_URL` et
   `SUPABASE_SERVICE_ROLE_KEY` : vérifie le catalogue publié, la dépense observée, l'absence
   de tâche en cours. Au départ, aucun modèle n'est vérifié (`--attendu 0`) ; après
   validation, utiliser le nombre réel attendu.
2. `verify-authenticated.mjs` avec les variables listées au §5.2 : contrôle que les actions
   authentifiées répondent sans écriture ni génération.
3. Vérifier dans la base de l'environnement contrôlé : `studio_runtime_limits.enabled`,
   `MUAPI_API_KEY` déclaré côté Edge, solde administrateur ≥ 100 crédits, absence de tâche
   en cours.

### Étape 2 — Mesure des coûts manquants (estimation seule, après autorisation)

```bash
node scripts/pilote-3.5-mesure.mjs --confirmer-mesure --sortie preuves/mesures-pilote-3.5.json
```

- 33 requêtes `estimate-cost` uniquement. Aucune génération, aucun crédit, aucune clé.
- Contrôler chaque réponse : devise USD, coût > 0, aucun marqueur de génération ou de débit.
- Appliquer ensuite les corrections du §3.3 dans une migration additive revue, uniquement
  dans l'environnement autorisé. Ne pas inclure les modèles corrigés dans le pilote sans
  nouvelle revue.

### Étape 3 — Validation administrateur du lot (payante, après autorisation explicite)

Exécuter les modèles dans l'ordre du lot (`scripts/pilote-3.5-admin.mjs --plan`). Pour
chaque modèle :

1. **Estimation** (aucune génération, aucun crédit, crée une ligne de devis) :

   ```bash
   node scripts/pilote-3.5-admin.mjs --estimer \
     --modele <provider_model_id> \
     --params '<json avec storage:// réels pour les médias>' \
     --confirmer-estimation
   ```

   Relever `model_id` (UUID), `cost_usd`, `credits`, `expires_at`, `pricing`, et comparer
   aux attendus de `rapport-resultats-attendu.csv`. Si le coût ou les crédits sortent de la
   plage, ou si le code est `QUOTE_UNAVAILABLE`, s'arrêter et analyser sans démarrer.

2. **Démarrage payant** (réservation de crédits puis génération fournisseur ; capture au
   succès, restitution en cas d'échec) :

   ```bash
   node scripts/pilote-3.5-admin.mjs --demarrer \
     --quote-id <quote_id de l'estimation> \
     --confirmer-depense
   ```

   Le script sonde `admin_validation_result` jusqu'au statut terminal. Vérifier :
   `status = succeeded`, au moins une sortie non vide, `actual_usd ≤ max_cost_usd`,
   `verified_at` écrit, `verified_hash` à jour, `enabled = true`. En cas d'échec :
   `status = failed` ou `cancelled`, crédits restitués, aucune vérification écrite.

3. **Réutilisation des sorties** : lister la bibliothèque du compte administrateur
   (`library_list`), puis obtenir une référence privée via `library_reuse` pour alimenter
   les modèles dépendants. Ne pas imprimer les URL signées.

4. **Extend** : pour `flux-3-video-extend`, contrôler d'abord la vidéo source (MP4 5 s,
   `size_bytes < 52 428 800`, `duration_s` renseigné et < 15). Appeler
   `extension_candidates(source_file_id)` : le modèle doit apparaître s'il est vérifié.
   Estimer avec `extension_quote` (5 s, 720p, 16:9 ; attendu indicatif : 1,25 USD,
   16 crédits, plafond existant 8,40 USD), puis `extension_start` uniquement avec accord
   explicite. Vérifier le lien `parent_file_id`, l'absence de modification de la source et
   la restitution en cas d'échec. Tester les refus sans dépense : source absente, durée
   d'extension invalide, modèle non compatible/non opérationnel.

5. **Parcours utilisateur** : une fois le modèle vérifié, exécuter
   `studio-runtime-validation.mjs --model <provider_model_id> --prompt "..." --params '...'`
   **sans** `--confirm-spend` : le devis doit être accepté, le solde inchangé, aucun débit.
   Avec `--confirm-spend` seulement après autorisation écrite et budget : vérifier un seul
   débit, la sortie, l'historique et la conservation des crédits.

6. **Clôture** : renseigner `rapport-resultats-attendu.csv` avec les observations réelles
   (job_id, coût réel, crédits, statut, sortie, `verified_at`, écart, décision). Vérifier
   `studio_runtime_financial_anomalies()` vide, la conservation des soldes et l'absence de
   double débit. Archiver les médias de test et révoquer les accès de test.

## 7. Résultats attendus et critères go / no-go

- **Avant validation** : chaque modèle est annoncé non opérationnel (`status` de sélection
  `verification`). Le blocage attendu est au minimum `PAID_VALIDATION_PENDING` ; les autres
  blocages réels doivent être relevés dans `admin_validation_candidates` et le rapport. Un
  modèle absent des candidats est un **no-go** (intégration non préparée ou accès non
  confirmé).
- **Devis** : le coût estimé et les crédits doivent être dans la plage attendue de
  `rapport-resultats-attendu.csv`, avec la formule serveur actuelle. Les écarts d'instantané
  listés au §1 doivent être expliqués dans le rapport, jamais masqués.
- **Après succès administrateur** : sortie réelle non vide, `verified_at` et empreinte
  écrits, `enabled = true`, aucun débit en double, `actual_usd ≤ max_cost_usd`. Le modèle
  devient publiable selon les règles existantes ; aucune publication automatique n'est
  faite par ce lot.
- **Après échec** : crédits restitués, aucune vérification écrite, aucune sortie partielle
  dans la bibliothèque ; consigner l'échec et ne pas relancer sans analyse.
- **Extend** : `extension_candidates` ne propose que les modèles opérationnels compatibles ;
  `extension_quote` renvoie le devis attendu ; `extension_start` crée un enfant lié à la
  source sans altérer celle-ci.
- **Critère global** : go uniquement si les 15 modèles du lot sont passés par la
  validation réelle avec preuves, ou si un sous-ensemble est explicitement documenté comme
  validé et le reste marqué non testé. Un test simulé, un instantané ou une fiche statique
  **ne vaut jamais** vérification fournisseur. Les 6 modèles corrigés restent hors pilote
  jusqu'à revue de leurs mesures et de leur schéma.

## 8. Ce qui reste explicitement non vérifié

- Aucun accès réseau à Supabase, à la base de production ou à MuAPI n'a été utilisé.
- Aucun identifiant n'a été confronté à l'API fournisseur en direct ; les endpoints
  `/estimate-cost` sont déduits du motif attendu et des preuves existantes.
- Aucun schéma de sortie réel (champ de réponse, protocole média/texte, MIME) n'a été
  vérifié en direct.
- Aucune migration, aucun déploiement, aucune génération payante, aucun débit, aucune
  fusion n'a été effectué.
- Les tests et contrôles exécutés sont hors ligne ; leurs résultats sont rapportés dans le
  commit de phase et ne constituent pas une validation fournisseur.
