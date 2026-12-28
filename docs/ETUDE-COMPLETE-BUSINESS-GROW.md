# Étude complète Business Grow — inventaire, audit, 15 opportunités et recommandation

*28 décembre 2026. Phase d'analyse uniquement : aucun module modifié, aucun développement commencé, aucune suppression.*
*Documents sources : audit du code (`src/business/`, Edge `business-grow`, MCP), inventaires antérieurs du dépôt, recherches marché citées avec dates. Limite transverse rappelée à chaque partie : la base de production contient **0 enregistrement métier** à ce jour — les états décrivent le code, pas un usage réel.*

**Échelle d'état** : **Opérationnelle (code)** = câblée interface → Edge → base, avec tests · **Partielle** = boucle volontairement ou matériellement incomplète · **Expérimentale** = cadre prêt, usage à prouver · **Non opérationnelle** = abandonnée / jamais servie.

---

# PARTIE A — INVENTAIRE EXHAUSTIF DES FONCTIONNALITÉS EXISTANTES

## A0. Socle transverse

- **Espaces d'entreprise multiples et isolation** — Rôle : une entreprise = un périmètre étanche. Actions : bascule d'espace, contrôle serveur `bg_can_workspace` (lecture/écriture) sur chaque opération. État : **Opérationnelle**. Dépendances : toutes. Valeur : confiance multi-entreprises.
- **Persistance générique `module_records`** — toutes les données métier sont des JSONB catégorisés (`bg_module_…`) via l'action Edge `modules.records` (list/create/update/delete, clés de déduplication `dedupeKey`, relecture serveur après écriture — une réponse perdue n'est jamais un succès). État : **Opérationnelle**. Valeur : socle unique et auditable ; limite : la même réalité peut être saisie dans deux catégories (voir Partie B, fusions).
- **Discipline multi-devises et montants inconnus** — jamais de somme entre devises ; inconnu affiché « — », jamais 0. État : **Opérationnelle** (transverse aux modèles). Valeur : des chiffres crédibles.
- **Exports CSV** — contacts, opportunités, tâches, créances, paiements, retards, produits, mouvements, dépenses, campagnes, commandes d'achat. État : **Opérationnelle**.
- **Imports CSV** — contacts (devinette de mapping), produits (mapping + doublons), dépenses (`analyserCsvDepenses`). État : **Opérationnelle**.
- **Interface mobile responsive** (suite dédiée `business-grow-mobile`). État : **Opérationnelle**.

## A1. Pilotage

- **Vue générale** (`os/GrowthOsOverview.tsx`) — Rôle : l'essentiel du jour sans naviguer. Actions : KPIs CRM/Finance, centre d'action (`buildActionCenter`), alertes, exports rapides. État : **Opérationnelle**. Dépendances : CRM, Finance, Catalogue. Valeur : réflexe d'ouverture.
- **Rapports et analyses (déterministes)** (`GrowthOsReports`) — buckets d'ancienneté des créances, encaissements mensuels, rapport de retards exportable. État : **Opérationnelle**. Dépendances : Finance.
- **Briefing du jour** (`os/BriefingDuJour.tsx` + `agent/socle/briefing.ts`) — 3 priorités maximum issues des données réelles, bouton « l'agent s'en occupe » qui *prépare* une action dans le journal (rien ne s'exécute). État : **Opérationnelle**. Dépendances : agent (journal/outils), Finance, CRM. Valeur : transformer les chiffres en actions du jour.
- **Rapports IA de l'agent** (`agent/AgentReports.tsx`, actions `agent.report/list/delete`, montés dans l'écran Assistant) — 6 types (santé, commercial, financier, clients, récupération, opérations), période réglable (30 jours par défaut), sauvegarde, téléchargement, actions « proposer une tâche » / « demander à l'assistant ». État : **Opérationnelle sous réserve d'un fournisseur IA configuré** (chaque génération consomme du crédit fournisseur). Dépendances : moteur IA, tous les modules lus. Valeur : lecture commentée, avec recommandations.

## A2. CRM et relation client

- **Contacts** (`crm/CrmPanels.tsx`, `CrmWorkspace.tsx`) — fiches prospect/client/partenaire/fournisseur, statuts (actif/inactif/archivé), téléphones/e-mails normalisés et comparés (`normalizePhone`, `phonesMatch`), **segments** CRUD, **détection de doublons + fusion** (`detectDuplicates`, `mergeContactData`), filtres, gabarits de message (`renderTemplate`), boutons **WhatsApp (`whatsappLink`)** et e-mail (`mailtoLink`) depuis la fiche, exports CSV. État : **Opérationnelle**. Dépendances : pipeline, ventes, finance, marketing (segments). Valeur : fichier client propre, dédupliqué, actionnable.
- **Score et priorité des contacts** (`scoreContact`) — score commercial calculé et explicable, réutilisé par l'onglet Pilote. État : **Opérationnelle**.
- **Pipeline commercial** — opportunités (8 étapes : nouveau → contacté → qualifié → besoin → proposition → négociation → gagné/perdu), valeur estimée, prévisions, exports. État : **Opérationnelle**. Dépendances : devis (Ventes), tâches. Valeur : suivre les prospects jusqu'à la signature.
- **Tâches et activités** — types appel/WhatsApp/e-mail/rendez-vous/démonstration/relance/proposition/suivi ; statuts, priorités, agenda, retards. État : **Opérationnelle**. Dépendances : automatisations, briefing, agent.
- **Onglet Pilote** (`crm/PilotePanel.tsx`) — prochaine action obligatoire par contact, classement par urgence réelle ; « Préparer » écrit une proposition dans le journal de l'agent. État : **Opérationnelle**.

## A3. Ventes et facturation

- **Devis** — statuts brouillon/envoyé/accepté/refusé/expiré/converti, expiration calculée (`quoteIsExpired`), conversion en commande. État : **Opérationnelle**. Dépendances : CRM, Catalogue.
- **Commandes** — brouillon/confirmée/en préparation/expédiée/livrée/annulée, conversion en facture. État : **Opérationnelle** (statuts administratifs uniquement : aucun suivi de livreur ni de tournée).
- **Factures** — lignes avec remises/taxes, totaux multi-devises séparés, statuts dont partiellement payée/en retard, conversion automatique en créance Finance (`invoiceToReceivableData`), vue de solde (`computeInvoiceView`). État : **Opérationnelle**.
- **Documents commerciaux** (`sales/document.ts`) — rendu imprimable (PDF navigateur) en FR/EN/ES/AR, **lien de partage** encodé dans le fragment d'URL (jamais envoyé au serveur) avec bouton « Copier le lien de partage », statut « vu » à l'ouverture du lien (honnêtement libellé « lien ouvert », pas « lu »). État : **Opérationnelle**.
- **Paiement en ligne** — **Non opérationnelle** : étude d'architecture seulement (`docs/PAIEMENT-MARCHANDS-BOUTIQUES.md`), aucun prestataire branché.

## A4. Finance, relances, recouvrement, litiges

