# BUSINESS GROW — RECONSTRUCTION COMPLÈTE (conception pour validation)

> **Date** : 28 décembre 2026 · **Statut** : conception, pour validation — aucun code modifié, rien supprimé en production, aucune migration lancée, PR #98 non fusionnée, aucun déploiement.
> **Décision** : l'ancien Business Grow (modules, menus, organisation) est remplacé par une nouvelle génération de **15 fonctionnalités principales**, organisées en **deux espaces distincts** : un **Agent IA** et les **Fonctionnalités métier**. Les données existantes sont conservées ; les intégrations externes (plugins de boutiques, API, MCP) restent possibles et séparées ; la boutique native SORAHNEX reste exclue de la stratégie.
> **Entrées de conception** : inventaire (`docs/VALEUR-BUSINESS-GROW-INVENTAIRE-ET-PISTES.md`), recherche des douleurs réelles (`docs/RECHERCHE-PROBLEMES-ENTREPRENEURS-AFRIQUE.md`), étude complète (`docs/ETUDE-COMPLETE-BUSINESS-GROW.md`), analyse comparative (`docs/ANALYSE-COMPARATIVE-PROPOSITIONS.md`), capture de référence fournie le 28 décembre 2026 (interface conversationnelle sombre de type ChatGPT).

---

## 1. LES 10 NOUVELLES FONCTIONNALITÉS CHOISIES

Critère de sélection appliqué à chaque candidate : **perte d'argent mesurable ou vente perdue** si le problème n'est pas traité, **usage quotidien ou hebdomadaire** (raison de revenir chaque mois), faisabilité avec les rails réels du terrain (WhatsApp, mobile money, papier photographié, saisie courte) — aucune dépendance à une API indisponible en V1.

### 6. Rupture zéro — le stock qui ne bloque jamais la vente
- **Problème grave** : la rupture en rayon fait perdre la vente du moment et pousse le client chez le concurrent ; les ruptures sont majoritairement d'origine interne (magasin) selon les études de distribution [S].
- **Fonctionnement** : Business Grow surveille les niveaux dérivés des mouvements réels ; dès qu'un produit passe sous son seuil de sécurité, une alerte paraît dans le briefing et dans Rupture zéro ; l'entrepreneur valide une **commande fournisseur pré-remplie** (quantités proposées selon les ventes récentes) en un geste ; les réceptions partielles restent gérées comme aujourd'hui.
- **Gain** : des ventes conservées chaque semaine, moins de « je n'ai pas » en face du client.
- **Usage régulier** : hebdomadaire au minimum — les alertes arrivent toutes seules.
- **Pourquoi payer** : chaque rupture évitée rembourse la fonction ; c'est du chiffre d'affaires direct, pas du reporting.

### 7. Accords échelonnés — être payé en plusieurs fois, sans perdre le client ni l'argent
- **Problème grave** : au marché africain, le paiement échelonné est la norme commerciale ; sans cadre, il devient impayé déguisé — ni échéancier clair, ni promesse datée, ni preuve de l'accord.
- **Fonctionnement** : depuis une facture, l'entrepreneur propose un **échéancier** (montants, dates) partageable par lien/WhatsApp ; le client reçoit l'accord en clair ; chaque échéance échue non honorée relance automatiquement la file « à relancer » avec le message préparé adapté ; les promesses de paiement datées sont saisies en un geste ; tout est journalisé.
- **Gain** : des impayés transformés en flux de trésorerie planifié au lieu de pertes sèches.
- **Usage régulier** : à chaque vente à crédit — donc chaque semaine dans la plupart des commerces.
- **Pourquoi payer** : la fonction convertit du risque en argent ; le coût de l'abonnement se compare à une seule échéance récupérée.

