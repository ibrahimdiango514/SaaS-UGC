# SORAHNEX Studio — bascule contrôlée, phase 2

Branche : `feat/studio-runtime-moteur-unique`. Aucune migration appliquée, aucun
déploiement, aucun cron ni secret modifié, `reelora-video` intact.

## 1. Corrections livrées

| Sujet | Fichier | Effet |
|---|---|---|
| Structures de plans absentes | `supabase/migrations/20261208090000_studio_plan_family_restore.sql` | Crée les 5 tables, les règles, les quotas et toutes les RPC `studio_*plan*` attendues par le handler |
| Offres payantes uniquement | `supabase/migrations/20261208100000_studio_paid_plans_only.sql` | Désactive `free`, supprime ses droits et les crédits offerts, prépare `allowed_plans` avec `studio`/`pro`/`enterprise` |
| Attestation d'accès MuAPI | `supabase/migrations/20261208091000_studio_access_attestation.sql` + `supabase/functions/studio-runtime/access.ts` + tâche worker `access` | Décision par modèle à partir du catalogue **authentifié**, preuve conservée, aucun modèle vérifié sans preuve |
| Protections financières | `supabase/migrations/20261208092000_studio_runtime_financial_guards.sql` | Verrou d'activation en base, bornes de budget, lectures de dépense et détection d'anomalies de grand livre |
| Écran de génération | `src/studio/runtime/{schema,client,StudioRuntimeGeneration}.tsx` | Tableaux de paramètres, devis invalidé au moindre changement, expiration, anti double-clic, restitution correcte |
| Validation réelle | `scripts/studio-runtime-validation.mjs` | Parcours devis → réservation → suivi → résultat, bloqué sans `--confirm-spend` |

## 2. Ordre d'application obligatoire

1. **Migrations** (une fois autorisées) : `20261208090000`, puis `20261208091000`, puis `20261208092000`.
   La troisième ajoute un déclencheur : une configuration ne peut plus passer à
   `enabled = true` sans accès `available`, `verified_at` à jour, prix, plans et
   limite globale active. L'ordre des corrections d'administration devient donc :
   plans → accès → validation → limites → activation.
2. **Attestation d'accès** : appeler la tâche worker, jamais depuis le navigateur.
   ```bash
   curl -sS "$SUPABASE_URL/functions/v1/studio-runtime" \
     -H "Content-Type: application/json" \
     -H "x-reelora-worker-token: $WORKER_TOKEN" \
     -d '{"action":"worker","task":"access"}'
   ```
   Elle exige `MUAPI_API_KEY`, lit `GET https://api.muapi.ai/api/v1/models` avec la
   clé, puis marque chaque modèle `available` / `unavailable`. Aucune configuration
   n'est activée. En cas d'erreur réseau : aucun changement.
3. **Matrice des plans** : lecture `admin_plan_matrix`, propositions
   `admin_plan_proposals`, approbation explicite `admin_plan_approve` (note
   obligatoire pour les nouvelles familles), réglage fin `admin_plan_family` /
   `admin_plan_quota`. Chaque décision recalcule `allowed_plans` des modèles
   concernés sans les activer.
4. **Limites** : `admin_limits` (bornes 0–10 000 USD, activation impossible avec
   0 USD).
5. **Validation technique** puis activation de 2–3 modèles seulement, avec
   `scripts/studio-runtime-validation.mjs` en mode répétition, puis avec
   `--confirm-spend`.

## 3. Décisions qui nécessitent ton accord

### 3.1 Offres réelles — aucun plan gratuit

**Règle commerciale définitive : SORAHNEX ne propose aucun plan gratuit.** La base
contient trois offres payantes et un plan `free` hérité, qui n'est plus une offre
depuis la migration `20261208100000_studio_paid_plans_only.sql`.

| Offre | Clé technique | Prix | Crédits/mois | Vidéos/mois | Scripts/mois | Prompts/mois | Avatars | Projets |
|---|---|---|---|---|---|---|---|---|
| Studio | `studio` | 15 000 XOF | 120 | 20 | 80 | 60 | 5 | 15 |
| Pro | `pro` | 45 000 XOF | 400 | 80 | 400 | 300 | 20 | 60 |
| Entreprise | `enterprise` | sur devis (0 en base) | 0 inclus, sur mesure | 1000 | 5000 | 5000 | 100 | 500 |

`enterprise` n'est pas gratuit : son prix est `0` en base parce qu'il est établi
sur devis. Aucun tarif, nom ou quota n'a été inventé ou modifié.

**Packs de crédits** (`ugc_app_settings.studio_pricing_config`, affichés par
`studio_credit_grid`) :

