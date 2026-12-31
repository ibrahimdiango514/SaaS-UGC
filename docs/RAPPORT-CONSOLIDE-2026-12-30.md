# Rapport consolidé — préparation technique gratuite du Studio (30 déc. 2026, phase 2)

Consolide les rapports `RAPPORT-CORRECTIF-2026-12-30.md` (accepté) et
`RAPPORT-PHASE-2026-12-30.md`. Branche `arena/99928e98-saas-ugc`, PR #101 non
fusionnée. Pendant toute la phase : **aucune génération payante, aucun débit de
crédits, aucun statut falsifié, aucune fusion, aucun déploiement, aucun push** ;
les quatre `artifacts/*.html` sont inchangés.

**Verdict inchangé : PAS ENCORE PRÊT pour le lancement commercial.** Le seul
blocage commercial est la validation réelle payante, non autorisée.
`verified = 0`, `operational = 0`, `studio_runtime_jobs = 0`. Tous les succès
ci-dessous sont des **contrôles gratuits** (`estimate-cost` en lecture seule) ;
aucun ne vaut génération réelle validée.

## 1. Couverture des audits gratuits par catégorie

Dernier verdict par modèle (tâche worker `audit_quotes`, `matrix` + `variants`,
salves ≈ 12 espacées). « Prêts » = configuration runtime `enabled` (943 ;
999 modèles au catalogue, 56 bloqués à l'intégration).

| Catégorie | Total | Prêts | Audités OK | Prêts non audités | Échecs (dernier audit) |
|---|---:|---:|---:|---:|---|
| video-from-image | 221 | 217 | 11 | 206 | 0 |
| video-generation | 128 | 126 | 11 | 115 | 0 |
| video-editing | 104 | 102 | 11 | 90 | 1¹ |
| image-editing | 105 | 101 | 10 | 89 | 2¹ |
| llm | 98 | 93 | 10 | 83 | 0 |
| image-generation | 89 | 86 | 10 | 76 | 0 |
| **other** | **88** | **72** | **72** | **0** | **0** |
| text-assistant | 78 | 64 | 10 | 54 | 0 |
| audio | 31 | 28 | 10 | 18 | 0 |
| lipsync-avatar | 17 | 17 | 10 | 7 | 0 |
| lora | 17 | 15 | 10 | 5 | 0 |
| training | 13 | 12 | 10 | 2 | 0 |
| image-to-3d | 7 | 7 | 7 | 0 | 0 |
| text-to-3d | 3 | 3 | 3 | 0 | 0 |
| **Total** | **999** | **943** | **195** | **745** | **3¹** |

¹ Les 3 échecs sont les modèles gratuits déclarés (`add-image-watermark`,
`gemini-omni-character` en image-editing ; `add-video-watermark` en
video-editing) : coût mesuré 0 USD, verdict `COST_INVALID` par l'ancien Edge
déployé ; voir §3. Ce sont les seuls échecs au dernier audit de tout le
catalogue prêt.

### Salves de cette phase (catégorie `other` complétée : 47 → 0 restant)

| Salve | Ids pg_net | Directs OK | Corrigés (plafond mesuré) | Ré-audit |
|---|---|---|---|---|
| n°3 | 147372–147383 (+147392–147401, +147404–147406) | 2 (seed3d) | 10 seedance-2.6 | 7 au 1er passage, 3 au 2e (429) |
| n°4 | 147411–147422 (+147429–147440, +147445–147446) | 0 | 12 seedance-2.6 flash/spicy/intl | 10 au 1er, 2 au 2e (429) |
| n°5 | 147454–147465 (+147472–147483, +147495–147500) | 0 | 12 seedance-2.6 intl/spicy | 6 au 1er, 6 au 2e (429) |
| n°6 | 147508–147518 (+147526–147535) | 1 (suno-remove-fx) | 10 (seedance ×2, vidu-q3/q4 spicy ×8) | 10/10 au 1er passage |

**44 modèles corrigés cette phase** (plafond := max mesuré sur la matrice
déclarée, crédits := formule unique sur le min mesuré, trace
`estimate_cost_2026-12-30`, aucun statut touché, ré-audit vert à chaque fois).
Plafond le plus élevé mesuré : 52,90 USD (seedance-2.6-spicy-video-extend,
matrice linéaire 30 s × haute résolution déclarée par le schéma fournisseur).
Les plafonds historiques ne couvraient que la configuration minimale — sur les
matrices seedance, seuls 2/81 lignes passaient avant correction.

**Limite fournisseur rencontrée et gérée** : lignes `PROVIDER_HTTP_429`
transitoires sur les matrices denses (81 `estimate-cost` par modèle). Traitement :
aucun forçage ; ré-audits espacés des seuls modèles concernés jusqu'au vert
(au plus 2 passages). Aucune ligne `COST_ABOVE_CAP` n'a survécu à une correction.

**Incident détecté et corrigé (salve n°6)** : la migration
`studio_cap_corrections_salve_o6` a été appliquée de façon tronquée (7/10
modèles) et avec une valeur de trace erronée pour `vidu-q3-turbo-spicy-image-to-video`
(min tracé 1,472 au lieu de 0,0403 ; plafond et crédits corrects). Détecté par la
vérification post-application systématique, **avant tout ré-audit** ; corrigé par
`studio_cap_corrections_salve_o6_fix` (3 modèles manquants + trace rétablie).
État final vérifié 10/10 conforme au fichier de référence, puis ré-audits 10/10
verts. Aucun effet silencieux.

## 2. Corrections appliquées (base réelle, fichiers dépôt correspondants)

| Migration (base) | Fichier dépôt | Effet |
|---|---|---|
| `studio_cap_corrections_salve_o1` | `20261229190000_…` | 5 plafonds salve other n°1 |
| `studio_free_pricing_validator_fix` | `20261229200000_…` | Modèles gratuits déclarés tarifables (point 2 phase 1) |
| `studio_cap_corrections_salve_o2` | `20261229201000_…` | 8 plafonds salve other n°2 |
| `studio_cap_corrections_salve_o3` | `20261229202000_…` | 10 plafonds salve n°3 |
| `studio_cap_corrections_salve_o4` | `20261229203000_…` | 12 plafonds salve n°4 |
| `studio_cap_corrections_salve_o5` | `20261229204000_…` | 12 plafonds salve n°5 |
| `studio_cap_corrections_salve_o6` + `…_o6_fix` | `20261229205000_…` + `20261229205100_…` | 10 plafonds salve n°6 (voir incident §1) |

Vérifié ce tour : les 3 migrations de la phase 1 ont leurs effets conformes en
base (validateur, traces `credit_pricing` des modèles O1/O2 relues) ; les 5 de
ce tour ont été vérifiées modèle par modèle avant ré-audit.

## 3. Les trois modèles gratuits vérifiés dans tous les chemins

`add-image-watermark`, `add-video-watermark`, `gemini-omni-character` —
tarif fournisseur officiel nul (0,00 USD, stratégies nommées), publiés en base
phase 1. Aucun débit, aucune génération pendant cette vérification.

| Chemin | Comportement vérifié | Preuve |
|---|---|---|
| Fiche fournisseur | `ok` (HTTP 200), schéma + `provider_pricing` (0 USD, `free`, stratégie, endpoint) conservés | Base : fiches `ok`, prix publiés pour les 3 |
| Estimation | `estimate-cost` répond 0 USD mesuré | Audits ids 147322–147324 (`cost_usd: 0`) |
| Audit interne | Verdict `ok` effectif au redéploiement du handler corrigé localement (phase 1) ; l'ancien Edge déployé répond encore `COST_INVALID` — coût nul déjà consigné | `git diff` phase 1 (garde audit seule) ; test phase2 30/30 |
| Cache devis | 0 entrée pour les 3 modèles ; contrainte `cost_usd >= 0` compatible ; jamais alimenté car le devis refuse en amont | Base : `studio_quote_cache` = 0 ligne pour les 3 |
| Devis | Refus avant tout calcul : `MODEL_NOT_OPERATIONAL` (409) via `assessment` (`PAID_VALIDATION_PENDING`, `verified_at` NULL) ; garde Edge `metered` seulement ; base `studio_runtime_issue_quote` exige `metered` et coût > 0 | `core.ts` assessment ; handler l.828–830, l.131 ; définitions DB lues phase 1 |
| Protection commerciale | Non publiés, non `operational`, publication impossible sans `verified_hash` ; `studio_runtime_start` exige `metered` ; 0 job | Base : `verified_at` NULL ×3, jobs = 0 ; tests admin 4/4, phase2 30/30 |

Conclusion : un modèle gratuit déclaré est **mesurable et auditable**, mais
**jamais devissable ni générable** dans l'état actuel — par conception
multi-couche, pas par accident d'un seul garde.

## 4. Épinglage Edge — les 2 échecs `edge-pin-reachable` ne masquent aucun défaut

État : **18/20** vert ; `business-grow-loader` **11/11** vert. Les 2 échecs
restent l'artefact `business-grow` (non-ancêtre de `main` + artefact plus récent
dans `main` : `7666b56`). Preuves produites ce tour :