### 8. Prix de revient réel — connaître sa vraie marge, produit par produit
- **Problème grave** : beaucoup d'entrepreneurs vendent « au feeling » et découvrent tard qu'un produit phare perd de l'argent une fois le coût réel (achat, transport, pertes) compté [S — ACFE/retail].
- **Fonctionnement** : chaque produit affiche son coût complet quand il est connu (achat + frais), sa marge réelle sur les ventes *effectivement payées*, et « coût inconnu » quand la donnée manque — jamais inventée. Un garde-fou signale avant la vente les lignes vendues sous le coût.
- **Gain** : arrêt des hémorragies silencieuses ; décisions de prix fondées sur des chiffres, pas sur l'habitude.
- **Usage régulier** : à chaque fixation de prix et chaque semaine au fil des ventes.
- **Pourquoi payer** : un seul produit déficient corrigé par mois dépasse le prix de l'abonnement.

### 9. Dossier finançable — transformer l'activité réelle en dossier que le prêteur peut lire
- **Problème grave** : l'écart de financement des PME en Afrique subsaharienne est massif (~331 Mds $ selon IFC [S]), et les garanties exigées atteignent ~181 % du prêt ; les documents manquent, pas l'activité.
- **Fonctionnement** : Business Grow assemble automatiquement les pièces depuis les données déjà saisies (ventes, encaissements, trésorerie, historique) en un dossier PDF propre : synthèse d'activité, régularité des encaissements, engagements en cours. L'entrepreneur ne saisit qu'une demande.
- **Gain** : des heures de paperasse évitées et un dossier présentable là où un simple tableur ne convainc personne.
- **Usage régulier** : fonction de couronnement — utilisée au moment du besoin de financement, mais elle justifie l'abonnement en amont car elle capitalise sur tout le reste.
- **Pourquoi payer** : l'accès au crédit vaut des ordres de grandeur au-dessus de l'abonnement ; la fonction est le dividende de l'historique accumulé.

### 10. Rendez-vous tenus — les rendez-vous qui ont lieu, pas ceux qu'on espère
- **Problème grave** : les rendez-vous manqués (sans-show) coûtent jusqu'à ~23 % des créneaux dans les études santé [S], transposables aux rendez-vous commerciaux ; chaque absence est du temps et des ventes perdus.
- **Fonctionnement** : confirmation WhatsApp en un clic à la prise de rendez-vous, rappel la veille, suivi « honoré / annulé / absent » ; les absents répétés sont signalés (à confirmer plus strictement, créneau protégé).
- **Gain** : des journées remplies au lieu de trous d'emploi du temps ; moins de déplacements pour rien.
- **Usage régulier** : quotidien pour les prestataires, artisans, transporteurs, commerciaux.
- **Pourquoi payer** : chaque rendez-vous sauvé est un revenu ; la fonction se rentabilise dès le premier absent évité.

### 11. Déstockage des dormants — remettre en mouvement l'argent qui dort sur les étagères
- **Problème grave** : le stock qui ne tourne pas immobilise la trésorerie et finit en perte (péremption, obsolescence) ; le coût de détention médian mesuré est ~10 %/an [S — APQC].
- **Fonctionnement** : Business Grow calcule les dormants **depuis les factures et mouvements réels** (pas depuis une dernière-conversation déclarée) ; la liste arrive classée par valeur immobilisée, avec le geste adapté : relance des anciens clients sur ces produits, offre « avant qu'il ne parte », retour fournisseur proposé quand le fournisseur est géré.
- **Gain** : de la trésorerie récupérée sans nouvel investissement ; des invendus transformés en ventes.
- **Usage régulier** : revue hebdomadaire/mensuelle, mais l'actif (la liste) est permanent et priorisé.
- **Pourquoi payer** : le stock dormant moyen d'un petit commerce vaut souvent plusieurs mois d'abonnement.

### 12. Production du jour & pertes — savoir ce que l'atelier ou la cuisine a vraiment produit (et perdu)
- **Problème grave** : en restauration comme en fabrication, les pertes en production (gaspillage alimentaire estimé à 4–10 % des achats dans la restauration structurée [S]) grignotent la marge sans que personne ne les voie.
- **Fonctionnement** : saisie courte du jour (produits fabriqués, quantités, pertes et motif) en moins d'une minute ; le rendement et les pertes sont rapprochés des ventes du jour ; les écarts récurrents sont signalés.
- **Gain** : les pertes deviennent visibles et donc traitables ; la marge du jour devient lisible.
- **Usage régulier** : quotidien, en fin de journée — geste court, répété, donc créateur d'habitude.
- **Pourquoi payer** : 1 % de pertes en moins à la production vaut plus que l'abonnement pour la plupart des ateliers et cuisines.