| Pack | Clé technique | Prix | Crédits |
|---|---|---|---|
| Essentiel | `creator` | 5 000 XOF | 50 |
| Créateur (recommandé) | `pro_creator` | 15 000 XOF | 150 |
| Studio | `studio_business` | 35 000 XOF | 350 |

Recharge libre : 5 000 à 350 000 XOF, pas de 1 000. Valeur : 100 XOF par crédit,
marge cible 60 %, coût de traitement 0,01 USD, 620 XOF/USD. Ce sont les valeurs
réelles de la configuration, pas de nouvelles propositions.

**Matrice `allowed_plans`** : uniquement `studio`, `pro` et `enterprise`. Les
droits sont dérivés des quotas déjà approuvés (`script`, `prompt`, `video`,
`image`, `export`) ; les familles nouvelles restent `approved = false`. Les
configurations existantes reçoivent ces trois clés, sans activation ni
changement de validation.

**Neutralisation du plan `free`** :

- `ugc_plans.free` passe à `active = false` ; la ligne est conservée pour ne pas
  casser les abonnements historiques et les audits ;
- aucune ligne `free` dans `studio_plan_families` / `studio_plan_quotas`, et un
  déclencheur refuse toute réinsertion (`free_plan_not_offered`) ;
- le bonus d'inscription (`signup_bonus`, 9 crédits) est désactivé ; la valeur
  reste en base pour l'historique ;
- les replis `free` de `reelora_consume_quota`, `studio_runtime_quotas` et
  `studio_runtime_access` sont supprimés : sans abonnement payant actif, la RPC
  lève `subscription_required` ;
- le bootstrap peut encore créer une ligne d'abonnement `free` pour compatibilité
  interne, mais elle n'ouvre ni crédit, ni quota, ni accès Studio.

**Impact à valider** : trois comptes ont aujourd'hui un abonnement `free` actif.
Après application, ils perdent l'accès Studio et les quotas. Aucune conversion
automatique vers une offre payante n'est faite : il faut soit les contacter pour
souscrire, soit accepter qu'ils restent sans accès Studio.

**Cohérence crédits / vidéos** : `studio` = 120 crédits pour 20 vidéos, soit 6
crédits par vidéo en moyenne ; `pro` = 400 pour 80, soit 5. Les modèles coûtent
de 1 à 189 crédits : le quota vidéo est un plafond, mais les crédits s'épuisent
avant sur les modèles chers. Aucun prix ni quota n'a été changé ; c'est un point
commercial à confirmer, pas une correction automatique.

### 3.2 Quotas des familles nouvelles

Les propositions dérivées (jamais appliquées) sont : audio et voix = 2 × le quota
vidéo, musique / 3D / LoRA = 1 ×, outils = 5 × avec minimum 5. Elles restent
`approved = false` tant que tu ne les approuves pas. Recommandation : commencer
par audio et voix uniquement, sur `studio` et `pro`.

### 3.3 Valeurs financières recommandées (non appliquées)

| Paramètre | Valeur actuelle | Recommandation de départ |
|---|---|---|
| `studio_runtime_limits.enabled` | `false` | `true` seulement après les étapes 2–4 |
| `daily_usd` | `0` | **20 USD** pour la première semaine, puis 50 USD |
| Coût fournisseur maximal des modèles ouverts | jusqu'à 56,10 USD | **≤ 2 USD** par génération au lancement |
| Concurrence par utilisateur | 3 (code) | conserver 3 |
| Devis | expiration serveur | conserver ; l'interface bloque un devis expiré |
| Plafond par modèle | `max_cost_usd` | conserver, contrôlé à chaque devis et à chaque résultat |

## 4. Ce qui reste bloqué

- Aucune migration n'est appliquée : les tables de plans et les RPC restent
  absentes en production jusqu'à ton autorisation.
- Aucun modèle n'est `available` : l'attestation doit être exécutée après
  déploiement de la fonction (interdit sans ton accord).
- `studio_prepare_runtime` et `studio_prepare_runtime_batch` restent absents en
  production. Ils ne sont pas nécessaires pour les 858 configurations déjà
  chiffrées, mais le seront pour intégrer de nouveaux modèles : migration de
  suivi à prévoir.
- Les générations réelles n'ont pas été lancées : aucun jeton utilisateur, aucune
  autorisation de dépense.
- Le bundle `reelora-video.edge.js` n'a pas été touché : le retrait de l'ancien
  moteur reste hors périmètre de cette phase.

## 5. Vérifications exécutées

```bash
npm run typecheck        # OK
npm run typecheck:edge   # OK
npx vitest run tests/studio-runtime-*.test.*
```