- Le loader déployé (`business-grow` **v60**, vérifié par `list_edge_functions`)
  épingle `360b1ee…` ; l'API GitHub sert aujourd'hui ce bundle à l'identique :
  objet `8c68d0b03903e75590a5958cd3187944ea22f5b2`, 120 631 octets = blob local du
  même commit ; le test « publie exactement l'artefact de ce commit » passe pour
  `business-grow`. Le bundle de production est téléchargé et vérifié correctement.
- Les 2 échecs découlent mécaniquement du squash antérieur (documenté dans
  `docs/deployment-artefacts-edge.md`, section d'état mise à jour ce tour avec
  ces preuves). La fusion **merge commit** (stratégie A) de la PR #101 rendra
  l'épingle de branche (`2571558`) ancêtre de `main` : 20/20 sans autre changement.

## 5. Commits locaux `7438f9f` + `7017c75` — cohérence et risque de perte

Vérifié ce tour :

- Historique local linéaire `2571558 → 7438f9f → 7017c75` ; branche distante
  toujours à `2571558` (`git ls-remote`) : le prochain push (quand autorisé)
  sera un **fast-forward**, sans conflit ni réécriture.
- Les migrations des deux commits (`…190000`, `…200000`, `…201000`) figurent
  dans `supabase_migrations.schema_migrations` de la base réelle, et leurs
  effets (validateur, plafonds, traces) y sont conformes — relus en base.
