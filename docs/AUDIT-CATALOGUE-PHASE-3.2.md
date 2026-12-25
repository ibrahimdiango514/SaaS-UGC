# SORAHNEX Studio — Audit du catalogue et sélection commerciale (Phase 3.2)

Date : 23 décembre 2026. Périmètre : lecture seule de Supabase `xbuuhfwobrafcbgtdgjx`, aucun déploiement, aucune migration, aucune génération payante.

## 1. Synthèse de l’inventaire réel

- `studio_ai_models` : 979 modèles.
- `studio_commercial_models` : 928 modèles (218 publiés, 710 brouillons), 0 doublon de nom.
- 51 modèles de l’inventaire ne sont pas mappés dans le catalogue commercial (Image vers Vidéo 21, Vidéo vers Vidéo 14, Texte vers Vidéo 8, Image vers Image 3, Texte vers Image 3, Image vers 3D 2).
- `studio_model_integrations` : 923 intégrations préparées, 56 bloquées.
- `studio_runtime_configs` : 958 lignes, 845 activées, **0 `verified_at`** : aucun modèle n’est réellement vérifié opérationnel.
- `studio_commercial_categories` : 15 lignes (les 14 catégories + une ligne legacy `3d` vide).
- Catalogue statique public : 878 fiches (inchangé) + 6 compléments réels issus de modèles publiés récents (Nano Banana 3, Nano Banana 3 Edit, Happywan Prime Spicy Text To Video, Happywan Prime Reference To Video, Happywan Prime Extend, Kimi K3.1 Pro Abliterated).

## 2. Pourquoi l’aperçu n’affichait que deux modèles

Deux causes distinctes :

1. **Aperçu visuel** : `src/studio/workspace/preview.ts` contenait `PREVIEW_MODELS` / `PREVIEW_IDS`, une liste de 10 fiches d’exemple (`apercu-*`, 1 à 2 par catégorie). C’est cette liste limitée qui alimentait `/apercu-studio`, d’où « seulement deux modèles » dans certaines catégories.
2. **Studio réel** : `listPublishedModels()` ne retient que les modèles dont l’évaluation serveur (`assessment`) est `operational`. Or les 218 modèles publiés portent tous les blockers `CONSTRAINT_REVIEW_REQUIRED` et `REAL_TEST_PENDING`, et aucun n’a de `verified_at` : la liste opérationnelle est donc vide (0 modèle), et l’ancienne bibliothèque masquait les catégories sans modèle publié.

Correction : l’aperçu et le Studio lisent désormais le catalogue réel (`sorahnex-studio.json`) et la sélection commerciale réelle (`sorahnex-studio-selection.json`). Les fiches d’exemple ont été supprimées ; seuls le solde, l’historique et les idées de prompts d’aperçu restent, explicitement étiquetés « Exemple ».

## 3. Audit par catégorie