### 13. Carnet véhicule — chaque kilomètre et chaque litre justifiés
- **Problème grave** : carburant et déplacements non justifiés sont un canal classique de perte (et de suspicion) dans les petites entreprises équipées de véhicules.
- **Fonctionnement** : journal par véhicule (déplacements, carburant, entretien) saisi en quelques gestes par le conducteur ; rapprochement avec les tournées et livraisons du jour ; le patron voit les écarts (consommation anormale, trajets sans livraison).
- **Gain** : les fuites carburant/de temps deviennent détectables ; les coûts par tournée deviennent calculables.
- **Usage régulier** : à chaque déplacement — quotidien pour les entreprises concernées.
- **Pourquoi payer** : un seul plein injustifié détecté par mois dépasse largement l'abonnement.

### 14. Parrainage mesuré — savoir qui vous apporte vraiment des clients
- **Problème grave** : la recommandation de proches est le canal de confiance le plus fort (88 % des consommateurs déclarent lui faire le plus confiance, Nielsen [S]) — mais sans mesure, impossible de remercier, relancer ni récompenser les bons prescripteurs.
- **Fonctionnement** : à la création d'un contact par recommandation, le prescripteur est noté ; le compteur de parrainage par client suit les ventes effectivement conclues issues de ses recommandations ; le remerciement/remise peut être préparé en un clic.
- **Gain** : les meilleurs prescripteurs deviennent visibles et entretenus ; le bouche-à-oreille devient un canal piloté.
- **Usage régulier** : lecture hebdomadaire des compteurs ; l'actif s'accumule avec le temps.
- **Pourquoi payer** : le coût d'acquisition par parrainage mesuré est quasi nul ; la fonction défend le canal de vente le moins cher qui soit.

### 15. Fiabilité fournisseurs — ne plus dépendre d'un fournisseur qui ne livre pas
- **Problème grave** : retards et livraisons partielles fournisseurs cassent les promesses clients et bloquent la trésorerie (« payé mais pas reçu »).
- **Fonctionnement** : à chaque commande, les délais annoncés vs réels et les écarts de livraison sont enregistrés ; le score de fiabilité par fournisseur guide les réclamations (dossier pré-rempli) et le choix de réassort de Rupture zéro.
- **Gain** : des achats transférés vers les fournisseurs qui livrent ; des retards contestables preuves à l'appui.
- **Usage régulier** : à chaque commande et réception.
- **Pourquoi payer** : une livraison manquante évitée au trimestre suffit à rentabiliser la fonction.

> **Retrait assumé par cette sélection** : l'« Accords échelonnés » de l'étude précédente est conservé (n°7) ; la « Fabrication » et la « Production restauration » sont fondues en une seule fonction « Production du jour & pertes » (n°12) à modes spécialisés — une seule saisie courte, deux vocabulaires. Aucune des 15 n'est un simple tableau de bord : chacune produit un geste, un document, une preuve ou une décision.

---

## 2. LA LISTE FINALE DES 15 FONCTIONNALITÉS

