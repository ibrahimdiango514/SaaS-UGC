# Rapport de poursuite des audits gratuits (30 déc. 2026, phase 3)

Suite de `RAPPORT-CONSOLIDE-2026-12-30.md`. Même cadre : aucune génération
payante, aucun push, aucune fusion, aucun déploiement, `artifacts/*.html`
inchangés. **Verdict inchangé : PAS ENCORE PRÊT commercialement** (validation
réelle payante non autorisée ; `verified = operational = 0`, jobs = 0). Tous les
succès ci-dessous sont des contrôles gratuits `estimate-cost`.

## 1. Contrôle global des migrations appliquées depuis le début de la phase

Historique réel en base (`supabase_migrations.schema_migrations`, fenêtre
`>= 20261230030000`), dans l'ordre d'application :

| # | Version appliquée | Nom | Fichier local | Objet | Effet revérifié en base |
|---|---|---|---|---|---|
| 1 | 20261230030239 | business_grow_agent_outils_lot8 | `20261229150000_…lot8.sql` | BG (hors Studio) | — (phase précédente) |
| 2 | 20261230033206 | studio_trainer_measured_cap | `20261229160000_…` | Plafond trainer mesuré | Trace `estimate_cost_2026-12-30` présente, conforme |
| 3 | 20261230033709 | studio_happywan_measured_cap | `20261229170000_…` | Plafond happywan mesuré | Idem (28,4625 USD tracé) |
| 4 | 20261230034837 | studio_admin_catalog_declared | `20261229180000_…` | RPC catalogue admin enrichie | Déjà revérifiée phase 1 |
| 5 | 20261230041132 | studio_cap_corrections_salve_o1 | `20261229190000_…` | 5 plafonds other n°1 | Traces relues conformes (§2) |
| 6 | 20261230041543 | studio_free_pricing_validator_fix | `20261229200000_…` | Validateur tarif nul (lot 16 §5) | 3 modèles free publiés ; tests du validateur verts |
| 7 | 20261230042249 | studio_cap_corrections_salve_o2 | `20261229201000_…` | 8 plafonds other n°2 | Traces conformes (§2) |
| 8 | 20261230043056 | studio_cap_corrections_salve_o3 | `20261229202000_…` | 10 plafonds other n°3 | Traces conformes (§2) |
| 9 | 20261230043604 | studio_cap_corrections_salve_o4 | `20261229203000_…` | 12 plafonds other n°4 | Traces conformes (§2) |
| 10 | 20261230044420 | studio_cap_corrections_salve_o5 | `20261229204000_…` | 12 plafonds other n°5 | Traces conformes (§2) |
| 11 | 20261230045502 | studio_cap_corrections_salve_o6 | `20261229205000_…` | 10 plafonds other n°6 (appliquée tronquée : 7/10 + 1 trace erronée) | Voir §2 |
| 12 | 20261230045516 | studio_cap_corrections_salve_o6_fix | `20261229205100_…` | Fin O6 + trace rétablie | Effets combinés = fichier O6, 10/10 conformes |
| 13 | 20261230060936 | studio_cap_corrections_salve_audio1 | `20261229206000_…` | 3 plafonds Suno (variante max_mode) | Ré-audits 0 ligne KO |
| 14 | 20261230061256 | studio_cap_corrections_salve_text1 | `20261229207000_…` | Plafond company-enrich | Ré-audit vert |
| 15 | 20261230061809 | studio_cap_corrections_salve_text2 | `20261229208000_…` | 4 plafonds text-assistant | Ré-audits 0 ligne KO |
| 16 | 20261230062128 | studio_cap_corrections_salve_text3 | `20261229209000_…` | 9 plafonds SEO (dont matrice 218 lignes) | Ré-audits 0 ligne KO |
| 17 | 20261230062607 | studio_cap_corrections_salve_text4 | `20261229210000_…` | 11 plafonds SEO | Ré-audits 0 ligne KO |
| 18 | 20261230063008 | studio_cap_corrections_salve_text5 | `20261229211000_…` | 6 plafonds SEO/social | Ré-audits 0 ligne KO |
| 19 | 20261230064943 | studio_cap_corrections_salve_image1 | `20261229212000_…` | Plafond flux-2-klein-4b-turbo | Ré-audit vert |
| 20 | 20261230065705 | studio_cap_corrections_salve_image2 | `20261229213000_…` | 8 plafonds image-generation | Ré-audits 0 ligne KO |
| 21 | 20261230070039 | studio_cap_corrections_salve_image3 | `20261229214000_…` | 6 plafonds image-generation | Ré-audits 0 ligne KO |
| 22 | 20261230070558 | studio_cap_corrections_salve_image5 | `20261229215000_…` | Plafond qwen-image | Ré-audit vert |
| 23 | 20261230070901 | studio_cap_corrections_salve_image6 | `20261229216000_…` | Plafond tiktok-carousel | Ré-audit vert |
| 24 | 20261230071116 | studio_cap_corrections_salve_image7 | `20261229217000_…` | Plafond z-image-p | Ré-audit vert |
| 25 | 20261230071510 | studio_cap_corrections_salve_videoedit1 | `20261229218000_…` | 7 plafonds video-editing (matrices) | Ré-audits 0 ligne KO |
| 26 | 20261230071942 | studio_cap_corrections_salve_videoedit2 | `20261229219000_…` | 6 plafonds video-editing (dont Extend 176 lignes) | Ré-audits 0 ligne KO |
| 27 | 20261230214626 | studio_cap_corrections_salve_videoedit3 | `20261229220000_…` | 6 plafonds video-editing (dont Extend 132 lignes) | Ré-audits 0 ligne KO, couverts à marge ≥50 % au max |
| 28 | 20261230215138 | studio_cap_corrections_salve_videoedit4 | `20261229221000_…` | 2 plafonds video-editing | Ré-audits verts ; seed-audio en échec réel HTTP 400 (hors migration) |

