# Validation fonctionnelle Business Grow 2 — préparation des décisions B1, B2 et PR

*28 décembre 2026 — document de préparation. Rien de ce qui suit n'a été appliqué
en production : aucune migration exécutée, aucune fusion, aucun déploiement.
Les vérifications ont été faites en lecture seule sur le projet Supabase réel
(`xbuuhfwobrafcbgtdgjx`).*

Sections : [1. Blocage B1](#1-blocage-b1--catégories-bg2_rejetées-en-production) ·
[2. Les 18 fonctionnalités](#2-les-18-fonctionnalités--état-réel) ·
[3. B2 Temps réel préparé](#3-b2--solution-temps-réel-préparée-non-appliquée) ·
[4. Organisation de la PR #98](#4-organisation-de-la-pr-98--proposition) ·
[5. Décisions demandées](#5-décisions-demandées)

---

## 1. Blocage B1 — catégories `bg2_*` rejetées en production

### 1.1 Catégories exactes concernées

Les 9 catégories créées par la reconstruction (constantes `BG2_CATEGORIES`,
`src/businessgrow/model.ts`) :

| Catégorie | Fonctionnalité |
|---|---|
| `bg2_incoming_requests` | Répondre d'abord |
| `bg2_cash_closings` | Caisse sous contrôle |
| `bg2_proofs` | Coffre-fort de preuves |
| `bg2_tour_visits` | Tournée commerciale |
| `bg2_payment_schedules` | Accords échelonnés |
| `bg2_appointments` | Rendez-vous tenus |
| `bg2_production_days` | Production du jour & pertes |
| `bg2_vehicle_logs` | Carnet véhicule |
| `bg2_referrals` | Parrainage mesuré |

### 1.2 Règle actuelle qui les rejette (vérifiée en production)

La fonction déployée `saas_business.bg_module_validate` (622 caractères,
inspectée le 28/12/2026) impose :

```sql
IF p_category IS NULL OR p_category !~ '^bg_module_[a-z0-9_]{2,60}$' THEN
  RAISE EXCEPTION 'invalid module category' USING ERRCODE = '22023';
END IF;
```

`bg_module_validate` est appelée par **toutes** les fonctions scopées de
lecture et d'écriture (`bg_list_scoped_module_records`,
`bg_create_scoped_module_record`, mises à jour, suppressions) : une
catégorie `bg2_*` est donc rejetée en lecture comme en écriture. Preuve
d'exécution du 28/12/2026 : `bg_module_validate('bg2_proofs', '{}')` →
`22023: invalid module category`.

Recherche d'exhaustivité du même jour : seules **deux** fonctions déployées
contiennent ce motif restrictif — `bg_module_validate` et
`bg_journal_append` (dans la clause de nettoyage du champ `categorie` du
journal, où une catégorie `bg2_*` serait silencieusement transformée en
`NULL`). **Correctif de terrain (28/12/2026, application autorisée)** : le
test d'écriture réel a révélé un troisième rejeteur que la recherche dans
les fonctions ne pouvait pas voir — la contrainte de table
`module_records_category_check`, porteuse du même motif (erreur `23514` à
l'insertion). La migration appliquée l'élargit dans le même mouvement ;
recherche en base complète : aucune autre contrainte ne contient ce motif.
B1 couvre donc trois objets : les deux fonctions et la contrainte.

### 1.3 Modification précise proposée

Fichier préparé (non appliqué) :
`supabase/migrations/20261228120000_business_grow_bg2_categories.sql`.
Changement unique, dans les deux fonctions :

```diff
- '^bg_module_[a-z0-9_]{2,60}$'
+ '^(bg_module_[a-z0-9_]{2,60}|bg2_[a-z0-9_]{2,60})$'
```

Tout le reste est identique au corps déployé : contrôle d'objet JSON,
taille maximale 20 000 octets, mêmes codes d'erreur (`22023` catégorie ou
JSON invalide, `22001` trop volumineux), `bg_journal_append` recréée à
l'identique hormis ce motif.

### 1.4 Contrôles d'isolation et de sécurité qui restent actifs

La migration B1 ne touche à **aucun** mécanisme d'isolation :

- RLS **activée et forcée** sur `module_records` (inchangée) ;
- politique historique `owner_module_records` pour le seul rôle `bg_owner`
  (inchangée) ; le rôle `authenticated` n'en est pas membre (vérifié) et
  n'a toujours aucun accès direct à la table — tout passe par l'Edge ;
- chaque fonction scopée appelle toujours `bg_require_workspace` /
  `bg_lock_workspace_access` avant toute lecture ou écriture
  (`bg_can_workspace` : propriétaire de l'espace ou membre, avec rôle
  `owner/admin/editor` exigé pour écrire — définition déployée relue) ;
- filtres `user_id + workspace_id + catégorie` inchangés ;
- validation de catégorie toujours fermée (deux préfixes obligatoires,
  longueur bornée), JSON objet obligatoire, taille plafonnée ;
- déduplication par clé et plafond de 500 enregistrements par
  catégorie/espace inchangés ;
- journal de l'agent : énumération de statuts toujours imposée en SQL.

### 1.5 Tests d'isolation et de non-régression

Tests **déjà exécutés** sur le projet réel (lecture seule, 28/12/2026) :

| Test | Résultat |
|---|---|
| `bg_list_scoped_module_records(⟨utilisateur aléatoire⟩, ⟨espace aléatoire⟩, 'bg_module_crm_contacts')` | `42501: workspace access denied` — un inconnu ne liste rien |
| `bg_module_validate('bg2_proofs', '{}')` | `22023: invalid module category` — B1 confirmé en production |

Tests existants dans le dépôt : `tests/sql-function-contract.test.ts`
(contrat de `bg_can_workspace` : retour booléen, variantes lecture/écriture),
`tests/business-grow-edge.test.ts`, `tests/migration-agent-*.test.ts`.

Protocole à exécuter **au moment de l'application autorisée** (avec deux
comptes/utilisateur de test dédiés, jamais avec des données d'entreprise) :

1. Avant migration : répéter les deux probes ci-dessus (référence).
2. Appliquer la migration.
3. Validation : `bg_module_validate('bg2_proofs','{}')` passe ;
   `bg2_x` (suffixe trop court), `BG2_proofs`, `bg2_`, `bg_evil`, catégorie
   vide restent rejetées (`22023`) ; charge > 20 000 octets → `22001` ;
   `bg_module_crm_contacts` toujours acceptée.
4. Isolation bout en bout via l'Edge (JWT réel) : l'utilisateur A crée une
   fiche `bg2_proofs` dans son espace ; l'utilisateur B (autre espace) la
   liste → liste vide ; A liste en forçant l'`workspaceId` de B → `42501` ;
   accès PostgREST direct avec le JWT de A → aucune ligne (aucune politique
   `authenticated` avant B2).
5. Nettoyage des fiches de test ; suite de tests du dépôt verte
   (309 fichiers / 4 523 tests aujourd'hui).

### 1.6 Procédure de retour arrière

Restaurer les corps d'origine (textes exacts relevés en production le
28/12/2026). Pour `bg_module_validate` :

```sql
CREATE OR REPLACE FUNCTION saas_business.bg_module_validate(p_category text, p_data jsonb)
 RETURNS void LANGUAGE plpgsql STABLE SET search_path TO 'pg_catalog'
AS $function$
BEGIN
  IF p_category IS NULL OR p_category !~ '^bg_module_[a-z0-9_]{2,60}$' THEN
    RAISE EXCEPTION 'invalid module category' USING ERRCODE = '22023';
  END IF;
  IF p_data IS NULL OR jsonb_typeof(p_data) <> 'object' THEN
    RAISE EXCEPTION 'module data must be a json object' USING ERRCODE = '22023';
  END IF;
  IF pg_column_size(p_data) > 20000 THEN RAISE EXCEPTION 'module data too large' USING ERRCODE = '22001'; END IF;
END $function$;
```

Pour `bg_journal_append` : remettre le motif d'origine
`'^bg_module_[a-z0-9_]{2,60}$'` dans la clause `categorie` (corps sinon
inchangé, cf. migration d'origine `20261126120000`). Pour la contrainte de
table :

```sql
alter table saas_business.module_records
  drop constraint module_records_category_check,
  add constraint module_records_category_check
  check (category ~ '^bg_module_[a-z0-9_]{2,60}$');
```

**Condition de sécurité du retour** : la validation s'applique aussi en
lecture. Un retour arrière effectué *après* que des fiches `bg2_*` réelles
existent rendrait ces fiches illisibles via les fonctions scopées (les
données ne seraient pas détruites, mais inaccessibles). Le retour est donc
sûr immédiatement après application, avant usage réel ; au-delà, exporter
d'abord les lignes `bg2_*` concernées.

---

## 2. Les 18 fonctionnalités — état réel

Lecture : « Opérationnelle » = le chemin complet (écran → Edge v53 → SQL
scopé) fonctionne contre la production avec ses catégories déjà autorisées.
La production contient aujourd'hui **0 ligne** de `module_records` : les
écrans opérationnels s'affichent donc vides mais corrects, en attendant la
saisie réelle. « Démo » = les captures de `docs/captures-business-grow/`
(jeu fictif local, mention visible sur chaque image).

| # | Fonctionnalité | État en production | Config. externe | Démo |
|---|---|---|---|---|
| 1 | Répondre d'abord | **Bloquée B1** (`bg2_incoming_requests`) | Non (capture déclarative) | Oui |
| 2 | Sentinelle trésorerie | Opérationnelle* | Non | Oui |
| 3 | Caisse sous contrôle | **Bloquée B1** (`bg2_cash_closings`) | Non | Oui |
| 4 | Coffre-fort de preuves | **Bloquée B1** (`bg2_proofs`) | Non | Oui |
| 5 | Tournée commerciale | **Bloquée B1** (`bg2_tour_visits`) | Non (lien Maps manuel) | Oui |
| 6 | Rupture zéro | Opérationnelle | Non | Oui |
| 7 | Accords échelonnés | **Bloquée B1** (`bg2_payment_schedules`) | Non | Oui |
| 8 | Prix de revient réel | Opérationnelle | Non | Oui |
| 9 | Dossier finançable | Opérationnelle | Non | Oui |
| 10 | Rendez-vous tenus | **Bloquée B1** (`bg2_appointments`) | Non (confirmation WhatsApp préparée) | Oui |
| 11 | Déstockage des dormants | Opérationnelle | Non | Oui |
| 12 | Production du jour & pertes | **Bloquée B1** (`bg2_production_days`) | Non | Oui |
| 13 | Carnet véhicule | **Bloquée B1** (`bg2_vehicle_logs`) | Non | Oui |
| 14 | Parrainage mesuré | **Bloquée B1** (`bg2_referrals`) | Non | Oui |
| 15 | Fiabilité fournisseurs | Opérationnelle | Non | Oui |
| 16 | CRM intelligent | Opérationnelle | Non | Oui |
| 17 | Briefing quotidien | **Partiellement bloquée** (alertes demandes/RDV vides + bandeau d'erreur sur ces collections ; le reste fonctionne) | Non | Oui |
| 18 | Business Intelligence | Opérationnelle | Non | Oui |

\* Sentinelle : projection et leviers fonctionnent ; son bouton
« Mettre en place des accords » écrit en `bg2_payment_schedules`, donc
bloqué par B1 (l'action seule, pas l'écran).

**Aucune fonctionnalité n'est « uniquement démo » dans le code** : les 18
tournent sur les mêmes `module_records` en démo et en réel. En pratique
aujourd'hui, les 9 bloquées (+ 2 éléments du briefing) ne peuvent *montrer
des données* que dans les captures de démonstration, puisque la production
rejette leurs écritures.

### Clarification : 13 opérations annoncées vs 9 fonctionnalités bloquées

Les « 13 opérations » de l'agent sont 13 **noms** dans `HANDLERS_BG2`,
dont 5 sont des alias d'une même opération. Les 8 opérations distinctes
couvrent 8 des 9 fonctionnalités bloquées :

| Noms acceptés | Opération distincte | Fonctionnalité |
|---|---|---|
| `capturer_demande`, `creer_demande` | Capturer une demande | #1 Répondre d'abord |
| `planifier_rendez_vous`, `creer_rendez_vous` | Planifier un rendez-vous | #10 Rendez-vous tenus |
| `planifier_visite`, `ajouter_visite_tournee` | Ajouter une visite | #5 Tournée commerciale |
| `enregistrer_production` | Enregistrer une production | #12 Production |
| `archiver_preuve`, `enregistrer_preuve` | Archiver une preuve | #4 Coffre-fort |
| `cloturer_caisse`, `enregistrer_cloture` | Clôturer la caisse | #3 Caisse |
| `enregistrer_trajet` | Enregistrer un trajet | #13 Carnet |
| `noter_parrainage` | Noter un parrainage | #14 Parrainage |

La 9ᵉ fonctionnalité bloquée (#7 Accords échelonnés) n'a **aucun**
gestionnaire agent : elle se crée depuis l'écran Sentinelle / Accords.
« Exécutable » décrit le code (confirmation → écriture réelle via Edge) ;
tant que B1 n'est pas appliquée, ces écritures sont rejetées en production,
alors que les fiches socle sur catégories `bg_module_*`
(`creer_tache`, `ajouter_contact`, `planifier_relance`, `ouvrir_litige`)
sont, elles, déjà exécutables en production.

Configuration externe : aucune des 18 n'exige un service externe. Deux
périmètres distincts, hors liste : les réponses conversationnelles libres
de l'agent exigent un fournisseur IA configuré côté Edge ; les envois
WhatsApp restent préparés manuellement (pas d'API, par conception).

---

## 3. B2 — solution Temps réel préparée (non appliquée)

Fichier préparé : `supabase/migrations/20261228130000_business_grow_realtime.sql`
(ne pas appliquer sans autorisation).

**Pourquoi c'est nécessaire alors que la relecture 45 s existe déjà** :
la relecture (25 collections relues toutes les 45 s par utilisateur
connecté, plus à chaque retour de focus) garantit l'actualisation mais
avec jusqu'à 45 s de délai, une charge constante proportionnelle au nombre
d'utilisateurs connectés, et un coût données/batterie permanent — sensible
en contexte mobile africain. Le Temps réel ne pousse que les changements
réels, filtrés par espace, avec une latence immédiate : travail simultané
de plusieurs employés sans attendre le prochain passage. Le filet 45 s
est conservé tel quel : B2 l'améliore, il ne le remplace pas.

**Contenu préparé** : `REPLICA IDENTITY FULL` (le filtre client porte sur
`workspace_id`, colonne non primaire : sans identité complète, les
événements UPDATE/DELETE ne laissent pas évaluer le filtre) ; ajout de la
table à la publication `supabase_realtime` (aujourd'hui absente — vérifié) ;
politique SELECT `authenticated` strictement alignée sur les filtres
applicatifs (`user_id = auth.uid()` + espace membre via enveloppe
`bg_is_my_workspace` dérivant l'utilisateur du JWT — `bg_can_workspace`
n'a pas d'EXECUTE pour `authenticated`, ACL vérifiée, et lui en accorder
un créerait un oracle d'appartenance sur des tiers). Aucune politique
d'écriture ajoutée ; `anon` toujours sans accès ; historique `bg_owner`
inchangé. Retour arrière documenté dans l'en-tête de la migration
(les clients retombent sur le filet 45 s, aucune donnée touchée).

État actuel vérifié : `relreplident = 'd'` (défaut) sur `module_records`.

---

## 4. Organisation de la PR #98 — proposition

Contenu actuel (13 commits au-dessus de `a85b1a36`, 96 fichiers) :

| Groupe | Commits |
|---|---|
| Outillage Edge/MCP | `3b3e4d3` ré-épinglage · `96c02ab` test d'épinglage · `7756ca2` retrait outil boutique MCP · `f344943` outils MCP métier |
| Études/docs | `21760bb` encaissement marchand · `05d88fe` · `8d72c3f` · `1d8e885` · `78626ee` · `18ebfc3` conception |
| Reconstruction BG2 | `b191d1a` · `cd3828d` phase qualité · `2b3ee0a` validation · `2026060` restauration artifacts |

**Fichiers protégés** : un `git add -A` du commit `cd3828d` avait embarqué
des régénérations d'une ligne (suite de tests) sur 3 des 4
`artifacts/*.html`. Le commit `2026060` les a restaurés à l'identique de la
base : **diff base→HEAD sur `artifacts/` vérifié vide**. Le 4ᵉ fichier
(`business-grow-assistant.html`) n'a jamais divergé. Toute organisation
ci-dessous conserve ce résultat.

**Proposition de découpage (à autoriser séparément — non exécutée)** :

1. **PR « chore(edge) »** — ré-épinglage des loaders + test d'épinglage +
   retrait de l'outil boutique MCP natif. Indépendante du reste.
2. **PR « docs »** — études et conception (les 6 commits documentaires).
3. **PR « feat(business-grow) »** — reconstruction, phase qualité,
   validation (dont migrations B1/B2 **préparées, non appliquées**).
   À fusionner après application autorisée de B1 (sinon la PR livrerait
   9 écrans incapables d'écrire en production).
4. **Hors PR** : l'application des migrations B1 puis B2, chacune sur
   autorisation explicite distincte, dans cet ordre.

Risques du découpage : recréer des branches/PR par cherry-pick (travail
supplémentaire, revue à refaire) ; dépendances douces entre groupes
(f344943 touche aux outils métier BG2). **Alternative sans risque** :
conserver la PR #98 unique, la renommer (titre actuel obsolète, il ne
mentionne que le ré-épinglage), et ne la fusionner qu'après B1 appliquée.
Les deux options gardent `artifacts/*.html` intacts.

---

## 5. Décisions demandées

1. **B1** : autoriser l'application de
   `20261228120000_business_grow_bg2_categories.sql` en production
   (protocole de tests §1.5, retour §1.6) ?
2. **B2** : autoriser, séparément et ensuite, l'application de
   `20261228130000_business_grow_realtime.sql` ?
3. **PR #98** : découpage en 4 PRs (§4) ou PR unique renommée ?
4. **Chantier ultérieur optionnel** : inscrire les 8 opérations bg2 au
   registre socle de l'agent (outils officiels proposables par l'agent
   conversationnel + journal structuré complet), avec redéploiement Edge.

*Aucune de ces décisions n'est requise pour conserver l'état actuel :
Business Grow reste en l'état validé, sans fusion ni déploiement.*
