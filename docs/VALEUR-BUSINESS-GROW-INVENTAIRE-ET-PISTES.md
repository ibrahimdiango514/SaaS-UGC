# Business Grow — inventaire fonctionnel, douleurs non couvertes et pistes à forte valeur

*Rapport d'analyse produit — 28 décembre 2026. Phase de réflexion : aucun développement n'a été commencé.*
*Sources : audit du code (`src/business/`, Edge `business-grow`, registre MCP), vérifications en lecture seule en production, et données de marché citées.*

## Avertissement transverse (à lire avant tout le reste)

Les états ci-dessous décrivent **l'état du code**, pas un usage réel. Au 28 décembre 2026, la table production `saas_business.module_records` (où vivent toutes les données métier Business Grow) contient **0 ligne**, et les tables de la boutique native sont également vides. Autrement dit : l'essentiel de Business Grow est **codé, câblé de bout en bout (interface → Edge → base) et couvert de tests, mais n'a encore jamais servi à une entreprise réelle en production**. « Terminée » signifie donc « fonctionne dans le code », jamais « validée par des utilisateurs ».

Échelle d'état utilisée : **Terminée** (câblée UI→serveur→base, tests présents) · **Partielle** (fonctionne, mais une partie de la boucle est volontairement ou matériellement incomplète) · **Expérimentale** (cadre prêt, usage réel à prouver) · **Non opérationnelle** (absente, abandonnée ou jamais utilisée).

---

# PARTIE A — INVENTAIRE EXHAUSTIF

## A0. Socle transverse (partagé par tous les modules)

- **Espaces d'entreprise multiples + isolation** — Objectif : une entreprise = un périmètre de données étanche. Actions : basculer d'entreprise, accès contrôlé par la fonction `bg_can_workspace` (lecture/écriture) côté serveur. État : **Terminée**. Communique avec : tout. Valeur : confiance et conformité multi-clients.
- **Persistance générique `module_records`** — Toutes les données métier sont des enregistrements JSONB catégorisés (`bg_module_…`) lus/écrits via l'action `modules.records` de l'Edge `business-grow` (list/create/update/delete, clés de déduplication). État : **Terminée**. C'est le socle qui rend les modules génériques (A11) possibles — et aussi la source d'un risque de double saisie signalé en partie B.
- **Discipline multi-devises et honnêteté des calculs** — les totaux ne mélangent jamais deux devises ; un montant inconnu s'affiche « — », jamais 0. État : **Terminée** (transverse aux modèles purs). Valeur : des chiffres auxquels on peut croire.
- **Exports CSV** (contacts, opportunités, tâches, créances, paiements, retards). État : **Terminée**. Valeur : sortir ses données vers Excel/comptable.
- **Interface mobile** (tests `business-grow-mobile`). État : **Terminée** au sens responsive vérifié.

## A1. Pilotage

- **Vue générale** (`os/GrowthOsOverview.tsx`) — Objectif : voir l'essentiel du jour sans naviguer. Actions : indicateurs CRM/Finance, centre d'action (tâches dues, retards), alertes échances/stock, exports rapides. État : **Terminée**. Communique avec : CRM, Finance, Catalogue, Échéances. Valeur : le réflexe d'ouverture quotidien.
- **Rapports et analyses** (déterministes) — Objectif : buckets d'ancienneté des créances, encaissements mensuels, rapport de retards exportable. État : **Terminée**. Communique avec : Finance. Valeur : savoir qui doit quoi depuis quand.
- **Briefing du jour** (`os/BriefingDuJour.tsx`, socle déterministe `agent/socle/briefing.ts`) — Objectif : 3 priorités maximum tirées des données réelles, chacune avec bouton « l'agent s'en occupe » qui *prépare* une action dans le journal (rien ne s'exécute sans validation). État : **Terminée**. Communique avec : agent (journal), Finance, CRM. Valeur : transformer les chiffres en actions du jour. *(Ceci préexistait : toute proposition « brief du matin » serait un doublon.)*
- **Rapports IA de l'agent** (`agent/AgentReports.tsx`, actions `agent.report` / `agent.reports.list/delete`) — Objectif : rapports rédigés (santé globale, commercial, financier, clients, récupération de revenus, opérations) sur une période (30 jours par défaut), sauvegardés et téléchargeables. État : **Terminée sous réserve** d'un fournisseur IA configuré (coût par génération). Communique avec : moteur IA, tous les modules lus. Valeur : une lecture commentée, pas seulement des tableaux.

## A2. Relation client (CRM)

- **Contacts** (`crm/model.ts`, `CrmWorkspace`, `CrmPanels`) — fiches prospect/client/partenaire/fournisseur, statuts, segments, détection de doublons, score et priorité calculés et expliqués. État : **Terminée**. Communique avec : pipeline, ventes, finance, marketing (segments). Valeur : un fichier client propre et priorisé.
- **Pipeline commercial** — opportunités par étapes (nouveau → contacté → qualifié → besoin → proposition → négociation → gagné/perdu), valeur estimée, prévisions. État : **Terminée**. Communique avec : devis (Ventes), tâches. Valeur : ne plus perdre un prospect faute de suivi.
- **Tâches et activités** — types appel/WhatsApp/e-mail/rendez-vous/démonstration/relance/proposition/suivi, statuts, priorités, agenda et retards. État : **Terminée**. Communique avec : automatisations, briefing, agent. Valeur : l'agenda commercial du quotidien.
- **Onglet Pilote** (`crm/PilotePanel.tsx`) — réutilise le score existant et y ajoute la « prochaine action obligatoire » classée par urgence ; « Préparer » écrit une proposition dans le journal de l'agent. État : **Terminée**. Valeur : savoir par quel client commencer, sans y penser.

## A3. Ventes et facturation

- **Devis, commandes, factures** (`sales/model.ts`, `SalesWorkspace.tsx`) — lignes avec remises/taxes, statuts complets (devis : brouillon→envoyé→accepté/refusé/expiré→converti ; commande : …→expédié→livré ; facture : …→partiellement payée→payée/en retard), conversions devis→commande→facture liées au CRM. État : **Terminée**. Communique avec : CRM, Catalogue (produits/prix), Finance (les factures deviennent des créances). Valeur : le cycle commercial complet, chiffré proprement.
- **Documents partageables** (`sales/document.ts`) — document imprimable (PDF via impression navigateur, 4 langues, devise réelle), lien de partage encodé dans le fragment d'URL (jamais envoyé à un serveur), statut « vu » quand le lien est ouvert. État : **Terminée**. Valeur : envoyer un devis/facture propre par WhatsApp ou e-mail en 10 secondes, et savoir qu'il a été ouvert. *(Les devis existent donc déjà — avec relance prévue côté automatisations.)*
- **Paiement en ligne** — **Non opérationnelle** : aucun prestataire n'est branché (étude d'architecture seulement, `docs/PAIEMENT-MARCHANDS-BOUTIQUES.md`). L'encaissement se saisit à la main dans Finance.