- **Tableau de bord Finance** — KPIs créances/encaissements. État : **Opérationnelle**.
- **Créances** — solde recalculé depuis les paiements validés ; un paiement ne peut dépasser le solde (`validatePayment`, `computeReceivableView`) ; statuts complets dont litige. État : **Opérationnelle**. Dépendances : factures (A3).
- **Paiements** — méthodes espèces/mobile money/virement/carte/chèque/autre, annulation contrôlée (`validateCancellation`), **reçu de paiement généré** (`buildReceipt`). État : **Opérationnelle**.
- **Échéancier (onglet Finance)** — regroupement des créances par horizon (aujourd'hui/semaine/mois/futur/retard, `scheduleBucket`). État : **Opérationnelle** — c'est une *vue* des échéances, pas un plan de paiement négocié.
- **Promesses de paiement** — échéance, statut réel (respectée/non respectée/reprogrammée/annulée), rapprochement à la créance. État : **Opérationnelle**.
- **Séquence de relances** (`finance/relances.ts`) — 4 étapes (rappel doux → ferme → mise en demeure → contentieux) calculées sur échéance + historique ; gabarits par étape (`renderRecoveryTemplate`) ; liens **WhatsApp (`recoveryWhatsappLink`) et `mailto:` présents dans l'onglet Recouvrement de Finance** ; relance enregistrée → la séquence avance, anti-doublon. État : **Partielle** : aucun envoi par l'application (le lien ouvre l'outil de l'utilisateur — choix assumé et documenté) et pas de journal unifié du canal utilisé.
- **Écran Relances dédié** (`RecouvrementWorkspace`, navigation « Relances ») — même séquence rendue actionnable, mais par **copier ou `mailto:`** (pas de lien WhatsApp dans cet écran-ci). État : **Partielle** — doublon de surface avec l'onglet Recouvrement de Finance, capacités différentes (voir Partie B).
- **Risque de recouvrement** (`computeRecoveryRisk`) — catégories faible → critique par créance. État : **Opérationnelle**.
- **Litiges** (`finance/litiges.ts`, `LitigesWorkspace`) — dossiers, échéances, preuves rassemblées, réponse préparée ; aucun conseil juridique. État : **Opérationnelle** (préparation de dossier).
- **Reçu fournisseur** (`suppliers/buildReceipt`) — bon de réception. État : **Opérationnelle** (voir A6).

## A5. Trésorerie

- **Encaissements réels** — uniquement les paiements Finance validés non annulés (une facture n'est jamais de la trésorerie). État : **Opérationnelle**.
- **Dépenses** — engagée/payée/annulée, récurrence (mensuelle/trimestrielle/annuelle, `nextRecurrenceDate`), catégories, import CSV, détection de dépenses inhabituelles (`detectUnusualExpenses`), flux mensuel, validation (`validateExpense`). État : **Opérationnelle**.
- **Prévision 4/8/12 semaines** (`cash/prevision.ts`) — créances pondérées par probabilité d'encaissement **affichée**, dépenses attendues, créances non datées signalées à part, actions contre le trou de cash (`actionsContreTrouDeCash`). État : **Opérationnelle** (page consultative ; aucun signal quotidien/push).

## A6. Catalogue, stock, achats, rentabilité

- **Produits et services** — produit/service/numérique, coût/prix/devise, SKU, catégorie, suivi de stock activable, stock initial, seuil d'alerte ; import CSV avec mapping + doublons ; exports. État : **Opérationnelle**.
- **Mouvements de stock** — entrée/sortie/ajustement uniquement ; stock **dérivé** des mouvements (jamais un compteur libre) ; historique auditable ; valorisation (`stockValue`), niveau (`stockLevel`), rupture détectée (`movementIsStockOut`). État : **Opérationnelle**.
- **Retours fournisseur → stock** (`orderReturnMovements`) et **réceptions achats → stock** (`receiptStockMovements`, clés d'idempotence). État : **Opérationnelle**.
- **Fournisseurs et achats** — fournisseurs (statut actif/inactif), commandes d'achat (brouillon/confirmée/reçue partielle/reçue/annulée) réutilisant les lignes de vente, réceptions partielles, dépense créée seulement après confirmation explicite. État : **Opérationnelle**.
- **Rentabilité et fuites** — marge réelle par produit (coût × remises/taxes réelles), produits sans coût affichés « coût inconnu » et comptés, ventes à perte signalées (seulement si coût connu), abonnements/dépenses en doublon (`abonnementsEnDoublon`), fuites détectées (`fuitesDetectees`). État : **Opérationnelle** — analyse *a posteriori* uniquement.

## A7. Conformité

- **Échéances** — dates saisies par l'utilisateur ou repères neutres ; catégories taxes/social/renouvellement/contrat/licence/assurance/autre ; prochaine occurrence et urgence calculées ; refus explicite de tout conseil fiscal/juridique inscrit dans le module. État : **Opérationnelle** (dans sa limite assumée). Aucune notification externe : les échéances se voient dans l'application.

## A8. Intelligence artificielle et agent

- **Assistant conversationnel** — chat relié aux données (cartes de prompts métier pré-remplies : factures à suivre, prospects à relancer, paniers en attente, clients à réactiver, stock & opérations, situation financière), contexte d'entreprise et mémoire consentie transmis au fournisseur choisi, avertissement données sensibles, **aucune action externe automatique**. État : **Opérationnelle sous réserve de fournisseurs IA configurés**. Dépendances : moteur IA (A8 ci-dessous), mémoire, journal, outils.
- **Routage des fournisseurs IA** — sélection auto/manuelle par capacité, fournisseur/modèle préférés, repli autorisé/interdit, vérification par sonde (`providers.verify`), liste des modèles validés, quotas (`quota.status`), historique de requêtes. État : **Opérationnelle**.
- **Diagnostic du moteur IA** — traduction de l'état observé (clé absente, apreuve injoignable…) en phrase actionnable, sans jamais exposer de secret ni d'URL complète. État : **Opérationnelle**.
- **Mémoire métier consentie** — items CRUD + import legacy ; l'assistant ne retient un fait que via l'outil `propose_memory_save`, validé par l'utilisateur dans le chat. État : **Opérationnelle**.
- **Socle agent** — *briefing* (priorités injectées), *injection* de contexte, *journal* (propositions/décisions/actions, append/list/statut, annulation via l'écran Historique), *niveaux* d'autonomie par outil (lecture seule / « je prépare, tu valides » / automatique sur règle écrite nommée ; argent/client/envoi jamais automatiques sur simple réglage). État : cadre **Opérationnel**, niveau « automatique » **Expérimental** (aucun usage réel mesuré).
- **Exécuteur de propositions** — 9 outils dialoguent ; 4 créent des fiches réelles après validation (tâche, contact, relance, litige) ; facture/devis/paiement/message = **acceptation sans écriture** (l'écriture financière se fait dans l'écran dédié après contrôles). État : **Opérationnelle** (gardes volontaires).
- **Historique de l'agent** — chaque proposition, décision et action, avec annulation des entrées exécutées. État : **Opérationnelle**.

## A9. Automatisations

- **Règles sur signaux** — 8 déclencheurs déterministes (tâche en retard, opportunité stagnante, créance en retard, promesse non respectée, devis sans suivi, facture en retard, stock faible, dépense inhabituelle) ; 3 actions confirmées une à une (créer une tâche, préparer une relance, signaler au centre d'action) ; exécutions journalisées et dédupliquées par élément ; audit des règles/exécutions. État : **Partielle** — détection dans l'interface à la demande ; **aucun moteur périodique serveur ni notification** identifié dans le handler.
- **Règles en une phrase** — conversion déterministe phrase → règle structurée ; incomprise ⇒ questions, jamais d'approximation ; seuls les déclencheurs/actions du catalogue réel sont produits. État : **Opérationnelle**.

## A10. Croissance et marketing

- **Campagnes** — par segment CRM, canaux déclaratifs WhatsApp/e-mail/SMS ; message préparé **par destinataire** (`buildRecipients`) avec boutons WhatsApp/`mailto:` dans l'écran ; statuts brouillon/prête/planifiée/terminée/annulée ; **clients inactifs calculés** (`inactiveClients`, sur `lastContactAt` ≥ 60 jours — date déclarée, pas l'historique d'achat) ; résumé + exports. État : **Partielle** — aucun envoi par l'application, résultats non mesurés (pas de retour d'ouverture/réponse).
- **Messages préparés** — 8 situations (devis sans réponse, facture en retard, relance douce, remerciement de paiement, confirmation de commande, excuse de retard de livraison, demande de recommandation, réponse à contestation) FR/EN, remplissage par données réelles, liens `mailto:`/WhatsApp ; préférence documentée pour des modèles relus plutôt que du texte généré. État : **Opérationnelle** comme bibliothèque ; l'envoi reste externe.
- **Veille marché** — concurrents et prix relevés **saisis ou importés en CSV** (`importerConcurrentsCsv`), comparaison de prix, signaux récents, synthèse indiquant ce qui manque ; aucune collecte automatique (limite assumée et écrite). État : **Partielle** (dépend entièrement de la saisie).
- **Brief Studio (« Du chiffre à la vidéo »)** — brief de vidéo UGC construit sur produits vendus et marges connues ; **zéro débit** dans Business Grow (génération dans Studio derrière devis) ; handoff et récupération des créations Studio. État : **Opérationnelle** comme passerelle.

## A11. Modules génériques activables (`/business/modules`)

Moteur déclaratif (champs, statuts, actions rapides par module) rendu par `BusinessModuleWorkspace` ; 4 groupes (revenu, intelligence, opérations, protection) + 4 cartes « fondations » pointant vers les modules dédiés (AI Business Agent → Assistant « Opérationnel » ; Integrations Hub → Intégrations « Fondations » ; CRM intelligent → CRM ; Finances & recouvrement → Finance). Les 13 modules de suivi :

| Module | Rôle déclaré | Champs / actions rapides (relevés) | État |
|---|---|---|---|
| Lead Rescue | prospects à ne pas perdre | 6 champs ; relancer / convertir | Opérationnelle (liste manuelle) |
| Sales Automation | règles de suivi de ventes | 4 champs (délai avant action) | Opérationnelle |
| Customer Recovery | clients à réactiver | 5 champs ; contacté / réactivé | Opérationnelle (manuelle) |
| Payment Recovery | paiements à récupérer | 5 champs ; 2 actions | Opérationnelle (manuelle) |
| Order & Cart Recovery | paniers/commandes en attente | 5 champs ; 2 actions | Opérationnelle (manuelle) |
| Social Growth | présence sociale | 5 champs ; 2 actions | Opérationnelle (suivi déclaré) |
| Smart Inventory | stock intelligent | 6 champs ; 1 action | Opérationnelle (manuelle) |
| Finance Intelligence | lecture financière | 5 champs | Opérationnelle (saisie libre) |
| Operations Manager | opérations quotidiennes | 7 champs ; 1 action | Opérationnelle |
| Customer Support AI | demandes support | 6 champs ; 2 actions | Opérationnelle (suivi) |
| Supplier & Delivery | fournisseurs/livraisons | 4 champs ; 2 actions | Opérationnelle (manuelle) |
| Dispute Shield | litiges | 6 champs ; 2 actions | Opérationnelle (suivi) |
| Revenue Leak Detector | fuites de revenus | 4 champs ; 2 actions | Opérationnelle (suivi) |

L'assistant sait lire plusieurs de ces catégories pour ses prompts métier (A8). Constat structurel : chaque module générique recouvre un module dédié (A2–A6) — voir Partie B.

## A12. Intégrations et plugins externes

- **Importateur de boutiques** — détection de plateforme par empreintes (Shopify, WooCommerce, PrestaShop, Magento, OpenCart, Wix, BigCommerce, Squarespace, Ecwid, Chariow, inconnu) ; accès catalogue public JSON/XML, API officielle autorisée ou HTML selon la plateforme ; gardes réseau strictes (validation d'URL, résolution et contrôle des apreuves, délais, taille bornée, aucune redirection vers un autre hôte, aucun contournement de protection, aucun accès aux commandes/stocks privés/clients de la source) ; plugins dédiés Shopify / WooCommerce / PrestaShop / Chariow (+ pricing) / API personnalisée (sonde + mapping + garde) ; fichiers (CSV/XML) ; normalisation, variantes, matching avec le catalogue existant, aperçu avec prix en unités mineures, import via Edge `store-import`, historique et reprise après interruption ; accès gated par abonnement (`ImportConnectGate`). État : **Opérationnelle** (import ponctuel ; pas de synchronisation récurrente identifiée).
- **Hub d'intégrations** — registre de connexions déclarées/autorisées ; lecture d'un connecteur par l'assistant seulement si la connexion existe et sur demande approuvée (`request_connector_read`). État : **Opérationnelle** (cadre ; la profondeur vit dans les plugins/MCP).
- **Serveur MCP natif SORAHNEX** (`vyora-mcp`) — 17 outils (14 lecture : compte, boutiques, produits/liste/détail, imports, intégrations, projets, générations, historique, contacts, tâches, relances ; 3 écriture sous triple verrou : produit, projet vidéo, tâche métier), OAuth complet, isolation d'espace vérifiée. État : **Opérationnelle** (déployée en production ; test bout-en-bout HTTP par un client réel encore à confirmer hors sandbox).
- **Client MCP externes** (`mcp-client`, pages Connexions / Mes serveurs) — validation d'un serveur MCP tiers, exécution d'outils tiers, historique d'exécutions. État : **Opérationnelle**.
- **Pont Studio/Dashboard** — ports publics (statut, snapshot, tâche IA), isolation `saas_business` / `saas_ugc`. État : **Opérationnelle**.

## A13. Réglages

- **Contexte entreprise** — activité, offre, priorités (injectés dans les prompts et le briefing). **Opérationnelle**.
- **Mémoire métier** — voir A8. **Services IA** — voir A8. **Contrôle IA** — niveaux d'autonomie + consentement mémoire. **Intégrations** — voir A12. **Échéances** — voir A7. État : **Opérationnelle** pour chaque écran.

## A14. Vitrine boutique native (hors inventaire à conserver)

- **Vitrine commerciale** — workspace de gestion, page publique `/boutique/:slug`, Edge `storefront` déployée, 4 tables + bucket en production. État : **Non opérationnelle commercialement** (0 donnée, décision de suppression prise, plan de retrait sécurisé en attente d'autorisation). Aucune dépendance entrante des autres modules.

## A15. Transverse absent (constats, pas des modules)

- **Centre de notifications** : aucun identifié dans le Growth OS (les alertes vivent dans les écrans et le centre d'action de la Vue générale).
- **Rôles employés granulaires / journal d'audit des gestes** : les espaces ont des droits lecture/écriture par espace ; aucun journal d'actions sensibles par personne n'a été identifié.
- **Synchronisation récurrente des boutiques importées** : l'importateur est ponctuel.
- **Envois de messages par l'application** : volontairement absents partout (liens `wa.me`/`mailto:` initiés par l'utilisateur).

---

# PARTIE B — AUDIT : CONSERVER, AMÉLIORER, FUSIONNER, SUPPRIMER ÉVENTUELLEMENT

*Recommandations uniquement — rien n'est supprimé ni modifié. « Supprimer éventuellement » = candidat à arbitrage, pas exécution.*

## B-A. À conserver (utile et correct dans son rôle)

- **Socle `module_records` + Edge `business-grow` + isolation d'espace** : l'infrastructure tient ; c'est elle qui rend les fusions ci-dessous possibles sans réécriture.
- **CRM contacts/pipeline/tâches + score + Pilote + import CSV + anti-doublons** : le cœur relationnel est complet et cohérent.
- **Ventes (devis/commandes/factures) + conversions + documents partageables** : le cycle documentaire est l'atout le plus abouti du produit (lien de partage, « vu », PDF multi-langues).
- **Finance créances/paiements/promesses + discipline de validation + reçu** : la vérité des soldes est bien gardée.
- **Trésorerie (encaissements réels, dépenses, prévision pondérée affichée)** : honnête et calculée sur données réelles.
- **Catalogue/stock par mouvements + achats/réceptions idempotentes** : l'auditabilité du stock est la bonne architecture.
- **Rentabilité et fuites** : le traitement « coût inconnu » visible est exemplaire.
- **Assistant IA + routage fournisseurs + diagnostic moteur + quotas** : la couche IA est sérieuse et administrable sans code.
- **Mémoire consentie + journal de l'agent + historique annulable** : la gouvernance de l'agent est en avance sur beaucoup de produits.
- **Importateur de boutiques (plugins externes)** : la machinerie la plus profonde du produit ; c'est l'incarnation de la stratégie « intégrations externes » — à conserver et à amplifier.
- **MCP natif + client MCP externes + pont Studio** : les canaux d'intégration existent des deux côtés (exposer et consommer).
- **Échéances (rappels de dates)** : utile dans sa limite assumée.
- **Exports CSV partout** : la porte de sortie des données est une fonction de confiance.

## B-B. À améliorer (intéressant, mais le problème utilisateur n'est pas résolu au bout)

1. **Relances / Recouvrement (les deux écrans)** — la séquence calcule juste, les liens WhatsApp existent dans Finance mais pas dans l'écran Relances dédié, et nulle part l'envoi n'est journalisé (date/canal/étape) de façon unifiée. *Amélioration* : surface unique (voir B-C) avec lien WhatsApp 1-clic et journal d'envoi.
2. **Automatisations** — déterministes et bien gardées, mais elles ne tournent que dans l'interface ouverte : pas de tournée serveur, pas de notifications. *Amélioration* : exécution périodique serveur + centre de notifications (le signal « promesse non respectée » ne vaut que s'il arrive le jour J).
3. **Veille marché** — honnête mais dépendante d'une saisie héroïque. *Amélioration* : missions de relevé guidées liées au catalogue (le produit devient capable de produire sa propre donnée concurrentielle).
4. **Marketing / campagnes** — prépare bien, ne mesure rien (aucun retour de campagne, `inactiveClients` repose sur la date de dernier contact *déclarée*, pas sur les achats). *Amélioration* : détection dormants calculée depuis les factures + journal d'envoi par campagne.
5. **Messages préparés** — bibliothèque solide mais statique. *Amélioration* : variables issues des signaux (montant dû, jours de retard, étape) déjà calculées ailleurs — les brancher.
6. **Alertes de stock** — seuils fixes par produit. *Amélioration* : seuils dérivés de la vitesse de vente × délai fournisseur (voir proposition Rupture zéro).
7. **Rapports IA** — utiles mais coûteux par génération sans garde-fou visible côté utilisateur. *Amélioration* : budget/quota affiché avant génération (patron déjà utilisé par Studio).
8. **Outils financiers de l'agent** (facture/devis/paiement en « acceptation seule ») — garde-fou légitime, mais friction : l'utilisateur doit refaire le geste dans l'écran dédié. *Amélioration* : brouillon pré-rempli ouvert dans l'écran dédié (zéro ressaisie, validation humaine inchangée).
9. **Importateur** — ponctuel. *Amélioration* : resynchronisation programmée opt-in (le catalogue importé vieillit vite).
10. **Échéances** — aucune alerte hors application. *Amélioration* : notifications (même chantier que n°2).
11. **Prise en main / activation** — aucun parcours « première donnée » structuré n'a été identifié (états vides expliqués, oui ; assistant de démarrage guidé, non). Avec 0 enregistrement en production, c'est un levier produit majeur : *amélioration* hors fonctionnel strict, mais à traiter comme priorité d'adoption.
12. **Rôles et journal par employé** — droits par espace seulement. *Amélioration* : prérequis des propositions de confiance (Partie C) — à construire une fois, proprement.

## B-C. À fusionner (recouvrements et doubles saisies)

| Recouvrement constaté | Fusion recommandée | Gain |
|---|---|---|
| Écran **Relances** (`RecouvrementWorkspace`) vs onglet **Recouvrement** de Finance (`FinanceWorkspace`) : même séquence, capacités différentes (copier/mailto vs liens WhatsApp) | **Un seul écran « Relances »** dans Finance, avec le meilleur des deux (séquence + WhatsApp + journal) ; l'entrée de navigation « Relances » pointe vers l'onglet correspondant | Une seule vérité de relance ; fin des créances relancées deux fois |
| **Lead Rescue** (générique) vs **CRM + Pipeline** | Lead Rescue devient une *vue* du pipeline (prospects sans activité depuis X jours) ; la fiche générique disparaît | Un seul fichier prospects |
| **Payment Recovery** (générique) vs **Relances/Finance** | Suppression du module générique ; sa fonction est la séquence de relances | Fini la double saisie des impayés |
| **Customer Recovery** (générique) vs **Marketing** (`inactiveClients`) | Une détection dormants unique, calculée depuis les factures, consommée par Marketing | Un seul signal, calculé |
| **Order & Cart Recovery** (générique) vs **Pipeline + Ventes** | Vue « paniers/devis en attente » dans Ventes (devis envoyés non convertis) | Le devis a un seul écrans de suivi |
| **Smart Inventory** (générique) vs **Catalogue/stock** | Suppression ; le contrôle physique devient un mode du Catalogue (comptage) | Un seul stock |
| **Sales Automation** (générique) vs **Automatisations** (A9) | Suppression ; les règles vivent dans Automatisations (phrase incluse) | Un seul moteur de règles |
| **Finance Intelligence** (générique) vs **Rapports + Finance** | Suppression ; les rapports déterministes couvrent le besoin | Moins de surfaces |
| **Supplier & Delivery** (générique) vs **Achats** | Suppression ; réceptions/fournisseurs vivent dans Achats | Un seul achat |
| **Dispute Shield** (générique) vs **Litiges** | Suppression ; Litiges est le module dédié | Un seul dossier litige |
| **Revenue Leak Detector** (générique) vs **Rentabilité et fuites** | Suppression ; la rentabilité calcule déjà marge/pertes/doublons | Un seul détecteur de fuites |
| **Operations Manager** (générique) vs **Tâches** | Suppression ; les tâches couvrent l'exécution quotidienne | Un seul agenda |
| **Customer Support AI** (générique) vs **Assistant + Messages** | Suppression comme module ; les situations de messages couvrent le support simple | Moins de redondance |
| **Social Growth** (générique) vs **Marketing/Veille** | Suppression ; Marketing + Veille couvrent présence et signaux | Clarification |
| **Vue générale / Rapports / Briefing du jour** | Un accueil unique à trois profondeurs (tuiles → briefing → rapports détaillés) plutôt que trois destinations | Moins d'hésitation à l'ouverture |
| **Cartes « Fondations »** (AI Agent, Integrations Hub, Smart CRM, Finance Recovery) du catalogue Modules vs navigation réelle | Conserver la page/Modules comme *hub de découverte* mais retirer les cartes qui doublonnent la navigation, ou la remplacer par l'accueil | Moins de confusion |

*Le moteur générique lui-même (registry + workspace) peut survivre comme outil « Mes suivis sur mesure » — mais sans les 13 modules préinstallés qui doublonnent les modules dédiés. C'est l'arbitrage central de simplification.*

## B-D. À supprimer éventuellement (après validation)

- **Vitrine / boutique native** (A14) : déjà décidé — suppression définitive planifiée (procédure sécurisée séparée, autorisation explicite requise). Hors périmètre Business Grow à conserver.
- **Les 13 modules génériques préinstallés** (dans leur forme actuelle) : à supprimer/fondre selon B-C — *éventuellement* seulement si l'écran « Mes suivis » générique est conservé pour les besoins réellement sur mesure.
- **Social Growth** (si un seul devait partir en premier) : le plus vague des génériques, recouvert par Marketing + Veille.
- Rien d'autre ne mérite suppression : le reste a une fonction distincte défendable. Le problème du produit n'est pas le nombre de fonctions dédiées — c'est leur **juxtaposition** avec la couche générique et l'absence des couches d'exécution (envoi, veille serveur, notifications).

## B-E. La structure cible qui en ressort (résumé — détail en Partie E)

Accueil unique (vue + briefing + sentinelle) · Clients (CRM/pipeline/tâches) · Ventes (documents) · Argent (Finance + Relances unifiées + Trésorerie) · Stock & Achats · Confiance (nouveau : preuves + caisse) · Croissance (Marketing/Messages/Veille/Avis) · Assistant & Automatisations · Réglages. La couche générique devient « Mes suivis » optionnelle. Les plugins externes restent dans Intégrations/MCP, jamais dans les modules natifs.


---

# PARTIE C — LES 15 NOUVELLES FONCTIONNALITÉS PROPOSÉES

*◆ = proposition déjà identifiée dans l'étude précédente, conservée obligatoirement. Les 10 autres sont nouvelles. Aucune ne reconstruit un module existant (voir la colonne « Différence » et la Partie B).*

## ◆1. Coffre-fort de preuves transactionnelles
1. **Problème extrême** : livrer/encaisser sans preuve → litiges perdus (« jamais reçu ») et faux transferts mobile money acceptés (cas documentés à Dakar, commandes de 115–135 k FCFA livrées jamais payées [T — Dakaractu, nov. 2024] ; prévalence non mesurée, signalé).
2. **Entreprises** : tout commerce vendant/livrant à distance (WhatsApp, livraison, mobile money).
3. **Pourquoi fréquent** : la GSMA note que « la fraude reste répandue » dans le mobile money [S — GSMA 2026] ; chaque livraison à distance est une exposition.
4. **Si rien** : perte sèche de la marchandise + du transport ; remboursement contraint en cas de litige sans preuve.
5. **Fonctionnement** : au moment de la remise ou de l'encaissement mobile money, rituel en 2 gestes — photo (remise/confirmation) + référence de transfert — attachés horodatés à la vente ; alerte « paiement non vérifié » si la marchandise est libérée sans concordance montant/expéditeur/référence.
6. **SORAHNEX fait** : attache la preuve à la fiche (vente, paiement, livraison), la retrouve en 1 clic dans le dossier Litiges pré-rempli, et bloque le geste risqué par un avertissement explicite (jamais de blocage dur).
7. **Résultat éco** : faux transferts arrêtés avant départ ; litiges tranchés en minutes au lieu d'être abandonnés.
8. **Fréquence** : chaque livraison/encaissement à distance (quotidienne pour les vendeurs en ligne).
9. **Pourquoi payer** : une seule livraison sauvée paie des mois d'abonnement ; assurance tangible.
10. **Différence** : Litiges prépare le dossier *après* le conflit ; ceci crée la preuve *avant*, au geste.
11. **Contraintes** : stockage d'images économique (buckets existants) ; aucune API.
12. **Complexité** : faible à moyenne.

## ◆2. Caisse sous contrôle — anti-fraude employés + clôture quotidienne
1. **Problème extrême** : la fraude interne silencieuse (remises, sorties de stock, espèces) — perte médiane de 141 000 USD par cas pour les petites organisations (ACFE 2024) [S], schémas de 12 mois faute de contrôle, ~16 % seulement d'audits surprises [S — ACFE 2026].
2. **Entreprises** : boutiques/PME avec employés (vendeurs, caissiers, livreurs).
3. **Pourquoi fréquent** : dès qu'une autre personne touche l'argent ou le stock ; le commerce de détail attribue 29 % de sa démarque au vol interne [E — NRF].
4. **Si rien** : pertes continues invisibles, soupçon permanent, turnover par défiance.
5. **Fonctionnement** : accès employés limités ; journal des gestes sensibles (remise > seuil, annulation, sortie hors vente, correction de prix) attribué à une personne ; clôture du soir en 3 minutes (espèces comptées vs attendues + mobile money reçus) avec écart expliqué ; résumé hebdomadaire au patron.
6. **SORAHNEX fait** : rend chaque geste attribuable et chaque écart daté ; l'effet dissuasif précède la sanction.
7. **Résultat éco** : démarque interne détectée dès le premier jour ; même 1 % du CA protégé dépasse largement l'abonnement.
8. **Fréquence** : quotidienne (clôture) et hebdomadaire (revue).
9. **Pourquoi payer** : ROI chiffrable en FCFA dès le premier écart expliqué ; fonction qu'on ne résilie pas.
10. **Différence** : aucun module actuel ne journalise les gestes par employé ni ne rapproche la caisse (les mouvements de stock sont anonymes).
11. **Contraintes** : rôles employés à construire (base workspaces/permissions existante à étendre).
12. **Complexité** : moyenne.

## ◆3. Sentinelle trésorerie — jours de survie quotidiens + actions en 1 clic
1. **Problème extrême** : découvrir le trou de trésorerie quand il est déjà là (délais clients 60–120 jours [S — Financial Afrik, nov. 2026 ; MaliActu, mai 2026]).
2. **Entreprises** : tout dirigeant — thermomètre quotidien de l'entreprise.
3. **Pourquoi fréquent** : chaque semaine de retard d'encaissement décale la survie ; le contexte est structurel, pas accidentel.
4. **Si rien** : découverts, pénalités, fournisseurs impayés, faillites « par manque de liquidité » alors que l'activité est rentable.
5. **Fonctionnement** : chaque matin, un nombre — « X jours de trésorerie au rythme actuel » — décomposé (encaissements attendus, dépenses récurrentes, échéances proches) avec ses 3 leviers : relances du jour prêtes (liens WhatsApp), dépenses reportables, promesses du jour ; seuils d'alerte configurables.
6. **SORAHNEX fait** : transforme la prévision existante (page consultative) en signal quotidien avec actions exécutables en 1 clic.
7. **Résultat éco** : paiements avancés de quelques jours, pénalités évitées, décisions datées.
8. **Fréquence** : quotidienne (coup d'œil d'une seconde).
9. **Pourquoi payer** : la survie financière est la première raison de payer un logiciel ; la sentinelle la rend tangible chaque matin.
10. **Différence** : la prévision 4/8/12 semaines (A5) projette ; la sentinelle **alerte et agit** au quotidien.
11. **Contraintes** : aucune externe (moteur de prévision existant).
12. **Complexité** : faible.

## ◆4. Rupture zéro — réassort prédictif plafonné par la trésorerie
1. **Problème extrême** : ruptures qui font partir le client et le panier (taux moyen de rupture ~8,3 % des références ; ~4 % de ventes perdues ; 70–75 % de causes internes au magasin [E — GMA] ; coût des ruptures+sur-stock estimé à 1,7 trillion USD / 6,2 % des ventes retail mondiales en 2026 [E — IHL Group, via synthèse sectorielle — estimation]).
2. **Entreprises** : commerces à stock (détail, semi-gros, distribution), a fortiori avec délais fournisseurs longs.
3. **Pourquoi fréquent** : chaque produit à rotation rapide ; en contexte d'import, la rupture dure des semaines.
4. **Si rien** : ventes perdues immédiates + érosion de clientèle (le client parti ne revient pas toujours).
5. **Fonctionnement** : vitesse de vente réelle × délai fournisseur réel (mesuré sur les achats) → date de rupture projetée et quantité conseillée ; proposition plafonnée par la prévision de trésorerie ; commande fournisseur pré-remplie.
6. **SORAHNEX fait** : recommande la bonne quantité au bon moment — ni rupture, ni surstock — avec l'arbitrage cash explicite.
7. **Résultat éco** : ventes du week-end récupérées ; capital libéré sur les produits lents.
8. **Fréquence** : revue hebdomadaire, impact quotidien.
9. **Pourquoi payer** : chaque rupture évitée est une vente encaissée de plus.
10. **Différence** : les alertes actuelles sont des seuils fixes par produit ; ceci est prédictif (vitesse × délai) et financier (cash).
11. **Contraintes** : aucune externe ; suppose des mouvements/achats tenus (déjà le cas).
12. **Complexité** : moyenne.

## ◆5. Dossier finançable — pack prêt-à-financer + score de régularité
1. **Problème extrême** : sans dossier, pas de crédit bancaire ni fournisseur — écart de financement MPME en ASS ≈ 331 Mds USD [S — IFC, 2026] ; ~1 PME sur 10 détient les documents exigés [S — NewsGhana, juin 2026].
2. **Entreprises** : PME cherchant stock, équipement ou allongement de délais fournisseurs.
3. **Pourquoi fréquent** : chaque palier de croissance bute sur la même question (« prouvez votre activité »).
4. **Si rien** : croissance autofinancée au ralenti, chantiers refusés, dépendance aux tontines.
5. **Fonctionnement** : génération d'un dossier (PDF + lien) depuis les données réelles — CA mensuel 6–12 mois, assiduité d'encaissement, historique d'achats payés, stock valorisé — avec **score de régularité** (« données vérifiables à X % ») et liste des pièces manquantes. Jamais de promesse de crédit : un document honnête.
6. **SORAHNEX fait** : transforme l'historique interne en artefact externe recevable par un tiers.
7. **Résultat éco** : délais fournisseurs obtenus, demandes de crédit recevables (mesurables en jours de crédit gagnés).
8. **Fréquence** : épisodique (quelques fois par an) mais fondatrice.
9. **Pourquoi payer** : la fonction qui « débloque de l'argent » justifie l'abonnement à elle seule.
10. **Différence** : les rapports actuels sont internes ; ceci est destiné à un tiers (banque/fournisseur) avec score de complétude.
11. **Contraintes** : aucune API en V1 ; partenariats prêteurs éventuels en phase 2, sans promesse.
12. **Complexité** : faible à moyenne (rapports existants à emballer).

## 6. Répondre d'abord — capture et réactivité aux demandes entrantes
1. **Problème extrême** : le premier qui répond gagne la vente ; les demandes (appels manqués, messages WhatsApp, passage en boutique) attendent des heures ou des jours — ou personne ne répond. Dans les études de *lead response* (données vendeurs, non revues par les pairs — à manier prudemment), la probabilité de contacter un prospect appelé sous 5 minutes est ~100× supérieure à 30 minutes et la qualification ~21× [E — InsideSales/Oldroyd, 2007] ; 57 % des premiers appels interviennent après plus d'une semaine dans un grand jeu de données [E — InsideSales, 2021].
2. **Entreprises** : tout commerce qui reçoit des demandes (appels, WhatsApp, passages) — services, boutiques, artisans.
3. **Pourquoi fréquent** : chaque demande entrante, chaque jour ; le concurrent qui répond en premier capte la vente.
4. **Si rien** : demandes refroidies, clients partis chez le concurrent, investissement marketing gâché.
5. **Fonctionnement** : chaque demande devient une fiche datée en 2 gestes (bouton « nouvelle demande » + QR code sur le comptoir ouvrant WhatsApp pré-rempli) ; chronomètre de réponse visible (« 12 min ») ; file « à rappeler d'abord » triée par attente ; statistique simple de délai médian de réponse.
6. **SORAHNEX fait** : rend la réactivité mesurable et priorisée — elle transforme un réflexe individuel en standard d'équipe.
7. **Résultat éco** : moins de demandes perdues ; délai médian de réponse divisé (avant/après affichés).
8. **Fréquence** : quotidienne, à chaque demande.
9. **Pourquoi payer** : chaque vente sauvée par la rapidité est attribuable et visible.
10. **Différence** : le CRM enregistre des contacts ; les tâches listent des actions — aucun ne traite la *demande entrante* avec son horloge. (Complète, ne remplace pas.)
11. **Contraintes** : aucune API (saisie + liens) ; la capture automatique d'appels manqués supposerait une API téléphonie (phase 2, coût par minute à évaluer).
12. **Complexité** : faible à moyenne.

## 7. Rendez-vous tenus — anti-no-show pour les services
1. **Problème extrême** : les créneaux réservés puis désertés (salon, réparateur, consultation, livraison sur rendez-vous). Les études santé (transposition à manier avec prudence) mesurent un taux moyen d'absence de ~23 % sur 105 études [S — Dantas et al., *Health Policy*, 2018], 6–8 % dans les grands jeux de données récents [E — MGMA/Epic] ; un rendez-vous manqué vaut le prix du créneau perdu.
2. **Entreprises** : services sur rendez-vous (beauté, réparation, santé privée, prestations à domicile).
3. **Pourquoi fréquent** : chaque réservation oubliée est un créneau brûlé non facturable.
4. **Si rien** : journées trouées, revenus perdus, charge mentale de relance manuelle.
5. **Fonctionnement** : réservation créée en 2 gestes avec confirmation WhatsApp préparée ; rappel la veille (lien pré-rempli, envoyé par l'utilisateur) ; compteur d'absences par client ; politique douce proposée (acompte, reconfirmation) quand le compteur grimpe ; créneau libéré proposé au suivant.
6. **SORAHNEX fait** : transforme les rendez-vous (aujourd'hui un type de tâche CRM) en agenda avec confirmation, rappel et mémoire des absences.
7. **Résultat éco** : créneaux récupérés (absences avant/après), moins de temps de relance téléphonique.
8. **Fréquence** : quotidienne pour les services concernés.
9. **Pourquoi payer** : chaque créneau sauvé est une prestation facturée.
10. **Différence** : les tâches CRM datent un rendez-vous ; ceci gère confirmation/rappel/no-show comme un processus.
11. **Contraintes** : aucune API (liens) ; agenda partagé d'équipe = livré avec les rôles (Partie B).
12. **Complexité** : moyenne.

## 8. Accords de paiement échelonnés — échéanciers négociés avec engagement client
1. **Problème extrême** : les grosses factures payées « plus tard, un peu chaque fois » sans accord écrit : montants flous, échéances oubliées des deux côtés, conflits sur le reste dû.
2. **Entreprises** : vendeurs d'équipements, prestataires, commerce de gros — toute vente > quelques centaines de milliers de FCFA à crédit.
3. **Pourquoi fréquent** : chaque vente importante à crédit ; l'échelonnement est la norme informelle, jamais formalisée.
4. **Si rien** : reste dus contestés, acomptes perdus dans la trésorerie, relations dégradées.
5. **Fonctionnement** : depuis une facture, proposition d'échéancier (montants + dates) présentée au client (document partageable existant) ; chaque échéance devient une promesse suivie avec rappel préparé à J-1 ; les paiements s'imputent échéance par échéance ; l'écart se voit des deux côtés.
6. **SORAHNEX fait** : transforme une promesse informelle en accord structuré et suivi — sans aucun contenu juridique (document commercial simple).
7. **Résultat éco** : encaissement des ventes importantes sécurisé ; litiges sur le reste dû quasi nuls (l'accord est sous les yeux des deux parties).
8. **Fréquence** : à chaque vente échelonnée (hebdomadaire/mensuelle selon le métier).
9. **Pourquoi payer** : sécuriser les grosses ventes est la première préoccupation du dirigeant.
10. **Différence** : l'onglet Échéancier actuel *regroupe* les dettes par horizon (vue) ; ceci crée l'*accord* échéance par échéance avec engagement et rappels.
11. **Contraintes** : aucune externe ; réutilise Promesses et documents partageables.
12. **Complexité** : moyenne.

## 9. Déstockage des dormants — liquidation pilotée du stock lent
1. **Problème extrême** : le stock qui ne tourne pas immobilise du capital (le coût de détention mesuré médian des entreprises est ~10 % de la valeur du stock par an [S — APQC, 6 468 organisations], fourchette de planification courante 20–30 %) et finit en pertes sèches.
2. **Entreprises** : tout commerce à stock (détail, distribution) — a fortiori après un changement de gamme.
3. **Pourquoi fréquent** : chaque fin de saison, chaque erreur d'achat ; le dormant s'accumule silencieusement.
4. **Si rien** : trésorerie dormante en rayon, dépréciation, place perdue pour les produits vifs.
5. **Fonctionnement** : liste calculée des références sans vente depuis X jours avec valeur dormante totale ; plans de déstockage en 1 clic (prix barré proposé avec marge plancher calculée, message préparé aux segments concernés, suivi des sorties) ; sortie par retour fournisseur proposée quand la relation le permet.
6. **SORAHNEX fait** : transforme un constat (« ça ne bouge pas ») en plan de liquidation chiffré et suivi.
7. **Résultat éco** : cash libéré (FCFA débloqués affichés), pertes de dépréciation réduites.
8. **Fréquence** : mensuelle (revue) — chaque déstockage réussi est un gain visible.
9. **Pourquoi payer** : « Business Grow m'a rendu 400 000 FCFA de stock mort » est un argument qui se répète à voix haute.
10. **Différence** : le Catalogue alerte les ruptures ; personne ne traite l'autre queue de la distribution (les dormants).
11. **Contraintes** : aucune externe (rotation calculable depuis les mouvements).
12. **Complexité** : faible.

## 10. Tournée commerciale — prévente terrain pour distributeurs
1. **Problème extrême** : les vendeurs itinérants (FMCG, boissons, cosmétiques) visitent au feeling : clients oubliés, commandes perdues, tournées non rendues, encaissements du jour non contrôlés.
2. **Entreprises** : distributeurs et PME avec représentants terrain (canal massif en Afrique de l'Ouest).
3. **Pourquoi fréquent** : quotidien pour les équipes terrain ; chaque tournée non suivie est une journée de vente aléatoire.
4. **Si rien** : zones fantômes, ruptures chez le client final, espèces de tournée invérifiables (connexion directe avec ◆2).
5. **Fonctionnement** : tournée du jour générée (clients à visiter par zone/dernier passage) ; prise de commande sur place (brouillon de vente aux prix du catalogue, validé par le client) ; encaissement mobile money sur place avec référence attachée ; rapport de tournée (visités/commandé/payé/refusé) au retour, visible du patron — la validation photo s'y branche (◆1).
6. **SORAHNEX fait** : donne un cadre aux tournées existantes au lieu de les subir ; le patron voit la tournée sans être dedans.
7. **Résultat éco** : couverture clients réelle vs déclarée, commandes captées le jour même, écarts de tournée détectés.
8. **Fréquence** : quotidienne (chaque tournée).
9. **Pourquoi payer** : la tournée est le chiffre d'affaires des distributeurs ; la contrôler vaut des points de CA.
10. **Différence** : les Tâches planifient des actions ; ceci structure une *tournée de vente complète* (visite → commande → encaissement → rapport). Distinct de la livraison (le livreur transporte ; le commercial pré-vend).
11. **Contraintes** : saisie mobile simple indispensable ; aucune API requise en V1 (géolocalisation optionnelle phase 2).
12. **Complexité** : moyenne.

## 11. Prix de revient réel — ordres de fabrication pour ateliers et artisans
1. **Problème extrême** : l'artisan (menuiserie, couture, transformation) devis « au feeling » et perd de l'argent sur les affaires sans le savoir : matières consommées au-delà du prévu, reprises, heures non comptées.
2. **Entreprises** : ateliers, transformation agroalimentaire, fabrication sur commande.
3. **Pourquoi fréquent** : chaque commande fabriquée ; l'écart estimé/réel se répète affaire après affaire.
4. **Si rien** : carnet plein, trésorerie vide — le paradoxe classique de l'artisan débordé et pauvre.
5. **Fonctionnement** : ordre de fabrication (matières prévues sorties du stock, main-d'œuvre simple en heures par tâche, frais directs) → prix de revient réel calculé et comparé au devis (écart décomposé : matière / temps / reprises) ; le devis suivant s'appuie sur le réel des affaires passées similaires.
6. **SORAHNEX fait** : transforme chaque affaire en leçon chiffrée et nourrit les devis futurs par les prix de revient constatés.
7. **Résultat éco** : marges d'atelier défendues affaire par affaire ; devis plus justes et plus vite chiffrés.
8. **Fréquence** : à chaque fabrication (hebdomadaire pour un atelier actif).
9. **Pourquoi payer** : protéger la marge de chaque commande est la survie de l'atelier.
10. **Différence** : le Catalogue gère du stock de négoce ; ceci coûte une *production* (consommation de matières + temps) — objet différent.
11. **Contraintes** : aucune externe ; suppose les matières en catalogue (déjà le cas via Achats).
12. **Complexité** : moyenne à élevée (modèle d'ordre de fabrication à concevoir).

## 12. Production du jour & pertes — pilotage restauration
1. **Problème extrême** : surproduction et gaspillage en cuisine : les restaurants jettent couramment 4–10 % des aliments achetés [E — National Restaurant Association / guides sectoriels] et le coût matière vaut 28–35 % du budget [E] ; réduire le gaspillage affiche un retour médian de 7 pour 1 investi dans une étude de 114 restaurants/12 pays [S — Champions 12.3, 2019].
2. **Entreprises** : restaurants, maquis, cantines, traiteurs.
3. **Pourquoi fréquent** : quotidien — chaque service produit sur prévision, chaque soir les pertes se constatent.
4. **Si rien** : 4–10 % des achats jetés, soit plusieurs points de marge évaporés chaque mois.
5. **Fonctionnement** : préparation du jour proposée depuis les ventes des mêmes jours passés (par plat) ; journal de pertes en 2 gestes (plat/ingrédient, quantité, motif) sortant du stock par mouvements d'ajustement ; coût matière par plat suivi ; ajustement des préparations en continu.
6. **SORAHNEX fait** : transforme « on a jeté ce soir » en apprentissage chiffré du lendemain.
7. **Résultat éco** : points de food-cost récupérés (l'étude Champions 12.3 montre −26 % de gaspillage la 1re année en moyenne) [S].
8. **Fréquence** : quotidienne (production + pertes).
9. **Pourquoi payer** : dans la restauration, 2 points de marge = la différence entre vivre et fermer.
10. **Différence** : aucun module actuel ne parle de production de service ni de pertes ; le catalogue mouvements enregistre, il ne pré-vend pas les quantités du jour.
11. **Contraintes** : saisie ultra-courte indispensable (mobile, 10 secondes) ; aucune externe.
12. **Complexité** : moyenne.

## 13. Carnet véhicule — coût réel des tournées et livraisons
1. **Problème extrême** : carburant et entretien mangent la marge des livraisons sans que personne ne sache ce que coûte réellement une tournée (ni un client livré).
2. **Entreprises** : PME avec véhicule(s) de livraison/terrain (commerce, distribution, services itinérants).
3. **Pourquoi fréquent** : chaque tournée ; le carburant est le premier poste variable après les achats.
4. **Si rien** : livraisons « rentables » en apparence qui perdent de l'argent ; usage privé du véhicule indétectable ; entretien subi en panne.
5. **Fonctionnement** : journal simple par tournée (kilométrage, litres, coût) alimenté par le livreur ; coût par livraison calculé ; alertes d'entretien (vidange tous X km, contrôle technique) ; écarts de consommation signalés (même réflexe que ◆2).
6. **SORAHNEX fait** : donne un prix de revient logistique par client/tournée et fiabilise le véhicule.
7. **Résultat éco** : tournées déficitaires identifiées et re-tarifiées ou regroupées ; détournements de carburant visibles.
8. **Fréquence** : chaque tournée.
9. **Pourquoi payer** : le carburant est une douleur hebdomadaire en FCFA sonnants.
10. **Différence** : aucun module actuel ne suit les véhicules ; les dépenses (A5) constatent le carburant en masse, jamais par tournée.
11. **Contraintes** : saisie du livreur requise (rôles employés — même chantier que ◆2) ; aucune API.
12. **Complexité** : moyenne.

## 14. Fiabilité fournisseurs mesurée — scorecard de réception
1. **Problème extrême** : délais annoncés non tenus, quantités livrées incomplètes, prix facturés différents des prix commandés — sans mémoire probante, la négociation est impossible et les réclamations perdent.
2. **Entreprises** : tout acheteur régulier (commerces, ateliers, restaurateurs).
3. **Pourquoi fréquent** : à chaque réception ; les écarts se répètent tant qu'ils ne sont pas mesurés.
4. **Si rien** : ruptures subies (P10), trop-payés, litiges sans preuve.
5. **Fonctionnement** : à chaque réception, constat en 2 gestes (complet/partiel, conforme/non, délai réel vs promis, prix réel vs commandé) générant un score de fiabilité par fournisseur (délai, complétude, conformité prix) ; réclamations pré-remplies depuis le constat ; historique opposable dans la négociation et l'allocation des commandes (branchement ◆4).
6. **SORAHNEX fait** : transforme les réceptions déjà enregistrées (A6) en mémoire de fiabilité exploitable.
7. **Résultat éco** : trop-payés et retards chiffrés par fournisseur ; achats réalloués vers les fiables.
8. **Fréquence** : à chaque réception (hebdomadaire).
9. **Pourquoi payer** : chaque écart prouvé négocié est de l'argent récupéré.
10. **Différence** : Achats enregistre commandes et réceptions ; ceci les *note* et les rend opposables.
11. **Contraintes** : aucune externe.
12. **Complexité** : faible à moyenne.

## 15. Parrainage mesuré — la recommandation devient un canal suivi
1. **Problème extrême** : le bouche-à-oreille est le premier canal d'acquisition (les recommandations de proches sont le canal le plus fiancé : 88–89 % des consommateurs déclarent leur faire confiance [S — Nielsen *Trust in Advertising*, 2021, 40 000 répondants]) — mais il est invisible : qui a amené qui, ce que ça a rapporté, qui remercier.
2. **Entreprises** : commerces et services à clientèle locale (tous secteurs).
3. **Pourquoi fréquent** : chaque nouveau client a été amené par quelqu'un ; sans mesure, le canal le plus rentable n'est ni entretenu ni récompensé.
4. **Si rien** : les prescripteurs ne sont pas remerciés (et cessent), l'acquisition reste subie et payée ailleurs.
5. **Fonctionnement** : chaque client reçoit un code/lien de parrainage simple (carte QR comptoir ou message préparé) ; à la première facture du filleul, attribution automatique au parrain ; tableau sobre (filleuls, CA amené, remerciement/avantage préparé en 1 clic).
6. **SORAHNEX fait** : rend le canal n°1 mesurable et entretenable pour le coût d'un compteur.
7. **Résultat éco** : clients amenés par parrainage et leur CA — le coût d'acquisition le plus bas qui soit.
8. **Fréquence** : à chaque nouvelle relation client.
9. **Pourquoi payer** : un canal d'acquisition démontré, même petit, justifie l'abonnement par les ventes qu'il rapporte.
10. **Différence** : Marketing prépare des campagnes vers des segments ; ceci suit la recommandation *personne à personne* avec attribution.
11. **Contraintes** : aucune externe (codes simples) ; vigilance anti-fraude par les plafonds d'avantage (règles du commerçant).
12. **Complexité** : moyenne.

---

# PARTIE D — CLASSEMENT DES 15 PROPOSITIONS

Notation 1 (faible) à 5 (fort) sur dix critères : **G** gravité · **A** argent récupéré/économisé · **T** temps économisé · **C** clients/ventes sauvés · **F** fréquence · **M** marché (nombre d'entreprises) · **P** volonté de payer · **R** fidélisation induite · **D** différenciation · **Fai** faisabilité. Total /50. À égalité : départage par faisabilité, puis par différenciation. ◆ = proposition initiale conservée.

| Rang | Proposition | G | A | T | C | F | M | P | R | D | Fai | Total |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Répondre d'abord (rapidité aux demandes) | 5 | 5 | 4 | 5 | 4 | 5 | 5 | 4 | 4 | 4 | **45** |
| 2 | ◆ Sentinelle trésorerie | 5 | 4 | 4 | 2 | 5 | 5 | 4 | 5 | 3 | 5 | **42** |
| 3 | ◆ Coffre-fort de preuves | 4 | 5 | 3 | 3 | 5 | 5 | 4 | 4 | 5 | 4 | **42** |
| 4 | ◆ Caisse sous contrôle | 5 | 5 | 3 | 2 | 5 | 4 | 5 | 5 | 5 | 3 | **42** |
| 5 | Tournée commerciale terrain | 4 | 4 | 5 | 4 | 5 | 3 | 4 | 4 | 4 | 3 | **40** |
| 6 | Accords de paiement échelonnés | 4 | 5 | 4 | 3 | 3 | 4 | 4 | 4 | 4 | 4 | **39** |
| 7 | ◆ Rupture zéro | 4 | 4 | 3 | 4 | 4 | 5 | 4 | 4 | 3 | 4 | **39** |
| 8 | Rendez-vous tenus (anti-no-show) | 4 | 4 | 4 | 4 | 4 | 3 | 4 | 4 | 4 | 4 | **39** |
| 9 | ◆ Dossier finançable | 5 | 5 | 2 | 2 | 2 | 5 | 5 | 3 | 5 | 4 | **38** |
| 10 | Production du jour & pertes (restauration) | 4 | 4 | 4 | 2 | 5 | 3 | 4 | 3 | 4 | 4 | **37** |
| 11 | Parrainage mesuré | 3 | 3 | 3 | 4 | 3 | 5 | 3 | 4 | 4 | 4 | **36** |
| 12 | Déstockage des dormants | 3 | 4 | 3 | 3 | 2 | 4 | 3 | 3 | 4 | 5 | **34** |
| 13 | Prix de revient réel (fabrication) | 4 | 4 | 3 | 2 | 3 | 2 | 4 | 3 | 5 | 3 | **33** |
| 14 | Carnet véhicule (coût des tournées) | 3 | 3 | 3 | 2 | 4 | 3 | 3 | 3 | 4 | 3 | **31** |
| 15 | Fiabilité fournisseurs mesurée | 3 | 3 | 3 | 1 | 3 | 4 | 3 | 3 | 4 | 4 | **31** |

## Top 5 — arguments concrets

1. **Répondre d'abord (nouvelle)** — seule proposition qui attaque la *demande entrante* elle-même, marché maximal (toute entreprise qui reçoit des demandes), preuve d'efficacité forte (l'écart 5 min vs 30 min est massif dans les données de *lead response*, même en tenant compte de leur origine vendeur [E — InsideSales/Oldroyd 2007 ; InsideSales 2021]). Faisabilité élevée (file datée + liens + chronomètre, aucune API). Elle devance les propositions initiales au mérite : elle crée des ventes au lieu de seulement protéger des marges.
2. **◆ Sentinelle trésorerie** — la douleur P1 (60–120 jours de délais [S]) rendue visible chaque matin ; faisabilité maximale (moteur de prévision déjà construit) ; effet d'habitude quotidienne maximal (fidélisation 5/5).
3. **◆ Coffre-fort de preuves** — différenciation 5/5 (aucun SaaS de gestion généraliste ne vend la preuve de remise/paiement adaptée au mobile money) ; chaque livraison protégée est un sinistre évité et chiffrable.
4. **◆ Caisse sous contrôle** — la perte est silencieuse et répétée (ACFE : schémas de 12 mois, perte médiane élevée [S]) ; ROI le plus directement démontrable en FCFA ; sa faisabilité (rôles employés) est son seul frein, partagé avec la proposition 5.
5. **Tournée commerciale (nouvelle)** — le canal de vente terrain des distributeurs ouest-africains, absent de tous les modules actuels ; gain de temps maximal (5/5) car elle remplace le papier et les retours de tournée invérifiables ; quotidienne pour tout le segment.

## Top 10 — lecture

Le Top 5 ci-dessus est suivi par les **Accords échelonnés** (6 — sécurise les grosses ventes, socle distinct de l'échéancier-vue existant), **◆ Rupture zéro** (7 — douleur quotidienne du commerce à stock, différenciation moyenne car les alertes de seuil existent), **Rendez-vous tenus** (8 — vertical services, très rentable dans son segment), **◆ Dossier finançable** (9 — impact transformateur mais fréquence faible : c'est un argument d'acquisition plus qu'un moteur de rétention quotidienne) et **Production du jour & pertes** (10 — vertical restauration à douleur quotidienne mesurée [S — Champions 12.3, 2019]). Les cinq propositions initiales sont toutes dans le Top 10, mais trois nouvelles (Répondre d'abord, Tournée commerciale, Accords échelonnés) s'y intercalent — le classement n'a pas été construit pour les favoriser.

---

# PARTIE E — RECOMMANDATION FINALE : SIMPLIFIER, PUIS AJOUTER

## E1. D'abord, trancher l'existant (condition de lisibilité)

Aucune des 15 propositions ne doit s'ajouter à un produit comportant encore deux écrans de relances et 13 modules génériques doublonnant les dédiés (Partie B-C). L'ordre des arbitrages, avant tout développement nouveau :

1. **Fusionner les surfaces de recouvrement en un seul écran** (séquence + WhatsApp + journal) — préalable direct aux propositions ◆1/◆3.
2. **Retirer les 13 modules génériques préinstallés** au profit des modules dédiés ; conserver le moteur générique comme « Mes suivis » optionnel et vide par défaut.
3. **Unifier l'accueil** (Vue générale + Briefing + Rapports) en une page à trois profondeurs, où la Sentinelle (◆3) devient le chiffre d'ouverture.
4. **Supprimer la vitrine native** selon le plan sécurisé déjà arrêté (autorisation explicite requise, aucun changement en production à ce stade).

## E2. La structure cible (simple, cohérente, puissante)

Navigation cible (~17 entrées au lieu de 28 + une page Modules) :

- **Accueil** — Vue générale, Briefing du jour, Sentinelle trésorerie (◆3), Rapports.
- **Clients** — CRM, Pipeline, Tâches, Demandes entrantes (n°6) et Rendez-vous (n°7) comme vues des tâches/contacts.
- **Ventes** — Devis/Commandes/Factures/Documents, Tournée commerciale (n°5) pour les profils terrain.
- **Argent** — Finance (créances, paiements, promesses, litiges), Relances unifiées, Trésorerie & dépenses ; Accords échelonnés (n°8) dans Finance.
- **Stock & Achats** — Catalogue/mouvements, Fournisseurs/achats/réceptions, Rupture zéro (◆4), Déstockage (n°9), Fiabilité fournisseurs (n°14).
- **Confiance** (nouveau groupe) — Coffre-fort de preuves (◆1), Caisse sous contrôle (◆2), Carnet véhicule (n°13) : les fonctions de vérité des gestes.
- **Croissance** — Marketing (campagnes + dormants calculés + parrainage n°15), Messages préparés, Veille, Avis/découvrabilité (étude précédente), Brief Studio.
- **Assistant & Automatisations** — inchangés dans leur principe ; les moteurs gagnent la tournée serveur et les notifications (Partie B, amélioration n°2).
- **Réglages** — Contexte, Mémoire, Services IA, Contrôle IA, Intégrations (plugins externes/MCP, hors modules natifs — inchangé).

Les propositions sectorielles (Fabrication n°11, Restauration n°12) vivent en **modes de métier** dans Stock/Ventes plutôt qu'en modules séparés — mêmes moteurs, vocabulaires adaptés.

## E3. Séquence de lancement recommandée

- **Vague 0 (préalable)** : fusions de la Partie B-C + rôles employés/journal (le socle ◆2/◆1/n°5/n°13).
- **Vague 1 (quotidien qui paie)** : ◆2 Caisse, ◆1 Preuves, ◆3 Sentinelle, n°6 Répondre d'abord — les quatre démontrent leur valeur en FCFA dès les premières semaines et créent l'habitude.
- **Vague 2 (cycle d'argent complet)** : ◆4 Rupture zéro, n°8 Accords échelonnés, n°7 Rendez-vous tenus, n°10 Restauration (vertical).
- **Vague 3 (croissance et différenciation)** : ◆5 Dossier finançable (quand les données des vagues 1–2 rendent le score de régularité crédible), n°15 Parrainage, n°9 Déstockage, n°5 Tournée commerciale si le segment distribution est confirmé, puis les verticales n°11/n°13/n°14.
- **Investissement plateforme en réserve** : le mode hors-ligne (étude précédente, F8) — à financer dès que la traction le permet ; sur les marchés ciblés, il conditionne l'adoption rurale et périurbaine.

## E4. Mesurer, ou ne pas lancer

Chaque proposition retenue doit afficher sa mesure de valeur dans le produit dès la V1 : FCFA de démarque détectée (◆2), livraisons protégées et litiges clos (◆1), jours de trésorerie (◆3), jours sans rupture (◆4), délai médian de réponse (n°6), créneaux tenus (n°7), échéances honorées (n°8), FCFA déstockés (n°9), visites de tournée rendues (n°5). C'est cette preuve-là — pas le nombre de menus — qui transforme un abonnement en habitude et un produit en actif difficile à abandonner.

## E5. Risques et limites à garder en tête

Données de marché : plusieurs amplitudes citées sont nord-américaines (temps administratif, avis, ruptures FMCG) ou issues d'études vendeurs (vitesse de réponse) — les mécanismes sont transposables, les chiffres doivent être revalidés par enquête terrain francophone avant tout discours commercial chiffré. Contraintes plateformes : aucun envoi automatisé WhatsApp (liens initiés par l'utilisateur uniquement — CGU Meta et doctrine produit). Coûts : les propositions de cette étude ont été choisies pour ne requérir ni API payante ni crédit IA par usage en V1. Réglementaire : aucune des 15 ne touche à l'argent de tiers ni au conseil fiscal/juridique.

**Décision attendue** : arbitrage sur les fusions de la Partie B-C, choix des premières propositions à développer (la recommandation ci-dessus : vague 1), et autorisation distincte pour le plan de suppression de la vitrine native. Aucun développement ne commence avant cet arbitrage.

*Fin de l'étude — aucun code modifié dans le cadre de ce travail.*