| Catégorie | Clé | Total | Préparés | Tarifés | Configurés | Vérifiés | Publiés | Bloqués | Doublons | Sélection | État |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Texte vers Image | `image-generation` | 89 | 86 | 87 | 83 | 0 | 20 | 3 | 0 | 20 | Sélection complète |
| Édition d’image | `image-editing` | 105 | 101 | 102 | 86 | 0 | 20 | 4 | 0 | 20 | Sélection complète |
| Texte vers Vidéo | `video-generation` | 128 | 126 | 127 | 124 | 0 | 18 | 2 | 0 | 18 | Sélection complète |
| Image vers Vidéo | `video-from-image` | 221 | 217 | 219 | 213 | 0 | 20 | 4 | 0 | 20 | Sélection complète |
| Montage vidéo et Extend | `video-editing` | 104 | 102 | 103 | 100 | 0 | 25 | 2 | 0 | 18 | Sélection complète |
| Audio et Voix | `audio` | 31 | 28 | 30 | 28 | 0 | 20 | 3 | 0 | 20 | Sélection complète |
| Avatars et Lipsync | `lipsync-avatar` | 17 | 17 | 17 | 17 | 0 | 17 | 0 | 0 | 16 | Sélection complète |
| Image vers 3D | `image-to-3d` | 7 | 7 | 7 | 7 | 0 | 7 | 0 | 0 | 7 | Sélection en préparation |
| Texte vers 3D | `text-to-3d` | 3 | 3 | 3 | 3 | 0 | 3 | 0 | 0 | 3 | Sélection en préparation |
| Entraînement LoRA | `training` | 13 | 12 | 13 | 12 | 0 | 12 | 1 | 0 | 11 | Sélection complète |
| Génération de texte | `text-assistant` | 78 | 64 | 69 | 64 | 0 | 20 | 14 | 0 | 20 | Sélection complète |
| LLM et Assistants IA | `llm` | 98 | 93 | 98 | 92 | 0 | 20 | 5 | 0 | 20 | Sélection complète |
| Styles et Visages LoRA | `lora` | 17 | 15 | 17 | 15 | 0 | 15 | 2 | 0 | 15 | Sélection complète |
| Autres outils IA | `other` | 17 | 1 | 15 | 1 | 0 | 1 | 16 | 0 | 1 | Sélection en préparation |

Statuts affichés dans le Studio : **Disponible** (vérifié et opérationnel, uniquement via la liste opérationnelle serveur), **En vérification** (intégration préparée, fonctionnement réel non confirmé), **Bientôt disponible** (conservé, non publiable), **Indisponible** (bloqué ou mal configuré).

## 4. Sélection commerciale retenue (209 modèles réels)

209 modèles publiés retenus, sans doublon, avec 10 à 20 modèles par catégorie lorsque l’inventaire le permet.

### Texte vers Image — 20 modèles (inventaire réel : 89)

- Gpt Image 2.6 Flare Text To Image (`gpt-image-2.6-flare-text-to-image`)
- Nano Banana 3 (`nano-banana-3`)
- Gpt Image 2.6 Sunburst Text To Image (`gpt-image-2.6-sunburst-text-to-image`)
- Gpt Image 2.5 Flare Text To Image (`gpt-image-2.5-flare-text-to-image`)
- Nano Banana 2 (`nano-banana-2`)
- Gpt Image 2 Text To Image (`gpt-image-2-text-to-image`)
- Gpt Image 2.5 Sunburst Text To Image (`gpt-image-2.5-sunburst-text-to-image`)
- Minimax H3 Image Text To Image (`minimax-h3-image-text-to-image`)
- Kling 4.0 Image Set (`kling-4.0-image-set`)
- Flux 3 Klein Text To Image (`flux-3-klein-text-to-image`)
- Nano Banana 2 1 (`nano-banana-2-1`)
- Seedream 5.5 (`seedream-5.5`)
- Kling O3 Image (`kling-o3-image`)
- Bytedance Seedream V4 (`bytedance-seedream-v4`)
- Vidu Q2 Text To Image (`vidu-q2-text-to-image`)
- Qwen2 1 Text To Image (`qwen2-1-text-to-image`)
- Minimax H3 Image Highspeed Text To Image (`minimax-h3-image-highspeed-text-to-image`)
- Seedream 5.0 Flash (`seedream-5.0-flash`)
- Qwen3 Text To Image (`qwen3-text-to-image`)
- Kling O1 Text To Image (`kling-o1-text-to-image`)

### Édition d’image — 20 modèles (inventaire réel : 105)