## A4. Finance, relances et recouvrement

- **Créances et paiements** (`finance/model.ts`, `FinanceWorkspace.tsx`) — solde toujours recalculé depuis les paiements validés (un paiement ne peut dépasser le solde), méthodes espèces/mobile money/virement/carte/chèque, statuts et échéances. État : **Terminée**. Communique avec : Ventes, Trésorerie, Relances. Valeur : une vérité unique sur « qui doit combien ».
- **Promesses de paiement** — enregistrées avec échéance et statut réel (respectée/non respectée/reprogrammée). État : **Terminée**. Communique avec : automatisations (signaux), recouvrement. Valeur : distinguer le client de mauvaise foi du client en difficulté.
- **Relances** (`finance/relances.ts`, `RecouvrementWorkspace.tsx`) — séquence progressive en 4 étapes (rappel doux → ferme → mise en demeure → contentieux) calculée sur l'échéance et l'historique ; message préparé, copié ou ouvert via `mailto:` ; relance faite = enregistrée, la séquence avance. **Partielle par conception assumée** : « aucun envoi : pas d'API de messagerie, pas de connecteur WhatsApp/Meta » (docblock du module). Communique avec : Finance, Messages préparés, CRM (coordonnées). Valeur : ne jamais relancer ni trop tôt ni trop tard — mais le geste d'envoi reste 100 % manuel (copier/coller).
- **Litiges et contestations** (`finance/litiges.ts`) — dossiers, échéances procédurales, preuves rassemblées, réponse préparée (aucun conseil juridique). État : **Terminée** (préparation de dossier). Valeur : arriver chez l'avocat ou l'huissier avec un dossier propre.

## A5. Trésorerie

- **Encaissements réels et dépenses** (`cash/model.ts`) — encaissement = paiements Finance validés uniquement (une facture n'est jamais de l'argent disponible) ; dépenses engagées/payées/récurrentes. État : **Terminée**. Communique avec : Finance, Fournisseurs. Valeur : le solde vrai, pas le solde espéré.
- **Prévision de trésorerie 4/8/12 semaines** (`cash/prevision.ts`) — créances pondérées par probabilité d'encaissement (affichée et contestable), dépenses récurrents engagées, créances non datées signalées à part. État : **Terminée**. Valeur : voir venir le trou de trésorerie avant qu'il n'arrive.

## A6. Catalogue, stock, rentabilité

- **Produits et stock** (`catalog/model.ts`) — produits/services/numérique, coût/prix, stock **dérivé des mouvements** (entrée/sortie/ajustement, auditable), seuils d'alerte de stock faible. État : **Terminée**. Communique avec : Ventes (lignes), Achats (réceptions), Rentabilité. Valeur : un stock fiable sans compteur bricolable.
- **Rentabilité et fuites** (`catalog/rentabilite.ts`) — marge réelle par produit (coût × remises/taxes réelles), produits sans coût affichés « coût inconnu » et comptés à part, ventes à perte signalées, dépenses récurrentes en doublon détectées. État : **Terminée**. Valeur : découvrir qu'on vendait à perte — mais après coup (analyse, pas prévention à la saisie).

## A7. Achats et fournisseurs

- **Fournisseurs, commandes d'achat, réceptions** (`suppliers/model.ts`) — une réception crée les mouvements d'entrée de stock, clés d'idempotence anti-double-comptage, aucune dépense créée sans confirmation explicite. État : **Terminée**. Communique avec : Catalogue, Trésorerie, Ventes (lignes réutilisées). Valeur : savoir ce qui a été commandé, reçu, payé — sans doublons.

## A8. Conformité

- **Échéances** (`compliance/echeances.ts`) — rappels de dates saisies par l'utilisateur ou choisies parmi des repères neutres ; le module refuse explicitement tout conseil fiscal/juridique. État : **Terminée** (dans sa limite assumée). Valeur : ne plus oublier une date d'échéance.

## A9. Intelligence artificielle et agent

