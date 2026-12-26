# RAPPORT — Finalisation Business Grow (Growth OS)

**Date** : 2026-12-25. **Branche** : `arena/e59c6467-saas-ugc`.
**Point de départ audité (état d'origine)** : `d2902d2` (merge PR #96).
**Périmètre** : `/app/business` — tous les modules, tous les parcours, statut,
isolation, quotas IA, persistence, permissions.

---

## 1. Cartographie complète

### 1.1 Architecture

- `/app/business/*` — `BusinessGrowWorkspace` (route pour tous les `business/*`),
  qui délègue à un module Growth OS dérivé de l'URL (`growthOsModuleFromPath`).
- `/app/business/modules` + `/app/business/modules/:moduleKey` — catalogue de
  21 modules métier (générique, partagé par `bg_module_*`).
- `/app/business/abonnement` — formule SORAHNEX Grow (recommandation de prix,
  cashless quand facturation désactivée).
- `/app/agent/*` — espace Agent IA autonome (Conversation · Historique ·
  Capacités), en propre au-dessus de Grow ; **accessible uniquement par la route**
  sans aucun lien dans la navigation (voir §4).
- `/app/agent` et `/app/business/assistant` — même `BusinessAssistant`, même
  socle, même entreprise. Deux surfaces distinctes pour le même usage.

### 1.2 Les 28 modules Growth OS (ordre de navigation)

| Module | Fichier(s) | Statut audit |
|---|---|---|
| Vue générale | `os/GrowthOsOverview`, `BriefingDuJour` | ✅ Calculs réels (CRM + finance), alertes, exports CSV |
| Rapports et analyses | `os/GrowthOsOverview` (`GrowthOsReports`) | ✅ Conversion, encaissements, retards, exports |
| CRM | `crm/CrmWorkspace`, `crm/CrmPanels` | ✅ Contacts, doublons, score, segments, impor/export CSV |
| Pipeline commercial | `crm/CrmWorkspace` (onglet pipeline, lockTab) | ✅ Opportunités, étapes, prévisions |
| Ventes et facturation | `sales/SalesWorkspace`, `sales/document` | ✅ Devis/commandes/factures reliés au CRM |
| Relances | `finance/relances`, `os/RecouvrementWorkspace` | ✅ Séquence progressive de relance |
| Tâches et activités | `crm/CrmWorkspace` (onglet tasks) | ✅ Création/édition/clôture de tâches |
| Produits et stock | `catalog/CatalogWorkspace` | ✅ Catalogue + mouvements + alertes de stock |
| Achats et fournisseurs | `suppliers/SuppliersWorkspace` | ✅ Fournisseurs, commandes, réceptions, dépenses |
| Rentabilité et fuites | `catalog/RentabiliteWorkspace` | ✅ Marge réelle, ventes à perte, fuites |
| Vitrine commerciale | `storefront/StorefrontWorkspace` + `pages/BoutiquePublic` | ✅ Catalogue publié, prévisualisé et partagé publiquement (fragment d'URL) + demandes de commande |
| Finance | `finance/FinanceWorkspace` | ✅ Créances, paiements, soldes, échéances |
| Trésorerie et dépenses | `cash/CashWorkspace` | ✅ Encaissements réels, dépenses, solde, prévisions |
| Recouvrement | `finance/RecouvrementWorkspace` | ✅ Priorités, promesses, litiges, risques |
| Litiges et contestations | `finance/LitigesWorkspace` | ✅ Dossiers, preuves, réponse préparée |
| Assistant IA | `BusinessGrowWorkspace.AssistantView` (+ `BusinessAssistant`) | ✅ AI Director (rôle/routage), quota, historiques, outils d'action |
| Historique de l'agent | `agent/HistoriqueAgent` | ✅ Journal persistant, exécution réelle (Valider écrit la fiche métier), refus et annulation sûrs (voir §4) |
| Automatisations | `automation/AutomationWorkspace` | ✅ Signaux, règles, actions confirmées |
| Marketing et fidélisation | `marketing/MarketingWorkspace` | ✅ Campagnes, segmentation, messages, média rattaché |
| Messages préparés | `marketing/MessagesWorkspace` | ✅ Modèles par situation, canaux (email/WhatsApp), pas d'envoi |
| Veille marché | `growth/VeilleWorkspace` | ✅ Concurrents (mémoire + import CSV), signaux, synthèse |
| Du chiffre à la vidéo | `growth/BriefStudioWorkspace` | ✅ Brief Studio UGC (sans débit), récupération + bibliothèque Studio |
| Contexte entreprise | `BusinessGrowWorkspace.CompanyContextView` | ✅ Marques, produits, brief produit |
| Échéances et conformité | `compliance/EcheancesWorkspace` | ✅ Dates et rappel, sans conseil fiscal/juridique |
| Mémoire métier | `BusinessGrowWorkspace.MemoryView` | ✅ Mémoire métier consentie, profil, import historique |
| Services IA | `BusinessGrowWorkspace.ProvidersView` | ✅ Fournisseurs, routage, quotas, vérification |
| Contrôle IA | `BusinessGrowWorkspace.AiControlCenterView` | ✅ Mémoire agent, consentement, routage sauvé |
| Intégrations | `IntegrationsCenter` (via `business/api`) | ✅ Connecteurs, refus d'abonnement affiché honnêtement |

### 1.3 Compte, quotas, abonnement

- `/app/parametres` — profil, mot de passe, entreprise, marques, produits,
  membres, santé — **global à l'application** (hors Growth OS). ✅
- `/app/credits` (Studio) — **Studio uniquement** ; aucun crédit ni quota
  partagé avec Grow. ✅
- `/app/business/abonnement` — formules prévues, **facturation désactivée**,
  aucun prix affiché, aucun paiement déclenchable tant que le serveur ne
  confirme pas la facturation. ✅
- `/app/agent/*` — espace Agent IA (verrouillé si abonnement Grow insuffisant,
  affichage honnête côté client — décision server-side). ⚠️ voir §4.

---

## 2. Vérifications de sécurité et d'isolation

- **Isolation** : `businessGrowApi` scoping via `workspaceId` sur **chaque**
  lecture/écriture (`listModuleRecords`, `createModuleRecord`,
  `updateModuleRecord`, `deleteModuleRecord`, `listConversations`,
  `listMessages`, `listIntegrations`, `getQuota`, `getRouting`, etc.).
- **Server-side** : toutes les mutations passent par l'Edge Function
  `business-grow`. Le serveur fait foi (RLS + `saas_business`).
- **Abonnement** : `vyora_import_connect_access()` est la seule règle
  d'accès (affichage client, décision serveur).
- **Quotas IA** : `BusinessQuotaStatus` affiché (unités disponibles/réservées,
  quota mensuel, période). Pas de débit côté client.
- **Studio** : la génération reste dans Studio (devis avant débit) ; Grow ne
  déclenche aucune génération ni aucun débit — seuls les liens de récupération
  et la bibliothèque lisent des créations existantes.

---

## 3. Correction apportée dans cette pass

| # | Problème | Action | Statut |
|---|---|---|---|
| 1 | L'espace Agent IA (`/app/agent/*`) était servi par la route mais **inatteignable depuis la navigation** | Câblé depuis le module Assistant IA de Growth OS (lien « Espace Agent complet ») | ✅ test ajouté |
| 2 | Badge latéral « Modules métier » figé en dur à « 21 » contre 13 outils + 4 fondations = 17 modules | Badge dérivé du registre réel (`MODULE_DEFINITIONS.length + FOUNDATION_MODULES.length`) | ✅ test ajouté |
| 3 | Vitrine commerciale : « Copier le lien » préparait une URL morte (`/boutique/<slug>` sans page publique servie) | Page publique `/boutique/:slug` réelle (`pages/BoutiquePublic`) : vitrine publiée encodée dans le fragment, identité, coordonnées et produits visibles affichés, état de rupture propre | ✅ tests ajoutés (modèle, page, flux de publication) |
| 4 | L'agent IA n'exécutait rien : « Valider » journalisait un statut sans rien écrire | Chemin d'exécution câblé : `construireFiche` mappe chaque outil → enregistrement réel (tâche/contact/relance/litige), écriture dédupliquée (`agent:journal:{id}`), transition du journal (`executee` / `validee` acceptation-seule), contrôle d'existence des créances au clic. `enregistrer_paiement` n'écrit PLUS de fiche validée — l'action réelle passe par Finance | ✅ tests ajoutés (`agent-executer` 7/7, `agent-history-validation` 11/11) |
| 5 | `enregistrer_paiement` créait un paiement « validé » sans vérification métier | Acceptation-seule : l'action réelle se fait dans Finance, après `validatePayment` — aucun paiement interprété comme reçu par l'agent | ✅ test ajouté |
| 6 | L'annulation d'une action réécrivait l'historique sans confirmation | Annulation en deux temps : clic puis confirmation avant suppression | ✅ test ajouté |
| 7 | Le lien de la vitrine était potentiellement trop long pour la messagerie, sans avertissement | Seuil de 2 000 caractères avec bloc d'avertissement et toast honnête à la copie ; message explicite que le lien est une photographie | ✅ tests ajoutés |

---

## 4. Limites et points restants

### 4.1 ✅ Résolu dans cette pass

- ✅ **L'espace Agent IA n'était accessible depuis aucune navigation.**
  → Câblé depuis le module Assistant IA de Growth OS. Voir la ligne n°1.
- ✅ **L'agent IA n'exécutait aucune action réelle.**
  → `Valider` écrit désormais l'enregistrement métier réel (tâche/contact/
    relance/litige) et journalise la transition ; `Refuser` refuse ; l'annulation
    conserve sa route — et exige une confirmation explicite avant de supprimer
    la fiche métier. Les outils acceptation-seule (facture/devis/message/
    paiement) ne créent pas de fiche : les montants relèvent de Finance.
- ✅ **La vitrine n'est pas une vraie page publique.**
  → Le lien partageable encode la photographie de la vitrine publiée dans le
    fragment d'URL (jamais transmis au serveur, zéro risque). Les limites sont
    documentées honnêtement (`docs/VITRINE-ARCHITECTURE.md`) : liens non
    révocables, non traçables, non actualisables ; URL longues tronquées.
    La solution persistante est proposée sans nouvelle instance Supabase/Netlify.
- ✅ **Le partage de la vitrine était un bouton sans effet.**
  → Page publique réelle (`/boutique`, `/boutique/:slug`), sans backend dédié :
    la vitrine publiée transite dans le fragment d'URL qui n'est jamais envoyé
    au serveur. L'état « publié » est un état persisté par entreprise ; la
    dépublication le retire, et un lien déjà transmis conserve sa charge (limite
    honnête, même que les documents partagés).

### 4.2 Point de vigilance (non bloquant)

- `/app/agent/*` et `/app/business/assistant` proposent la **même** brique
  `BusinessAssistant`. Deux surfaces, même socle — c'est un choix assumé (le
  sélecteur d'espace `SpaceSwitcher` et le Layout excluent l'Agent Space comme
  troisième espace).
- Les 4 fichiers `artifacts/*.html` non commités restent exclus du merge.

### 4.3 Ce qui reste hors de portée des restrictions

- **Déploiement Netlify** : non déclenché.
- **Facturation SORAHNEX Grow** : non activée (`billing_enabled`,
  `subscription_sales_enabled` = false).
- **Génération payante / crédits / paiements** : aucun.
- **0 modèle vérifié** dans le catalogue (0 activé). L'agent n'exécute aucune
  action qui nécessite un modèle vérifié sans confirmation explicite.

---

## 5. Bilan final

- **Tests** : suite complète (320 fichiers) — voir le log de fin de run.
- **Typecheck** : vert.
- **Build** : vert (`npm run build`).
- **PR** : à créer depuis la branche `arena/e59c6467-saas-ugc`.

*RAPPORT-GROW-FINALISATION.md — finalisation du Growth OS, sans déploiement.*
