# SORAHNEX Studio — bascule contrôlée, phase 2

Branche : `feat/studio-runtime-moteur-unique`. Aucune migration appliquée, aucun
déploiement, aucun cron ni secret modifié, `reelora-video` intact.

## 1. Corrections livrées

| Sujet | Fichier | Effet |
|---|---|---|
| Structures de plans absentes | `supabase/migrations/20261208090000_studio_plan_family_restore.sql` | Crée les 5 tables, les règles, les quotas et toutes les RPC `studio_*plan*` attendues par le handler |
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

### 3.1 Correspondance des offres

La production contient quatre plans : `free` (« Découverte »), `studio`, `pro`,
`enterprise`. Les noms Starter / Pro / Business n'existent pas en base.

| Ta nomenclature | Plan technique | Conséquence |
|---|---|---|
| Starter | `studio` (recommandé) ou `free` | `studio` : 120 crédits, 20 vidéos/mois. `free` : 9 crédits, 1 vidéo/mois |
| Pro | `pro` | 400 crédits, 80 vidéos/mois |
| Business | `enterprise` | 0 crédit inclus, 1000 vidéos/mois |

Décision attendue : Starter = `studio` ou `free` ? Le nom affiché peut rester
« Starter » sans renommer la clé technique.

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