- Gpt Image 2.6 Flare Image To Image (`gpt-image-2.6-flare-image-to-image`)
- Nano Banana 3 Edit (`nano-banana-3-edit`)
- Gpt Image 2.6 Sunburst Image To Image (`gpt-image-2.6-sunburst-image-to-image`)
- Gpt Image 2.5 Flare Image To Image (`gpt-image-2.5-flare-image-to-image`)
- Nano Banana 2 Edit (`nano-banana-2-edit`)
- Gpt Image 2.5 Sunburst Image To Image (`gpt-image-2.5-sunburst-image-to-image`)
- Gpt Image 2 Image To Image (`gpt-image-2-image-to-image`)
- Flux 3 Klein Edit Image (`flux-3-klein-edit-image`)
- Kling O3 Image Edit (`kling-o3-image-edit`)
- Vidu Q2 Reference To Image (`vidu-q2-reference-to-image`)
- Nano Banana 2 1 Edit (`nano-banana-2-1-edit`)
- Kling 4.0 Image Edit (`kling-4.0-image-edit`)
- Qwen2 1 Image To Image (`qwen2-1-image-to-image`)
- Seedream 5.5 Edit (`seedream-5.5-edit`)
- Bytedance Seedream V4 Edit (`bytedance-seedream-v4-edit`)
- Kling O1 Edit Image (`kling-o1-edit-image`)
- Seedream 5.0 Flash Edit (`seedream-5.0-flash-edit`)
- Qwen3 Image To Image (`qwen3-image-to-image`)
- Flux 2 Pro Edit (`flux-2-pro-edit`)
- Bytedance Seedream V4.5 Edit (`bytedance-seedream-v4.5-edit`)

### Texte vers Vidéo — 18 modèles (inventaire réel : 128)

- Pixverse V6 Max Text To Video (`pixverse-v6-max-text-to-video`)
- Pixverse V6 T2v (`pixverse-v6-t2v`)
- Seedance 2.5 Text To Video (`seedance-2.5-text-to-video`)
- Happywan Prime Spicy Text To Video (`happywan-prime-spicy-text-to-video`)
- Pixverse V5.5 T2v (`pixverse-v5.5-t2v`)
- Seedance 2 Mini Omni Reference (`seedance-2-mini-omni-reference`)
- Pixverse V4.5 T2v (`pixverse-v4.5-t2v`)
- Pixverse V5 T2v (`pixverse-v5-t2v`)
- Vidu Q3 Turbo Text To Video (`vidu-q3-turbo-text-to-video`)
- Vidu Q3 Pro Text To Video (`vidu-q3-pro-text-to-video`)
- Seedance Pro T2v Fast (`seedance-pro-t2v-fast`)
- Minimax H3 Max Turbo Text To Video (`minimax-h3-max-turbo-text-to-video`)
- Seedance V1.5 Pro T2v (`seedance-v1.5-pro-t2v`)
- Wan3.0 Text To Video (`wan3.0-text-to-video`)
- Wan3.0 Spicy Text To Video (`wan3.0-spicy-text-to-video`)
- Minimax H3 Text To Video Spicy (`minimax-h3-text-to-video-spicy`)
- Seedance 2 Vip Text To Video Fast (`seedance-2-vip-text-to-video-fast`)
- Minimax H3 Open Text To Video (`minimax-h3-open-text-to-video`)

### Image vers Vidéo — 20 modèles (inventaire réel : 221)