- **Assistant IA conversationnel** (écran Assistant, `BusinessGrowWorkspace`) — conversation reliée aux données (prompts métier pré-remplis : factures à suivre, prospects à relancer, paniers en attente, clients à réactiver…), contexte d'entreprise et mémoire consentie transmis au fournisseur choisi, avertissement explicite sur les données sensibles. État : **Terminée sous réserve** de fournisseurs IA configurés. Communique avec : moteur IA (routage), mémoire, journal, outils.
- **Moteur IA : routage, vérification, quotas** (actions `providers.verify`, `models.list`, `routing.get/save`, `quota.status`, `requests.list` ; écran Services IA) — sélection automatique ou manuelle par capacité, repli (fallback), sonde de vérification des fournisseurs. État : **Terminée**. Valeur : changer de fournisseur sans toucher au code ; voir ce qui bloque quand ça ne répond pas.
- **Diagnostic du moteur IA** (`ai/diagnostic.ts`, écran Contrôle IA) — transforme l'état observé par la sonde serveur en phrase actionnable (« clé absente », « adresse injoignable »…), sans jamais citer de secret. État : **Terminée**.
- **Mémoire métier consentie** (catégorie mémoire, actions `memory.*`, outil `propose_memory_save` validé dans le chat) — faits que l'utilisateur accepte de faire retenir à l'assistant. État : **Terminée**. Valeur : l'assistant connaît son contexte sans tout réexpliquer.
- **Socle agent : briefing, injection, journal, niveaux** (`agent/socle/*`) — le briefing injecte les priorités ; le journal enregistre propositions/décisions/actions **avec annulation possible** (écran Historique) ; les **niveaux d'autonomie** par outil (lecture seule / « je prépare, tu valides » / automatique sur règle écrite nommée — les actions argent/client/envoi ne peuvent jamais devenir automatiques sur un simple réglage). État : **Terminée** pour le cadre ; **Expérimentale** pour le niveau « automatique » (peu de cas réels l'ont emprunté, faute d'usage).
- **Exécuteur de propositions** (`agent/executer.ts`) — 9 outils dialoguent avec 4 fiches réelles créées seulement après validation (tâche, contact, relance, litige) ; les outils financiers (facture, devis, paiement) restent des **acceptations sans écriture** — l'écriture se fait dans l'écran dédié après contrôles. État : **Terminée** (dans ses gardes). Communique avec : API modules, journal.
- **Outils MCP de l'assistant** (`tools.list/resolve`) — `propose_memory_save`, `handoff_ugc_brief` (passage de relais vers Studio), `request_connector_read` (lecture d'un connecteur externe seulement si la connexion existe et est approuvée). État : **Terminée**.

## A10. Automatisations