- **Risque résiduel assumé** : les deux commits sont locaux (push interdit ce
  tour). Si l'environnement local était perdu avant push, seuls ces fichiers
  disparaîtraient ; les effets en base (migrations appliquées, plafonds
  corrigés) persisteraient, et les fichiers sont intégralement régénérables
  depuis les rapports et les traces en base. Ce tour ajoute ses propres commits
  locaux (migrations O3–O6 + fix, doc épinglage, ce rapport) dans le même régime.

## 6. Business Grow / Agent IA / Connect — non-régression

- Harnais routes relancé ce tour : **88/88 PASS**.
- Edge déployées inchangées (lecture seule) : `business-grow` v60, `studio-runtime`
  v43, `sorahnex-connect` v5, `vyora-ai` v35, `store-connect` v34, `mcp-client` v31.
- Chaîne Agent→Studio inchangée et conforme (phase 1) : découverte filtrée
  serveur, devis via `quote` seul, erreurs propagées, aucune génération promise ;
  la consigne `PAID_VALIDATION_PENDING` est dans le bundle de branche ré-épinglé,
  en attente du déploiement groupé.

## Tests de cette phase

| Suite | Résultat |
|---|---|
| `tests/studio-*` (738 tests) | 738 passed ; l'unique échec (test verrouillant l'ancien refus gratuit de l'audit) corrigé et revérifié : `studio-phase2` 30/30 |
| `tests/admin-catalogue-commercial.test.tsx` | 4/4 |
| `tests/business-grow-loader.test.ts` | 11/11 |
| `tests/edge-pin-reachable.test.ts` | 18/20 (2 échecs documentés §4) |
| Harnais routes Business Grow | 88/88 PASS |
| `typecheck:edge` | vert (aucun code TS modifié ce tour : migrations de données + documentation) |

## Blocages et reste à faire

1. **Validation réelle payante non autorisée** — unique blocage du lancement
   commercial (`verified = operational = 0`). Étape séparée, sur décision
   explicite.
2. **745 prêts `metered` non audités** dans les autres catégories (206 video-from-image,
   115 video-generation, 90 video-editing, 89 image-editing, 83 llm, 76 image-generation,
   54 text-assistant, 18 audio, 7 lipsync-avatar, 5 lora, 2 training) : poursuivre
   les salves ≈ 12 espacées, même patron de correction.
3. **Verdict `ok` des 3 modèles gratuits** : effectif au redéploiement du handler
   corrigé (déploiement groupé).
4. **2 tests d'épinglage** : résorbés par la fusion merge-commit au déploiement groupé.
5. **Push des commits locaux** : au déploiement groupé autorisé (fast-forward, §5).

Aucune fusion, aucun déploiement, aucun push n'a été effectué pendant cette phase.