| # | Fonction | Catégorie | Le geste central | L'actif accumulé |
|---|---|---|---|---|
| 1 | **Répondre d'abord** | Vendre | Capturer la demande entrante en 2 gestes, chronomètre de réponse | Délais de réponse, taux de conversion des demandes |
| 2 | **Tournée commerciale** | Vendre | Tournée du jour ordonnée zone/urgence, commande + encaissement sur place | Historique de visites, zones couvertes |
| 3 | **Rendez-vous tenus** | Vendre | Confirmation + rappel WhatsApp, suivi honoré/absent | Fiabilité par client |
| 4 | **Parrainage mesuré** | Vendre | Noter le prescripteur, compter les ventes issues du parrainage | Réseau de prescripteurs classé |
| 5 | **Sentinelle trésorerie** | Trésorerie & marges | Chiffre du jour « jours de trésorerie » + 3 leviers exécutables | Prévisions, promesses, échéanciers honorés |
| 6 | **Accords échelonnés** | Trésorerie & marges | Échéancier partagé, promesses datées, relances à l'échéance | Soldes par accord, historique de paiement client |
| 7 | **Prix de revient réel** | Trésorerie & marges | Marge réelle par produit, garde-fou sous le coût | Coûts complets, marges par produit |
| 8 | **Dossier finançable** | Trésorerie & marges | Dossier prêteur assemblé depuis les données réelles | Historique présentable (PDF) |
| 9 | **Rupture zéro** | Stock & production | Seuil de sécurité → commande fournisseur pré-remplie | Niveaux de stock, historique de réassort |
| 10 | **Déstockage des dormants** | Stock & production | Dormants calculés depuis les factures, gestes de remise en mouvement | Valeur immobilisée suivie |
| 11 | **Production du jour & pertes** | Stock & production | Saisie courte du jour, rendement et pertes rapprochés des ventes | Rendement par jour/produit |
| 12 | **Fiabilité fournisseurs** | Stock & production | Délais réels vs annoncés, score par fournisseur | Scores fournisseurs, dossiers de réclamation |
| 13 | **Caisse sous contrôle** | Confiance & contrôle | Comptes employés, journal des gestes sensibles, clôture du soir | Journal attribué, écarts tracés |
| 14 | **Coffre-fort de preuves** | Confiance & contrôle | Photo + référence à chaque remise/encaissement, concordance | Archive de preuves par transaction |
| 15 | **Carnet véhicule** | Confiance & contrôle | Journal par véhicule, rapprochement tournées/livraisons | Consommations, coûts par tournée |

**Les cinq conservées** (base non négociable, §1 de la demande) : Répondre d'abord (#1), Sentinelle trésorerie (#5), Caisse sous contrôle (#13), Coffre-fort de preuves (#14), Tournée commerciale (#2). Les dix nouvelles (§1 ci-dessus) complètent : Rupture zéro (#9), Accords échelonnés (#6), Prix de revient réel (#7), Dossier finançable (#8), Rendez-vous tenus (#3), Déstockage (#10), Production & pertes (#11), Carnet véhicule (#15), Parrainage mesuré (#4), Fiabilité fournisseurs (#12).

---

## 3. LES DEUX ESPACES ET LEUR ARCHITECTURE

### Espace A — Business Grow Agent IA
Interface conversationnelle dédiée, conçue d'après la capture de référence (fond sombre quasi noir, barre latérale des conversations, zone centrale de dialogue, champ de saisie arrondi en bas, accent cyan réservé aux actions). L'agent n'est **pas** une seizième fonctionnalité : c'est la porte d'entrée intelligente qui exploite les 15.

**Structure de l'écran** (conforme à la capture) :
- **Barre latérale gauche** : « Nouvelle conversation », historique des échanges (regroupé par jour), section « Actions en attente » (opérations préparées par l'agent qui attendent la confirmation de l'entrepreneur), accès rapide aux deux espaces en tête.
- **Zone centrale** : fil de conversation ; les réponses de l'agent présentent les chiffres avec leur source (« d'après vos encaissements des 7 derniers jours »), jamais des nombres inventés ; les résultats d'action s'affichent comme des **cartes d'action** (ce qui a été fait, sur quoi, avec le bouton « Annuler » quand l'opération est réversible, et le lien vers la fonctionnalité concernée).
- **Champ de saisie** : zone de texte arrondie avec bouton d'envoi cyan ; commandes rapides au-dessus (analyse de la semaine, clients à relancer, urgences du jour) et suggestions contextuelles sous le champ ; pièce jointe (photo d'une facture, capture d'un reçu) pour préparer une saisie.
- **Confirmations** : toute écriture (créer une tâche, préparer une relance, générer un document) passe par une carte « prêt à exécuter » que l'entrepreneur valide ou modifie — l'agent ne sort jamais sans accord, conformément au socle existant (journal annulable, 4 écritures réelles après validation déjà codées).
- **Contexte** : l'agent garde le contexte utile de la conversation en cours ; la mémoire longue reste consentie et visible (l'entrepreneur voit et peut effacer ce que l'agent retient).

