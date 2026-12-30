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
| 13 | (ce tour) | studio_cap_corrections_salve_audio1 | `20261229206000_…` | 3 plafonds Suno (variante max_mode) | Ré-audits 0 ligne KO |
| 14 | (ce tour) | studio_cap_corrections_salve_text1 | `20261229207000_…` | Plafond company-enrich | Ré-audit vert |

**Divergences constatées entre base et dépôt — toutes explicites :**
1. Horodatages : les fichiers portent l'heure de création (préfixe `20261229…`),
   les versions appliquées celle de `create_migration` (`20261230…`). Aucun impact.
2. O6 : un fichier complet (10 modèles) appliqué en deux migrations (7 + correctif) —
   documenté dans le fichier `_fix` et le rapport consolidé (incident phase 2).
3. **Aucune divergence de contenu** : correspondance fichiers ↔ migrations 1:1 pour
   les 13 migrations Studio de la phase ; aucun fichier local non appliqué, aucune
   migration appliquée sans fichier.

## 2. Comparaison attendues / enregistrées (corrections de plafonds)

Contrôle automatisé sur l'ensemble des configurations portant la trace
`estimate_cost_2026-12-30` : **63 modèles** (59 avant ce tour + 3 Suno + 1
company-enrich), vérification `plafond == max mesuré tracé` ET
`crédits == studio_credits_for_margin(min mesuré tracé)` :

- **63/63 conformes, 0 écart.** Aucune recalibration ultérieure (refresh de fiches)
  n'a divergé une valeur corrigée.
- Pour chaque plafond corrigé de ce tour, min/max mesurés, conversion en crédits
  (formule unique en base) et ré-audit vert ont été vérifiés avant clôture de salve
  (point 2 de la demande). Le devis serveur réel reste refusé pour tous ces modèles
  tant qu'ils ne sont pas vérifiés (`PAID_VALIDATION_PENDING`) — la correction de
  plafond ne rend aucun modèle « opérationnel ».

## 3. Audits de ce tour — 44 modèles supplémentaires au vert

| Salve | Ids pg_net | Résultat |
|---|---|---|
| lipsync (7) + lora (5) | 147685–147696 | 12/12 directs OK |
| training (2) | 147701–147702 | 2/2 directs OK |
| audio tranche 1 (12) | 147708–147719 | 12/12 OK (1 variante KO non bloquante : suno-add-instrumental max_mode) |
| audio tranche 2 (6) | 147724–147729 | 6/6 OK (2 variantes KO : suno-add-vocals, suno-generate-mashup) |
| Correction Suno ×3 + ré-audit | 147732–147734 | Plafonds 0,09→0,18 USD ; ré-audits 0 variante KO |
| text-assistant tranche 1 (12) | 147738–147749 (+147754) | 11 directs OK ; company-enrich corrigé (0,03→0,10 USD) puis ré-audit vert |

**Couverture globale : 239 modèles uniques `ok=true` au dernier audit** sur 943
prêts. Les 3 gratuits restent les seuls échecs au dernier audit (verdict effectif
au redéploiement groupé, inchangé).

## 4. Couverture par catégorie (état en fin de tour)

| Catégorie | Total | Prêts | Audités OK | Non audités | Échecs |
|---|---:|---:|---:|---:|---:|
| video-from-image | 221 | 217 | 11 | 206 | 0 |
| video-generation | 128 | 126 | 11 | 115 | 0 |
| video-editing | 104 | 102 | 11 | 90 | 1 (gratuit) |
| image-editing | 105 | 101 | 10 | 89 | 2 (gratuits) |
| llm | 98 | 93 | 10 | 83 | 0 |
| image-generation | 89 | 86 | 10 | 76 | 0 |
| other | 88 | 72 | **72** | **0** | 0 |
| text-assistant | 78 | 64 | 22 | 42 | 0 |
| audio | 31 | 28 | **28** | **0** | 0 |
| lipsync-avatar | 17 | 17 | **17** | **0** | 0 |
| lora | 17 | 15 | **15** | **0** | 0 |
| training | 13 | 12 | **12** | **0** | 0 |
| image-to-3d | 7 | 7 | **7** | **0** | 0 |
| text-to-3d | 3 | 3 | **3** | **0** | 0 |
| **Total** | **999** | **943** | **239** | **701** | **3** |

**7 catégories complètes à 100 % des prêts** (other, audio, lipsync-avatar, lora,
training, image-to-3d, text-to-3d).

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
   701 prêts `metered` non audités portent vraisemblablement des configurations
   déclarées au-delà de leur plafond (refus au devis, sans danger financier, mais
   couverture commerciale incomplète). Risque maîtrisé par la poursuite des salves.
2. **Coûts extrêmes mesurés sur matrices longues** (seedance/vidu jusqu'à
   52,90 USD en 30 s × haute résolution) : le plafond corrigé autorise ces
   configurations au futur devis dynamique (facturé au réel, en crédits). Au
   lancement, vigilance pricing sur ces extrêmes — ce sont des mesures
   fournisseur, pas des estimations.
3. **Limite `429` fournisseur** sur rafales d'`estimate-cost` (matrices denses) :
   salves espacées indispensables ; débit soutenable observé ≈ 1 salve / 2–3 min.
4. **Verdict des 3 gratuits** effectif seulement au redéploiement groupé du handler
   corrigé (local, non déployé).
5. **Échecs d'épinglage (2)** résorbés à la fusion merge-commit (preuve §4 du
   rapport consolidé) ; **commits locaux non poussés** (risque de perte borné,
   fast-forward garanti au push autorisé).
6. **Recopie manuelle du SQL de correction** : un incident (O6) a montré le risque ;
   mitigation en place — vérification post-application systématique (ce tour :
   63/63 traces conformes, 0 écart).

## Reste à faire

- Salves suivantes : text-assistant (42 restants), puis llm (83), image-generation
  (76), video-editing (90), video-generation (115), video-from-image (206) —
  soit 701 prêts, même patron (mesure → correction → vérification → ré-audit).
- Déploiement groupé (autorisation conjointe) : push, redéploiements Edge, ré-audit
  des 3 gratuits, fusion merge-commit PR #101, déploiement Netlify.
- Validations réelles payantes : étape séparée, sur décision explicite.
