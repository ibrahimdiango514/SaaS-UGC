# Registre durable des audits gratuits `estimate-cost` (30 déc. 2026)

Complète `RAPPORT-POURSUITE-AUDITS-2026-12-30.md` et son annexe écart 659/570.
Ce registre est la source durable de traçabilité : `net._http_response` ne
conserve qu'environ 808 réponses (~6 h de trafic de fond), donc les résultats
ci-dessous sont consignés au moment de chaque audit, avec les ids pg_net
d'origine. Aucun appel `start`, aucune génération : `audit_quotes`
(`matrix:true, variants:true`) uniquement.

## conventions

- **Clé unique** d'une entrée : `catégorie/provider_model_id/salve`.
- Une ligne par modèle × salve. `†` = modèle déjà compté dans les sondes
  initiales (10 premiers par catégorie en ordre commercial + pilotes) :
  ré-audit de confirmation gratuit, **compté une seule fois** dans la couverture.
- **Configurations vérifiées** : pour chaque modèle, toutes les lignes déclarées
  relues — matrice (durée × résolution) et variantes nommées (option/valeur) —
  avec `cout_min`/`cout_max` mesurés sur l'ensemble de ces lignes.
- **Correction** : plafond = `cout_max` mesuré, crédits statiques =
  `studio_credits_for_margin(cout_min)`, trace `estimate_cost_2026-12-30`,
  vérification en base (plafond/trace/crédits), contrôle de couverture au max
  (`crédits_débités_max × 100 ≥ 2 × cout_max × 620`, marge ≥ 50 % avant frais —
  le débit réel est dynamique, recalculé sur le coût estimé de la configuration
  demandée), puis ré-audit. Statuts `verified`/`operational` jamais modifiés.

## Échecs réels (aucun coût fictif, aucun statut forcé)