**Capacités attendues** (exemples de la demande, couverts par les outils existants et futurs) : analyser les ventes, lister les clients à relancer, expliquer une baisse de trésorerie à partir de la prévision, identifier les produits qui perdent de l'argent (Prix de revient réel), préparer le programme de demain (Tournée + Rendez-vous), hiérarchiser les urgences (briefing), préparer une relance (message préparé + Accords échelonnés). L'agent lit les données des 15 fonctionnalités avec les permissions du compte connecté ; il ne voit que l'entreprise de l'utilisateur (relecture serveur déjà en place).

### Espace B — Business Grow Fonctionnalités
La bibliothèque des 15, organisée en **4 catégories** (Vendre · Trésorerie & marges · Stock & production · Confiance & contrôle). La page d'accueil de l'espace n'est **pas** une grille uniforme : chaque catégorie a sa mise en page, et chaque carte de fonctionnalité est vivante (indicateur réel du moment : « 3 demandes en attente », « 19 jours de trésorerie », « 2 produits sous le seuil ») avec son action rapide principale. Cliquer une carte ouvre l'interface métier complète de la fonction (voir §5).

### Communication entre les deux espaces
- **Registre d'outils unique** : chaque fonctionnalité expose à l'agent des opérations typées (lire, préparer, exécuter après confirmation) — l'architecture actuelle le permet déjà (17 outils MCP natifs + socle agent à 9 outils) ; les 15 nouvelles capacités s'y ajoutent une à une, sans reconstruction.
- **Liens bidirectionnels** : depuis l'agent, « Voir dans Sentinelle » ouvre la fonction au bon endroit ; depuis une fonction, « Demander à l'agent » ouvre une conversation pré-remplie avec le contexte (ex. « Analyse mes impayés de cette semaine »).
- **Permissions** : un même moteur de rôles (socle de la Phase 0) gouverne ce que l'entrepreneur, ses employés et l'agent peuvent voir/exécuter ; l'agent agit toujours au nom et dans les droits du compte connecté.
- **Extensibilité** : ajouter une capacité = déclarer ses opérations dans le registre + brancher ses écrans dans l'Espace B ; ni l'agent ni la navigation n'ont besoin d'être reconstruits.

---

## 4. ORGANISATION DE LA NAVIGATION

**Ordinateur (barre latérale, deux zones clairement séparées)** :
1. En tête : le basculeur d'espaces — **Agent IA** / **Fonctionnalités** (état actif en cyan).
2. Zone Agent IA : Nouvelle conversation · Conversations · Actions en attente (badge du nombre).
3. Zone Fonctionnalités : Accueil des 15 · les 4 catégories dépliables (Vendre / Trésorerie & marges / Stock & production / Confiance & contrôle) avec les fonctions ; badge d'alerte sur la fonction concernée (rupture, échéance échue, demande en attente).
4. Pied : Alertes (centre unique des échéances et seuils), Réglages (entreprise, employés, intégrations/plugins, MCP).

**Mobile** : barre basse à 4 onglets — **Agent** · **Boîte à outils** (les 15 par catégorie) · **Alertes** · **Menu** (réglages, intégrations). Le geste rapide de capture de Répondre d'abord reste accessible en un tap depuis n'importe quel écran (bouton flottant), car c'est le geste le plus fréquent du terrain.

**Accueil Fonctionnalités** : en haut, la carte Sentinelle (chiffre du jour) ; les demandes en attente de Répondre d'abord ; puis les catégories en sections, chacune avec ses cartes vivantes — l'entrepreneur tombe sur « ce qui demande une action » avant de naviguer.

---

## 5. EXPÉRIENCE UTILISATEUR ET PRINCIPALES INTERFACES