- **Règles sur signaux** (`automation/model.ts`) — 8 déclencheurs déterministes (tâche en retard, opportunité stagnante, créance en retard, promesse non respectée, devis sans suivi, facture en retard, stock faible, dépense inhabituelle) ; 3 actions (créer une tâche, préparer une relance, notifier) **confirmées une à une par l'utilisateur** ; exécutions journalisées et dédupliquées par élément. État : **Partielle** — la détection se fait dans l'interface (à l'ouverture/à la demande) ; aucun moteur périodique côté serveur n'a été identifié dans le handler. Autrement dit : pas de « le système veille pendant que je dors ».
- **Règles écrites en une phrase** (`automation/phrase.ts`) — « si une facture a 7 jours de retard, prépare la relance » est converti en règle structurée ; une phrase incomprise ne devient **jamais** une règle approximative (elle pose des questions). État : **Terminée** (conversion déterministe). Valeur : créer une automatisation sans jargon.

## A11. Modules génériques activables (deuxième couche)

- **Registre de 13 modules** (`modules/registry.ts`, écrans `/business/modules`) : *lead-rescue* (prospects à secourir), *sales-automation* (règles de suivi de ventes), *customer-recovery* (clients à réactiver), *payment-recovery* (paiements à récupérer), *order-cart-recovery* (paniers/commandes en attente), *social-growth*, *smart-inventory*, *finance-intelligence*, *operations-manager*, *customer-support-ai*, *supplier-delivery*, *dispute-shield*, *revenue-leak* — chacun = liste de fiches avec champs, statuts et actions rapides déclaratifs, rendus par un workspace générique ; l'assistant sait lire plusieurs de ces catégories pour ses prompts. État : **Terminée** comme outil générique de suivi. **Constat d'architecture** : ces modules recouvrent partiellement les modules dédiés (CRM, Relances, Catalogue…) — deux façons de suivre la même réalité, avec un risque de double saisie/fatigue signalé en partie B. Valeur : des suivis sur mesure sans développement, au prix de cette duplication.

## A12. Croissance et marketing

- **Campagnes** (`marketing/model.ts`) — une campagne prépare un message par contact d'un segment CRM ; canaux déclaratifs WhatsApp/e-mail/SMS ; **aucun envoi automatique** : l'utilisateur copie, ouvre son application externe ou marque « planifiée » ; les résultats ne s'affichent que sur données réelles. État : **Partielle par conception** (préparation seulement).
- **Messages préparés** (`marketing/messages.ts`) — 8 situations types (devis sans réponse, facture en retard, relance douce, remerciement de paiement, confirmation de commande, excuse de retard de livraison, demande de recommandation, réponse à une contestation) en FR/EN, remplis par des données réelles ; préférence assumée pour des modèles relus plutôt que du texte généré librement. État : **Terminée** (bibliothèque + remplissage) ; l'envoi reste manuel.
- **Veille marché** (`growth/veille.ts`) — fiches concurrents et prix relevés **saisis ou importés (CSV)** uniquement ; aucune collecte automatique (pas de robot, pas de connecteur) ; la synthèse affiche ce qui manque pour conclure. État : **Partielle par conception** (donnée dépendante de la saisie). Valeur : une lecture concurrentielle honnête plutôt qu'inventée.
- **Du chiffre à la vidéo (« Brief Studio »)** (`growth/briefStudio.ts`, écrans Studio affiliés) — construit un brief de vidéo UGC à partir des produits réellement vendus et des marges connues ; **aucun crédit dépensé ici** : la génération reste dans Studio derrière un devis affiché ; récupération des créations Studio depuis Business Grow. État : **Terminée** comme passerelle (la génération elle-même vit dans Studio).

## A13. Intégrations et plugins externes

- **Importateur de boutiques** (`importer/*`, Edge `store-import`/`store-connect`, portail « ImportConnect » gated par abonnement) — sonde publique d'une URL de boutique (détection Shopify/WooCommerce/PrestaShop/Magento/OpenCart/Wix/BigCommerce/Squarespace/Ecwid/Chariow par empreintes), lecture du catalogue public (JSON/XML/API officielle autorisée ou HTML selon la plateforme/avertissements de garde SSRF/host), mapping, aperçu avec prix en unités mineures, variantes, matching avec le catalogue existant, import, historique et reprise après interruption. Aucun contournement de protection, aucun accès aux commandes/stocks privés/clients de la boutique source. État : **Terminée** (la plus grosse machinerie du périmètre, ~créée pour les plugins externes). Valeur : brancher sa boutique existante (Shopify, Woo…) et rapatrier son catalogue dans Business Grow — la stratégie « plugins externes » est déjà amorcée ici.
- **Intégrations (hub)** — registre de connexions déclarées/autorisées, lecture d'un connecteur par l'assistant seulement sur demande approuvée (`integrations.*`, `request_connector_read`). État : **Terminée** (cadre + lecture ; les connecteurs profonds vivent côté plugins/MCP).
- **Serveurs MCP externes** (plateforme `mcp-client`, pages Connexions/Mes serveurs) — validation d'un serveur MCP tiers et exécution d'outils tiers depuis SORAHNEX, avec historique d'exécutions. État : **Terminée**. Hors Business Grow proprement dit, mais c'est le canal par lequel les assistants externes travaillent sur les données.
- **Pont Studio/Dashboard** (`bridge.ts`) — expose les ports publics (statut, snapshot, tâche IA) et isole `saas_business` de `saas_ugc`. État : **Terminée**.

## A14. Réglages

- **Contexte entreprise** (activité, offre, priorités — injecté dans les prompts), **Mémoire métier** (voir A9), **Services IA** (voir A9), **Contrôle IA** (niveaux d'autonomie + consentement), **Intégrations** (voir A13), **Échéances et conformité** (voir A8). État : **Terminée** pour chacun de ces écrans.

## A15. Vitrine / boutique native — hors périmètre conservé

- **Vitrine commerciale** (workspace, page publique `/boutique/:slug`, Edge `storefront` déployée, 4 tables + bucket en production) — développée de bout en bout (catalogue partageable, commandes en ligne) mais **0 donnée en production** et décision prise : suppression définitive. État : **Non opérationnelle commercialement** — en attente d'exécution du plan de suppression sécurisée (autorisation explicite requise, jalons : retrait code → déploiement MCP nettoyé → migration DB avec garde-fous → suppression de la fonction Edge). Aucune autre fonctionnalité ne dépend de ses tables (clés étrangères internes uniquement).

### Synthèse des états

Sur ~40 sous-fonctionnalités inventoriées : l'immense majorité est **terminée et câblée** ; les incomplétudes sont concentrées là où le produit a **refusé d'aller plus loin sans filet** : l'envoi de messages (relances, campagnes, messages préparés), la collecte automatisée (veille), la détection automatique en arrière-plan (automatisations), et les écritures financières par l'agent. Le vrai déficit n'est pas le nombre de fonctions : c'est qu'elles **préparent** le travail plus qu'elles ne le **font écran fermé**, et qu'aucune n'a encore d'utilisateur réel en production.

---

# PARTIE B — PROBLÈMES IMPORTANTS QUE BUSINESS GROW NE RÉSOUT PAS ENCORE SUFFISAMMENT

## B1. L'argent dort chez les clients (délais de paiement)
Les PME maliennes peuvent attendre 60 à 90 jours, voire davantage, pour être réglées [2](https://maliactu.net/delais-de-paiement-au-mali-le-factoring-une-bouffee-doxygene-pour-la-tresorerie-des-pme/) ; plus de sept PME africaines sur dix subissent des paiements au-delà des termes convenus, et les problèmes de trésorerie liés aux retards figurent parmi les principales causes de fermeture (plus de 50 % des PME fermeraient dans les cinq ans) [1](https://www.financialafrik.com/2026/11/23/delais-de-paiement-le-tueur-silencieux-des-pme-africaines/). Business Grow *calcule* la relance juste (A4) mais l'envoi reste un copier-coller : la friction est exactement à l'endroit où la valeur se joue. Chaque relance évitée « parce que c'était laborieux » est de la trésorerie perdue.

## B2. Le canal n°1 des clients n'est pas branché
En Afrique de l'Ouest, WhatsApp est décrit comme une infrastructure commerciale plutôt qu'une messagerie [1](https://kefanetworkgroup.com/marketing-digital-afrique-ouest-guide-2026/), et plus de 60 % des petites entreprises d'Afrique subsaharienne réalisent au moins une partie de leurs ventes via WhatsApp — souvent sans aucune trace de leurs ventes ni historique client structuré [2](https://capeafrique.org/afrique-digital-echo-014/). Business Grow prépare des messages « à copier ou à ouvrir dans son propre outil », mais ne réduit pas le geste à un clic, ne journalise pas le canal réellement utilisé, et ne capture rien des conversations qui font le commerce réel (accords, promesses, objections).

## B3. Personne ne relance les clients silencieux
73 % des entrepreneurs ne relancent jamais leurs clients [2](https://capeafrique.org/afrique-digital-echo-014/). Business Grow a un module générique *customer-recovery* (A11) — mais c'est une **liste manuelle** que l'utilisateur doit remplir lui-même ; rien ne *calcule* « ce client à forte valeur n'a rien commandé depuis 45 jours » à partir des factures existantes. Idem pour le réassort : aucun signal calculé « il achetait tous les 30 jours, nous sommes à J+38 ».

## B4. Les paiements reçus ne sont pas lettrés
Finance enregistre les paiements un par un, validés manuellement [A4]. Or l'argent arrive par Orange Money/Moov Money/Wave/virement avec des références brutes : l'entrepreneur ressaisit chaque ligne du relevé dans une fiche, au risque d'erreur et de fausses relances sur des factures déjà payées. Le rapprochement (lettrage) bancaire/mobile-money est absent — c'est un travail quotidien, répétitif et error-prone, exactement le profil « coûteux en temps, invisible en valeur ».

## B5. On vend à perte sans le savoir au moment de vendre
La rentabilité (A6) découvre les ventes à perte **après coup**. À la saisie d'une ligne de vente, aucun garde-fou n'affiche la marge réalisée alors que le coût est déjà en base (catalogue). La prévention en direct vaudrait plus cher que l'analyse après coup : une remise commerciale accordée trop vite ne se récupère pas.

## B6. Le crédit client est accordé sans limite visible
Les créances sont suivies curativement (A4) ; aucun mécanisme ne montre, **au moment d'accorder un nouveau crédit**, l'encours total du client ni ne signale un dépassement de plafond raisonnable calculé depuis son historique de paiement. Dans le commerce de gros/détail ouest-africain, vendre à crédit est la norme : le risque se prend à la vente, pas au recouvrement.

## B7. La saisie est le goulot d'étranglement
Tout Business Grow suppose une saisie formulaire par formulaire (contact, lignes, paiements…), alors que l'usage réelle est mobile-first et souvent « sur le terrain » [3](https://carreemarketing.com/strategie-marketing-digital-pme-afrique-de-louest-guide/). Photo d'un cahier de ventes, note vocale après un appel, relevé collé : rien ne transforme une capture du réel en brouillon structuré à valider. Résultat prévisible : l'outil n'est pas rempli, donc ses rapports sont vides, donc on arrête de l'ouvrir. C'est très probablement une des raisons du compteur production à zéro.

## B8. La livraison et le paiement à la livraison sont hors boucle
Les statuts de commande existent (préparation → expédié → livré) mais il n'y a ni tournée de livraison, ni frais suivis, ni boucle « livré contre paiement encaissé / retour ». Or, pour les commerçants qui livrent (segment massif), la livraison *est* le moment de vérité de l'encaissement.

## B9. Les devis partent et meurent en silence
Devis + lien partageable + statut « vu » existent (A3), et un déclencheur « devis sans suivi » existe (A10) — mais la boucle de conversion (liste calculée des devis en attente, relance en un clic, taux de conversion suivi) n'est pas assemblée. Le « vu » du lien ne déclenche aucune action guidée.

## B10. Le stock se vérifie à l'œil, pas par comptage
Mouvements et alertes de seuil existent (A6) ; en revanche aucun **comptage physique organisé** (session d'inventaire tournant : quantité attendue vs comptée → ajustement proposé) ne permet de détecter écarts, vols et erreurs. Le module *smart-inventory* (A11) est une liste manuelle, pas un processus de contrôle.

## B11. La veille concurrentielle dépend d'une saisie héroïque
La veille (A12) refuse à juste titre les données inventées, mais exige que l'utilisateur relève manuellement les prix concurrents en CSV ou en fiches libres. Sans mission guidée (« relève ces 10 produits chez le concurrent X cette semaine »), la donnée reste rare et donc inexploitable pour décider ses prix.

## B12. Deux couches de modules pour la même réalité — fatigue et confusion
Modules dédiés (A2–A7) et modules génériques activables (A11) se recouvrent : prospects (*lead-rescue* vs CRM/pipeline), relances (*payment-recovery* vs Relances/Finance), stock (*smart-inventory* vs Catalogue). Un entrepreneur peut saisir deux fois la même information dans deux écrans, ou pire, ne savoir lequel regarder. Ce n'est pas un manque de fonctions : c'est un manque de **chemin unique** — et toute nouvelle fonction doit trancher cette question plutôt que l'épaissir.

## B13. Rien ne veille pendant que l'entrepreneur dort
Automatisations (A10) et briefing (A1) vivent dans l'interface : pas de détection serveur périodique, pas de notification. L'entrepreneur qui n'ouvre pas l'application n'est jamais alerté d'une promesse non respectée ou d'un stock critique. La valeur « je surveille pour vous » — celle qu'on paie — n'existe pas encore.

---

# PARTIE C — 12 PROPOSITIONS SÉRIEUSES, CLASSÉES PAR POTENTIALITÉ DE VALEUR

*Critères : intensité du problème × nombre d'utilisateurs concernés × valeur économique × fréquence × différenciation × faisabilité. L'IA n'est proposée que là où elle améliore mesurablement le résultat (extraction, appariement flou, rédaction) — jamais en décoration. Aucune ne suppose un paiement réel ni une dépense fournisseur pour démarrer.*

## 1. Relance WhatsApp en un clic + journal d'envoi
1. **Problème réel** : les relances sont préparées mais pas envoyées (copier-coller laborieux) ; les encours dorment 60–120 jours [B1][B2].
2. **Cible** : tout commerçant/PME qui vend à crédit ou sur facture — soit quasi tous les comptes Business Grow.
3. **Situation actuelle** : l'utilisateur recopie le message dans WhatsApp, perd le fil de qui a été relancé quand, et la séquence d'étapes (A4) est contournée en pratique. Les outils « tout-en-un » avec envoi intégré supposent l'API Meta/BSP payante.
4. **Solution** : bouton « Relancer sur WhatsApp » sur chaque créance — lien `wa.me` pré-rempli (message de l'étape courante : prénom, montant dû réel, échéance, ton de l'étape), ouverture dans **son** WhatsApp, puis journalisation (date, canal, étape) qui fait avancer la séquence et empêche les doublons. Zéro API, zéro coût par message ; l'utilisateur garde la main sur l'envoi (cohérent avec la doctrine actuelle « aucun envoi automatique », mais le geste coûteux disparaît).
5. **Valeur mesurable** : minutes par relance divisées par ~5 ; encours récupérés (KPI lisible : montant des créances soldées dans les 7 jours suivant une relance journalisée) ; fausses doubles relances supprimées.
6. **Différenciation** : Relances *calcule*, Messages *rédige*, Marketing *prépare* — ceci *exécute et trace*, la couche manquante explicite des docblocks actuels. Aucun doublon.
7. **Fréquence** : quotidienne (chaque créance en retard chaque jour).
8. **Complexité** : **faible à moyenne** — un bouton, un lien, une écriture de journal ; la séquence et les gabarits existent. Dépendance : numéros de téléphone propres au CRM (déjà là).
9. **Monétisation** : c'est la fonction qui *rapporte de l'argent visible* à l'utilisateur ; un dirigeant qui a récupéré une facture grâce à elle comprend immédiatement pourquoi il paie l'abonnement.

## 2. Rapprochement express des encaissements (lettrage Orange Money / Moov / Wave / virement)
1. **Problème réel** : ressaisie ligne à ligne des paiements reçus [B4] ; factures payées toujours « en retard » → relances injustes et trésorerie fausse.
2. **Cible** : toute entreprise encaissant par mobile money ou virement (la norme en Afrique de l'Ouest).
3. **Situation actuelle** : relevé sur un téléphone, autre onglet, saisie manuelle dans Finance (A4) ; erreurs de montant/référence ; rapprochement « à l'œil ».
4. **Solution** : coller/importer les lignes du relevé (date, montant, expéditeur, référence) → appariement déterministe proposé (montant exact + client + proximité de date, puis tolérances affichées) → file de validation en un clic qui crée le paiement **via les mêmes règles de validation existantes** (jamais de dépassement de solde) ; les lignes sans match restent en file « à classer ». IA seulement en dernier recours pour les noms approximatifs (matching flou), toujours validé par l'humain.
5. **Valeur mesurable** : heures de saisie hebdomadaires supprimées ; nombre de fausses relances évitées ; délai relevé→facture soldée.
6. **Différenciation** : Finance enregistre les paiements ; ceci *lettre en masse*. Recouvrement relance les impayés ; ceci solde les payés. Aucun doublon.
7. **Fréquence** : quotidienne à hebdomadaire (à chaque relevé).
8. **Complexité** : **moyenne** — parseur de relevés (formats texte libellés libres : OM/Moov/Wave ont des formulations, prévoir collage structuré guidé plutôt qu'un parseur magique), moteur d'appariement, file de validation.
9. **Monétisation** : supprime le travail le plus détesté du mois ; couplée à la n°1, elle ferme la boucle « relancer juste, solder vite » — cœur de la rétention.

## 3. Détection des clients dormants et du réassort
1. **Problème réel** : les clients qui ne reviennent plus sont invisibles ; 73 % des entrepreneurs ne relancent jamais leurs clients [B3].
2. **Cible** : commerces et PME à achats répétés (distribution, services récurrents, boutiques).
3. **Situation actuelle** : le module *customer-recovery* (A11) est une liste à remplir à la main ; les segments CRM (A2) sont statiques ; personne ne calcule « valeur historique élevée + silence anormal ».
4. **Solution** : à partir des factures existantes, deux signaux calculés en continu : (a) **dormant** — client à valeur historique significative sans commande depuis X jours (seuil par segment) ; (b) **réassort attendu** — intervalle médian entre achats du même produit dépassé. Chaque signal produit une fiche « à réactiver / à proposer » avec message préparé (et, si la n°1 existe, envoi en un clic) ; la réactivation est constatée automatiquement à la prochaine facture.
5. **Valeur mesurable** : clients réactivés × panier moyen ; CA « retrouvé » par mois, affichable noir sur blanc.
6. **Différenciation** : Marketing prépare des campagnes sur segments choisis à la main ; ceci est **calculé depuis l'historique réel** et se renouvelle tout seul. Le module générique reste utile en appoint, mais le signal ne dépend plus de la mémoire de l'utilisateur.
7. **Fréquence** : hebdomadaire (revue des signaux) — et chaque réactivation est un micro-événement gratifiant.
8. **Complexité** : **faible à moyenne** — agrégats sur factures/paiements déjà modélisés ; les gabarits de messages existent.
9. **Monétisation** : transformer des clients perdus en revenu est l'argument de vente le plus tangible qui soit (« Business Grow m'a ramené tel client »).

## 4. Garde-fou marge à la vente
1. **Problème réel** : on accorde remises et prix au comptoir sans voir la marge ; la rentabilité (A6) le révèle après coup [B5].
2. **Cible** : tout vendeur en boutique/comptoir et tout commercial terrain.
3. **Situation actuelle** : le coût est en base (catalogue) mais jamais affiché pendant la saisie d'une ligne de vente ; découvrir une vente à perte se fait à la clôture.
4. **Solution** : pendant la création d'un devis/facture, chaque ligne affiche sa marge réalisée (coût connu) et le total affiche la marge du document ; seuil minimal configurable par entreprise → alerte douce (modifiable, jamais de blocage par défaut) journalisée si dépassement confirmé.
5. **Valeur mesurable** : nombre et montant des lignes sous le seuil évitées (comparable au compteur « ventes à perte » de la rentabilité, mais en amont).
6. **Différenciation** : Rentabilité = analyse a posteriori ; ceci = **prévention au moment transactionnel**. Complémentaire, pas concurrent.
7. **Fréquence** : chaque vente, chaque jour — c'est un réflexe, pas un rapport.
8. **Complexité** : **faible** — les coûts et le calcul de marge des lignes existent déjà (`rentabilite.ts`, `sales/model.ts`).
9. **Monétisation** : faible en argumentaire direct, forte en rétention silencieuse : l'outil « veille sur mes marges » chaque jour.

## 5. Plafond de crédit client préventif
1. **Problème réel** : on continue de vendre à crédit à un client déjà surendetté envers nous [B6].
2. **Cible** : commerce de gros/détail vendant à crédit, prestataires B2B.
3. **Situation actuelle** : le suivi existe côté créances (A4) mais au moment d'accorder la facture suivante, l'encours total du client n'est pas mis sous les yeux du vendeur et aucune limite n'existe.
4. **Solution** : limite de crédit par client (saisie manuelle, avec **suggestion** calculée depuis l'historique de paiement : délais réels moyens, incidents) ; à la création d'une facture, l'encours ouvert (créances en attente + la nouvelle) s'affiche avec un signal dépassement (doux, surpassable avec motif journalisé).
5. **Valeur mesurable** : créances douteuses évitées ; part des ventes à crédit au-delà du plafond (avant/après).
6. **Différenciation** : Recouvrement est curatif (après l'impayé) ; ceci est **préventif** (avant l'octroi). Le risque « faible/modéré/élevé/critique » existe par créance ; il manquait le niveau client.
7. **Fréquence** : à chaque vente à crédit — donc quotidienne dans le commerce concerné.
8. **Complexité** : **faible à moyenne** — un champ client, un calcul d'encours (les vues Finance existent), un affichage à la saisie.
9. **Monétisation** : « Business Grow m'a évité de prêter de l'argent à quelqu'un qui ne paye pas » — deuxième phrase qui justifie un abonnement.

## 6. Capture terrain : photo ou note vocale → brouillon de vente/facture
1. **Problème réel** : la saisie formulaire est incompatible avec le terrain ; l'information reste sur papier/téléphone et n'entre jamais dans le système [B7].
2. **Cible** : vendeurs terrain, boutiques sans ordinateur, indépendants mobiles.
3. **Situation actuelle** : ressaisie le soir au bureau (quand elle a lieu) ; erreurs et oublis ; les modules… restent vides — ce qui rejoint le compteur production à zéro.
4. **Solution** : photographier une page de cahier de ventes ou un reçu, ou dicter une note vocale → extraction structurée (client si reconnaissable, lignes, quantités, prix, total) présentée en **brouillon éditable** ; rien n'est enregistré sans validation humaine ligne par ligne ; total recalculé et écart signalé si l'extraction diverge du total photographié. L'IA est ici réellement utile (vision/transcription), avec coût maîtrisé par crédits prépayés comme Studio (plafond par abonnement, jamais de débit surprise).
5. **Valeur mesurable** : minutes par vente (saisie complète → validation) ; taux de ventes effectivement enregistrées le jour même.
6. **Différenciation** : l'assistant (A9) répond en texte libre ; les formulaires exigent de taper. Ceci capture le réel et le transforme en données structurées validées — l'inverse du « copier-coller » actuel.
7. **Fréquence** : quotidienne pour les profils terrain.
8. **Complexité** : **moyenne** — extraction IA (vision), écran de validation, garde-fous montants. Dépendance : budget IA par usage (à plafonner).
9. **Monétisation** : fonction premium vendable (packs de captures) ; surtout, elle rend *tous les autres modules* utilisables par les profils qui les rempliraient sinon jamais.

## 7. Suivi de livraison et paiement à la livraison (COD)
1. **Problème réel** : la livraison est le moment de l'encaissement, mais rien ne suit tournée, frais, échecs et retours [B8].
2. **Cible** : commerçants qui livrent (urbain/province), e-commerçants informels de WhatsApp.
3. **Situation actuelle** : statuts de commande administratifs (expédié/livré) sans acteur de livraison, sans frais, sans lien avec l'encaissement effectif ; les retours se perdent.
4. **Solution** : sur une commande confirmée : assigner un livreur (membre ou contact), frais de livraison, tentatives datées (livré payé / absent / refusé / retour), et à la livraison payée, proposition de paiement qui alimente directement Finance — et donc le rapprochement (n°2).
5. **Valeur mesurable** : taux de livraison aboutie ; montant COD effectivement encaissé vs expédié ; retours tracés.
6. **Différenciation** : Ventes gère le document ; ceci gère **le terrain et l'argent à la porte du client**.
7. **Fréquence** : chaque livraison (quotidienne pour les profils concernés).
8. **Complexité** : **moyenne** — états + journal de tentatives + lien paiement ; pas de géolocalisation temps réel dans une V1.
9. **Monétisation** : pour le segment « vendeurs WhatsApp », c'est la fonction qui manquait pour tout tracer ; prix premium segment acceptable.

## 8. Boucle de conversion des devis (relance devis + suivi « vu »)
1. **Problème réel** : les devis envoyés meurent sans relance ni suivi [B9], alors que le « vu » (A3) et le déclencheur « devis sans suivi » (A10) existent déjà, jamais assemblés.
2. **Cible** : prestataires de services, artisans, B2B — tous ceux dont le cycle passe par un devis.
3. **Situation actuelle** : devis créé, envoyé, oublié ; aucune vue « devis en attente de réponse depuis X jours », aucune relance guidée, aucun taux de conversion calculé.
4. **Solution** : vue calculée « Devis en attente » (envoyé non converti, trié par ancienneté × montant, enrichi du statut vu/non-vu), relance en un clic (n°1) avec le gabarit « devis sans réponse » existant, conversion tracée → taux de conversion par période visible dans les rapports.
5. **Valeur mesurable** : devis convertis après relance ; taux de conversion avant/après.
6. **Différenciation** : Ventes *émet* le devis ; ceci le *mène à la signature*. Relances (A4) concerne les impayés ; ici, l'argent n'est pas encore dû — il est en jeu.
7. **Fréquence** : hebdomadaire (revue des devis en attente) — chaque conversion est un événement à forte valeur.
8. **Complexité** : **faible à moyenne**, très faible si la n°1 existe (même bouton, autre gabarit). 
9. **Monétisation** : « trois devis signés ce mois grâce aux relances » — argument direct.

## 9. Inventaire tournant guidé (comptage physique)
1. **Problème réel** : les écarts de stock (vols, erreurs, oublis de sortie) sont invisibles tant qu'on ne compte pas [B10].
2. **Cible** : boutiques et dépôts avec stock physique significatif.
3. **Situation actuelle** : mouvements individuels (A6) et alertes de seuil ; le module *smart-inventory* (A11) est une liste manuelle sans processus de contrôle.
4. **Solution** : sessions de comptage (par catégorie/rayon ou tournage partiel) : quantité théorique (dérivée des mouvements) affichée **après** saisie du compté pour éviter l'ancrage, écarts listés avec valorisation, ajustement proposé en un clic via les mouvements d'ajustement existants (jamais appliqué sans validation).
5. **Valeur mesurable** : valeur des écarts détectés ; taux d'exactitude de l'inventaire avant/après.
6. **Différenciation** : le catalogue *tient* le stock ; ceci le *vérifie physiquement* et ferme la boucle de contrôle.
7. **Fréquence** : mensuelle (ou hebdomadaire par roulement) — pic d'usage court mais à fort enjeu.
8. **Complexité** : **moyenne** — session, saisie rapide mobile, génération d'ajustements.
9. **Monétisation** : « retrouver 150 000 FCFA d'écart » justifie à lui seul des mois d'abonnement.

## 10. Journal de conversations WhatsApp rattaché au contact
1. **Problème réel** : les accords (« je paie vendredi »), objections et préférences vivent dans le fil WhatsApp et s'y perdent [B2].
2. **Cible** : commerces vendant et négociant par WhatsApp.
3. **Situation actuelle** : les activités CRM (A2) journalisent des tâches/actions, mais pas le contenu des échanges ni les engagements pris ; retrouver une promesse orale est impossible.
4. **Solution** : journal par contact alimenté en deux gestes — coller le passage clé ou dicter la synthèse — avec extraction **proposée** (validée par l'utilisateur) : engagement daté → tâche de suivi créée ; promesse de paiement → promesse Finance (A4) créée. Le journal s'affiche dans la fiche client.
5. **Valeur mesurable** : promesses tenues vs oubliées ; temps de recherche d'un accord passé.
6. **Différenciation** : les activités CRM sont des *tâches* ; ceci est un *journal de relation* orienté engagements, branché sur Finance (promesses) et Tâches.
7. **Fréquence** : quotidienne pour les vendeurs WhatsApp intensifs.
8. **Complexité** : **moyenne** — saisie semi-structurée + propositions d'extraction validées (l'IA aide à extraire, l'humain décide).
9. **Monétisation** : défensive (on reste parce que « tout est là ») plus que bouclier de vente direct ; elle nourrit aussi la qualité des données des n°1–3.

## 11. Sondes prix terrain guidées (veille active)
1. **Problème réel** : fixer ses prix sans référence condamne à copier le voisin ou à sur-/sous-prixer [B11].
2. **Cible** : commerces en zone concurrentielle (électronique, cosmétiques, alimentaire, services).
3. **Situation actuelle** : veille manuelle en fiches libres/CSV (A12) — rare, datée, incomparable.
4. **Solution** : missions guidées générées depuis **son** catalogue (« relève ces 8 produits chez 2 concurrents d'ici vendredi ») : saisie rapide du prix relevé (photo d'étiquette optionnelle), datée et géolocalisée par saisie du lieu ; la synthèse veille devient une série temporelle par produit, avec fourchettes de marché confrontées à sa marge (A6).
5. **Valeur mesurable** : écarts de prix corrigés (marge récupérée) ; fraîcheur de la donnée concurrentielle.
6. **Différenciation** : la veille actuelle *synthétise* ce qu'on lui donne ; ceci *organise la collecte* et la relie à ses SKU et à ses marges.
7. **Fréquence** : missions hebdomadaires courtes.
8. **Complexité** : **moyenne** — générateur de missions + saisie rapide + séries temporelles.
9. **Monétisation** : argument « décider ses prix avec les vraies données du marché » ; valeur tactique régulière.

## 12. Objectifs mensuels et rythme commercial
1. **Problème réel** : sans cible chiffrée, on découvre le mois raté le 1er du mois suivant ; la prévision de trésorerie (A5) projette les liquidités, pas l'effort commercial.
2. **Cible** : dirigeants et commerciaux, tous segments.
3. **Situation actuelle** : aucun objectif CA/encaissement n'est suivi dans les écrans actuels (les rapports sont rétrospectifs).
4. **Solution** : objectif mensuel double (facturé / encaissé) sur la vue générale : progression, reste à faire par jour ouvrant, projection de fin de mois au rythme actuel (règle simple, affichée), ajustée par les devis en attente (A3).
5. **Valeur mesurable** : écart fin de mois vs objectif ; jours « en retard sur rythme » détectés tôt.
6. **Différenciation** : Prévision = cash futur ; ceci = **rythme commercial présent** orienté action (« il manque X par jour »).
7. **Fréquence** : quotidienne (coup d'œil du matin, à côté du briefing existant).
8. **Complexité** : **faible** — agrégats déjà calculés (rapports/rolling) + un paramétrage.
9. **Monétisation** : faible en acquisition, utile en habitude quotidienne (profondeur d'usage).

---

# CONCLUSION — LES 5 FONCTIONNALITÉS RECOMMANDÉES

**1. Relance WhatsApp en un clic + journal (n°1).** C'est le chaînon manquant que les docblocks actuels désignent eux-mêmes : tout est calculé, préparé, rédigé — il manque le geste d'envoi sans friction et sa trace. Coût technique minimal (aucune API payante, doctrine « l'utilisateur envoie » préservée), fréquence quotidienne, et la valeur est **mesurable en francs récupérés** là où le problème est le plus mortel pour les PME locales : les délais de paiement de 60–120 jours. C'est aussi la fondation sur laquelle la n°8 (devis) devient presque gratuite.

**2. Rapprochement express des encaissements (n°2).** Le pendant de la n°1 côté « argent reçu » : sans lettrage, les relances de la n°1 deviennent injustes et la trésorerie reste fausse. Supprimer des heures de ressaisie hebdomadaire et les erreurs qui les accompagnent, avec les règles de validation Finance existantes comme garde-fous, c'est le type de fonction qu'un commerçant *ne rend plus* une fois adoptée.

**3. Détection des clients dormants et du réassort (n°3).** La seule des trois qui *créé* du revenu plutôt qu'elle ne le protège : transformer des clients silencieux en commandes, avec un compteur lisible (« CA réactivé ce mois-ci »). Elle se nourrit des données déjà en base et rend le module générique de réactivation (A11) enfin automatique.

**4. Garde-fou marge à la vente (n°4).** Le meilleur rapport valeur/complexité du lot : les coûts sont déjà là, la rentabilité a posteriori prouve que le problème existe — il ne reste qu'à l'afficher *avant* la perte. Fréquence quotidienne, zéro dépendance externe, zéro coût IA.

**5. Plafond de crédit client préventif (n°5).** La cinquième jambe du même raisonnement : les n°1–2 traitent l'argent (dû et reçu), les n°4–5 empêchent d'en perdre au moment où ça se décide — la vente. Une seule créance douteuse évitée paie des années d'abonnement ; et pour le commerçant de gros qui vend à crédit, c'est un réflexe quotidien dès le premier jour.

**Séquence proposée si validation** : n°1 d'abord (socle d'envoi/journal réutilisable), puis n°2 (boucle d'encaissement fermée), puis n°4 et n°5 (prévention, quasi gratuites), puis n°3 (croissance). La n°6 (capture terrain) est la plus transformatrice pour l'adoption — mais la plus coûteuse à opérer (IA par usage) : elle devrait suivre, une fois la boucle d'argent en place prouvant la valeur du produit. Et un arbitrage préalable s'impose sur la partie A : trancher la coexistence modules dédiés / modules génériques (B12), faute de quoi chaque nouvelle fonction héritera de la confusion actuelle.

*Fin du rapport — aucune fonctionnalité n'a été développée dans le cadre de cette analyse.*