- Seedance 2 Omni Reference (`seedance-2-omni-reference`)
- Seedance 2.5 Omni Reference (`seedance-2.5-omni-reference`)
- Pixverse V6 Transition (`pixverse-v6-transition`)
- Minimax H3 Max Reference To Video (`minimax-h3-max-reference-to-video`)
- Vidu Q4 Reference To Video (`vidu-q4-reference-to-video`)
- Happywan Prime Reference To Video (`happywan-prime-reference-to-video`)
- Minimax H3 Reference To Video Spicy (`minimax-h3-reference-to-video-spicy`)
- Wan3.0 Reference To Video (`wan3.0-reference-to-video`)
- Wan3.0 Spicy Reference To Video (`wan3.0-spicy-reference-to-video`)
- Seedance 2 Spicy Omni Reference Fast (`seedance-2-spicy-omni-reference-fast`)
- Vidu Q2 Reference (`vidu-q2-reference`)
- Pixverse V5.5 I2v (`pixverse-v5.5-i2v`)
- Pixverse V4.5 I2v (`pixverse-v4.5-i2v`)
- Pixverse V5 I2v (`pixverse-v5-i2v`)
- Vidu Q3 Turbo First Last Frames (`vidu-q3-turbo-first-last-frames`)
- Minimax H3 Open Reference To Video (`minimax-h3-open-reference-to-video`)
- Vidu Q3 Pro First Last Frames (`vidu-q3-pro-first-last-frames`)
- Seedance V1.5 Pro I2v (`seedance-v1.5-pro-i2v`)
- Kling 4.0 Reference To Video (`kling-4.0-reference-to-video`)
- Seedance 2.5 Flash Reference To Video (`seedance-2.5-flash-reference-to-video`)

### Montage vidéo et Extend — 18 modèles (inventaire réel : 104)

- Flux 3 Video Extend (`flux-3-video-extend`)
- Seedance 2.5 Intl Video Extend (`seedance-2.5-intl-video-extend`)
- Seedance 2.5 Video Extend (`seedance-2.5-video-extend`)
- Pixverse V6 Extend (`pixverse-v6-extend`)
- Seedance 2 Motion Control (`seedance-2-motion-control`)
- Wan2.2 Spicy Video Extend (`wan2.2-spicy-video-extend`)
- Seedance 2.5 Flash Video Extend (`seedance-2.5-flash-video-extend`)
- Seedance 2.5 Video Edit (`seedance-2.5-video-edit`)
- Seedance 2.5 Motion Control (`seedance-2.5-motion-control`)
- Luma Flash Reframe (`luma-flash-reframe`)
- Seedance 2 Video Edit (`seedance-2-video-edit`)
- Ltx 2.3 Video Extend (`ltx-2.3-video-extend`)
- Gemini Omni Video Edit (`gemini-omni-video-edit`)
- Happywan Prime Extend (`happywan-prime-extend`)
- Wan2.2 Animate (`wan2.2-animate`)
- Seedance V1.5 Pro Video Extend (`seedance-v1.5-pro-video-extend`)
- Seedance 2 Spicy Motion Control (`seedance-2-spicy-motion-control`)
- Runway Aleph V2v (`runway-aleph-v2v`)

### Audio et Voix — 20 modèles (inventaire réel : 31)

- Suno Create Music (`suno-create-music`)
- Gemini 3 8 Flash Lite Tts (`gemini-3-8-flash-lite-tts`)
- Elevenlabs V4 Turbo (`elevenlabs-v4-turbo`)
- Lyria 3 (`lyria-3`)
- Minimax Music 3.0 (`minimax-music-3.0`)
- Minimax Speech 2.6 Hd (`minimax-speech-2.6-hd`)
- Minimax Voice Clone (`minimax-voice-clone`)
- Suno Extend Music (`suno-extend-music`)
- Gemini 3 8 Flash Tts (`gemini-3-8-flash-tts`)
- Elevenlabs Tts Turbo 2 5 (`elevenlabs-tts-turbo-2-5`)
- Lyria 2 (`lyria-2`)
- Minimax Speech 2.6 Turbo (`minimax-speech-2.6-turbo`)
- Suno Remix Music (`suno-remix-music`)
- Gemini 2 5 Pro Tts (`gemini-2-5-pro-tts`)
- Elevenlabs V4 (`elevenlabs-v4`)
- Lyria 3 Pro (`lyria-3-pro`)
- Seed Audio 1.5 Text To Audio (`seed-audio-1.5-text-to-audio`)
- Mmaudio V2 Text To Audio (`mmaudio-v2-text-to-audio`)
- Suno Convert To Wav (`suno-convert-to-wav`)
- Gemini 3 1 Flash Tts (`gemini-3-1-flash-tts`)