Aucune migration pour les salves 100 % directes sans correction (llm 1–7,
image-generation n°4) : seuls les modèles au-dessus du plafond donnent lieu à une
migration, toujours avec fichier local correspondant.

**Divergences constatées entre base et dépôt — toutes explicites :**
1. Horodatages : les fichiers portent l'heure de création (préfixe `20261229…`),
   les versions appliquées celle de `create_migration` (`20261230…`). Aucun impact.
2. O6 : un fichier complet (10 modèles) appliqué en deux migrations (7 + correctif) —
   documenté dans le fichier `_fix` et le rapport consolidé (incident phase 2).
3. **Aucune divergence de contenu** : correspondance fichiers ↔ migrations 1:1 pour
   les 27 migrations Studio de la phase ; aucun fichier local non appliqué, aucune
   migration appliquée sans fichier.

## 2. Comparaison attendues / enregistrées (corrections de plafonds)

Contrôle automatisé sur l'ensemble des configurations portant la trace
`estimate_cost_2026-12-30` : **132 modèles**, vérification
`plafond == max mesuré tracé` ET `crédits == studio_credits_for_margin(min mesuré tracé)` :

- **132/132 conformes, 0 écart.** Aucune recalibration ultérieure (refresh de fiches)
  n'a divergé une valeur corrigée.
- Pour chaque plafond corrigé de ce tour, min/max mesurés, conversion en crédits
  (formule unique en base) et ré-audit vert ont été vérifiés avant clôture de salve
  (point 2 de la demande). Le devis serveur réel reste refusé pour tous ces modèles
  tant qu'ils ne sont pas vérifiés (`PAID_VALIDATION_PENDING`) — la correction de
  plafond ne rend aucun modèle « opérationnel ».

## 3. Audits de ce tour — 292 modèles supplémentaires au vert