| Clé unique | Modèle | Salve / source | Motif précis | Statut |
|---|---|---|---|---|
| `video-editing/seed-audio-1.5-video-translation/VE4` | seed-audio-1.5-video-translation | VE4, pg_net 150162–150173, retry 150181 | `PROVIDER_HTTP_400` sur l'estimation de base, persistant après retry espacé ; aucun coût mesuré | ÉCHEC_RÉEL (non auditable en l'état) |
| `video-from-image/kling-o1-reference-to-video/VFI4` | kling-o1-reference-to-video | VFI4, pg_net 150784–150795, retry seul 150819 | `PROVIDER_HTTP_400` sur les 8 lignes de matrice, persistant après retry espacé ; aucun coût mesuré | ÉCHEC_RÉEL (non auditable en l'état) |
| `video-editing/add-video-watermark/init` | add-video-watermark | sondes initiales | Modèle gratuit : coût mesuré 0 USD, verdict effectif seulement au redéploiement groupé du handler corrigé (local) ; hors circuit commercial | ÉCHEC_RÉEL (gratuit) |
| `image-editing/add-image-watermark/init` | add-image-watermark | sondes initiales | Idem gratuit 0 USD | ÉCHEC_RÉEL (gratuit) |
| `video-from-image/gemini-omni-character/init` | gemini-omni-character | sondes initiales | Idem gratuit 0 USD | ÉCHEC_RÉEL (gratuit) |

Aucun échec temporaire `429` sur les salves récentes (salves espacées) ; les
`429` anciens (phase sondes) sont distingués dans les rapports de phase.

## Catégories complétées avant ce registre (ensembles fermés)

Pour ces catégories, l'ensemble audité est **exactement** l'ensemble des prêts
de la catégorie (couverture 100 % mesurée tant que pg_net était lisible) ; les
modèles directs OK sont le complément des corrigés ci-dessous et des échecs
ci-dessus. L'énumération nominale complète sera régénérée depuis la base dans
le rapport consolidé final.

| Catégorie | Prêts | Salves (pg_net) | Corrections (modèle : min→max USD) |
|---|---:|---|---|
| other | 72/72 | O1 147284–147295, O2 147331–147342, O3 147372–147383, O4 147411–147422, O5 147454–147465, O6 147508–147518 (+fix) | Détail par salve dans `RAPPORT-CONSOLIDE-2026-12-30.md` (47 plafonds ; max 52,90 USD) |
| audio | 28/28 | 147708–147719, 147724–147729, ré-audit 147732–147734 | suno-add-instrumental, suno-add-vocals, suno-generate-mashup : 0,09→0,18 (variante `max_mode`) |
| lipsync-avatar | 17/17 | 147685–147696 (partie) | aucune (directs) |
| lora | 15/15 | 147685–147696 (partie) | aucune (directs) |
| training | 12/12 | 147701–147702 (+ trainer corrigé en phase 1) | trainer : voir migration `20261229160000` |
| text-assistant | 64/64 | T1 147738–147749+147754, T2 147764–147775+147781–147784, T3 147787–147798+147804–147808+147811–147814, T4 147819–147830+147836–147841+147844–147848, T5 147851–147856+147862–147867 | 31 plafonds (migrations text1–text5) ; company-enrich 0,03→0,10 inclus |
| llm | 93/93 | L1 147875–147886, L2 147893–147904, L3 147909–147920, L4 147925–147936, L5 147942–147953, L6 147958–147969, L7 147975–147985 | aucune (83 directs OK) |
| image-generation | 86/86 | IG1 147990–148001+148006, IG2 148021–148032+148037–148044, IG3 148047–148058+148064–148069, IG4 148072–148083, IG5 148088–148099+148107, IG6 148108–148119+148126, IG7 148130–148133+148136 | 18 plafonds (migrations image1,2,3,5,6,7) |
| image-to-3d / text-to-3d | 7/7, 3/3 | sondes initiales | voir rapports de phase |

## video-editing — registre détaillé (102 prêts : 100 OK, 2 échecs réels)

Sondes initiales comptées dans la base de départ (11 OK + 1 gratuit) ; les
salves VE1–VE9 ci-dessous couvrent les 101 modèles non gratuits, disjoints
entre salves (vérifié par les listes), donc aucun doublon ni omission.

### VE1 — pg_net 148139–148150, ré-audit 148158–148164, migration `20261229218000` / DB `20261230071510`
- Directs OK (matrices/variantes relues, 0 KO) : ai-captions, ai-clipping, depth-anything,
  flux-3-video-extend-draft (16 durées), flux-3-video-upscaler.
- Corrigés (min→max USD) : ai-dance-effects 0,25→0,5 (480p/720p) ;
  ai-video-face-swap 0,47 ; ai-video-upscaler 0,05→0,2 (720p→4k) ;
  ai-video-upscaler-pro 0,1→0,25 ; autocrop 0,1 ;
  gemini-omni-flash-1-1-edit 0,24→2,4 (360p→4k) ; gemini-omni-flash-1-2-extend 0,15→0,5 (3–10 s).
  Ré-audits : 7/7 OK, 0 ligne KO.

### VE2 — pg_net 148167–148178, ré-audit 148185–148190, migration `20261229219000` / DB `20261230071942`
- Directs OK : gemini-omni-video-edit, happy-horse-1-video-edit-1080p,
  happy-horse-1-video-edit-720p, happy-horse-1.1-video-edit-1080p,
  happy-horse-1.1-video-edit-720p, happywan-prime-extend (176 lignes).
- Corrigés : gemini-omni-flash-1-2-video-edit 0,144→0,816 ; happy-horse-1-video-edit 1,05→2,1 ;
  happy-horse-1.1-video-edit 0,7→0,9 ; happywan-prime-spicy-extend 0,1725→28,4625 (176 lignes, 2–45 s) ;
  happywan-prime-spicy-video-edit 0,4312→3,1625 ; happywan-prime-video-edit 0,375→2,75.
  Ré-audits : 6/6 OK.

### VE3 — pg_net 150133–150144, ré-audit 150152–150157, migration `20261229220000` / DB `20261230214626`
- Directs OK : heygen-video-translate, kling-4.5-draft-to-video, kling-o1-standard-video-edit,
  kling-o1-video-edit, kling-o1-video-edit-fast, kling-v2.6-std-motion-control.
- Corrigés : happywan-spicy-extend 0,115→10,35 (132 lignes) ; happywan-spicy-video-edit 0,2875→1,15 ;
  happywan-video-edit 0,25→1 ; infinitetalk-video-to-video 0,2→0,4 ;
  kling-v2.6-pro-motion-control 0,725 ; kling-v3.0-pro-motion-control 1,09.
  Contrôle marge au max : 6/6 couverts, min 50,06 %. Ré-audits : 6/6 OK.
- `seed-audio-1.5-video-translation` : voir Échecs réels (salve VE4 en fait).

### VE4 — pg_net 150162–150173, ré-audit/retry 150181–150183, migration `20261229221000` / DB `20261230215138`
- Directs OK : ltx-2.3-video-extend, luma-flash-reframe, motion-graphics-edit, remix-video,
  runway-act-two-v2v, runway-aleph-v2v, seedance-2-spicy-motion-control, seedance-2-video-edit,
  seedance-2-video-watermark-remover-pro.
- Corrigés : kling-v3.0-std-motion-control 0,815 ; mmaudio-v2-video-to-video 0,001→0,03 (1–30 s).
  Contrôle marge au max : 2/2, min 54,06 %. Ré-audits : 2/2 OK.
- Échec réel : seed-audio-1.5-video-translation (`PROVIDER_HTTP_400`, retry idem).

### VE5 — pg_net 150210–150221, ré-audit 150229–150233, migration `20261229222000` / DB `20261230220633`
- Directs OK : seedance-2-watermark-remover, seedance-2.5-flash-intl-video-edit,
  seedance-2.5-flash-intl-video-extend (54 lignes), seedance-2.5-flash-spicy-video-edit,
  seedance-2.5-flash-video-edit, seedance-2.5-intl-motion-control, seedance-2.5-intl-video-extend (108 lignes).
- Corrigés : seedance-2.5-flash-spicy-video-extend 0,734→5,706 ; seedance-2.5-intl-video-edit 1,095→42,542 ;
  seedance-2.5-intl-video-edit-1080p 5,47→21,272 ; seedance-2.5-intl-video-edit-480p 1,095→4,255 ;
  seedance-2.5-intl-video-edit-4k 10,94→42,542. Contrôle marge au max : 5/5, min 50,04 %
  (42,542 USD → 528 crédits débités = 52 800 FCFA). Ré-audits : 5/5 OK.

### VE6 — pg_net 150238–150249, ré-audits 150257–150262 + 150267–150272, migration `20261229223000` / DB `20261230221136`
- Corrigés (12/12 au-dessus du plafond) : seedance-2.5-intl-video-extend-1080p 5,47→21,272 ;
  seedance-2.5-intl-video-extend-480p 1,095→4,255 ; seedance-2.5-intl-video-extend-4k 10,94→42,542 ;
  seedance-2.5-spicy-motion-control 2,544→8,865 ; seedance-2.5-spicy-video-edit 1,095→42,542 ;
  seedance-2.5-spicy-video-edit-1080p 5,47→21,272 ; seedance-2.5-spicy-video-edit-480p 1,095→4,255 ;
  seedance-2.5-spicy-video-edit-4k 10,94→42,542 ; seedance-2.5-spicy-video-extend 1,095→42,542 ;
  seedance-2.5-spicy-video-extend-1080p 5,47→21,272 ; seedance-2.5-spicy-video-extend-480p 1,095→4,255 ;
  seedance-2.5-spicy-video-extend-4k 10,94→42,542.
  Contrôle marge au max : 12/12, min 50,03 %. Ré-audits : 12/12 OK.

### VE7 — pg_net 150278–150289, ré-audit 150296–150303, migration `20261229224000` / DB `20261230221755`
- Directs OK : seedance-2.5-video-edit†, seedance-2.5-video-extend†,
  seedance-v1.5-pro-video-extend, seedance-v1.5-pro-video-extend-fast†.
- Corrigés : seedance-2.5-video-edit-1080p 4,973→19,338 ; seedance-2.5-video-edit-480p 0,995→3,868 ;
  seedance-2.5-video-edit-4k 9,945→38,675 ; seedance-2.5-video-extend-1080p 4,973→19,338 ;
  seedance-2.5-video-extend-480p 0,995→3,868 ; seedance-2.5-video-extend-4k 9,945→38,675 ;
  topaz-upscale-video-creative 3,5 ; topaz-upscale-video-generative 1,82.
  Contrôle marge au max : 8/8, min 50,04 %. Ré-audits : 8/8 OK.

### VE8 — pg_net 150309–150317, ré-audit 150322–150326, migration `20261229225000` / DB `20261230222227`
- Directs OK : video-combiner, video-watermark-remover, wan2.2-animate, wan2.2-spicy-video-extend†.
- Corrigés : topaz-upscale-video-precision 0,42 ; topaz-video-upscale 0,4 ;
  video-background-remover 0,05 ; volcengine-video-to-video-lip-sync 0,3 ; wan2.2-edit-video 0,3→0,6.
  Contrôle marge au max : 5/5, min 50,40 %. Ré-audits : 5/5 OK.

### VE9 — pg_net 150329–150336 (confirmation des sondes exclues, aucune correction)
- Directs OK : flux-3-video-extend†, happywan-extend†, pixverse-v6-extend†, seedance-2-extend†,
  seedance-2-motion-control†, seedance-2-vip-extend†, seedance-2.5-flash-video-extend†,
  seedance-2.5-motion-control† (matrices 12–132 lignes relues, 0 KO).
  Ces 8 modèles étaient déjà comptés dans les sondes initiales : aucune double
  comptabilisation — VE1–VE9 (101 modèles disjoints) + `add-video-watermark`
  couvrent les 102 prêts VE : **100 OK + 2 échecs réels**.

## video-generation — registre (complète : 126/126 OK)

### VG1 — pg_net 150346–150357, aucune correction
- Directs OK (matrices relues, 0 KO) : pixverse-v5.5-t2v (12 lignes), seedance-2-mini-omni-reference (24),
  pixverse-v4.5-t2v (8), pixverse-v5-t2v (8), vidu-q3-turbo-text-to-video (64),
  vidu-q3-pro-text-to-video (64), seedance-pro-t2v-fast (33), minimax-h3-max-turbo-text-to-video (33),
  seedance-v1.5-pro-t2v (27), wan3.0-text-to-video (87), wan3.0-spicy-text-to-video (87),
  minimax-h3-text-to-video-spicy (33). Ré-audit non requis (aucun dépassement).

### VG2 — pg_net 150365–150376, ré-audit 150382–150391, migration `20261229226000` / DB (version à relire)
- Directs OK : seedance-2-vip-text-to-video-fast (36 lignes), minimax-h3-open-text-to-video (22).
- Corrigés : flux-3-text-to-video 1,25→8,4 (5–20 s, 720p/1080p) ; flux-3-text-to-video-draft 0,45→1,8 (5–20 s) ;
  gemini-omni-flash-1-1-text-to-video 0,4→3 ; gemini-omni-flash-1-2-text-to-video 0,069→3,15 ;
  gemini-omni-text-to-video 0,16→3,9 ; grok-imagine-extend 0,15→0,3 ; grok-imagine-text-to-video 0,15→1,5 (6–30 s) ;
  grok-imagine-video-1-5-lite-text-to-video 0,02→0,938 ; grok-imagine-video-1-5-text-to-video 0,08→3,75 ;
  happy-horse-1-text-to-video 0,54→5,4. Contrôle marge au max : 10/10, min 50,03 %. Ré-audits : 10/10 OK.

### VG3 — pg_net 150400–150411 (+ retry espacé 150416), ré-audit 150421–150430, migration `20261229227000` / DB `20261230223940`
- Incident temporaire distinct : `kling-v2.6-pro-t2v` a d’abord reçu un HTTP 520 Cloudflare
  (id 150409) ; le retry unique espacé (id 150416) a produit une matrice valide. Aucun
  coût fictif n’a été posé avant ce résultat mesuré.
- Directs OK : hunyuan-fast-text-to-video, hunyuan-text-to-video.
- Corrigés : happywan-text-to-video 0,1→9 (2–45 s, 480p–1080p, 132 lignes) ;
  kling-4.0-flash-text-to-video 0,282→1,88 ; kling-4.0-text-to-video 0,471→16,47 ;
  kling-4.5-text-to-video 0,198→11,07 ; kling-o1-text-to-video 0,72→1,44 ;
  kling-v2.1-master-t2v 1,2→2,4 ; kling-v2.5-turbo-pro-t2v 0,45→0,9 ;
  kling-v2.6-pro-t2v 0,9→1,8 ; kling-v3-turbo-pro-text-to-video 0,42→2,1 ;
  kling-v3-turbo-standard-text-to-video 0,336→1,68.
  Contrôle marge au max : 10/10, min 50,18 % (16,47 USD → 205 crédits débités au max =
  20 500 FCFA). Ré-audits : 10/10 OK, 0 ligne KO.

### VG4 — pg_net 150438–150449, ré-audit 150457–150467, migration `20261229228000` / DB `20261230224513`
- Direct OK : ltx-2.5-pro-text-to-video (6 lignes).
- Corrigés : kling-v3.0-4k-text-to-video 1,2→6 ; kling-v3.0-omni-4k-text-to-video 1,607→8,035 ;
  kling-v3.0-omni-pro-text-to-video 0,336→1,68 ; kling-v3.0-omni-standard-text-to-video 0,252→1,26 ;
  kling-v3.0-pro-text-to-video 0,48→2,4 ; kling-v3.0-standard-text-to-video 0,36→1,8 (tous 3–15 s) ;
  ltx-2-19b-text-to-video 0,078→0,624 (5–20 s, 480p–1080p) ; ltx-2-fast-text-to-video 0,31→1 ;
  ltx-2-pro-text-to-video 0,46→0,78 ; ltx-2.3-text-to-video 0,65→5,2 ; ltx-2.5-fast-text-to-video 0,54→3,8.
  Contrôle marge au max : 11/11, min 50,18 % (8,035 USD → 100 crédits débités au max =
  10 000 FCFA). Ré-audits : 11/11 OK, 0 ligne KO.

### VG5 — pg_net 150474–150485, ré-audit 150491–150499, migration `20261229229000` / DB `20261230225051`
- Directs OK : minimax-hailuo-02-pro-t2v, minimax-hailuo-2.3-pro-t2v, motion-graphics.
- Corrigés : ltx-2.5-text-to-video 0,65→8,58 (5–20 s, 720p–4k) ; magi-2-text-to-video 0,12→2,4 (4–30 s) ;
  minimax-h3-max-spicy-text-to-video 0,287→1,38 ; minimax-h3-max-text-to-video 0,25→3,12 ;
  minimax-h3-max-turbo-spicy-text-to-video 0,144→0,69 ; minimax-h3-text-to-video 0,5→2,1 ;
  minimax-hailuo-02-standard-t2v 0,3→0,5 ; minimax-hailuo-2.3-standard-t2v 0,84→1,4 ;
  openai-sora 0,3→1,8 (480p/720p/1080p).
  Contrôle marge au max : 9/9, min 50,28 % (8,58 USD → 107 crédits débités au max =
  10 700 FCFA). Ré-audits : 9/9 OK, 0 ligne KO.

### VG6 — pg_net 150506–150517, ré-audit 150525–150535, migration `20261229230000` / DB `20261230225554`
- Direct OK : ovi-text-to-video.
- Corrigés : openai-sora-2-pro-storyboard 1,5→4 (10/15/25 s) ; openai-sora-2-pro-text-to-video 1,2→10 ;
  openai-sora-2-text-to-video 0,4→2 ; pixverse-v7-text-to-video 0,12→18 (3–60 s, 232 lignes) ;
  runway-text-to-video 0,15→0,25 ; seedance-2-mini-spicy-omni-reference 0,32→2,25 ;
  seedance-2-mini-spicy-text-to-video 0,32→2,25 ; seedance-2-mini-text-to-video 0,32→2,25 ;
  seedance-2-spicy-text-to-video 1,2→20,25 ; seedance-2-spicy-text-to-video-fast 0,84→14,175 ;
  seedance-2-t2v 0,6→2,25.
  Contrôle marge au max : 11/11, min théorique 50,00 % avant frais (20,25 USD → 252 crédits
  débités au max = 25 200 FCFA). Ré-audits : 11/11 OK, 0 ligne KO.

### VG7 — pg_net 150552–150563, ré-audit 150571–150582, migration `20261229231000` / DB `20261230230139`
- Envoi initial invalide distinct : ids 150540–150551 en `Couldn't resolve host name`
  (hôte mal orthographié) ; aucun appel fournisseur. La salve valide ci-dessus est la seule
  source de mesure.
- Corrigés (12/12 au-dessus du plafond) : seedance-2-t2v-480p 0,48→1,8 ;
  seedance-2-text-to-video 1→3,75 ; seedance-2-text-to-video-fast 0,6→2,25 ;
  seedance-2-vip-extend-1080p 2,7→10,125 ; seedance-2-vip-text-to-video 1,2→20,25 ;
  seedance-2-vip-text-to-video-1080p 2,7→10,125 ; seedance-2-vip-text-to-video-4k 5,4→20,25 ;
  seedance-2-vip-text-to-video-fast-1080p 1,89→7,087 ;
  seedance-2.5-flash-intl-text-to-video 0,502→7,524 ; seedance-2.5-flash-spicy-text-to-video 0,502→7,524 ;
  seedance-2.5-flash-text-to-video 0,456→6,84 ; seedance-2.5-intl-text-to-video 0,748→56,1.
  Contrôle marge au max : 12/12, min 50,03 % avant frais (56,1 USD → 696 crédits débités au
  max = 69 600 FCFA). Ré-audits : 12/12 OK, 0 ligne KO.

### VG8 — pg_net 150589–150600, ré-audit 150608–150619, migration `20261229232000` / DB `20261230230719`
- Corrigés (12/12 au-dessus du plafond) : seedance-2.5-intl-text-to-video-1080p 3,74→28,05 ;
  seedance-2.5-intl-text-to-video-480p 0,748→5,61 ; seedance-2.5-intl-text-to-video-4k 7,48→56,1 ;
  seedance-2.5-spicy-text-to-video 0,748→29,92 (4–16 s, 480p–4k) ;
  seedance-2.5-spicy-text-to-video-1080p 3,74→28,05 ; seedance-2.5-spicy-text-to-video-480p 0,748→5,61 ;
  seedance-2.5-spicy-text-to-video-4k 7,48→56,1 ; seedance-2.5-text-to-video-1080p 3,4→25,5 ;
  seedance-2.5-text-to-video-480p 0,68→5,1 ; seedance-2.5-text-to-video-4k 6,8→51 ;
  seedance-lite-t2v 0,1→1 ; seedance-pro-t2v 0,18→1,24.
  Contrôle marge au max : 12/12, min 50,03 % avant frais (56,1 USD → 696 crédits débités au
  max = 69 600 FCFA). Ré-audits : 12/12 OK, 0 ligne KO.

### VG9 — pg_net 150627–150638, ré-audit 150645–150653, migration `20261229233000` / DB `20261230231258`
- Directs OK : veo3-fast-text-to-video, veo3-text-to-video, veo3.1-extend-video.
- Corrigés : seedance-v1.5-pro-t2v-fast 0,208→0,936 ; veo3.1-4k-video 0,78 ;
  veo3.1-fast-text-to-video 0,6→1,8 ; veo3.1-lite-text-to-video 0,3→1,5 ;
  veo3.1-text-to-video 2,5→3,7 ; vidu-q2-pro-text-to-video 0,125→0,8 ;
  vidu-q2-turbo-text-to-video 0,06→0,4 ; vidu-v2.0-t2v 0,6 ; wan2.1-text-to-video 0,3→0,9.
  Contrôle marge au max : 9/9, min 50,13 % avant frais (3,7 USD → 46 crédits débités au max =
  4 600 FCFA). Ré-audits : 9/9 OK, 0 ligne KO.

### VG10 — pg_net 150659–150665, ré-audit 150670–150676, migration `20261229234000` / DB `20261230231741`
- Corrigés (7/7 au-dessus du plafond) : wan2.2-5b-fast-t2v 0,02→0,04 ; wan2.2-text-to-video 0,3→0,9 ;
  wan2.5-text-to-video 0,35→1,9 ; wan2.5-text-to-video-fast 0,44→1,32 ; wan2.6-text-to-video 0,65→2,91 ;
  wan2.7-text-to-video 0,26→3 (2–15 s) ; wan3.0-prime-text-to-video 0,136→8,4 (2–30 s).
  Contrôle marge au max : 7/7, min 50,40 % avant frais (8,4 USD → 105 crédits débités au max =
  10 500 FCFA). Ré-audits : 7/7 OK, 0 ligne KO.
- **Catégorie close : 126/126 OK** (11 sondes initiales † + 115 modèles VG1–VG10, salves
  disjointes). Traces globales après VG10 : **253/253 conformes et couvertes au max**.

## video-from-image — registre (en cours : 106/217 OK + 1 échec réel)

### VFI1 — pg_net 150684–150695, ré-audit 150702–150704, migration `20261229235000` / DB `20261230232339`
- Directs OK (9) : pixverse-v5.5-i2v, pixverse-v4.5-i2v, pixverse-v5-i2v,
  vidu-q3-turbo-first-last-frames, minimax-h3-open-reference-to-video,
  vidu-q3-pro-first-last-frames, seedance-v1.5-pro-i2v, kling-4.0-reference-to-video,
  seedance-2.5-flash-reference-to-video.
- Corrigés : ai-video-effects 0,3→0,9 ; flux-3-image-to-video 1,25→8,4 ;
  flux-3-start-end-to-video 1,25→8,4. Contrôle marge au max : 3/3, min 50,40 %.
  Ré-audits : 3/3 OK.

### VFI2 — pg_net 150710–150721, ré-audit 150728–150739, migration `20261229236000` / DB `20261230232819`
- Corrigés (12/12 au-dessus du plafond) : gemini-omni-flash-1-1-image-to-video 0,4→3 ;
  gemini-omni-flash-1-1-reference-to-video 0,14→4,8 ; gemini-omni-flash-1-2-image-to-video 0,069→3,15 ;
  gemini-omni-flash-1-2-reference-to-video 0,069→3,15 ; gemini-omni-image-to-video 0,16→3,9 ;
  grok-imagine-image-to-video 0,15→1,5 ; grok-imagine-video-1-5-image-to-video 0,08→3,75 ;
  grok-imagine-video-1-5-lite-image-to-video 0,02→0,938 ; grok-imagine-video-1-5-preview 0,08→2,1 ;
  grok-imagine-video-1-5-reference-to-video 0,08→2,1 ; happy-horse-1-image-to-video 0,54→5,4 ;
  happy-horse-1-image-to-video-1080p 1,08→5,4. Contrôle marge au max : 12/12, min 50,03 %.
  Ré-audits : 12/12 OK.

### VFI3 — pg_net 150748–150759, ré-audit 150766–150777, migration `20261229237000` / DB `20261230233400`
- Corrigés (12/12 au-dessus du plafond) : happy-horse-1-image-to-video-720p 0,54→2,7 ;
  happy-horse-1-reference-to-video 0,63→6,3 ; happy-horse-1-reference-to-video-1080p 1,26→6,3 ;
  happy-horse-1-reference-to-video-720p 0,63→3,15 ; happy-horse-1.1-image-to-video 0,42→2,7 ;
  happy-horse-1.1-image-to-video-1080p 0,54→2,7 ; happy-horse-1.1-image-to-video-720p 0,42→2,1 ;
  happy-horse-1.1-reference-to-video 0,42→2,7 ; happy-horse-1.1-reference-to-video-1080p 0,54→2,7 ;
  happy-horse-1.1-reference-to-video-720p 0,42→2,1 ; happywan-image-to-video 0,1→9 ;
  happywan-prime-image-to-video 0,15→24,75. Contrôle marge au max : 12/12, min 50,02 %.
  Ré-audits : 12/12 OK.

### VFI4 — pg_net 150784–150795, ré-audit corrigés 150802–150811, migration `20261229238000` / DB `20261230233929`
- Direct OK : hunyuan-image-to-video.
- Corrigés : happywan-prime-spicy-image-to-video 0,1725→28,4625 ;
  happywan-prime-spicy-reference-to-video 0,1725→28,4625 ; happywan-reference-to-video 0,1→9 ;
  happywan-spicy-image-to-video 0,115→10,35 ; happywan-spicy-reference-to-video 0,115→10,35 ;
  kling-4.0-flash-keyframe-to-video 0,282→1,88 ; kling-4.0-flash-reference-to-video 0,282→1,88 ;
  kling-4.0-keyframe-to-video 0,471→16,47 ; kling-4.5-image-to-video 0,198→11,07 ;
  kling-o1-image-to-video 0,72→1,44. Contrôle marge au max : 10/10, min 50,01 %.
  Ré-audits : 10/10 OK.
- Échec réel : kling-o1-reference-to-video (`PROVIDER_HTTP_400` 8/8, retry seul idem ;
  aucun coût mesuré — voir Échecs réels).

### VFI5 — pg_net 150827–150838, ré-audit 150845–150856, migration `20261229239000` / DB `20261230234841`
- Corrigés (12/12 au-dessus du plafond) : kling-o1-standard-image-to-video 0,5→1 ;
  kling-o1-standard-reference-to-video 0,5→1 ; kling-v2.1-master-i2v 1,2→2,4 ;
  kling-v2.1-pro-i2v 0,4→0,8 ; kling-v2.1-standard-i2v 0,225→0,45 ; kling-v2.5-turbo-pro-i2v 0,45→0,9 ;
  kling-v2.5-turbo-std-i2v 0,28→0,56 ; kling-v2.6-pro-i2v 0,9→1,8 ;
  kling-v3-turbo-pro-image-to-video 0,42→2,1 ; kling-v3-turbo-standard-image-to-video 0,336→1,68 ;
  kling-v3.0-4k-image-to-video 1,2→6 ; kling-v3.0-omni-4k-image-to-video 1,607→8,035.
  Contrôle marge au max : 12/12, min 50,18 %. Ré-audits : 12/12 OK.

### VFI6 — pg_net 150864–150875, ré-audit 150882–150891, migration `20261229240000` / DB `20261230235409`
- Directs OK : leonardoai-motion-2.0, ltx-2.5-pro-image-to-video.
- Corrigés : kling-v3.0-omni-pro-image-to-video 0,336→1,68 ;
  kling-v3.0-omni-standard-image-to-video 0,252→1,26 ; kling-v3.0-pro-image-to-video 0,48→2,4 ;
  kling-v3.0-standard-image-to-video 0,36→1,8 ; ltx-2-19b-image-to-video 0,078→0,624 ;
  ltx-2-fast-image-to-video 0,31→1 ; ltx-2-pro-image-to-video 0,46→0,78 ;
  ltx-2.3-image-to-video 0,65→5,2 ; ltx-2.5-fast-image-to-video 0,54→3,8 ;
  ltx-2.5-image-to-video 0,65→8,58. Contrôle marge au max : 10/10, min 50,28 %.
  Ré-audits : 10/10 OK.

### VFI7 — pg_net 150899–150910, ré-audit 150915–150926 (+ retry 429 seul 150934), migration `20261229241000` / DB `20261230235947`
- Corrigés (12/12 au-dessus du plafond) : magi-2-image-to-video 0,12→2,4 ;
  magi-2-reference-to-video 0,12→2,4 ; midjourney-video 0,36→0,73 ;
  minimax-h3-image-to-video 0,5→2,1 ; minimax-h3-image-to-video-spicy 0,174→2,415 ;
  minimax-h3-max-image-to-video 0,25→3,12 ; minimax-h3-max-spicy-image-to-video 0,287→1,38 ;
  minimax-h3-max-spicy-reference-to-video 0,287→1,38 ; minimax-h3-max-turbo-image-to-video 0,125→1,56 ;
  minimax-h3-max-turbo-spicy-image-to-video 0,144→0,69 ; minimax-h3-open-image-to-video 0,26→1,56 ;
  minimax-h3-reference-to-video 0,5→2,1. Contrôle marge au max : 12/12, min 50,09 %.
  Ré-audits : 11/12 verts ; `minimax-h3-open-image-to-video` en `PROVIDER_HTTP_429` temporaire
  sur 1 ligne (13 s/768p), retry seul vert. Aucun échec réel sur cette salve.

### VFI8 — pg_net 150939–150950, ré-audit 150958–150966, migration `20261229242000` / DB `20261231000656`
- Directs OK : minimax-hailuo-02-pro-i2v, minimax-hailuo-2.3-pro-i2v, ovi-image-to-video.
- Corrigés : minimax-hailuo-02-standard-i2v 0,15→0,5 ; minimax-hailuo-2.3-fast 0,24→0,48 ;
  minimax-hailuo-2.3-standard-i2v 0,84→1,4 ; motion-controls 0,3→0,9 ;
  openai-sora-2-image-to-video 0,4→2 ; openai-sora-2-pro-image-to-video 1,2→10 ;
  pixverse-v6-i2v 0,033→1,755 ; pixverse-v6-max-image-to-video 0,027→1,47 ;
  pixverse-v7-image-to-video 0,12→18. Contrôle marge au max : 9/9, min théorique 50,00 %.
  Ré-audits : 9/9 OK.

### VFI9 — pg_net 150971–150982, ré-audit 150990–151001, migration `20261229243000` / DB `20261231001231`
- Corrigés (12/12 au-dessus du plafond) : pixverse-v7-reference-to-video 0,12→18 ;
  runway-act-two-i2v 0,3→0,3 ; runway-image-to-video 0,15→0,25 ;
  seedance-2-first-last-frame 1→3,75 ; seedance-2-first-last-frame-fast 0,6→2,25 ;
  seedance-2-i2v 0,6→2,25 ; seedance-2-i2v-480p 0,48→1,8 ; seedance-2-image-to-video 1→3,75 ;
  seedance-2-image-to-video-fast 0,6→2,25 ; seedance-2-mini-image-to-video 0,32→2,25 ;
  seedance-2-mini-spicy-image-to-video 0,32→2,25 ; seedance-2-omni-reference-480p 1,44→2,7.
  Contrôle marge au max : 12/12, min 50,18 % (avant frais ; max 18 USD → 224 crédits).
  Ré-audits : 12/12 OK.

### VFI10 — pg_net 151009–151020, ré-audit 151028–151039, migration `20261229244000` / DB `20261231001759`
- Corrigés (12/12 au-dessus du plafond) : seedance-2-omni-reference-no-video 1→3,75 ;
  seedance-2-omni-reference-no-video-fast 0,6→2,25 ; seedance-2-spicy-image-to-video 1,2→20,25 ;
  seedance-2-spicy-image-to-video-fast 0,84→14,175 ; seedance-2-spicy-omni-reference 1,2→20,25 ;
  seedance-2-vip-first-last-frame 1,2→20,25 ; seedance-2-vip-first-last-frame-1080p 2,7→10,125 ;
  seedance-2-vip-first-last-frame-4k 5,4→20,25 ; seedance-2-vip-first-last-frame-fast 0,84→3,15 ;
  seedance-2-vip-image-to-video 1,2→20,25 ; seedance-2-vip-image-to-video-1080p 2,7→10,125 ;
  seedance-2-vip-image-to-video-4k 5,4→20,25.
  Contrôle marge au max : 12/12, min 50,07 % (avant frais ; max 20,25 USD → 252 crédits).
  Ré-audits : 12/12 OK.

### VFI11 — pg_net 151048–151059, ré-audit 151070–151080, migration `20261229245000` / DB `20261231002542`
- Corrigés (11/12 au-dessus du plafond) : seedance-2-vip-image-to-video-fast 0,84→14,175 ;
  seedance-2-vip-image-to-video-fast-1080p 1,89→7,087 ; seedance-2-vip-omni-reference 1,2→20,25 ;
  seedance-2-vip-omni-reference-1080p 2,7→10,125 ; seedance-2-vip-omni-reference-4k 5,4→20,25 ;
  seedance-2-vip-omni-reference-fast 0,84→14,175 ; seedance-2-vip-omni-reference-fast-1080p 1,89→7,087 ;
  seedance-2.5-first-last-frame 0,68→51 ; seedance-2.5-first-last-frame-1080p 3,4→25,5 ;
  seedance-2.5-first-last-frame-480p 0,68→5,1 ; seedance-2.5-first-last-frame-4k 6,8→51.
  Contrôle marge au max : 11/11, min 50,05 % (avant frais ; max 51 USD → 633 crédits).
  Ré-audits : 11/11 verts.
- Échec réel : seedance-2.1-image-to-video (`PROVIDER_REQUEST_FAILED` 27/27, retry espacé
  id 151064 idem ; aucun coût mesuré — voir Échecs réels).

### VFI12 — pg_net 151087–151098, ré-audit 151107–151118 (+ retry 429 espacé 151129–151133), migration `20261229246000` / DB `20261231003151`
- Corrigés (12/12 au-dessus du plafond) : seedance-2.5-flash-first-last-frame 0,456→6,84 ;
  seedance-2.5-flash-image-to-video 0,456→6,84 ; seedance-2.5-flash-intl-first-last-frame 0,502→7,524 ;
  seedance-2.5-flash-intl-image-to-video 0,502→7,524 ; seedance-2.5-flash-intl-reference-to-video 0,502→7,524 ;
  seedance-2.5-flash-spicy-first-last-frame 0,502→7,524 ; seedance-2.5-flash-spicy-image-to-video 0,502→7,524 ;
  seedance-2.5-flash-spicy-reference-to-video 0,502→7,524 ; seedance-2.5-image-to-video 0,68→51 ;
  seedance-2.5-image-to-video-1080p 3,4→25,5 ; seedance-2.5-image-to-video-480p 0,68→5,1 ;
  seedance-2.5-image-to-video-4k 6,8→51.
  Contrôle marge au max : 12/12, min 50,05 % (avant frais ; max 51 USD → 633 crédits).
  Ré-audits : 7/12 verts complets ; 5 modèles en `PROVIDER_HTTP_429` temporaire sur quelques
  lignes (aucun `COST_ABOVE_CAP` au ré-audit), retry espacé seul 5/5 verts, coûts max inchangés.
  Aucun échec réel sur cette salve.

### VFI13 — pg_net 151138–151149, ré-audit 151159–151170 (+ retry 429 seul 151177), migration `20261229247000` / DB `20261231004109`
- Corrigés (12/12 au-dessus du plafond) : seedance-2.5-intl-first-last-frame 0,748→56,1 ;
  seedance-2.5-intl-first-last-frame-1080p 3,74→28,05 ; seedance-2.5-intl-first-last-frame-480p 0,748→5,61 ;
  seedance-2.5-intl-first-last-frame-4k 7,48→56,1 ; seedance-2.5-intl-image-to-video 0,748→56,1 ;
  seedance-2.5-intl-image-to-video-1080p 3,74→28,05 ; seedance-2.5-intl-image-to-video-480p 0,748→5,61 ;
  seedance-2.5-intl-image-to-video-4k 7,48→56,1 ; seedance-2.5-intl-omni-reference 0,748→56,1 ;
  seedance-2.5-intl-omni-reference-1080p 3,74→28,05 ; seedance-2.5-intl-omni-reference-480p 0,748→5,61 ;
  seedance-2.5-intl-omni-reference-4k 7,48→56,1.
  Contrôle marge au max : 12/12, min 50,03 % (avant frais ; max 56,1 USD → 696 crédits).
  Ré-audits : 11/12 verts complets ; `seedance-2.5-intl-image-to-video-4k` en `PROVIDER_HTTP_429`
  temporaire sur 1 ligne, retry seul vert (max 56,1 inchangé). Aucun échec réel.

### VFI14 — pg_net 151183–151194, ré-audit 151201–151212 (+ retry 429 espacé 151222–151223), migration `20261229248000` / DB `20261231004949`
- Corrigés (12/12 au-dessus du plafond) : seedance-2.5-omni-reference-1080p 3,4→25,5 ;
  seedance-2.5-omni-reference-480p 0,68→5,1 ; seedance-2.5-omni-reference-4k 6,8→51 ;
  seedance-2.5-spicy-first-last-frame 0,748→56,1 ; seedance-2.5-spicy-first-last-frame-1080p 3,74→28,05 ;
  seedance-2.5-spicy-first-last-frame-480p 0,748→5,61 ; seedance-2.5-spicy-first-last-frame-4k 7,48→56,1 ;
  seedance-2.5-spicy-image-to-video 0,748→29,92 (matrice déclarée 4–16 s, 52 configurations) ;
  seedance-2.5-spicy-image-to-video-1080p 3,74→28,05 ; seedance-2.5-spicy-image-to-video-480p 0,748→5,61 ;
  seedance-2.5-spicy-image-to-video-4k 7,48→56,1 ; seedance-2.5-spicy-omni-reference 0,748→56,1.
  Contrôle marge au max : 12/12, min 50,03 % (avant frais ; max 56,1 USD → 696 crédits).
  Ré-audits : 10/12 verts complets ; 2 modèles en `PROVIDER_HTTP_429` temporaire sur 2 lignes
  chacun (aucun `COST_ABOVE_CAP`), retry espacé seul 2/2 verts, coûts max inchangés.
  Aucun échec réel sur cette salve.

### VFI15 — pg_net 151229–151240, ré-audit 151253–151261, migration `20261229249000` / DB `20261231010016`
- Directs OK : veo3-fast-image-to-video (0,6 = plafond), veo3-image-to-video (2,5 = plafond).
- Corrigés : seedance-2.5-spicy-omni-reference-1080p 3,74→28,05 ;
  seedance-2.5-spicy-omni-reference-480p 0,748→5,61 ; seedance-2.5-spicy-omni-reference-4k 7,48→56,1 ;
  seedance-lite-i2v 0,1→1 ; seedance-lite-reference-video 0,06→0,48 ; seedance-pro-i2v 0,18→1,24 ;
  seedance-pro-i2v-fast 0,04→0,72 ; seedance-v1.5-pro-i2v-fast 0,208→0,936 ;
  veo3.1-fast-image-to-video 0,6→1,8.
  Contrôle marge au max : 9/9, min 50,03 % (avant frais ; max 56,1 USD → 696 crédits).
  Ré-audits : 9/9 OK.
- Échec réel : veo-4-image-to-video (`PROVIDER_REQUEST_FAILED` 26/26, retry espacé
  id 151247 idem ; aucun coût mesuré — voir Échecs réels).

### VFI16 — pg_net 151268–151279, ré-audit 151287–151296, migration `20261229250000` / DB `20261231010624`
- Directs OK : video-effects (0,3), vidu-q1-reference (0,4).
- Corrigés : veo3.1-image-to-video 2,5→3,7 ; veo3.1-lite-image-to-video 0,3→1,5 ;
  veo3.1-reference-to-video 0,6→1,8 ; vfx 0,3→0,9 ; vidu-q2-pro-image-to-video 0,125→0,8 ;
  vidu-q2-pro-start-end-video 0,04→0,8 ; vidu-q2-turbo-image-to-video 0,06→0,4 ;
  vidu-q2-turbo-start-end-video 0,06→0,4 ; vidu-q3-pro-image-to-video 0,05→2,56 ;
  vidu-q3-turbo-image-to-video 0,035→1,28.
  Contrôle marge au max : 10/10, min 50,13 % (avant frais ; max 3,7 USD → 46 crédits).
  Ré-audits : 10/10 OK. Aucun échec réel sur cette salve.

### VFI17 — pg_net 151303–151315, ré-audit 151328–151339, migration `20261229251000` / DB `20261231011408`
- Corrigés (12/13 au-dessus du plafond) : vidu-q4-image-to-video 0,135→6,24 ;
  vidu-v2.0-i2v 0,3→0,6 ; wan2.1-image-to-video 0,3→0,9 ; wan2.1-reference-video 0,4→1 ;
  wan2.2-image-to-video 0,3→0,9 ; wan2.2-spicy-image-to-video 0,2→0,63 ; wan2.5-image-to-video 0,35→1,9 ;
  wan2.5-image-to-video-fast 0,44→1,32 ; wan2.6-image-to-video 0,65→2,91 ;
  wan2.6-image-to-video-spicy 1→4,5 ; wan2.7-image-to-video 0,26→3 ; wan2.7-image-to-video-spicy 1→4,5.
  Contrôle marge au max : 12/12, min 50,18 % (avant frais ; max 6,24 USD → 78 crédits).
  Ré-audits : 12/12 OK.
- Échec réel : wan2.7-reference-to-video (`PROVIDER_REQUEST_FAILED` 18/18, retry espacé
  id 151323 idem ; aucun coût mesuré — voir Échecs réels).

### VFI18 — pg_net 151347–151358, retry 429 espacé 151368–151371, ré-audit corrigé 151376, migration `20261229252000` / DB `20261231012347`
- Salve de rattrapage : le contrôle exhaustif catalogue vs registre a révélé 15 modèles
  jamais audités, sautés par la dérive cumulative des curseurs d'offset des salves
  VFI11–VFI17 (les offsets SQL sur `(sort_order, provider_model_id)` ne sont pas stables
  entre lectures). VFI18+VFI19 les couvrent par noms explicites ; contrôle final ci-dessous.
- Directs OK : seedance-2-omni-reference, pixverse-v6-transition,
  happywan-prime-reference-to-video, minimax-h3-reference-to-video-spicy,
  wan3.0-spicy-reference-to-video, seedance-2-spicy-omni-reference-fast, vidu-q2-reference ;
  après retry espacé 429 vert (aucun `COST_ABOVE_CAP`, coûts max déjà égaux au plafond) :
  seedance-2.5-omni-reference (51), minimax-h3-max-reference-to-video (3,12),
  vidu-q4-reference-to-video (6,24), wan3.0-reference-to-video (6).
- Corrigé : wan3.0-image-to-video 0,1→6. Contrôle marge au max : 1/1, 50,40 % (avant frais ;
  6 USD → 75 crédits). Ré-audit : vert.

### VFI19 — pg_net 151384–151386, ré-audit 151391–151393, migration `20261229253000` / DB `20261231012815`
- Corrigés (3/3 au-dessus du plafond) : wan3.0-prime-image-to-video 0,136→8,4 ;
  wan3.0-prime-reference-to-video 0,136→8,4 ; wan3.0-spicy-image-to-video 0,11→6,6.
  Contrôle marge au max : 3/3, min 50,10 % (avant frais ; max 8,4 USD → 105 crédits).
  Ré-audits : 3/3 OK.

### Contrôle final `video-from-image` (par noms, exhaustif)
- 33 modèles sans trace `estimate_cost_2026-12-30` = 30 directs OK (9 VFI1 + hunyuan VFI4 +
  2 VFI6 + 3 VFI8 + 2 VFI15 + 2 VFI16 + 11 VFI18) + 3 échecs réels sans trace
  (`kling-o1-reference-to-video`, `veo-4-image-to-video`, `wan2.7-reference-to-video`).
- 184 modèles avec trace (183 corrigés verts + `seedance-2.1-image-to-video`, échec réel
  portant une trace antérieure de préparation, aucun coût inventé).
- **Total catégorie : 213 verts effectifs + 4 échecs réels = 217/217 noms couverts,
  aucune omission ni doublon.**

## image-editing — registre détaillé (salves IE, noms explicites)

Ensemble de départ : liste nominale des 89 non audités de l'annexe écart
(`docs/ANNEXE-ECART-659-570-2026-12-30.md`, ordre alphabétique), salves de 12 par
noms explicites ; les 10 sondes initiales † ne sont pas ré-auditées (comptées
une fois) ; contrôle final exhaustif par noms à l'issue de la catégorie.

### IE1 — pg_net 151402–151413 (aucune correction)
- Directs OK (12/12 ; coûts mesurés ≤ plafond, variantes relues) :
  ai-background-remover (0,01), ai-color-photo (0,01), ai-dress-change (0,1),
  ai-ghibli-style (0,05), ai-image-extension (0,03), ai-image-face-swap (0,02),
  ai-image-upscaler (0,02), ai-object-eraser (0,03 ≤ plafond 0,05),
  ai-product-photography (0,05), ai-product-shot (0,02 ≤ plafond 0,06),
  ai-skin-enhancer (0,01), bytedance-seededit-v3 (0,03).

### IE2 — pg_net 151418–151429, ré-audit 151574, migration `20261229254000` / DB `20261231013628`
- Directs OK (11) : bytedance-seedream-5.0-pro-edit (0,045), bytedance-seedream-5.0-pro-layer (0,045),
  bytedance-seedream-v4-edit (0,04), bytedance-seedream-v4.5-edit (0,05),
  bytedance-seedream-v5.0-edit (0,0325), face-expression-change (0,04), flux-2-dev-edit (0,031),
  flux-2-flex-edit (0,09), flux-2-klein-4b-edit (0,0104 ≤ plafond 0,0156),
  flux-2-klein-9b-edit (0,0104 ≤ plafond 0,0208), flux-2-klein-9b-turbo-edit (0,0104).
- Corrigé : flux-2-klein-4b-turbo-edit 0,0104 (plafond relevé au coût mesuré).
  Contrôle marge au max : 1/1, 93,55 % avant frais (plancher 1 crédit).
  Ré-audit : vert.

### IE3 — pg_net 151577–151588, ré-audit 151596–151600, migration `20261229255000` / DB `20261231024134`
- Directs OK (7) : flux-2-pro-edit (0,032 ≤ plafond 0,045), flux-kontext-effects (0,04),
  flux-kontext-max-i2i (0,05 ≤ plafond 0,06), flux-kontext-pro-i2i (0,03), flux-pulid (0,04),
  grok-imagine-image-2-edit (0,05), grok-imagine-image-to-image (0,05).
- Corrigés (variantes au-dessus du plafond ; le verdict modèle ne reflète pas les
  variantes KO, audits effectués sur les variantes) : flux-kontext-dev-i2i 0,02→0,08 ;
  flux-redux 0,01→0,04 ; gpt-image-1.5-edit 0,014→0,217 ; gpt4o-edit 0,04→0,06 ;
  gpt4o-image-to-image 0,04→0,06.
  Contrôle marge au max : 5/5, min 50,40 % (avant frais ; max 0,217 USD → 3 crédits).
  Ré-audits : 5/5 OK (variantes comprises).

### IE4 — pg_net 151605–151616, ré-audit 151624–151626, migration `20261229256000` / DB `20261231024636`
- Directs OK (9) : image-effects (0,03), kling-4.0-image-edit (0,066→0,633 ≤ plafond 1,573),
  kling-o1-edit-image (0,036), mai-image-2.7-flash-image-edit (0,018),
  mai-image-2.7-image-edit (0,043), midjourney-blend (0,1), midjourney-edit (0,1),
  midjourney-inpaint (0,1), midjourney-pan (0,1).
- Corrigés : ideogram-character 0,15→0,6 ; ideogram-v3-reframe 0,05→0,2 ;
  kling-4.0-long-image 0,282→0,862.
  Contrôle marge au max : 3/3, min 51,41 % (avant frais ; max 0,862 USD → 11 crédits).
  Ré-audits : 3/3 OK (variantes comprises).

### IE5 — pg_net 151631–151642, ré-audit 151650–151651, migration `20261229257000` / DB `20261231025140`
- Directs OK (10) : midjourney-remix (0,1), midjourney-reroll (0,1), midjourney-upscale (0,1),
  midjourney-variation (0,1), midjourney-zoom (0,1), minimax-h3-image-edit (0,038),
  minimax-h3-image-highspeed-edit (0,076), muse-image-edit (0,02),
  nano-banana-2-1-edit (0,04 ≤ plafond 0,135), nano-banana-2-lite-edit (0,03).
- Corrigés : minimax-image-01-subject-reference 0,01→0,04 ;
  nano-banana-3-edit-cheap 0,03225 (15 variantes au-dessus du plafond 0,03, coût uniforme).
  Contrôle marge au max : 2/2, min 75,20 % avant frais (plancher 1 crédit).
  Ré-audits : 2/2 OK (variantes comprises).

### IE6 — pg_net 151658–151669, ré-audit 151675, migration `20261229258000` / DB `20261231025643`
- Directs OK (11) : nano-banana-3-layer-decomposition (0,2), nano-banana-3-segment (0,045),
  nano-banana-3-upscale (0,063), nano-banana-edit (0,03), nano-banana-effects (0,03),
  nano-banana-pro-edit (0,12), portrait-stylist (0,01), qwen-image-2.0-edit (0,04),
  qwen-image-2.0-pro-edit (0,09), qwen-image-edit (0,03), qwen-image-edit-2511 (0,04).
- Corrigé : photo-pack 0,15→0,6.
  Contrôle marge au max : 1/1, 53,50 % avant frais. Ré-audit : vert.

### IE7 — pg_net 151680–151691, ré-audit 151699–151700, migration `20261229259000` / DB `20261231030116`
- Directs OK (10) : qwen-image-edit-plus (0,03), qwen-text-to-image-2512 (0,04),
  qwen2-1-image-to-image (0,03 ≤ plafond 0,05), qwen3-image-to-image (0,03 ≤ plafond 0,05),
  qwen3-pro-image-to-image (0,04), seedream-5.0-flash-edit (0,027),
  seedream-5.0-flash-layerize (0,459), seedream-5.5-edit (0,028 ≤ plafond 0,043),
  seedream-5.5-layer (0,6), seedvr2-image-upscale (0,02).
- Corrigés : topaz-upscale-image-creative 0,34 (plafond 0,11 relevé) ;
  topaz-upscale-image-generative 0,11→0,22.
  Contrôle marge au max : 2/2, min 54,53 % (avant frais ; max 0,34 USD → 5 crédits).
  Ré-audits : 2/2 OK (variantes comprises).

### IE8 — pg_net 151705–151709 (aucune correction)
- Directs OK (5/5 ; coûts mesurés = plafond, variantes relues) :
  topaz-upscale-image-precision (0,11), wan2.5-image-edit (0,04), wan2.6-image-edit (0,045),
  wan2.7-image-edit (0,05), wan2.7-image-edit-pro (0,1).

### IE9 — pg_net 151715–151724 (confirmation des 10 sondes initiales †, aucune correction)
- Ré-audit de confirmation des 10 sondes initiales † identifiées par élimination au
  contrôle catalogue (hors liste des 89 de l'annexe, hors directs IE) ; comptées une
  seule fois dans la couverture. Directs OK (10/10 ; coûts mesurés ≤ plafond) :
  flux-3-klein-edit-image (0,009→0,036 ≤ 0,144), gpt-image-2-image-to-image (0,04→0,09 ≤ 0,15),
  gpt-image-2.5-flare-image-to-image (0,035→0,615 ≤ 1,015),
  gpt-image-2.5-sunburst-image-to-image (0,035→0,615 ≤ 1,015),
  gpt-image-2.6-flare-image-to-image (0,045→0,265 ≤ 0,865),
  gpt-image-2.6-sunburst-image-to-image (0,045→0,265 ≤ 0,865),
  kling-o3-image-edit (0,027→0,243 ≤ 0,495), nano-banana-2-edit (0,06 ≤ 0,12),
  nano-banana-3-edit (0,0495 ≤ 0,3645), vidu-q2-reference-to-image (0,05 ≤ 0,09).

### Contrôle final `image-editing` (par noms, exhaustif)
- Noms distincts `enabled` de la vue : **101** = 14 avec trace `estimate_cost_2026-12-30`
  (corrigés IE2–IE7) + 87 sans trace (75 directs IE1–IE8 + 10 sondes † confirmées IE9 +
  2 gratuits en échec réel : `add-image-watermark`, `gemini-omni-character`).
- **Total catégorie : 99 verts effectifs (89 salves IE + 10 sondes confirmées) + 2 échecs
  réels gratuits = 101/101 noms enabled couverts, aucune omission ni doublon.**
  Hors périmètre prêts : 4 noms non-enabled de la vue (`flux-3-image-to-image`,
  `seedance-2-character`, `topaz-image-upscale`, `wan3.0-image-edit`).

## Salves à venir (même format)

- `video-from-image` : **terminée** — 213 verts effectifs + 4 échecs réels = 217/217 (contrôle exhaustif par noms ci-dessus).
- `image-editing` : **terminée** — salves IE1–IE8 = 89/89 verts (75 directs + 14 corrigés) + 10 sondes † confirmées (IE9) = 99 verts + 2 échecs réels gratuits = 101/101 enabled (contrôle exhaustif par noms ci-dessus). Toutes les catégories d'audit devis sont closes ; reste le rapport consolidé final.

Chaque nouvelle salve ajoutera ici ses lignes avant tout commit, avec la même
chaîne : mesure → correction (si dépassement) → contrôle base + marge au max →
ré-audit → migration fichier/version correspondante.
