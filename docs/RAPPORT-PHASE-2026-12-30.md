# Rapport de phase — préparation technique gratuite (30 déc. 2026)

Suite du rapport correctif accepté (`RAPPORT-CORRECTIF-2026-12-30.md`, commit
`2571558`). Branche `arena/99928e98-saas-ugc`, PR #101 (non fusionnée). Aucune
génération payante, aucun débit de crédits, aucun statut falsifié, aucun
déploiement final pendant cette phase. Commit de phase : `7438f9f` (local,
non poussé).

**Verdict inchangé : PAS ENCORE PRÊT pour le lancement commercial.** Le blocage
unique reste la validation réelle payante, non autorisée. `verified = 0`,
`operational = 0`, `studio_runtime_jobs = 0` à ce jour.

## Point 1 — Audits gratuits étendus (136 → 148 modèles uniques OK)

Méthode inchangée : salves ≈ 12 espacées via la tâche worker `audit_quotes`
(`estimate-cost` seuls, `matrix` + `variants`), jamais de génération.

| Salve | Modèles | Directs OK | Corrigés (plafond mesuré) puis ré-audit OK |
|---|---|---|---|
| Historique | 124 uniques | 124 | happywan (28,4625 USD), trainer (10 USD) |
| `other` n°1 (ids pg_net 147284–147295, 147298–147302) | 12 | 7 | 5 : kling-4.5-ref→video 2,46→**11,07** ; magi-2-spicy ×3 0,50→**3,00** ; magi-2.5-image→video 0,50→**3,00** |
| `other` n°2 (ids 147331–147342, 147351–147358) | 12 | 4 | 8 : magi-2.5-ref/t2v 0,50→**3,00** ; muse-video-2 i2v/ref/t2v/extend 0,45→**2,70** ; muse-video-2 ref/t2v « cheap » 0,225→**1,35** |

- **Couverture : 148 modèles uniques `ok=true` au dernier audit**, sur
  **943 prêts techniques**. Reste **792 prêts `metered` non audités**, dont
  **47 `other`** (72 prêts `other` − 25 audités : `openai-whisper` + 12 + 12).
- Classe de défaut récurrente confirmée : les plafonds historiques ne couvraient
  que la configuration minimale ; seuls 2/27 lignes matrix passaient avant
  correction sur les modèles vidéo longs. Correction type : plafond := max
  mesuré, crédits := formule unique sur le min mesuré, `credit_pricing` source
  `estimate_cost_2026-12-30`, garde `max_cost_usd < nouveau`, statuts inchangés,
  puis ré-audit de confirmation (13 modèles corrigés cette phase, 0 ligne KO
  après correction).
- Aucun `429` fournisseur sur les salves de 12. Aucun modèle forcé sans mesure.

## Point 2 — Modèles non tarifés : RÉSOLU (tarif fournisseur fiable existant)