### Avatars et Lipsync — 16 modèles (inventaire réel : 17)

- Ltx 2 19b Lipsync (`ltx-2-19b-lipsync`)
- Ltx 2.3 Lipsync (`ltx-2.3-lipsync`)
- Wan2.2 Speech To Video (`wan2.2-speech-to-video`)
- Kling V1 Avatar Standard (`kling-v1-avatar-standard`)
- Kling V2 Avatar Standard (`kling-v2-avatar-standard`)
- Kling V1 Avatar Pro (`kling-v1-avatar-pro`)
- Kling V2 Avatar Pro (`kling-v2-avatar-pro`)
- Heygen Avatar 6 Turbo (`heygen-avatar-6-turbo`)
- Infinitetalk Image To Video (`infinitetalk-image-to-video`)
- Heygen Avatar 6 (`heygen-avatar-6`)
- Omnihuman 1 5 (`omnihuman-1-5`)
- Creatify Lipsync (`creatify-lipsync`)
- Latent Sync (`latent-sync`)
- Omnihuman 2 0 (`omnihuman-2-0`)
- Sync Lipsync (`sync-lipsync`)
- Veed Lipsync (`veed-lipsync`)

### Image vers 3D — 7 modèles (inventaire réel : 7)

- Tripo3d H31 Multiview To 3d (`tripo3d-h31-multiview-to-3d`)
- Meshy 6 Image To 3d (`meshy-6-image-to-3d`)
- Meshy V7 Image To 3d (`meshy-v7-image-to-3d`)
- Tripo3d H31 Image To 3d (`tripo3d-h31-image-to-3d`)
- Meshy 6 Multi Image To 3d (`meshy-6-multi-image-to-3d`)
- Meshy V7 Multi Image To 3d (`meshy-v7-multi-image-to-3d`)
- Tripo3d P1 Image To 3d (`tripo3d-p1-image-to-3d`)

### Texte vers 3D — 3 modèles (inventaire réel : 3)

- Tripo3d H31 Text To 3d (`tripo3d-h31-text-to-3d`)
- Meshy 6 Text To 3d (`meshy-6-text-to-3d`)
- Tripo3d P1 Text To 3d (`tripo3d-p1-text-to-3d`)

### Entraînement LoRA — 11 modèles (inventaire réel : 13)

- Wan2.1 Lora I2v (`wan2.1-lora-i2v`)
- Wan2.1 Lora T2v (`wan2.1-lora-t2v`)
- Flux Dev Lora (`flux-dev-lora`)
- Qwen Image 2512 Lora Trainer (`qwen-image-2512-lora-trainer`)
- Flux 1 Dev Style Lora Trainer (`flux-1-dev-style-lora-trainer`)
- Qwen Image Lora Trainer (`qwen-image-lora-trainer`)
- Flux 2 Klein 9b Style Lora Trainer (`flux-2-klein-9b-style-lora-trainer`)
- Sdxl Lora (`sdxl-lora`)
- Z Image Base Lora Trainer (`z-image-base-lora-trainer`)
- Flux 2 Klein 4b Style Lora Trainer (`flux-2-klein-4b-style-lora-trainer`)
- Z Image Lora Trainer (`z-image-lora-trainer`)

### Génération de texte — 20 modèles (inventaire réel : 78)