**Direction artistique** (conforme à la capture et à la demande) : fond noir élégant (#05070a-ish), surfaces relevées douces, accent **cyan** réservé aux actions primaires et aux états actifs, texte blanc/gris lisible ; typographie système claire à hiérarchie forte (titres courts, chiffres grands) ; cartes à coins arrondis et ombres discrètes ; animations courtes (fondu, translation) uniquement en retour d'action ; aucun élément décoratif sans fonction. Responsive complet : la grille des cartes passe de 4 colonnes (desktop) à 2 (tablette) puis 1 (mobile) ; l'agent occupe tout l'écran mobile avec le champ de saisie collé en bas.

**Anatomie d'une carte de fonctionnalité** (Espace B) : icône cohérente (jeu d'icônes unique, trait fin), nom commercial, une phrase de valeur (« Ne manquez plus une demande entrante »), un indicateur vivant réel ou « — » quand la donnée n'existe pas encore (discipline multi-devises et montants inconnus déjà en place), et le bouton de l'action principale. La carte n'est jamais un simple lien vers un tableau de bord : elle mène à l'interface métier.

**Interfaces internes types** (une par famille de fonctions, déclinées par fonction) :
- **Boîte de réception** (Répondre d'abord, Accords échelonnés) : file triée par urgence/temps d'attente, geste principal en un tap, résultat coché en fin de traitement.
- **Cockpit chiffré** (Sentinelle, Prix de revient réel, Déstockage) : le chiffre du jour en grand, les 3 leviers exécutables, le détail au clic — jamais de mur de graphiques.
- **Journal de terrain** (Tournée, Carnet véhicule, Production du jour) : saisie courte en bas d'écran, adaptée au mobile et aux mains occupées ; totaux du jour en tête.
- **Dossier/preuves** (Coffre-fort, Dossier finançable, Fiabilité fournisseurs) : archive consultable par transaction, photo jointe, export propre (PDF) en un geste.
- **Clôture/contrôle** (Caisse sous contrôle) : gestes du jour attribués par employé, écart du soir en clair, revue hebdomadaire.

**Accessibilité du geste** : aucune action critique n'exige plus de 3 taps ; les libellés sont honnêtes sur les limites (« concordance vérifiée », jamais « paiement vérifié par l'opérateur » en V1) ; les états vides expliquent le premier geste à faire plutôt que d'afficher un zéro intimidant.

---

## 6. PLAN DE RECONSTRUCTION PAR PHASES

> Principe général : **additif d'abord, retrait ensuite, jamais destructif**. On construit la nouvelle expérience *à côté* de l'ancienne sur la branche, on la fait vivre, puis seulement on retire les anciennes interfaces par une décision séparée. Aucune phase de ce plan ne supprime de donnée ; les migrations éventuelles seront **additives** (nouvelles tables/colonnes), validées avant exécution, et la production n'est touchée qu'avec autorisation explicite.

### Phase 0 — Socles transverses (prérequis partagés)
- **Rôles employés** : comptes/invitations à droits limités (nécessaires à Caisse, Tournée, Carnet véhicule).
- **Journal des gestes** : exposer l'auteur réel des enregistrements (la base porte déjà `user_id` ; l'API ne l'expose pas encore) — écritures additives de lecture.
- **Pièces jointes/preuves** : stockage d'images avec quotas (Coffre-fort, Dossier, Carnet véhicule) ; **centre de notifications unique** (sert les alertes des 15).
- Décision de données : les tables actuelles `module_records` et le socle Edge `business-grow` sont **conservés** — les 15 fonctions y écrivent leurs enregistrements comme les modules actuels l'ont fait.