Les trois modèles — `add-image-watermark`, `add-video-watermark`,
`gemini-omni-character` — déclaraient un coût officiel **nul** (probes pg_net
200 : `cost = 0.0` USD, stratégies `watermark-free` /
`gemini-omni-character-cost`, endpoint d'estimation déclaré). Ils restaient
`Non tarifé` à cause d'une **divergence de garde SQL** : la section 5 de la
migration lot 16 (`20261121000000_studio_family_policy_lot16.sql`, validateur
acceptant le tarif nul prouvé) n'a jamais été appliquée en base — seule
`20261120210000_studio_runtime_prepare` l'est — alors que tout le reste du
dispositif `free` y est présent (colonne `billing`, contraintes
crédits/plafond assouplies, `studio_prepare_runtime` gère `free`).

Correction : migration ciblée `20261229200000_studio_free_pricing_validator_fix`
(appliquée ; validateur lot 16 réappliqué à l'identique). Tests du validateur :
free complet accepté, free sans stratégie refusé, coût nul sans `billing`
refusé, metered inchangé. Puis rafraîchissement des fiches (id 147319) :
30/30 sauvés, 0 échec, **runtime 940 → 943 prêts, 0 refus**
(`provider_pricing_missing` disparu).

Résultat sur les 3 modèles : fiche `ok` (200), `provider_pricing` publié tel
que déclaré (coût 0, `billing=free`, stratégie nommée), configuration
`credits=0`, `max_cost_usd=0`, `billing=free`, `enabled=true`, `verified_at`
toujours NULL. **Aucun prix fictif.** Le chemin commercial continue de refuser
tout gratuit : `studio_runtime_issue_quote` et `studio_runtime_start` exigent
`billing='metered'` et un coût > 0, et le cœur Edge n'expose comme
`operational` qu'un `metered` vérifié — inchangés. Les 3 modèles sont donc des
prêts techniques à tarif nul déclaré, pas des modèles opérationnels.

Bonus : les 2 autres fiches coût-nul (`gemini-omni-audio`, `suno-voice-clone`)
sont récupérées et tarifées `free` ; leur intégration reste `blocked` (motifs
préexistants, hors scope). **Fiches détaillées en erreur : 0.**

Correctif Edge associé (local, non déployé) : l'audit interne accepte désormais
`free` seulement si le coût mesuré est exactement nul (les 3 audits ids
147322–147324 mesurent bien 0 USD mais verdict `COST_INVALID` par l'ancien
Edge déployé). Le devis et le cache devis sont **restaurés à l'identique**
(refus du gratuit sur le chemin commercial). Le verdict `ok` des 3 modèles
sera effectif au redéploiement groupé ; leur coût nul est déjà consigné.

## Point 3 — Épinglage Edge

- Loader `business-grow` ré-épinglé sur le commit du bundle à jour (`2571558`,
  bundle 120 993 caractères, SHA-256 `7d347469…` inchangé — déterminisme du
  générateur revérifié, seul `loader.ts` diffère). `business-grow-loader` :
  **11/11 vert** (était 6/11).
- `edge-pin-reachable` : **18/20**. Les 2 échecs restants concernent uniquement
  `business-grow` (commit épinglé non ancêtre de `main` + artefact plus récent
  dans `main` : `7666b56`). C'est la situation documentée pré-fusion
  (« attendus », `docs/deployment-artefacts-edge.md`) : elle se résorbe par la
  stratégie A (merge commit classique de la PR #101) au déploiement groupé,
  sans redéploiement si le loader alors déployé épingle déjà ce commit. Aucun
  ré-épinglage sur branche ne peut la résorber plus tôt.

## Point 4 — Interface admin

- Test composant `tests/admin-catalogue-commercial.test.tsx` **exécuté : 4/4**
  (trois statuts précis sans jamais déclarer opérationnel un non-vérifié,
  fournisseur/type/capacités déclarées/crédits estimés affichés, bandeau des
  15 catégories dont `3d` fermée, publication interdite sur sélection
  non vérifiée).
- La session admin réelle n'a toujours pas été touchée (un seul admin système
  autorisé par la base) ; le parcours reproductible est prêt pour la session
  réelle au déploiement groupé.

## Point 5 — Business Grow / Agent IA / Connect

- Chaîne Agent→Studio toujours conforme (inspection du tour précédent,
  inchangée) : découverte filtrée serveur, devis via l'action `quote` seule,
  erreurs serveur propagées telles quelles, aucune promesse de génération non
  validée. Le bundle ré-épinglé contient la consigne `PAID_VALIDATION_PENDING`.
- Aucun changement de code Agent/Connect cette phase.

## Tests (cette phase)

- `typecheck:edge` vert ; typecheck client inchangé.
- Suite `tests/studio-*` : 738 passed, 1 failed — l'échec = le test de phase 2
  verrouillant l'ancien refus gratuit de l'**audit** ; test mis à jour sur la
  politique exacte ci-dessus et revérifié **30/30**.
- `tests/admin-catalogue-commercial.test.tsx` : 4/4.
- `tests/business-grow-loader.test.ts` : 11/11. `tests/edge-pin-reachable.test.ts` :
  18/20 (2 échecs attendus pré-fusion, voir point 3).

## Reste à faire

1. **Continuer les salves gratuites** ≈ 12 espacées : 47 `other` restants,
   puis les autres catégories (792 prêts `metered` non audités au total).
   Corriger chaque plafond au max mesuré + ré-audit, sans jamais toucher aux
   statuts.
2. **Déploiement groupé (autorisation conjointe)** : push de la branche,
   redéploiements Edge (`studio-runtime` handler corrigé, `business-grow`
   loader ré-épinglé), vérification fumée, ré-audit des 3 modèles `free`,
   fusion **merge commit** de la PR #101 (stratégie A → `edge-pin-reachable`
   20/20 attendu), déploiement Netlify.
3. **Validations réelles payantes** : étape séparée, sur décision explicite —
   inchangée. Aucun modèle ne sera présenté comme opérationnel commercialement
   avant une validation réelle réussie et sa publication.