- Molmo2 Video Captioner (`molmo2-video-captioner`)
- Neuraldaredevil 8b Abliterated (`neuraldaredevil-8b-abliterated`)
- Seo Google Serp (`seo-google-serp`)
- Ad Library Search (`ad-library-search`)
- Market Stock History (`market-stock-history`)
- Ecommerce Keyword Metrics (`ecommerce-keyword-metrics`)
- Seo Rank Track (`seo-rank-track`)
- Email Verify (`email-verify`)
- Market Stock Screener (`market-stock-screener`)
- Ecommerce Marketplace Search (`ecommerce-marketplace-search`)
- Seo Rank Track Batch (`seo-rank-track-batch`)
- Company Products (`company-products`)
- Company Public Financials (`company-public-financials`)
- Ecommerce Product Detail (`ecommerce-product-detail`)
- Seo Business Profile (`seo-business-profile`)
- Creators Search (`creators-search`)
- Crypto Market Data (`crypto-market-data`)
- Ecommerce Product Reviews (`ecommerce-product-reviews`)
- Seo Business Updates (`seo-business-updates`)
- News Search (`news-search`)

### LLM et Assistants IA — 20 modèles (inventaire réel : 98)

- Gemini 2 5 Flash (`gemini-2-5-flash`)
- Qwen 3 5 27b Blossom Derestricted (`qwen-3-5-27b-blossom-derestricted`)
- Qwen 3 8 27b Fable (`qwen-3-8-27b-fable`)
- Gemini Video Vision (`gemini-video-vision`)
- Deepseek R1 Qwen 32b Abliterated (`deepseek-r1-qwen-32b-abliterated`)
- Gemini Audio Vision (`gemini-audio-vision`)
- Gemini 3 5 Flash (`gemini-3-5-flash`)
- Qwen 3 5 27b Opus Distilled Derestricted (`qwen-3-5-27b-opus-distilled-derestricted`)
- Qwen 3 8 27b Queen (`qwen-3-8-27b-queen`)
- Gemini 3 5 Flash Openai (`gemini-3-5-flash-openai`)
- Qwen 3 5 27b Queen Derestricted (`qwen-3-5-27b-queen-derestricted`)
- Gemini 3 6 Flash (`gemini-3-6-flash`)
- Qwen 3 8 27b Abliterated (`qwen-3-8-27b-abliterated`)
- Abliterated Model (`abliterated-model`)
- Gemma 4 31b Gembrain Abliterated (`gemma-4-31b-gembrain-abliterated`)
- Glm 5 3 Flash Abliterated (`glm-5-3-flash-abliterated`)
- Kimi K3 1 Pro Abliterated (`kimi-k3-1-pro-abliterated`)
- Mimo V2 6 Flash Abliterated (`mimo-v2-6-flash-abliterated`)
- Aion Llama 3 1 8b (`aion-llama-3-1-8b`)
- Anubis 70b V1 1 (`anubis-70b-v1-1`)

### Styles et Visages LoRA — 15 modèles (inventaire réel : 17)

- Minimax H3 Reference To Video Lora (`minimax-h3-reference-to-video-lora`)
- Qwen Image Edit 2511 Lora (`qwen-image-edit-2511-lora`)
- Flux 2 Klein 4b Edit Lora (`flux-2-klein-4b-edit-lora`)
- Flux 1 Dev Style Lora Inference (`flux-1-dev-style-lora-inference`)
- Minimax H3 Text To Video Lora (`minimax-h3-text-to-video-lora`)
- Qwen Image Edit Lora (`qwen-image-edit-lora`)
- Flux 2 Klein 9b Edit Lora (`flux-2-klein-9b-edit-lora`)
- Krea V2 Turbo Lora (`krea-v2-turbo-lora`)
- Qwen Image Edit Plus Lora (`qwen-image-edit-plus-lora`)
- Flux 2 Klein 4b Text To Image Lora (`flux-2-klein-4b-text-to-image-lora`)
- Minimax H3 Image To Video Lora (`minimax-h3-image-to-video-lora`)
- Z Image Base Text To Image Lora (`z-image-base-text-to-image-lora`)
- Flux 2 Klein 9b Text To Image Lora (`flux-2-klein-9b-text-to-image-lora`)
- Z Image Turbo Image To Image Lora (`z-image-turbo-image-to-image-lora`)
- Z Image Turbo Text To Image Lora (`z-image-turbo-text-to-image-lora`)