### Phase 1 — La nouvelle coquille (deux espaces)
- Nouvelle navigation (Agent IA / Fonctionnalités, 4 catégories), direction artistique sombre/cyan, accueil Fonctionnalités à cartes vivantes.
- **Espace Agent IA** : conversation selon la capture (barre latérale, fil, cartes d'action, confirmations, historique, commandes rapides), branché sur le socle agent existant et son registre d'outils.
- L'ancienne expérience reste accessible pendant la transition (non visible par défaut seulement à la bascule de la Phase 4).

### Phase 2 — Les 5 fonctionnalités conservées
- Répondre d'abord, Sentinelle trésorerie, Caisse sous contrôle, Coffre-fort de preuves, Tournée commerciale — chacune avec son interface métier (§5) et ses opérations dans le registre de l'agent.
- C'est ici que le socle Phase 0 est éprouvé (attribution, preuves, notifications).

### Phase 3 — Les 10 nouvelles, par vagues
- **Vague Trésorerie & marges** : Accords échelonnés, Prix de revient réel, Dossier finançable.
- **Vague Stock & production** : Rupture zéro, Déstockage des dormants, Production du jour & pertes, Fiabilité fournisseurs.
- **Vague Vendre & confiance** : Rendez-vous tenus, Parrainage mesuré, Carnet véhicule.
- Chaque vague livre l'interface, les opérations agent, et la migration des données correspondantes depuis les modules actuels (voir §6.1).

### Phase 4 — Bascule et conservation des données
- Les comptes existants basculent sur la nouvelle coquille ; les données actuelles `module_records` sont **relues dans les nouvelles fonctions** par les correspondances du §6.1 (aucune ressaisie).
- Les anciennes interfaces sont retirées de la navigation ; le socle technique (Edge `business-grow`, registre MCP, importateurs) est conservé tel quel.

### Phase 5 — Retrait des anciennes surfaces (décision séparée, sur autorisation)
- Suppression des écrans/modules devenus redondants, nettoyage du code mort — uniquement après validation d'usage de la nouvelle expérience, et jamais par une migration destructive de données.
- La **vitrine boutique native** suit son plan séparé déjà livré (attente d'autorisation) ; hors périmètre de cette reconstruction.

### 6.1 Correspondances ancien → nouveau (conservation des données)
| Ancien (module actuel) | Nouveau domicile des données |
|---|---|
| CRM contacts/pipeline/tâches | Répondre d'abord (contacts, demandes), Tournée, Rendez-vous |
| Ventes & documents | Tournée (commandes), Accords échelonnés (factures), Prix de revient réel |
| Finance (créances, échéancier-vue, promesses, litiges) | Accords échelonnés, Sentinelle, Coffre-fort (preuves des litiges) |
| Trésorerie & prévision | Sentinelle trésorerie (moteur conservé) |
| Catalogue & mouvements, Achats & réceptions | Rupture zéro, Déstockage, Production & pertes, Fiabilité fournisseurs |
| Rentabilité | Prix de revient réel, Dossier finançable |
| Marketing & messages préparés | Répondre d'abord, Parrainage mesuré, Rendez-vous tenus |
| Modules génériques (13) | Fondus dans les fonctions dédiées ; moteur conservé en « Mes suivis » optionnel |
| Automatisations & briefing | Centre de notifications (Phase 0), bouche de l'agent |

### 6.2 Composants techniques réutilisés tels quels
Socle `module_records` + Edge `business-grow` (relecture serveur, RLS) ; moteur de prévision de trésorerie ; conversions facture→créance et documents partageables ; liens WhatsApp préparés ; socle agent (routage, quotas, journal annulable, écritures après validation) ; automatisations déterministes ; registre MCP natif (17 outils) et client MCP externe ; importateur de boutiques (plugin, ponctuel) — **les plugins externes restent des intégrations, jamais des boutiques natives**.

### 6.3 Nouvelles tables/permissions envisagées (additives, à valider en Phase 0)
Employés & rôles (invitations, droits par fonction) ; pièces jointes (métadonnées + bucket de stockage avec quotas) ; notifications (centre unique) ; conversations de l'agent si l'historique doit persister au-delà de la session. Aucune migration destructive ; chaque ajout est réversible.

---

## Décision attendue

Validation de : (1) la sélection des 10 nouvelles et la liste des 15, (2) l'architecture des deux espaces et la navigation, (3) la direction artistique d'après la capture, (4) l'ordre des phases. Après validation seulement, la reconstruction démarre phase par phase — en commençant par la Phase 0 (socles) — toujours sans suppression en production, sans migration destructive, sans fusion ni déploiement tant que l'autorisation n'est pas donnée.

*Fin du document de conception — phase de validation, aucun code modifié.*
