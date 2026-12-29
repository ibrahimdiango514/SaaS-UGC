# Cartographie technique et plan de développement — Plateforme Business Pro SORAHNEX

Cartographie réalisée sur le code réel de la branche `arena/99928e98-saas-ugc` (PR #101), avant le Lot 1.
Principe directeur : **rien n'est reconstruit là où l'existant fonctionne** ; les lots ci-dessous comblent les écarts mesurés entre l'existant et la vision (agent généraliste outillé, tâches visibles, fichiers/voix, Studio dans le chat, connecteurs réels).

---

## 1. Cartographie de l'existant

### 1.1 Business Grow (frontend)
- **Shell** : Centre de pilotage + **18 fonctionnalités** (CRM, Devis & factures, Modèles de messages, Répondre d'abord, Tournée, Rendez-vous, Parrainage, Veille, Sentinelle, Accords, Prix de revient, Litiges, Dossier finançable, Ruptures, Déstockage, Production, Fournisseurs, Caisse, Preuves, Conformité, Carnet — catégories Vendre / Trésorerie & marges / Stock & production / Confiance & contrôle).
- **Données** : `useBusinessGrowData` charge des magasins `RecordCollection` scopés workspace (CRM, ventes, finance, catalogue, cash…) via l'Edge `business-grow` (`modules.records`, catégories `bg_module_*` + `bg2_*`). Isolation : chaque lecture/écriture est scopée `workspace_id`, vérifiée côté serveur (RPC `bg_list/create/update/delete_scoped_module_record`, verrou `bg_lock_workspace_access`).
- Les écrans livrés et validés en navigateur : documents (devis→commande→facture→paiement), sorties de stock à l'émission, encaissement Sentinelle, modèles de messages (11 scénarios × 3 canaux), suivi des devis sans réponse + relances journalisées, accords échelonnés, relances impayés, veille, échéances/conformité, litiges, preuves, caisse.

### 1.2 Agent IA actuel (frontend)
- `src/businessgrow/AgentIA.tsx` (~830 lignes) : **serveur d'abord** (`conversations.*`, `messages.send` avec polling de réponse), **repli local déterministe** `moteurLocal.ts` (~520 lignes, intentions codées sur données réelles) quand aucun fournisseur n'est disponible — jamais de réponse inventée, mode local explicitement affiché.
- **Propositions d'actions** : le modèle propose, l'utilisateur confirme (`executer.ts` exécute réellement via les magasins, `journalApi.ts` journalise ; `executee` seulement avec écriture réelle prouvée).
- Historique des conversations (`HistoriqueAgent.tsx`), mémoire agent, rapports agent (`agent.report`).
- Parcours Studio P3 : brief + script 4 temps → confirmation → demande Studio (RPC, 0 crédit) → prompt pré-rempli dans le Studio → retour avec média réel rattachable (campagne/message). **Aucun devis de crédits présenté dans le chat avant génération** : le coût n'est connu que dans l'outil vidéo.

### 1.3 Edge `business-grow` (le backend agent)
- ~4 000 lignes (`index.ts` store SQL, `handler.ts` ~35 actions, `providers.ts`, `intelligence.ts`, `diagnostics.ts`).
- **Fournisseurs multi-modèles par registre DB** `saas_business.ai_providers` (aucune liste en dur) : `callProvider`, routage par rôle (`business_advisor`, `business_analysis`…), préférences de routage, quota, `models.list`, `providers.verify` (sonde réelle), journalisation AI CORE.
- **`messages.send`** : instruction système construite (mémoire consentie + contexte entreprise + **instantané diagnostic chiffré** injecté + mémoire agent recherchée), images vision (`parseImageInputs`), idempotence, brouillon/réponse asynchrone relue par le frontend.
- **Outils actuels (propositions uniquement)** : le modèle émet des **blocs JSON cachés** dans sa réponse texte ; `extractToolProposals` les parse → exécutions persistées (`workspaces`/conversations scopées) → approbation utilisateur (`tools.resolve`, transaction SQL `bg_agent_resolve_scoped_tool`) → exécution frontend ou SQL. Outils : `propose_memory_save`, `propose_action_plan`, `propose_campaign_brief`, `handoff_ugc_brief`, `request_connector_read`, `propose_business_action` (9 actions métier : créer facture/devis, modifier facture, planifier relance, créer tâche, ajouter contact, ouvrir litige, enregistrer paiement, préparer message). **Aucun outil de lecture dynamique** : le modèle ne peut pas interroger les données à la demande (« cherche ce client, donne-moi ses créances »), il reçoit un instantané figé dans le prompt.
- Tâches/autonomie : `agent.task.propose`, `automation.task.confirm`, `agent.journal`, `agent.autonomy.get/set` existent côté handler+SQL.

### 1.4 Moteur IA central partagé (`_shared/ai-core` + `vyora-ai`)
- Un seul protocole (`openai` chat/completions) construit depuis le registre ; routeur avec **capacités** (le routeur connaît déjà la capacité `tools`), secours plafonné, journalisation, estimation de coût.
- `vyora-ai` expose `complete` (messages system/user/assistant) utilisé par Grow via le moteur central ; les réponses sont **texte seul** aujourd'hui (pas de `tool_calls` remontés).
- Adaptateur pur testable (`buildRequest`/`parse`), fetch injecté.

### 1.5 Studio
- Génération vidéo via Edge `reelora-video` (+ worker), demandes de contenu (`contentRequests`, RPC `reelora_*`), quota/crédits serveur (`reelora_quota_status`, débit à la génération), devis exact **dans l'outil vidéo** (bannière handoff vérifiée P3). Le chat Grow sait préparer et suivre, pas chiffrer avant envoi.

### 1.6 Connect / Zernio / boutiques / MCP
- Edge `sorahnex-connect` (index+logic, ~1 430 lignes) **préparée, non déployée** ; migrations `20261228230000` (phase 0) et `20261228240000` (Zernio) **non appliquées** ; secret `ZERNIO_API_KEY` présent, `ZERNIO_WEBHOOK_SECRET` absent. Décision antérieure maintenue : aucune assertion « connecté » tant que ce n'est pas réellement établi.
- Edges existantes : `store-connect`, `store-import`, `storefront`, `universal-catalog`, `mcp-client`, `vyora-mcp`, `vyora-ai-providers`, `vyora-provider-discovery/health`. Migrations connecteurs/boutiques/MCP présentes dans l'historique (2026-11-17 → 2026-12-28), statuts variables documentés dans `docs/MIGRATIONS_STATUS.md`.

### 1.7 Base de données et permissions
- Schéma `saas_business` ; RLS + fonctions `security definer` avec `search_path=''`, verrou workspace (`bg_lock_workspace_access` : propriétaire ou membre owner/admin/editor en écriture), journaux d'activité, RPC scopées par workspace.
- Migrations préparées non appliquées connues : `20261229090000` (partages sécurisés — **application refusée par l'utilisateur pour l'instant**), `20261228230000/240000` (Connect/Zernio — gelées).

---

## 2. Écarts mesurés avec la vision

| # | Vision | Existant | Écart |
|---|--------|----------|-------|
| E1 | Modèle généraliste, outils natifs dynamiques | Boucle serveur complète mais outils proposés via **blocs JSON dans le texte**, lus en écriture seulement | Pas d'appels d'outils natifs (`tool_calls`), pas de lectures à la demande → le modèle raisonne sur un instantané figé |
| E2 | Tâches visibles (recherche, outil, résultat, erreur, reprise) | Exécutions persistées + propositions confirmables ; frontend en **polling aveugle** (4×900 ms) sans cartes d'étapes | Pas de progression visible ni d'historique d'exécution lisible dans le chat |
| E3 | Fichiers photo/PDF/Word/Excel dans le chat | **Images** : backend prêt (`parseImageInputs`, options client `images`), frontend absent ; documents : pièces jointes sur écrans métier, pas dans le chat | Pas d'analyse de fichiers dans la conversation |
| E4 | Micro + transcription | Absent partout (commentaire explicite dans `src/ai/Composer.tsx`) | À construire (Web Speech API, états gérés, échec explicite) |
| E5 | Studio dans le chat avec coût confirmé avant génération | Handoff + suivi réels (P3), coût seulement dans l'outil vidéo | Pas de devis crédits ni de confirmation de coût dans le chat |
| E6 | 18 fonctionnalités « outil professionnel » complet | Parcours principaux réels et validés ; profondeur inégale par écran (CRUD/historique/Erreurs variables) | Passe de finalisation feature par feature (Lot 4) |
| E7 | Centre de pilotage fiable | Indicateurs calculés des données réelles (Sentinelle, alertes) | Graphiques interactifs + briefing quotidien à consolider (Lot 4) |
| E8 | Zernio/réseaux/boutiques réels | Code Connect préparé, **non déployé, migrations non appliquées**, webhook secret absent | Préparation + vérification (Lot 6) ; activation **uniquement sur autorisation explicite** |
| E9 | Multi-fournisseurs sans reconstruction | **Déjà en place** (registre DB + routeur + protocoles) | À conserver tel quel ; le Lot 1 s'y branche |
| E10 | Recherche web de l'agent | Aucun outil web ; `request_connector_read` existe comme proposition | Outil de recherche à brancher quand un fournisseur/endpoint est autorisé (Lot 5, dépend d'une clé/endpoint réel) |

---

## 3. Architecture cible

```
┌─ Frontend Agent (AgentIA) ────────────────────────────────┐
│  Conversation premium (noir/cyan) · cartes d'étapes/tâches │
│  Pièces jointes (photo/PDF/Excel…) · micro (transcription) │
│  Confirmations explicites (coût, écritures sensibles)      │
└──────────────┬───────────────────────────────▲─────────────┘
               │ messages.send (outils natifs)  │ exécutions/statuts (tools.list)
┌─ Edge business-grow ───────────────────────┴─────────────┐
│  Boucle agent : modèle ⇄ outils (≤ N tours)               │
│  • Lectures scopées workspace (exécutées serveur, RLS)    │
│  • Propositions d'écriture → approbation → exécution      │
│  • Journal d'exécution vérifiable · mémoire consentie     │
└──────────────┬─────────────────────────────────────────────┘
               │ complete(outils)
┌─ AI CORE central (registre DB, routeur, secours, journal) ─┐
│  Fournisseurs interchangeables — aucun nom en dur          │
└─────────────────────────────────────────────────────────────┘
        ▲ réutilise : magasins scopés · Studio (devis+demandes)
          · Connect/MCP (capacités réelles déclarées) · quota
```

Principes non négociables (repris de la demande §9) : isolation workspace vérifiée **avant chaque outil** ; lecture libre scopée, écriture sensible **confirmée** ; le modèle ne prétend jamais un succès non vérifié (résultats d'outils = source de vérité) ; secrets uniquement côté Edge/registre.

---

## 4. Lots de développement

Chaque lot : code réel + tests unitaires/intégration + parcours navigateur + distinction mocké/réel + bilan écrit. **Aucune migration appliquée, aucun déploiement, aucune publication** sans autorisation explicite par lot.

### Lot 1 — Boucle d'outils native, lectures dynamiques, cartes d'exécution, photos
- **Objet** : `tool_calls` natifs OpenAI de bout en bout (ai-core → vyora-ai → providers → handler) ; catalogue d'outils versionné dans `intelligence.ts` (propositions existantes converties en fonctions + **lectures** `lire_enregistrements` (catégories en liste blanche) et `rechercher_contact`, exécutées serveur via les RPC scopées, tours plafonnés) ; fusion des appels natifs de proposition au pipeline d'approbation existant (compatibilité ascendante : les blocs texte restent parsés) ; frontend : cartes d'étapes/exécutions (statuts réels via `tools.list`), pièce jointe photo (redimensionnement client → vision existante).
- **Dépendances** : E9 (registre) en place. **Migrations** : aucune.
- **Risques** : régression du flux propositions (mitigée : chemin legacy inchangé si `tool_calls` absents ; tests de parité existants) ; modèles sans support tools (le routeur choisit les capacités ; repli texte sinon).
- **Acceptation** : avec un faux fournisseur de test, une demande « cherche le client X et ses factures » produit une lecture réelle puis une réponse fondée ; une écriture reste une proposition confirmable ; navigateur : cartes visibles, photo jointe analysée (mock), repli local inchangé.

### Lot 2 — Documents et voix dans le chat
- Pièces jointes PDF/Excel/Word : extraction texte client (librairies déjà présentes : pdf, xlsx…) → jointes au message comme contexte borné et **signalé** ; capacités vision pour images déjà en Lot 1.
- Micro : `SpeechRecognition` avec détection de support, états (écoute/transcription/erreur), insertion dans la saisie ; aucun envoi audio vers un serveur sans consentement explicite.
- **Migrations** : aucune (extraction client). **Acceptation** : PDF/Excel fournis en test navigateur → informations retrouvées dans la réponse ; micro simulé/dégradé proprement si indisponible.

### Lot 3 — Studio dans le chat avec devis de crédits confirmé
- Outil agent : préparer le brief (P3) → **devis serveur réel** (même tarification que l'outil vidéo) présenté dans le chat (modèle, paramètres, crédits) → confirmation explicite → création de la demande Studio existante → suivi (`listStudioContentRequests`) → vidéo affichée dans le chat (aperçu/téléchargement/enregistrement campagne existant).
- **Dépendances** : Lot 1 (outils), RPC quota existantes. **Migrations** : aucune visée. **Acceptation** : aucun crédit débité avant confirmation (vérifié au magasin mocké + code) ; annulation propre possible.

### Lot 4 — Finalisation des 18 fonctionnalités + Centre de pilotage
- Passe feature par feature : parcours complet CRUD pertinent, erreurs explicites, historique, responsive, liens CRM croisés, boutons tous réellement branchés ; pilotage : indicateurs cohérents vérifiés contre les données, graphiques interactifs, briefing quotidien fondé sur les modules (réutiliser le diagnostic serveur existant).
- **Dépendances** : aucune pour les écrans ; pilote par vagues (Documents déjà finalisé ; Sentinelle/Accords/Litiges ; Stock/Production/Fournisseurs ; CRM/Tournée/Rendez-vous/Parrainage ; Veille/Dossier/Caisse/Preuves/Conformité/Carnet).
- **Acceptation** par vague : harnais navigateur par axe + checklist « aucun bouton décoratif ».

### Lot 5 — Tâches de fond, reprise et recherche web
- Journal de tâches lisible (étapes persistées via les exécutions existantes), interruption/reprise quand le fournisseur le permet, enchaînement d'outils sans validation par étape pour les lectures.
- Recherche web : **dépend d'un endpoint/clé réel autorisé par l'utilisateur** ; en attendant, l'outil `request_connector_read` et les signaux de veille existants couvrent le besoin sans simuler le web.
- **Migrations** : seulement si une table de tâches durable s'avère nécessaire (préparée, application sur autorisation).

### Lot 6 — Connect, Zernio, boutiques et services (préparation)
- Vérification du code `sorahnex-connect` et des parcours (connexion, statut, déconnexion, sync, publication, suivi) **en tests locales uniquement** ; connecteurs API/OAuth/MCP existants (`store-connect`, `vyora-mcp`, `mcp-client`) cartographiés par capacité réelle.
- **Activation (déploiement Edge + migrations + secret webhook) uniquement sur autorisation explicite**, plateforme par plateforme. Aucun statut « connecté » sans établissement réel.

---

## 5. Gouvernance

- Branche unique `arena/99928e98-saas-ugc`, PR #101 ; les quatre artifacts protégés ne sont jamais touchés ; commits par lot.
- Migrations **préparées ≠ appliquées** : chaque fichier nouveau dira son statut ; l'application reste une décision explicite lot par lot.
- Tests : unitaires sur la logique pure (outils, boucle, tarifs), intégration handler avec fournisseur factice injecté, navigateur avec magasin mocké — **les tests sur backend réel ne sont annoncés que s'ils ont réellement tourné**.
- Qualité visuelle (Lot 1+ frontend) : noir profond/blanc/cyan, cartes d'exécution sobres et animées discrètement, états vides/erreur toujours explicites, mobile d'abord vérifié.

## 6. État d'avancement

- **Lot 1** : en développement dans cette session (voir bilan `docs/validation-agent-outils-natifs/` à sa livraison).
- Lots 2–6 : à suivre dans l'ordre, chacun avec son bilan ; le plan ci-dessus fait foi pour l'enchaînement.