### Autres outils IA — 1 modèle (inventaire réel : 17)

- Openai Whisper (`openai-whisper`)

## 5. Catégories insuffisamment fournies

- **Image vers 3D** : 7 modèles réels dans l’inventaire, 7 retenus (< 10). Aucun modèle fictif ajouté ; encart « Sélection en préparation » affiché.
- **Texte vers 3D** : 3 modèles réels dans l’inventaire, 3 retenus (< 10). Encart affiché.
- **Autres outils IA** : 17 modèles dans l’inventaire, 1 seul publiable et retenu (Openai Whisper) ; 16 bloqués. Encart affiché avec la mention de l’inventaire réel.

## 6. Modèles non vérifiés

- Les 209 modèles de la sélection sont au statut **En vérification**. Aucun n’est au statut **Disponible**.
- Aucun modèle ne possède de `verified_at` en base ; les modèles publiés portent les blockers `CONSTRAINT_REVIEW_REQUIRED` et `REAL_TEST_PENDING`.
- En mode réel, un modèle non opérationnel reste bloqué par le serveur (liste `listPublishedModels()` et devis) ; l’aperçu simule une génération uniquement pour examiner l’interface, avec bannière et résultat étiquetés comme exemple.

## 7. Modèles publiés écartés de la sélection

- **Montage vidéo et Extend** (7 écartés sur 25 publiés) : `flux-3-video-extend-draft` (brouillon), `happywan-extend`, `seedance-v1.5-pro-video-extend-fast`, `seedance-2.5-flash-intl-video-extend`, `seedance-2.5-intl-motion-control` (variantes redondantes), `seedance-2-vip-extend` et `seedance-2-extend` (workflow `request_id` non autonome).
- **Avatars et Lipsync** (1 écarté sur 17 publiés) : `ltx-2.5-fast-audio-to-video` (`audio_url` déclaré « Public URL » par le fournisseur, bloqué par la règle de protection du Studio).
- **Entraînement LoRA** (1 écarté sur 12 publiés) : `flux-lora-trainer` (archive ZIP publique requise, bloquée par la même règle).
- Aucun doublon de nom ou d’identifiant dans la sélection (contrôle automatisé).

## 8. Fichiers modifiés et tests

- `src/studio/catalogue/taxonomy.json` : 14 libellés français, descriptions, icônes.
- `src/studio/catalogue/types.ts` : `ModelStatus`, `SelectionFile`, champs d’audit.
- `src/studio/workspace/library.ts` : bibliothèque permanente des 14 catégories, sélection réelle, statuts, `promptCopy` par catégorie et prolongement.
- `src/studio/workspace/parts.tsx` : rail des 14 catégories (libellés complets, compteur, indicateur de préparation), badge de statut.
- `src/studio/workspace/preview.ts` : suppression des modèles d’exemple.
- `src/studio/MonteurCreation.tsx` : chargement du catalogue réel + sélection, fusion des compléments, encart de sélection insuffisante, badges de statut, aucune fiche fictive.
- `src/index.css` : styles des statuts et de l’encart de préparation.
- `public/catalogue/sorahnex-studio-selection.json` : sélection commerciale (209 modèles), audit par catégorie, compléments réels (catalogue statique inchangé).
- Tests adaptés/ajoutés : `tests/studio-workspace.test.ts`, `tests/studio-espace-travail.test.tsx`, `tests/studio-catalogue.test.ts`, `tests/studio-monteur-direct.test.ts` ; captures `preview-studio-v32/01…07`.
- Vérifications : `npx tsc -b` OK ; `npx vitest run tests/studio-*.test.ts tests/studio-*.test.tsx` : 66 fichiers, 659 tests OK ; `npm run build` OK ; aperçu `/apercu-studio` contrôlé au navigateur (desktop 1440 et mobile 390, 14 catégories, encarts, badges, aucune erreur console).
