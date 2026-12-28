# Étude comparative des propositions — fonctionnement concret, différenciation et limites techniques

*28 décembre 2026. Phase de décision produit : **aucun développement commencé, aucun module modifié** — recommandations uniquement.*
*Base factuelle : inventaires et audits précédents du dépôt (`VALEUR-BUSINESS-GROW-INVENTAIRE-ET-PISTES.md`, `RECHERCHE-PROBLEMES-ENTREPRENEURS-AFRIQUE.md`, `ETUDE-COMPLETE-BUSINESS-GROW.md`), vérifications du code citées ci-dessous (champs réels des modèles, logique du briefing et de la prévision, schéma `module_records`).*

---

# 1. LES CINQ PREMIÈRES PROPOSITIONS EN DÉTAIL

## 1.1 Répondre d'abord — capture et réactivité aux demandes entrantes (nouvelle, rang 1 de l'étude précédente)

### Fonctionnement écran par écran
1. **Capture (comptoir ou téléphone)** — *L'utilisateur* : un appel manqué, un message WhatsApp « vous avez ce modèle ? », un passant qui demande un prix → bouton « + Demande » (ou scan du QR code posé au comptoir qui ouvre WhatsApp avec un message pré-rempli). Il saisit en 2 gestes : nom/numéro si donné, besoin en quelques mots.
   *SORAHNEX fait automatiquement* : horodate la demande (heure d'arrivée = départ du chronomètre), crée ou rattache le contact (doublons détectés par téléphone — fonction existante), met la demande en tête de file.
2. **File d'attente « À rappeler d'abord »** — *L'utilisateur* : il ouvre la file ; chaque demande affiche son temps d'attente en direct (2 min, 47 min, 3 h) et le besoin résumé.
   *SORAHNEX fait* : trie par ancienneté × valeur estimée éventuelle, surligne les dépassements du seuil choisi (ex. 30 min).
3. **Réponse** — *L'utilisateur* : répond (bouton WhatsApp/appel depuis la fiche — liens existants), puis coche le résultat : rendez-vous pris / devis envoyé / affaire conclue / perdu (motif court).
   *SORAHNEX fait* : arrête le chronomètre au premier contact enregistré, calcule le délai de réponse, crée la tâche ou l'opportunité liée selon le résultat.
4. **Revue (hebdomadaire)** — *L'utilisateur* : consulte délai médian de réponse, part des demandes répondues < 1 h, demandes perdues sans réponse.
   *Résultat produit* : un compteur de demandes traitées, un délai médian, et la liste des demandes encore sans réponse.

### Ce qui existe aujourd'hui vs ce qui serait nouveau
- **Aujourd'hui** : le CRM enregistre des contacts avec un champ `source` en **texte libre** et `lastContactAt` ; les tâches (type appel/WhatsApp) se créent manuellement *après* coup ; le centre d'action (`buildActionCenter`) remonte des actions aube échéances, jamais une demande entrante en attente ; l'onglet Pilote priorise des contacts existants. **Rien ne capture la demande au moment où elle arrive, rien ne mesure le délai de réponse.**
- **Nouveau, concrètement** : exemple — un client appelle à 9 h 12, pas de réponse (occupé). Aujourd'hui : rien n'existe dans le système ; le client rappelle peut-être, sinon il achète ailleurs. Avec Répondre d'abord : l'employé coche « demande 9 h 12 — climatiseur 1,5 CV » en 5 secondes ; à 9 h 40 la file la montre en rouge (28 min) ; le patron la voit avant même de demander ; réponse donnée à 9 h 47, résultat « devis envoyé » → opportunité créée automatiquement avec le besoin. Le délai (35 min) est dans les statistiques.

### Limites techniques (honnête)
- **Peut-on détecter automatiquement une demande sans réponse ?** Non, pas sans intégration externe : ni lecture des fils WhatsApp (pas d'API de lecture grand public ; l'API WhatsApp Business officielle exige BSP, modèle par conversation payant — en phase 2 seulement, avec coûts par conversation et gabarits validés), ni remontée des appels manqués (suppose une intégration téléphonie opérateur/centre d'appels). **V1 = capture déclarative en 2 gestes + chronomètre** : fiable si le geste est adopté, ce qui est le vrai risque (formation, QR comptoir, bouton toujours visible). Ne jamais promettre une détection automatique silencieuse.
- **Données nécessaires** : heure d'arrivée (automatique), numéro/nom (saisie), besoin (texte court), résultat (choix en 1 tap). Rien d'autre.
- **Faisabilité infrastructure** : élevée (catégorie de records + file + boutons existants) ; la phase 2 « API WhatsApp » serait un chantier séparé avec coûts récurrents par conversation.

## 1.2 Sentinelle trésorerie — jours de survie quotidiens + actions en 1 clic (◆ proposition initiale)

### Fonctionnement écran par écran
1. **Accueil (widget sentinelle)** — *L'utilisateur* voit un chiffre : « **19 jours de trésorerie** » au rythme actuel, avec une jauge par rapport au seuil choisi (ex. alerte à 15 jours).
   *SORAHNEX fait* : calcule chaque matin — solde = paiements validés moins dépenses payées (moteur Trésorerie existant) ; consommation quotidienne moyenne = dépenses récurrentes + engagées lissées sur 30 jours ; jours = solde ÷ consommation, **par devise, jamais mélangées** (discipline existante).
2. **Détail des leviers** — *L'utilisateur* ouvre : les 3 causes du chiffre et les actions prêtes, chacune avec son effet estimé : « Relancer 5 créances en retard (effet estimé : +X » — calcul déjà produit par `actionsContreTrouDeCash`), « Reporter telle dépense récurrente de 6 jours », « 2 promesses dues demain ».
   *SORAHNEX fait* : chaque action a un bouton d'exécution reliée (relance → lien WhatsApp de la séquence ; report → modification de la dépense avec confirmation).
3. **Journal des seuils** — *SORAHNEX* consigne les franchissements de seuil (date, jours restants, action prise) ; l'utilisateur peut dire « vu, je gère » pour ne pas répéter l'alerte.
4. **Revue hebdomadaire** — tendance des jours de trésorerie sur 8 semaines (graphique simple), rattachée à la prévision 4/8/12 semaines existante pour le détail.

### Ce qui existe aujourd'hui vs ce qui serait nouveau
- **Aujourd'hui** : la **prévision 4/8/12 semaines** projette déjà créances pondérées par probabilité (affichée) et génère des actions chiffrées (`actionsContreTrouDeCash` : relancer les créances en retard avec l'écart pondéré, reporter les dépenses récurrentes) — **mais seulement quand une semaine de prévision passe négative**, et sur une page qu'il faut aller ouvrir. Le **Briefing du jour** affiche au maximum 3 priorités génériques (tâches dues, créances ≥30 j de retard, litiges, prochaines actions contacts) — pas un indicateur de survie.
- **Nouveau, concrètement** : exemple — mercredi, la prévision ne passe négative que « dans 3 semaines si rien ne change » : aujourd'hui, rien ne remonte à l'accueil. Demain : la sentinelle affiche « 16 jours » dès aujourd'hui (consommation lissée), franchit le seuil de 15 jours vendredi, et propose les 2 relances dont l'effet estimé couvre exactement le trou — l'utilisateur clique, les WhatsApp partent, la jauge remonte la semaine suivante. La différence n'est pas le moteur (il existe) : c'est le **signal quotidien, le seuil, et le bouton**.

### Limites techniques
- **Prévoir un manque avec des données incomplètes** : c'est le cas normal (créances sans échéance, dépenses non saisies). Le moteur existant traite déjà l'incertitude honnêtement (probabilités affichées, non-datées comptées à part, jamais de zéro inventé) : la sentinelle hérite de ces règles et doit **afficher sa propre fiabilité** (« estimation sur 62 % des sorties connues »). Un runway calculé sur des données partielles est une borne, pas une prédiction : le libellé le dira.
- **Ce qui ne sera jamais automatique** : encaisser à la place de l'utilisateur, prédire le comportement d'un client au-delà de l'ancienneté du retard (probabilité existante), ou couvrir les dépenses non saisies.
- **Faisabilité** : la plus élevée des cinq (moteur + actions déjà codés et testés) ; le travail est l'écran, le seuil et les boutons.

## 1.3 Coffre-fort de preuves transactionnelles (◆ proposition initiale)

### Fonctionnement étape par étape
1. **À la remise/encaissement** — *L'utilisateur* (vendeur/livreur) : sur la commande ou le paiement, bouton « Ajouter une preuve » → photo (marchandise remise, confirmation de transfert affichée par le client, produit chez le client) + référence saisie si mobile money (montant, expéditeur, n° de transaction — champs déjà présents sur le paiement : `reference`, `method`, `author`).
   *SORAHNEX fait* : horodate, rattache la preuve à la vente/paiement/livraison, et — si la référence ne correspond pas au montant/expéditeur attendus — affiche « paiement non concordant » **avant** que l'utilisateur ne libère la marchandise (avertissement, jamais blocage dur imposé).
2. **Consultation** — *L'utilisateur* : ouvre la fiche vente → section « Preuves » (photos, références, dates).
3. **En cas de litige** — *SORAHNEX* pré-remplit le dossier Litiges existant : l'inventaire de preuves actuel (factures, échéances, paiements, relances, échanges, livraison — `TypePreuve`) gagne un type « preuve terrain » avec les pièces du coffre déjà classées ; une preuve absente reste affichée absente (doctrine existante : jamais inventée).
4. **Recherche** — retrouver une preuve par client, commande ou référence.

### Ce qui existe aujourd'hui vs ce qui serait nouveau
- **Aujourd'hui** : le module Litiges **assemble** les preuves déjà en base (inventaire honnête : ce qui existe est listé avec sa source, ce qui manque est dit manquant) ; les paiements stockent référence/auteur en texte libre ; les commandes ont un statut « livrée » **déclaré** ; aucune photo n'est stockée dans le périmètre Business Grow.
- **Nouveau, concrètement** : exemple — un client conteste une double taxation après livraison. Aujourd'hui : le dossier Litiges montre facture + paiements + statut « livrée » auto-déclaré — le livreur adverse peut nier la remise. Demain : la fiche contient la photo de la marchandise chez le client, horodatée, + la référence du transfert concordante — le litige se clos en un écran. Pour le faux transfert : aujourd'hui, la référence saisie dans le paiement n'est confrontée à rien ; demain, la concordance montant/expéditeur/référence est vérifiée à la saisie et l'écart crie avant le départ du livreur.

### Limites techniques — comment vérifier réellement un paiement mobile money ?
- **Réponse courte : on ne peut pas le vérifier en temps réel de façon générique.** Les API marchandes Orange Money / Moov Money / Wave existent mais exigent des contrats commerçants par opérateur et par pays, avec KYC — hors de portée d'une V1 et variables d'un pays à l'autre. Il n'existe pas d'API universelle de vérification de transfert dans la zone.
- **Ce qui est réellement faisable** : (a) **contrôle de concordance** — l'utilisateur saisit montant/expéditeur/référence vus sur *sa* confirmation (ou lit la confirmation affichée par le client) et le système signale toute discordance avec le paiement attendu ; (b) **photo de la confirmation** (écran du client ou notification) archivée comme preuve ; (c) plus tard, sur les segments qui ont un compte marchand, une intégration opérateur par pays.
- **Ce qu'on ne promettra pas** : « paiement vérifié par l'opérateur ». Le libellé honnête : « concordance vérifiée, preuve archivée ».
- **Données nécessaires** : montant attendu (existant), référence + expéditeur (saisie sur le paiement existant), photo (nouveau stockage).
- **Faisabilité** : élevée (bucket images comparable à `storefront-assets` — réutilisable conceptuellement sans la boutique).

## 1.4 Caisse sous contrôle — anti-fraude employés + clôture quotidienne (◆ proposition initiale)

### Fonctionnement écran par écran
1. **Ouverture / prise de poste** — *L'employé* (compte lié à son téléphone) ouvre sa caisse : le système lui montre le fonds de départ et les gestes de la veille non soldés.
   *SORAHNEX fait* : chaque vente, remise, annulation, sortie de stock est enregistrée **sous son identité de compte** (aujourd'hui : les enregistrements portent le `user_id` en base mais l'interface ne l'expose pas, et l'« auteur » d'un paiement est un texte libre).
2. **Pendant la journée** — *L'employé* vend normalement. *SORAHNEX* journalise silencieusement les gestes sensibles : remise > seuil configuré, annulation de facture/ligne, sortie de stock sans vente, correction de prix, paiement annulé (motif déjà exigé par `validateCancellation`).
3. **Clôture du soir** — *L'employé* compte espèces + mobile money reçus et saisit les chiffres ; *SORAHNEX* compare à l'attendu (ventes espèces + mobile money du jour, fonds de départ) et affiche l'écart (± montant, devise par devise).
4. **Revue du patron** — *Le patron* reçoit : écarts de clôture par employé/jour, gestes sensibles de la semaine (remises, annulations) avec le détail, et les croisements suspects (sortie de stock sans vente + écart de caisse le même jour).

### Ce qui existe aujourd'hui vs ce qui serait nouveau
- **Aujourd'hui** : les mouvements de stock sont **anonymes** (pas d'attribution par employé dans l'interface) ; les paiements portent un champ `author` en **texte libre** (déclaratif, pas authentifié) ; les annulations exigent un motif (bon) mais ne sont pas rapportées ; il n'existe ni notion de poste/caisse, ni clôture, ni rôle employé distinct du propriétaire.
- **Nouveau, concrètement** : exemple — une remise de 25 % un mardi de 17 h. Aujourd'hui : invisible (la facture baisse, point). Demain : le journal du patron montre « 17 h 04 — remise 25 % sur facture F-221 (seuil 10 %) par Fatou, vente espèces 86 000 FCFA » ; la clôture du soir affiche −12 000 FCFA d'écart le même jour ; les deux faits, rapprochés, expliquent l'écart en une conversation au lieu d'un soupçon de 3 semaines.

### Limites techniques — identifier un écart et retrouver son origine
- **Ce qui est retrouvable** : tout geste *enregistré* par un compte employé distinct (ventes, remises, annulations, sorties) est attribuable et horodaté ; l'écart de clôture se décompose en gestes du jour — c'est le cœur de la valeur.
- **Ce qui ne l'est pas** : la vente **jamais enregistrée** (espèces encaissées sans fiche) ne laisse aucune trace exceptée via le stock : si la marchandise sort sans mouvement, l'écart apparaît à l'inventaire, pas à la caisse. Le système le dira honnêtement (« écart inexpliqué par les gestes enregistrés — vérifier le stock ») plutôt que de désigner un coupable.
- **Prérequis non négociables** : comptes employés individuels (si tout le monde partage le compte du patron, l'attribution est fictive) — c'est le chantier « rôles » de la Partie B, à construire une fois pour ◆2, n°5 (Tournée) et n°13 (Carnet véhicule).
- **Faisabilité** : moyenne (socle rôles + journal + écran de clôture ; les données de vente/paiement/stock existent).

## 1.5 Tournée commerciale — prévente terrain pour distributeurs (nouvelle, rang 5)

### Fonctionnement étape par étape
1. **Préparation (patron ou commercial)** — *L'utilisateur* génère la tournée du jour : clients à visiter triés par zone (champ `city` des contacts) et par anomalie (pas visité depuis X jours, rupture probable d'après ◆4, commande en retard). Chaque client affiche : adresse **texte libre + repère** (les adresses exactes n'existent pas partout : « derrière le marché, rue 12 »), historique (dernière commande, encours), produits habituels.
   *SORAHNEX fait* : ordonne la liste (zone → urgence), ne calcule aucun itinéraire routier.
2. **Visite** — *Le commercial* ouvre la fiche client sur place : nouveau stock/commande en brouillon aux prix catalogue, encaissement mobile money avec référence (concorde avec ◆1), photos si besoin (rayon du client, preuve de dépôt).
   *SORAHNEX fait* : crée le brouillon de vente lié au client, horodate la visite, enregistre le résultat (commandé / rien / absent / fermé).
3. **Retour de tournée** — *SORAHNEX* produit le rapport : visités, commandé, encaissé, absents — comparé au plan du matin ; les écarts (client prévu non visité) sont visibles.
4. **Suivi** — les commandes sortent en préparation (statuts Ventes existants) ; les clients non visités reviennent en tête de la tournée du lendemain.

### Ce qui existe aujourd'hui vs ce qui serait nouveau
- **Aujourd'hui** : les tâches peuvent être de type « rendez-vous » avec échéance et contact lié ; les commandes ont des statuts ; les contacts ont adresse/ville/prix négociés nulle part structurés. **Aucune notion de tournée, de visite enregistrée, de commande prise sur place ni de rapport de tournée.**
- **Nouveau, concrètement** : exemple — Slimane, commercial boissons, 38 points de vente à couvrir. Aujourd'hui : sa tournée est dans sa tête et son cahier ; le patron découvre les zones fantômes quand les ventes baissent. Demain : la tournée du jour liste 9 clients (dont 2 en anomalie : pas visités depuis 11 jours) ; Slimane prend 4 commandes et 1 encaissement sur place (référence photographiée) ; le soir, le patron voit « 7/9 visités, 4 commandes, 212 000 FCFA encaissés, 2 absents dont Hassan (2e fois) ».

### Limites techniques — organiser une tournée avec des adresses imprécises
- **Adressage réel en Afrique de l'Ouest** : adresses formelles rares ; repères locaux dominants. Le système doit donc traiter l'adresse comme du **texte + repère + ville**, jamais comme une coordonnée obligatoire.
- **Ce qui est faisable sans service externe** : tri par ville/zone saisie, séquencement par ancienneté de visite et urgence commerciale, bouton « ouvrir dans Maps » (requête texte vers l'application de cartographie du téléphone — lien, pas d'API payante), enregistrement du lieu par note du commercial.
- **Ce qui ne sera pas promis en V1** : optimisation d'itinéraire kilométrique (géocodage + routage = services externes, coûts et couverture variables), suivi GPS temps réel (consentement, batterie, coûts), preuve de présence automatique (la mention « visité » reste déclarative, corroborée par les commandes/encaissements/photos du commercial).
- **Faisabilité** : moyenne ; dépend du même socle rôles que ◆2 pour l'attribution des tournées.

---

# 2. MATRICE COMPARATIVE DES 15 PROPOSITIONS

Échelle 1–5. Pour **Complexité** et **Coûts récurrents**, 5 = élevé (défavorable) — toutes les autres colonnes : 5 = fort (favorable). ◆ = proposition initiale conservée.

| # | Proposition | Douleur principale | Gravité | Fréq. du problème | Valeur éco. | Différenciation | Fréq. d'utilisation | Fidélisation | Complexité | Coûts récurrents |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Répondre d'abord | Demandes entrantes sans réponse rapide | 5 | 4 | 5 | 4 | 4 | 4 | 3 | 1 |
| 2 | ◆ Sentinelle trésorerie | Découvrir le trou de cash trop tard | 5 | 5 | 4 | 3 | 5 | 5 | 2 | 1 |
| 3 | ◆ Coffre-fort de preuves | Litiges perdus + faux transferts | 4 | 5 | 5 | 5 | 5 | 4 | 3 | 2 |
| 4 | ◆ Caisse sous contrôle | Fraude/démarque interne invisible | 5 | 5 | 5 | 5 | 5 | 5 | 4 | 1 |
| 5 | Tournée commerciale | Tournées subies, zones fantômes | 4 | 5 | 4 | 4 | 5 | 4 | 4 | 1 |
| 6 | Accords de paiement échelonnés | Grosses ventes à crédit sans accord écrit | 4 | 3 | 5 | 4 | 3 | 4 | 3 | 1 |
| 7 | ◆ Rupture zéro | Rayons vides, ventes perdues | 4 | 4 | 4 | 3 | 3 | 4 | 3 | 1 |
| 8 | Rendez-vous tenus | Créneaux réservés puis désertés | 4 | 4 | 4 | 4 | 4 | 4 | 3 | 1 |
| 9 | ◆ Dossier finançable | Refus de crédit faute de dossier | 5 | 2 | 5 | 5 | 1 | 3 | 2 | 1 |
| 10 | Production du jour & pertes (resto) | Surproduction et gaspillage cuisine | 4 | 5 | 4 | 4 | 5 | 4 | 3 | 1 |
| 11 | Parrainage mesuré | Canal n°1 invisible et non entretenu | 3 | 3 | 3 | 4 | 2 | 4 | 3 | 1 |
| 12 | Déstockage des dormants | Capital dormant en stock lent | 3 | 3 | 4 | 4 | 2 | 3 | 2 | 1 |
| 13 | Prix de revient réel (fabrication) | Affaires vendues à perte sans le savoir | 4 | 3 | 4 | 5 | 3 | 3 | 4 | 1 |
| 14 | Carnet véhicule | Coût des tournées inconnu | 3 | 4 | 3 | 4 | 4 | 3 | 3 | 1 |
| 15 | Fiabilité fournisseurs mesurée | Délais/prix fournisseurs subis sans preuve | 3 | 3 | 3 | 4 | 3 | 3 | 2 | 1 |

## Justification des notes (par proposition)

1. **Répondre d'abord** — Gravité 5 : la demande non répondue est la vente perdue à sa source. Fréq. 4 : quotidienne pour les commerces à flux, pas pour le B2B à appels d'offres. Valeur 5 : chaque demande sauvée est une vente entière. Différenciation 4 : le CRM/tâches existent, mais aucun ne capte ni ne chronomètre l'entrant. Utilisation 4, fidélisation 4 : la file devient réflexe, mais la valeur dépend de l'adoption du geste de capture. Complexité 3 : capture déclarative simple ; la détection automatique coûterait une API (exclue de la note V1). Coût 1 : zéro externe.
2. **◆ Sentinelle trésorerie** — Gravité 5 (survie), fréq. 5 (chaque matin), valeur 4 (évite pénalités/découverts, indirectement des faillites), différenciation 3 (le moteur de prévision existe — l'apport est le signal + les boutons), utilisation 5/fidélisation 5 (habitude quotidienne), complexité 2 (moteur codé), coût 1.
3. **◆ Coffre-fort de preuves** — Valeur 5 : un faux transfert bloqué = une commande entière sauvée. Différenciation 5 : Litiges assemble des preuves internes ; la preuve terrain photo/référence n'existe pas. Fréq. 5 : chaque livraison à distance. Coût 2 : stockage d'images (le seul vrai coût récurrent du lot, maîtrisable par compression/quota).
4. **◆ Caisse sous contrôle** — Gravité/valeur/fréquence/fidélisation 5 : la fraude interne est continue, mesurable, et la fonction devient le gardien du magasin. Complexité 4 : rôles employés + journal + clôture (socle nouveau, partagé). Coût 1.
5. **Tournée commerciale** — Temps 5 dans l'étude précédente conservé ici via fréq. d'utilisation 5 et valeur 4 (couverture réelle vs déclarée, commandes captées sur place). Complexité 4 : dépend des rôles employés + saisie mobile irréprochable ; le géocodage est exclu volontairement.
6. **Accords échelonnés** — Gravité 4, valeur 5 (sécurise les plus grosses créances), différenciation 4 : l'Échéancier actuel est une vue, pas un accord avec engagement et rappels par échéance. Fréq. 3 : quelques grosses ventes par mois suffisent.
7. **◆ Rupture zéro** — Différenciation 3 seulement : seuils d'alerte et mouvements existent ; l'apport est la projection vitesse × délai plafonnée cash. Fréq. d'utilisation 3 (revue hebdomadaire), fidélisation 4 par les ventes sauvées.
8. **Rendez-vous tenus** — Marché plus étroit (services sur RDV) mais douleur quotidienne dans ce segment ; fréq. 4 partout dans le score. Complexité 3 (agenda + compteurs ; rappels par liens gratuits).
9. **◆ Dossier finançable** — Gravité/valeur/différenciation 5, mais fréq. 2 et utilisation 1 : c'est un événement rare et fondateur — d'où fidélisation 3 seulement. Complexité 2 (rapports existants).
10. **Production du jour & pertes** — Verticale restauration : fréq. 5 et utilisation 5 dans son segment, marché 3 (un seul secteur). Valeur 4 (points de food-cost ; retour médian 7:1 documenté [S — Champions 12.3, 2019]).
11. **Parrainage mesuré** — Gravité 3 (canal réel mais incrémental), utilisation 2 (le geste est rare : à chaque nouveau client), fidélisation 4 (le compteur de parrains attache les clients prescripteurs).
12. **Déstockage des dormants** — Valeur 4 (cash libéré chiffrable), utilisation 2 (revues mensuelles), complexité 2 (rotation déjà calculable). Fidélisation 3 : gain par à-coups.
13. **Prix de revient réel** — Différenciation 5 (aucun équivalent négoce/fabrication dans le produit), marché 2 (ateliers seulement), complexité 4 (nouveau modèle d'ordre de fabrication).
14. **Carnet véhicule** — Fréq. 4 (chaque tournée) mais gravité 3 (poste de coût, pas de survie immédiate) ; valeur 3 ; dépendance rôles employés (complexité 3).
15. **Fiabilité fournisseurs** — Valeur 3 (gains réels mais indirects via négociation), différenciation 4 (Achats enregistre, ne note pas), complexité 2 (constats sur réceptions existantes).

---

# 3. VALEUR MENSUELLE — POURQUOI L'ENTREPRISE CONTINUERAIT DE PAYER

Principe directeur : une fonction ne justifie un abonnement mensuel que si la douleur revient chaque mois **et** si la valeurcore — preuve, habitude ou données accumulées — grandit avec l'usage.

1. **Répondre d'abord** — La douleur revient *chaque jour* (chaque demande). La valeur s'accumule : l'historique des délais et résultats prouve le progrès (« vous répondez en 18 min contre 3 h en mars ») et les demandes perdues documentées deviennent un argument interne pour tenir le standard. Résiliation = retour aux demandes oubliées.
2. **◆ Sentinelle trésorerie** — Le rituel du matin. Plus les données sont tenues, plus le chiffre est crédible ; abandonner la sentinelle, c'est reperdre la visibilité quotidienne sur la survie. C'est la fonction-habitude n°1 du lot.
3. **◆ Coffre-fort de preuves** — La valeur est cumulative et historique : le coffre des preuves passées tranche les litiges *futurs* (y compris des mois plus tard). Chaque mois de livraisons ajoute des pièces impossibles à reconstituer ailleurs ; partir, c'est perdre son armure juridique.
4. **◆ Caisse sous contrôle** — La fraude potentielle est permanente ; la clôture quotidienne devient un rituel d'équipe. L'historique des écarts explique les pertes passées et protège en continu : résilier, c'est rouvrir la caisse les yeux fermés.
5. **Tournée commerciale** — La tournée est le chiffre d'affaires des distributeurs : quotidienne, structurante (plans → rapports comparables d'une semaine sur l'autre). Les zones fantômes documentées rendent le pilotage impossible à « désapprendre ».
6. **Accords de paiement échelonnés** — Les échéanciers en cours courent sur des mois : chaque échéance mensuelle reactivée est un encaissement sécurisé par la structure. Abandonner en cours d'échéancier perd le fil des engagements en cours.
7. **◆ Rupture zéro** — Revue hebdomadaire, ventes sauvées chaque semaine ; les délais fournisseurs mesurés s'affinent avec le temps (le système connaît *vos* fournisseurs mieux que vous). Valeur récurrente par les ventes non perdues.
8. **Rendez-vous tenus** — Dans les services, la douleur est hebdomadaire au minimum ; l'historique d'absences par client devient un actif (politique d'acompte fondée sur des faits). Le carnet de rendez-vous devient le système d'exploitation du service.
9. **◆ Dossier finançable** — Honnêtement : utilité épisodique (quelques dossiers par an). Sa valeur mensuelle ne tient pas seule — elle tient par l'effet « événement fondateur » (un crédit obtenu grâce au produit) et parce que la régularité des données (qui nourrit le score) suppose l'usage continu des autres fonctions. À vendre comme couronnement, pas comme raison mensuelle autonome.
10. **Production du jour & pertes** — Douleur *quotidienne* du restaurateur ; chaque point de food-cost récupéré se lit dans la marge du mois. L'apprentissage des préparations (par jour de semaine, par plat) est un actif qui ne peut pas être exporté ailleurs.
11. **Parrainage mesuré** — Valeur mensuelle modeste mais croissante : le compteur de filleuls et les remerciements entretenus font des clients des prescripteurs actifs ; l'effet réseau interne à la clientèle s'auto-entretient.
12. **Déstockage des dormants** — Gain par à-coups mensuel (« 385 000 FCFA débloqués ce mois-ci ») : episodic mais mémorable ; la liste des dormants se régénère à chaque revue.
13. **Prix de revient réel** — Chaque affaire chiffrée sur le réel des précédentes : les devis s'améliorent en continu, et l'historique des écarts estimé/réel est un savoir d'atelier irremplaçable ailleurs.
14. **Carnet véhicule** — Le carburant se paie chaque semaine ; le coût par tournée devient un réflexe de tarification des livraisons. Valeur mensuelle réelle mais secondaire (dépend du parc).
15. **Fiabilité fournisseurs mesurée** — La mémoire des délais/écarts s'accumule et devient l'argument de négociation de chaque commande suivante ; changer d'outil, c'est perdre la preuve des torts fournisseurs.

**Lecture honnête** : les propositions à justification mensuelle autonome forte sont 1, 2, 3, 4, 5, 8, 10 (douleur quotidienne/hebdomadaire + actif accumulé). Les propositions 9, 11, 12, 13, 14, 15 sont des valeurs d'appoint ou de segment — excellentes en complément, insuffisantes seules pour porter un abonnement, et elles ne doivent pas être vendues comme telles.

---

# 4. ARCHITECTURE CIBLE DE BUSINESS GROW (organisation proposée — aucune modification apportée)

## 4.1 Principes d'organisation
1. **Un seul écran par réalité** : les fusions de la Partie B de l'étude précédente (Relances unifiées dans Finance ; modules génériques fondus dans les dédiés, moteur conservé comme « Mes suivis » optionnel) sont la condition pour ajouter sans épaissir.
2. **Les plugins restent dehors** : import de boutiques, MCP et connecteurs vivent dans Intégrations/MCP ; aucune des 15 propositions ne recrée de boutique ni de canal transactionnel natif.
3. **Trois socles transverses avant les écrans** : (a) **rôles employés** (comptes individuels à droits limités — prérequis ◆2, Tournée, Carnet véhicule) ; (b) **journal d'audit des gestes** (qui a fait quoi, quand — la table porte déjà `user_id` par enregistrement, l'API ne l'expose pas encore) ; (c) **pièces jointes/preuves** (stockage d'images avec quotas — prérequis ◆1, n°5, n°13). Ces trois socles se construisent une fois et servent cinq propositions.

## 4.2 Navigation cible proposée (17 entrées + Réglages)

- **Accueil** — Vue générale + Briefing du jour + **Sentinelle trésorerie (◆3)** en chiffre d'ouverture + Rapports (déterministes et IA).
- **Clients** — CRM (contacts, segments, doublons), Pipeline, Tâches et activités, **Demandes entrantes (n°1)** en file prioritaire, **Rendez-vous (n°8)** comme agenda de tâches confirmé/rappelé.
- **Ventes** — Devis/Commandes/Factures/Documents ; **Tournée commerciale (n°5)** comme mode terrain de Ventes ; **Accords échelonnés (n°6)** dans le détail facture.
- **Argent** — Finance unifiée (tableau de bord, créances, échéancier-vue, relances unifiées, promesses, litiges alimentés par ◆1), Trésorerie & dépenses, prévision détaillée (la sentinelle y renvoie).
- **Stock & Achats** — Catalogue/mouvements, Fournisseurs/achats/réceptions, **Rupture zéro (◆4)**, **Déstockage (n°12)**, **Fiabilité fournisseurs (n°15)** ; modes verticaux Fabrication (n°13) et Restauration (n°10) comme vues spécialisées des mouvements.
- **Confiance** (groupe nouveau) — **Coffre-fort de preuves (◆1)**, **Caisse sous contrôle (◆2)**, **Carnet véhicule (n°14)** : les fonctions de vérité des gestes, visibles par le patron.
- **Croissance** — Marketing (campagnes, dormants calculés depuis les factures, **Parrainage n°15** en compteur), Messages préparés, Veille, **Dossier finançable (◆5)** en artefact de sortie, Brief Studio.
- **Assistant & Automatisations** — inchangés ; les automatisations gagnent une tournée serveur et alimentent un centre de notifications unique (qui sert aussi les Échéances).
- **Réglages** — inchangés.

## 4.3 Dépendances entre propositions (à construire dans l'ordre)
Socles (rôles, journal, pièces jointes) → ◆2/◆1/n°5/n°13 (attribution) ; moteur de prévision existant → ◆3 ; mouvements/achats existants → ◆4/n°12/n°15 ; liens WhatsApp existants → n°1/n°6/n°8 ; documents partageables → n°6 (accords) ; rapports existants → ◆5. Aucune proposition des 15 ne requiert d'API externe payante en V1 ; seules des phases 2 optionnelles en requerraient (WhatsApp Business API pour la détection automatique de demandes, API marchandes mobile money par pays pour la vérification bancaire — jamais promises en V1).

---

# 5. RECOMMANDATION FINALE

## Les 5 à développer en premier (ordre révisé après analyse technique)

1. **Répondre d'abord (n°1)** — *Justification économique* : attaque la demande entrante, valeur = ventes entières, marché maximal. *Justification technique* : faisable en V1 sans aucune API (capture déclarative + chronomètre), en réutilisant contacts/tâches/liens WhatsApp existants. Le risque est d'adoption (le geste de capture), pas technique — il se traite par le QR comptoir et un bouton permanent, et il est mesurable dès la première semaine (délai médian).
2. **◆ Sentinelle trésorerie (n°2)** — *Économique* : la survie (délais 60–120 jours) rendue visible chaque matin, avec les actions de la prévision existante enfin exécutables en 1 clic. *Technique* : la moins chère des cinq — moteur de prévision et actions chiffrées déjà codés et testés ; seul l'écran-seuil-boutons est neuf. C'est le « quick win » de confiance.
3. **◆ Caisse sous contrôle (n°4 → avancée au rang 3)** — *Économique* : la seule dont le ROI se lit en FCFA de pertes évitées dès les premières clôtures (fraude interne : perte médiane de cas élevée, détection tardive [S — ACFE]). *Technique* : exige le socle rôles/journal — donc avancée ici parce que ce socle débloque aussi n°5 (Tournée) et n°13 (Carnet véhicule) ; la construire en premier amortit trois propositions.
4. **◆ Coffre-fort de preuves (n°3)** — *Économique* : sinistres évités chiffrables (faux transfert bloqué, litige clos) à chaque geste à risque. *Technique* : faisable avec stockage d'images maîtrisé ; honnêteté de périmètre — concordance + preuve, jamais « vérification opérateur » en V1.
5. **Tournée commerciale (n°5)** — *Économique* : le canal de revenu des distributeurs, quotidien, avec des écarts (zones fantômes, tournées non rendues) aujourd'hui invisibles. *Technique* : dépend du socle rôles (rang 3) — d'où sa place après ◆2 ; l'adressage imprécis est traité par conception (texte + repère + ville, tri par zone/urgence, aucun routage promis).

*Par rapport au classement de l'étude précédente (Répondre, Sentinelle, Preuves, Caisse, Tournée), seul l'ordre interne des rangs 3–4 change : Caisse passe devant Preuves parce que son socle (rôles/journal) est le prérequis partagé le plus large, et parce que son ROI est démontrable dès la première clôture. L'ensemble des cinq est inchangé.*

## Différence concurrentielle durable sur le marché africain

- **◆2 Caisse + ◆1 Preuves** forment ensemble la **couche confiance transactionnelle** adaptée au terrain (mobile money, espèces, remise en main propre) : aucun SaaS de gestion global ne vend la preuve de remise ni la clôture de caisse attribuée par employé avec ces rails locaux. C'est le fossé le plus défendable : il repose sur des données (références OM/Wave, gestes, écarts) que seuls des acteurs déjà implantés dans l'usage réel accumulent.
- **◆3 Sentinelle** transforme les modules financiers existants en **habitude quotidienne** : la rétention vient de la répétition, pas de la nouveauté.
- **Répondre d'abord** occupe l'angle mort de tous les CRM classiques (pensés pour les contacts déjà créés, pas pour la demande qui arrive) avec une mécanique honnête (capture + chronomètre) compatible avec les contraintes WhatsApp réelles.
- **◆5 Dossier finançable**, en vague ultérieure, devient crédible *parce que* les couches ci-dessus produisent des données fiables et attribuées — le score de régularité est alors un actif qu'aucun concurrent ne peut fabriquer sans la même profondeur d'usage. C'est le chemin long vers un avantage que le capital seul ne rachète pas vite.

## Décision attendue

Arbitrage sur (a) les fusions proposées (Partie B de l'étude précédente), (b) le socle rôles/journal/stockage à construire en premier, (c) l'ordre des cinq ci-dessus ou un autre choix dans les 15, (d) l'autorisation distincte du plan de suppression de la vitrine native. Aucun développement ne commence avant cet arbitrage.

*Fin du rapport — analyse uniquement, aucun code modifié.*