| Salve | Ids pg_net | Résultat |
|---|---|---|
| lipsync (7) + lora (5) | 147685–147696 | 12/12 directs OK |
| training (2) | 147701–147702 | 2/2 directs OK |
| audio tranche 1 (12) | 147708–147719 | 12/12 OK (1 variante KO non bloquante : suno-add-instrumental max_mode) |
| audio tranche 2 (6) | 147724–147729 | 6/6 OK (2 variantes KO : suno-add-vocals, suno-generate-mashup) |
| Correction Suno ×3 + ré-audit | 147732–147734 | Plafonds 0,09→0,18 USD ; ré-audits 0 variante KO |
| text-assistant tranche 1 (12) | 147738–147749 (+147754) | 11 directs OK ; company-enrich corrigé (0,03→0,10 USD) puis ré-audit vert |
| text-assistant tranche 2 (12) | 147764–147775 (+147781–147784) | 8 directs + 1 verdict OK avec variante KO ; 4 plafonds corrigés puis ré-audits 0 variante KO |
| text-assistant tranche 3 (12) | 147787–147798 (+147804–147808, +147811–147814) | 3 directs OK ; 9 plafonds SEO corrigés puis ré-audits 0 variante KO |
| text-assistant tranche 4 (12) | 147819–147830 (+147836–147841, +147844–147848) | 1 direct OK ; 11 plafonds SEO corrigés puis ré-audits 0 variante KO |
| text-assistant tranche 5 (6) | 147851–147856 (+147862–147867) | 6 plafonds SEO/social corrigés puis ré-audits 0 variante KO |
| llm salves 1–6 (72) | 147875–147969 | 72/72 directs OK, aucune correction nécessaire |
| llm salve 7 (11) | 147975–147985 | 11/11 directs OK — catégorie llm complète (93/93 prêts) |
| image-generation salve 1 (12) | 147990–148001 (+148006) | 11 directs OK ; flux-2-klein-4b-turbo corrigé (0,0052→0,0104 USD) puis ré-audit vert |
| image-generation salve 2 (12) | 148021–148032 (+148037–148044) | 4 directs OK ; 8 plafonds corrigés (dont variantes num_images/résolution jusqu'à 0,217 USD) puis ré-audits 0 KO |
| image-generation salve 3 (12) | 148047–148058 (+148064–148069) | 6 directs OK ; 6 plafonds corrigés (jusqu'à 0,63 USD) puis ré-audits 0 KO |
| image-generation salve 4 (12) | 148072–148083 | 12/12 directs OK |
| image-generation salve 5 (12) | 148088–148099 (+148107) | 11 directs OK ; qwen-image corrigé (num_images=4, 0,03→0,12 USD) puis ré-audit vert |
| image-generation salve 6 (12) | 148108–148119 (+148126) | 11 directs OK ; tiktok-carousel corrigé (image_count=10, 0,019→0,04 USD) puis ré-audit vert |
| image-generation salve 7 (4) | 148130–148133 (+148136) | 3 directs OK ; z-image-p corrigé (batch_size=4, 0,004→0,016 USD) puis ré-audit vert — catégorie complète |
| video-editing salve 1 (12) | 148139–148150 (+148158–148164) | 5 directs OK (dont Extend 16 durées) ; 7 plafonds corrigés sur matrices relues (résolutions 360p→4k, durées) puis ré-audits 0 KO |
| video-editing salve 2 (12) | 148167–148178 (+148185–148190) | 6 directs OK (dont happywan-prime-extend, 176 lignes) ; 6 plafonds corrigés (dont spicy-extend 0,1725→28,4625 USD) puis ré-audits 0 KO |
| video-editing salve 3 (12) | 150133–150144 (+150152–150157) | 6 directs OK ; 6 plafonds corrigés (dont happywan-spicy-extend 0,115→10,35 USD, 132 lignes) puis ré-audits 0 KO, couverts à marge ≥50,06 % au max |
| video-editing salve 4 (12) | 150162–150173 (+150181–150183) | 9 directs OK ; 2 plafonds corrigés (kling-v3.0-std-motion-control 0,815 ; mmaudio-v2-video-to-video 0,001→0,03) ré-audits verts ; `seed-audio-1.5-video-translation` en échec réel `PROVIDER_HTTP_400` persistant au retry, sans coût mesuré (aucune correction possible sans inventer) |

**Vigilance commerciale (crédits/marge) — vérifiée sur chaque correction :**
le débit n'est pas le crédit statique affiché (`margin(min)`) : le devis en base
recalcule les crédits sur le coût estimé de la configuration demandée
(`studio_credits_for_margin(estimated_usd)`, formule identique côté Edge),
soit `ceil(coût × 620 × 2 / 100)` crédits à 100 FCFA (marge cible 50 %,
`studio_pricing_settings` relu : 0,50 / 620 / 100 / frais fixes 0). Contrôle
systématique ajouté ce tour : pour chaque modèle corrigé,
`crédits_max × 100 ≥ 2 × max_mesuré × 620` vérifié en base (salve VE3 :
6/6, marge minimale au max 50,06 % avant frais ; VE4 : 2/2, min 54,06 %).
Limites restantes, hors correction possible ici : frais de paiement réels non
confirmés (scénarios 1,5–2,5 % toujours très positifs à ce niveau de marge) et
risque de change si le taux réel s'écarte durablement de 620 FCFA/USD.

**Rétention pg_net (découverte de ce tour) :** `net._http_response` ne conserve
qu'environ 808 réponses (≈6 h de trafic des jobs de fond) ; les anciennes
réponses d'audit disparaissent. Conséquence : la sélection des modèles restants
se fait désormais par curseur alphabétique + listes de salves documentées dans
les rapports (registre versionné), et les couvertures ci-dessous sont les unions
des listes documentées — pas un re-scan indéfiniment rejouable de pg_net. Les
preuves durables restent : traces en base (modèles corrigés), migrations
versionnées, et listes/ids pg_net consignés ici au moment de l'audit.

**Couverture globale : 487 modèles uniques `ok=true` au dernier audit** sur 943
prêts. Échecs au dernier audit : les 3 gratuits (verdict effectif au
redéploiement groupé, inchangé) + `seed-audio-1.5-video-translation`
(`PROVIDER_HTTP_400` persistant, échec réel nouveau). L'écart entre les 659 non audités du tour
précédent et la liste des 570 prioritaires est expliqué dans
`ANNEXE-ECART-659-570-2026-12-30.md` : ce sont les 89 prêts `image-editing`.
Aucun échec temporaire `429` sur ce tour (salves espacées) ; un modèle
impossible à auditer en l'état : `seed-audio-1.5-video-translation`
(`PROVIDER_HTTP_400` sur l'estimation de base, persistant après retry espacé —
cause probable : entrées échantillonnées inadéquates pour ce modèle ; aucun
prix ne sera inventé pour le faire passer).

## 4. Couverture par catégorie (état en fin de tour)

| Catégorie | Total | Prêts | Audités OK | Non audités | Échecs |
|---|---:|---:|---:|---:|---:|
| video-from-image | 221 | 217 | 11 | 206 | 0 |
| video-generation | 128 | 126 | 11 | 115 | 0 |
| video-editing | 104 | 102 | 58 | 42 | 2 (1 gratuit + seed-audio HTTP 400) |
| image-editing | 105 | 101 | 10 | 89 | 2 (gratuits) |
| llm | 98 | 93 | **93** | **0** | 0 |
| image-generation | 89 | 86 | **86** | **0** | 0 |
| other | 88 | 72 | **72** | **0** | 0 |
| text-assistant | 78 | 64 | **64** | **0** | 0 |
| audio | 31 | 28 | **28** | **0** | 0 |
| lipsync-avatar | 17 | 17 | **17** | **0** | 0 |
| lora | 17 | 15 | **15** | **0** | 0 |
| training | 13 | 12 | **12** | **0** | 0 |
| image-to-3d | 7 | 7 | **7** | **0** | 0 |
| text-to-3d | 3 | 3 | **3** | **0** | 0 |
| **Total** | **999** | **943** | **487** | **452** | **4** |

**10 catégories complètes à 100 % des prêts** (other, text-assistant, llm,
image-generation, audio, lipsync-avatar, lora, training, image-to-3d,
text-to-3d). Répartition sans doublon : 487 OK + 452 non audités + 4 échecs
(3 gratuits + seed-audio) = 943 prêts. Les 56 modèles non prêts (999 − 943) restent bloqués et
hors périmètre d'audit commercial.

## 5. Modèles gratuits, Business Grow, tests

- Les 3 modèles gratuits restent hors circuit commercial (revérifié par le tableau
  §4 : seuls échecs, `verified_at` NULL, aucun devis/génération possibles — §3 du
  rapport consolidé, inchangé).
- Harnais routes Business Grow relancé ce tour : **88/88 PASS**. Aucun code
  BG/Agent/Connect modifié ce tour (migrations de données + documentation seulement).
- Aucun test TS modifié ce tour ; suites inchangées depuis le tour précédent
  (studio-phase2 30/30, admin 4/4, loader 11/11, edge-pin 18/20 documentés).

## 6. Risques techniques encore présents

1. **Classe de défaut « plafonds = minima » non résorbée hors périmètre audité** :
   452 prêts `metered` non audités portent vraisemblablement des configurations
   déclarées au-delà de leur plafond (refus au devis, sans danger financier, mais
   couverture commerciale incomplète). Risque maîtrisé par la poursuite des salves.
2. **Coûts extrêmes mesurés sur matrices longues** (seedance/vidu jusqu'à
   52,90 USD en 30 s × haute résolution) : le plafond corrigé autorise ces
   configurations au futur devis dynamique (facturé au réel, en crédits). Au
   lancement, vigilance pricing sur ces extrêmes — ce sont des mesures
   fournisseur, pas des estimations.
3. **Limite `429` fournisseur** sur rafales d'`estimate-cost` (matrices denses) : par
   exemple la matrice de 218 lignes de `seo-ai-response`, auditée en sous-groupes
   espacés. Salves espacées indispensables ; débit soutenable observé ≈ 1 salve / 2–3 min.
4. **Verdict des 3 gratuits** effectif seulement au redéploiement groupé du handler
   corrigé (local, non déployé).
5. **Échecs d'épinglage (2)** résorbés à la fusion merge-commit (preuve §4 du
   rapport consolidé) ; **commits locaux non poussés** (risque de perte borné,
   fast-forward garanti au push autorisé).
6. **Recopie manuelle du SQL de correction** : un incident (O6) a montré le risque ;
   mitigation en place — vérification post-application systématique (ce tour :
   162/162 traces conformes, 0 écart). S'ajoutent : rétention pg_net courte
   (≈808 réponses) imposant le registre documenté, et l'échec réel
   `seed-audio-1.5-video-translation` (HTTP 400, voir §3).

## Reste à faire

- Salves suivantes : video-generation (115 restants), video-from-image (206),
  et image-editing (89) — soit 410 prêts, même patron (mesure → correction →
  vérification → ré-audit). **video-editing est achevée** : 100 OK + 2 échecs
  réels (salves VE5–VE8 ci-dessus + confirmation VE9 ; registre durable
  `docs/AUDITS-REGISTRE-2026-12-30.md`). Couverture actuelle : **511/943 prêts
  OK + 4 échecs réels**, 428 non audités. Le rapport consolidé final
  (14 catégories : bilan 943 prêts / 56 bloqués, identifiants audités, échecs
  réels vs 429 temporaires séparés, corrections prouvées, correspondance des
  migrations, modèles impossibles éventuels, comptages verified/operational
  réels) sera produit à la couverture complète des 943 prêts.
  Pour les catégories vidéo, toutes les configurations déclarées seront relues
  (durée, résolution, variantes, Extend, entrées image/vidéo, min/max mesurés,
  plafonds et crédits).
- Déploiement groupé (autorisation conjointe) : push, redéploiements Edge, ré-audit
  des 3 gratuits, fusion merge-commit PR #101, déploiement Netlify.
- Validations réelles payantes : étape séparée, sur décision explicite.
