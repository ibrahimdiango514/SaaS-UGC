# Recherche produit — les problèmes qui font vraiment mal aux entrepreneurs

*Rapport de recherche — 28 décembre 2026. Phase de recherche et de stratégie : aucun développement n'a été commencé, aucun code modifié.*
*Cadrage : partir des problèmes réels des entreprises (priorité : PME et entrepreneurs d'Afrique francophone ; ouverture internationale signalée quand elle existe), jamais de l'inventaire de code. L'inventaire Business Grow (`docs/VALEUR-BUSINESS-GROW-INVENTAIRE-ET-PISTES.md`) sert uniquement de garde-fou anti-doublon.*

**Méthode et honnêteté des sources.** Chaque problème cite ses preuves avec éditeur et date. Trois niveaux de preuve coexistent et sont signalés comme tels : **[S]** statistique d'organisme reconnu (Banque mondiale, GSMA, IFC, OIT, ACFE) ; **[E]** étude/secteur (NielsenIQ, BrightLocal — souvent hors Afrique : le biais est signalé) ; **[T]** terrain/presse (cas réels datés, sans mesure de prévalence — jamais transformés en pourcentage). Quand aucune donnée fiable n'existe, c'est écrit noir sur blanc.

---

# A. LES 21 PROBLÈMES MAJEURS

## P1. L'argent des clients dort : les délais de paiement étranglent la trésorerie
- **Qui** : PME et commerçants qui vendent à crédit ou sur facture (B2B, gros, services).
- **Situations** : facture émise, échéance dépassée, relances hésitantes ; le fournisseur ou le loyer attend. Au Mali, les PME peuvent attendre 60 à 90 jours, voire davantage [S — MaliActu, 7 mai 2026]. Plus de sept PME africaines sur dix subissent des paiements au-delà des termes convenus, et 30 jours de délai s'étirent souvent à 60, 90, voire 120 jours [S — Financial Afrik, 23 nov. 2026].
- **Fréquence** : permanente dès qu'on vend à terme — les conditions 30 jours deviennent structurellement 60–120 jours.
- **Pertes** : liquidité paralysée, incapacité d'honorer ses propres engagements, investissements reportés, emplois menacés ; les problèmes de trésorerie liés aux retards figurent parmi les principales causes de fermeture (plus de 50 % des PME fermeraient dans les cinq ans) [S — Financial Afrik, 2026].
- **Solutions actuelles insuffisantes** : relances téléphoniques/WhatsApp manuelles, sans séquence ni trace ; les logiciels classiques supposent des clients qui paient à 30 jours.
- **Pourquoi SORAHNEX** : la douleur est quotidienne, monétaire et mesurable franc pour franc — le terrain de preuve idéal d'un SaaS.

## P2. Sans historique financier, pas de crédit : le mur du financement
- **Qui** : toute petite entreprise informelle ou peu formalisée.
- **Situations** : besoin d'un stock plus important, d'un équipement, d'un crédit fournisseur — refusé faute de dossier.
- **Ampleur** : l'écart de financement des MPME en Afrique subsaharienne est estimé à 331 milliards USD (IFC/MIT Sloan) [S — MOHAC Africa, 27 juin 2026, citant IFC] ; le rapport IFC *MSME Finance Gap 2026* évalue le manque mondial à 4 000 milliards USD, avec une demande potentielle des entreprises informelles d'Afrique subsaharienne de 243 milliards USD en 2023 (14 % du PIB régional) [S — The High Street Journal, 29 nov. 2026]. Les garanties exigées en Afrique avoisinent 181 % du montant du prêt, et la plupart des PME « n'ont tout simplement pas les registres formels dont les banques ont besoin » [S — MOHAC, 2026] ; environ une PME sur dix seulement détient les documents qu'un prêteur exige [S — NewsGhana, 29 juin 2026].
- **Solutions actuelles** : tontines, famille, microfinance chère ; les prêteurs numériques lisent les relevés mobile money quand ils existent — mais l'entreprise ne *produit* pas de dossier lisible.
- **Pourquoi SORAHNEX** : Business Grow accumule précisément (quand il est rempli) la matière d'un dossier : CA, assiduité de paiement, stock. Transformer ces données en document prêt-à-financer est un pont qu'aucun tableur ne construit.

## P3. Vendre sur WhatsApp sans rien tracer : des ventes qui s'évaporent
- **Qui** : commerçants et vendeurs sur réseaux sociaux — le mode de vente dominant.
- **Preuves** : plus de 60 % des petites entreprises d'Afrique subsaharienne réalisent au moins une partie de leurs ventes via WhatsApp/WhatsApp Business, mais la majorité n'a « aucune trace de leurs ventes, aucun historique client structuré » [S — CAPE Afrique, 29 août 2026]. WhatsApp y est décrit comme « une infrastructure commerciale », canal n°1 des interactions business [E — KGN, 20 mai 2026].
- **Situations** : commande négociée dans un fil, prix accordé oublié, reprise de conversation impossible un mois plus tard, double vente du dernier article à deux clients.
- **Pertes** : ventes répétées impossibles à cibler, accords reniés sans preuve, temps perdu à refaire défiler des fils.
- **Solutions actuelles** : la mémoire du téléphone + captures d'écran ; WhatsApp Business seul (catalogue, étiquettes) ne structure pas les ventes.
- **Pourquoi SORAHNEX** : c'est là que vivent les clients ; un système qui capte la vente depuis ce canal (sans API coûteuse : liens et gestes de l'utilisateur) résout le problème à sa source.

## P4. Les clients silencieux ne sont jamais relancés
- **Preuve** : 73 % des entrepreneurs ne relancent jamais leurs clients [S — CAPE Afrique, 2026]. Les clients passés ne sont quasi jamais recontactés avec une proposition complémentaire [S — CAPE Afrique, 2026].
- **Qui** : tout commerce à achats répétés.
- **Pertes** : le client dormant part chez le concurrent sans bruit ; le coût de réactivation est très inférieur au coût d'acquisition d'un nouveau client.
- **Solutions actuelles** : aucune détection calculée ; les « segments » manuels dépendent de la mémoire du dirigeant.
- **Pourquoi SORAHNEX** : la détection « forte valeur + silence anormal » est calculable dès que les factures existent — zéro saisie supplémentaire.

## P5. Être invisible là où les clients cherchent
- **Qui** : commerces locaux, artisans, services de proximité.
- **Preuves** : seuls 35 % des PME disposent d'un profil Google Business [E — BrightLocal 2026, échantillon **américain** : transposabilité à confirmer en Afrique francophone, mais le signe est cohérent avec l'informalité (P15)]. La quasi-totalité des répondants africains interrogés par CAPE acquiert ses clients par bouche-à-oreille et réseaux sociaux [S — CAPE, 2026].
- **Situations** : le client cherche « près de moi », ne trouve rien, achète ailleurs ; la boutique physique concurrence sans être visible numériquement.
- **Pertes** : flux de demande jamais capté, dépendance totale au passage piéton.
- **Pourquoi SORAHNEX** : transformer chaque client satisfait et chaque point de vente en surface de découverte (profil, QR, avis) coûte peu et se mesure (appels, demandes entrantes).

## P6. La réputation se joue sans le dirigeant : avis subis, jamais sollicités
- **Preuves** [E — BrightLocal, *Local Consumer Review Survey 2026* (11 fév. 2026, 1 002 consommateurs **US** — biais géographique signalé)] : 97 % lisent des avis avant de choisir ; 47 % refusent une entreprise de moins de 20 avis ; 85 % sont plus enclins à utiliser une entreprise après des avis positifs, 77 % sont dissuadés par des avis négatifs.
- **Situations** : un client mécontent écrit, personne ne répond ; des dizaines de clients satisfaits ne laissent aucun avis faute de demande.
- **Pertes** : le bouche-à-oreille négatif est permanent et trouvable ; l'actif « réputation » ne se capitalise pas.
- **Solutions actuelles** : demander poliment au comptoir (rarement fait, jamais systématique) ; agences marketing hors de portée.
- **Pourquoi SORAHNEX** : le moment de demander l'avis (paiement/livraison réussis) existe déjà dans les données ; automatiser la demande et préparer les réponses coûte presque rien.

## P7. Recevoir du mobile money sans jamais le rapprocher proprement
- **Preuves** : l'Afrique subsaharienne a traité 1,4 trillion USD en mobile money en 2025 (347 millions de comptes actifs à 30 jours ; l'Afrique de l'Ouest : 498 milliards USD, 76 services) [S — GSMA, *State of the Industry Report on Mobile Money 2026*, via Connecting Africa, 26 mars 2026]. Les volumes sont donc massifs ; la GSMA note que « la fraude reste répandue » [S — GSMA 2026].
- **Situations** : relevé OM/Wave sur un téléphone, factures à solder une à une dans un autre outil ; erreurs de montant, doubles paiements, factures soldées relancées par erreur.
- **Pertes** : heures de ressaisie, relations clients dégradées par des relances injustifiées, trésorerie illisible.
- **Pourquoi SORAHNEX** : le lettrage assisté (montant + expéditeur + date + référence) est un problème de données déjà connues des deux côtés — la solution tient dans la maison.

## P8. La fraude interne : la perte silencieuse des petites entreprises
- **Preuves** [S — ACFE] : l'organisation type perdrait ~5 % de son revenu annuel du fait de la fraude professionnelle (estimation des enquêteurs, à manier comme un ordre de grandeur) ; les organisations de moins de 100 employés affichent une perte médiane de 141 000 USD par cas (édition 2024) — le niveau le plus élevé *relativement* au revenu — et un schéma typique dure 12 mois avant détection. Seuls ~16 % des petites entreprises pratiquent des audits surprises et ~17 % une surveillance proactive des données (édition 2026) [S — ACFE]. Dans le commerce de détail, 29 % des démarques seraient imputables au vol interne [E — National Retail Federation].
- **Situations** : remises accordées « à un ami », sorties de stock sans vente, espèces non déclarées, annulations fictives — impossibles à voir quand une seule personne tient la caisse et le stock.
- **Solutions actuelles** : la confiance (« tout le monde se connaît ») ou la vidéosurveillance (coûteuse, passive).
- **Pourquoi SORAHNEX** : un journal des gestes sensibles + un rapprochement quotidien caisse/stock rend la fraude visible tôt — c'est le contrôle le plus rentable qu'une petite entreprise puisse avoir.

## P9. Les faux transferts mobile money : livrer sans jamais être payé
- **Preuves** [T — presse] : à Dakar, un trio a arnaqué plusieurs commerçants en envoyant de fausses confirmations de transfert Orange Money (commandes de 115 000 et 135 000 FCFA livrées puis jamais payées), affaire déférée au parquet [T — Dakaractu, nov. 2024]. À Saint-Louis, un faux agent Wave/Orange a soutiré 264 000 FCFA à un boutiquier en manipulant son téléphone [T — PressAfrik, 14 août 2026]. **Limite honnête : aucune statistique publique de prévalence n'a été identifiée** — le phénomène est documenté par cas, pas mesuré.
- **Situations** : capture d'écran « transfert effectué » présentée au comptoir ou envoyée sur WhatsApp ; la marchandise part avant vérification côté bénéficiaire.
- **Pertes** : la totalité de la commande, plus la livraison.
- **Pourquoi SORAHNEX** : un rituel de vérification (montant + numéro + référence + preuve attachée à la fiche de paiement, alerte si la vente est libérée sans match) transforme un réflexe individuel en règle d'entreprise.

## P10. Les ruptures de stock : des ventes perdues chaque jour
- **Preuves** [E — études retail internationales] : taux moyen de rupture ~8,3 % des références à un instant donné dans le monde ; ~4 % des ventes perdues ; 70–75 % des ruptures viendraient de causes internes au magasin (sous-estimation de la demande, cycles de commande trop longs, produit en réserve non mis en rayon) [E — GMA, *Retail Out-of-Stocks: A Worldwide Examination*]. NielsenIQ estimait à 7,4 % les ventes FMCG non réalisées faute de disponibilité en 2021 [E — NielsenIQ].
- **Situations** : le produit manquant fait partir le client (et souvent le panier entier) ; chez le commerçant africain, s'ajoute la durée d'importation/réassort fournisseur qui transforme une rupture en semaines sans vente.
- **Pertes** : ~4 % du chiffre d'affaires en borne basse documentée dans le retail moderne ; proportion supérieure probable en contexte informel (données locales insuffisantes).
- **Pourquoi SORAHNEX** : la vitesse de vente réelle + le délai fournisseur réel permettent de commander *avant* la rupture, au lieu de constater le rayon vide.

## P11. Le surstock : le capital qui dort en rayon
- **Inverse de P10** : trop commander immobilise la trésorerie (déjà rare, P1), provoque des périmés (alimentaire, cosmétiques) et masque les vols (P8). **Données** : pas de statistique africaine consolidée identifiée — le phénomène est établi en retail [E] mais son ampleur locale doit être traitée comme non quantifiée. Le couplage réassort↔prévision de trésorerie est la réponse structurelle.

## P12. L'approvisionnement fragile : délais, prix qui bougent, fournisseur unique
- **Qui** : commerçants dépendants d'importations ou d'un grossiste unique.
- **Situations** : délai fournisseur allongé → rupture (P10) ; hausse brutale d'un prix d'achat absorbée silencieusement (voir P17) ; défaillance du fournisseur principal sans alternative prête.
- **Preuves** : pas de statistique consolidée proprement africaine identifiée dans cette recherche — **[données insuffisantes, à documenter par entretiens terrain]** ; les mécaniques (délais d'import, volatilité des devises hors zone FCFA) sont établies qualitativement.
- **Pourquoi SORAHNEX** : délais réels mesurés par fournisseur + cotation concurrentielle rapide = l'acheteur cesse de subir ses délais.

## P13. Les coupures de courant : ~5 % des ventes envolées
- **Preuves** [S — Banque mondiale, *Enterprise Surveys* 2005–2025, note du 20 nov. 2026] : en Afrique subsaharienne, 75 % des entreprises déclarent des coupures (≈ 8 par mois), coûtant en moyenne **5,2 % des ventes annuelles** — plus de 25 fois la charge des économies OCDE. Avoir un groupe électrogène ne réduit pas les pertes déclarées et coûte cher (un cinquième de l'électricité des entreprises équipées).
- **Situations** : boutique fermée ou ralentie, chaîne du froid rompue (périssables), vente impossible le soir.
- **Pourquoi SORAHNEX** : hors de portée d'un SaaS seul — mais la douleur se traduit en exigences : historique conservé (rien n'est perdu quand le courant coupe), priorisation des tâches critiques, et argumentaire « survivez aux coupures » (voir F8).

## P14. Le dirigeant englouti par l'administration
- **Preuves** [E — données **américaines**, transposabilité à valider] : les propriétaires de PME passent en moyenne 23 h/semaine en tâches administratives (57 % d'une semaine de 40 h), dont 5,8 h de comptabilité/tenue des livres [E — SCORE *Small Business Owner Time Allocation Survey 2025*, 2 100 propriétaires]. Xero (2025) mesure ~11,9 h/semaine en tableurs chez les propriétaires US et une perte estimée de 449 USD/mois par erreurs/inefficacités [E — Xero via CfoTech, 11 déc. 2026]. **Limite : pas d'équivalent africain publié identifié** ; la structure (dirigeant = tout faire) est commune.
- **Situations** : la comptabilité se fait le soir, à la main, quand elle se fait ; les décisions commerciales attendent que les chiffres existent.
- **Pourquoi SORAHNEX** : chaque automatisation de saisie/rapprochement/relance rend des heures réelles — argument de paiement en temps, pas seulement en argent.

## P15. L'informalité comme point de départ, pas comme honte
- **Preuves** [S — OIT] : 85,8 % de l'emploi en Afrique est informel (89,2 % en Afrique subsaharienne ; Afrique de l'Ouest ~91–92 % selon les estimations récentes) [S — OIT, *Transition from the Informal to the Formal Economy in Africa* ; ISS Africa, 2026]. L'essentiel des employeurs africains sont eux-mêmes informels.
- **Conséquence produit** : l'utilisateur type n'a ni comptable, ni historique structuré, ni culture du logiciel de gestion. Tout outil qui suppose des données propres échoue au premier contact.
- **Pourquoi SORAHNEX** : construire pour l'informel (mobile, WhatsApp, mobile money, tolérance aux données partielles) puis *faire grandir* vers le formel (dossiers, preuves, conformité) est un chemin que les SaaS classiques — pensés pour l'entreprise déjà organisée — ne prennent pas.

## P16. Livrer et échouer : le dernier kilomètre mange la marge
- **Preuves** : le paiement à la livraison représenterait 60–85 % des transactions e-commerce en Afrique subsaharienne selon des données sectorielles citées en 2026 [E — icargos via *Market Insight Digest*, 23 juil. 2026] ; Jumia déclarait dans son rapport 2025 que les livraisons échouées représentaient 25 % de ses commandes COD brutes [S — dépôt annuel Jumia 2025, résumé sept. 2026] ; l'absence d'adressage national fiable est la contrainte n°1 du dernier kilomètre [E — Mogire et al., 2022, Kenya].
- **Situations** : client absent, monnaie impossible à rendre, adresse introuvable, refus au pas de la porte — chaque échec coûte le transport aller-retour et immobilise le produit.
- **Pourquoi SORAHNEX** : confirmation avant départ (appel/message préparé), historique de fiabilité du client, preuve de livraison et encaissement liés = moins d'échecs et moins de pertes sèches.

## P17. Vendre au mauvais prix parce qu'on ignore ses marges en temps réel
- **Qui** : commerçants en concurrence frontale (souvent via WhatsApp : le client obtient 3 prix en 10 minutes).
- **Situations** : remise accordée pour conclure sans connaître le coût réel ; hausse du prix d'achat absorbée pendant des semaines ; prix copié du concurrent sans savoir s'il est rentable.
- **Pertes** : « gagner du volume à perte » — l'activité croît, la trésorerie fond (connexion directe avec P1).
- **Solutions actuelles** : intuition et mémoire ; les analyses de marge (quand elles existent) sont mensuelles et après coup.
- **Pourquoi SORAHNEX** : coût + prix + historique de vente sont déjà dans le système ; afficher la marge *pendant* la négociation change la décision au seul moment où elle compte.

## P18. Les litiges sans preuves : « je n'ai jamais reçu » / « je n'ai jamais payé »
- **Qui** : toute entreprise livrant ou encaissant à distance.
- **Situations** : contestation sur la livraison, sur le paiement, sur la quantité ; sans preuve horodatée, le rapport de force pencille du côté du plus patient — ou du plus bruyant.
- **Preuves** : contexte GSMA (« la fraude reste répandue » dans le mobile money) [S — GSMA 2026] et cas documentés de faux transferts [T — Dakaractu, 2024]. **Prévalence non mesurée publiquement** (signalé honnêtement).
- **Pourquoi SORAHNEX** : une preuve constituée au moment du geste (photo, référence, confirmation) transforme un litige perdu d'avance en dossier court.

## P19. L'entreprise = une seule personne (et tout s'arrête sans elle)
- **Preuves** [E — données US, Xero 2025] : 44 % des propriétaires disent faire le travail de cinq personnes ou plus un jour normal. En contexte africain informel (P15), la concentration est structurelle : le téléphone du patron contient clients, prix négociés, dettes et promesses.
- **Situations** : maladie/voyage = activité en pause ; un employé laissé seul improvise les prix et les remises (voir P8) ; rien n'est transmis.
- **Pertes** : journées de vente perdues, erreurs de délégation, savoir-faire non transmissible — et exit/valorisation impossibles (rien n'existe hors de la tête du patron).
- **Pourquoi SORAHNEX** : délégation cadrée (tâches validées, limites, journal) + continuité (P20) = l'entreprise survit à l'absence de son patron.

## P20. Perdre son téléphone, perdre son entreprise
- **Situations** : le téléphone concentre caisse (mobile money), agenda, contacts WhatsApp et mémoire des prix ; vol/perte/casse = amnésie commerciale immédiate, et surface d'attaque directe (voir le cas du faux agent Wave ayant vidé un compte après manipulation du téléphone [T — PressAfrik, 2026]).
- **Preuves** : **prévalence non quantifiée publiquement** — signalé comme *[données insuffisantes]* ; le risque est structurel dès lors que le mobile money est la caisse (P7 : 1,4 trillion USD brassés en 2025).
- **Solutions actuelles** : aucune sauvegarde des données métier (contacts WhatsApp partiellement resynchronisables, le reste non).
- **Pourquoi SORAHNEX** : exports/sauvegardes automatiques et procédure de récupération = assurance-vie numérique de l'entreprise.

## P21. L'activité fragmentée : quatre canaux, zéro vérité unique
- **Qui** : commerçants présents en boutique physique, sur WhatsApp, Instagram/TikTok et au téléphone.
- **Preuves** [E — analyses sectorielles 2026] : les clients contactent d'abord par WhatsApp avant de visiter un site ou une boutique [E — Carrée Marketing, 19 juin 2026] ; les commandes arrivent de partout sans registre commun.
- **Pertes** : doubles promesses du même article, historique client éclaté, relances impossibles faute de vision complète.
- **Pourquoi SORAHNEX** : un registre unique alimenté depuis chaque canal (même manuellement mais au même endroit) est la condition de toutes les autres fonctions.

---

# B. SYNTHÈSE DES PREUVES (chiffres clés vérifiables)

| Fait | Source | Date |
|---|---|---|
| PME maliennes payées à 60–90 jours+ ; >7 PME africaines sur 10 payées au-delà des termes ; retards → fermetures | Financial Afrik ; MaliActu | 23 nov. 2026 ; 7 mai 2026 |
| Mobile money ASS : 1,4 trillion USD en 2025 ; 347 M de comptes actifs 30 j ; « fraude répandue » | GSMA, via Connecting Africa | 26 mars 2026 |
| Écart de financement MPME ASS ≈ 331 Mds USD ; informel ASS : demande potentielle 243 Mds USD (14 % PIB) | IFC (*MSME Finance Gap 2026*) via presse | 2026 |
| ~1 PME sur 10 détient les documents qu'un prêteur exige ; garanties ~181 % du prêt | NewsGhana / MOHAC Africa | 27–29 juin 2026 |
| Emploi informel : 85,8 % en Afrique (89,2 % ASS) | OIT | 2020 (données 2016-2018) |
| >60 % des petites entreprises vendent via WhatsApp sans trace structurée ; 73 % ne relancent jamais | CAPE Afrique | 29 août 2026 |
| Fraude professionnelle : perte médiane petites org. 141 000 USD/cas (2024) ; schémas de 12 mois ; ~16 % d'audits surprises | ACFE | 2024 / 2026 |
| Coupures de courant ASS : 75 % des firmes touchées, ~5,2 % des ventes perdues | Banque mondiale (*Enterprise Surveys*) | 20 nov. 2026 |
| Ruptures de stock : ~8,3 % des références ; ~4 % de ventes perdues ; 70–75 % causes internes magasin | GMA (mondial) ; NielsenIQ FMCG 7,4 % | 2002 ; 2021-22 |
| Avis en ligne : 97 % de lecteurs ; 47 % refusent < 20 avis ; 35 % des PME ont un profil Google (échantillon US) | BrightLocal | 11 fév. 2026 |
| COD dominant (60–85 % e-commerce ASS) ; échecs de livraison COD ≈ 25 % des commandes brutes Jumia (2025) | icargos (secteur) ; dépôt Jumia 2025 | 2026 ; 2025 |
| Temps administratif des dirigeants : 23 h/sem (dont 5,8 h compta) — échantillon US | SCORE ; Xero | 2025 |
| Faux transferts mobile money sur commerçants (cas 115–135 k FCFA) ; faux agent Wave (264 k FCFA) | Dakaractu ; PressAfrik | nov. 2024 ; 14 août 2026 |

**Limites assumées** : les données « temps de travail », « avis » et une partie « ruptures » sont nord-américaines/européennes (mécanismes transposables, amplitudes à confirmer par enquête terrain francophone) ; la prévalence des faux transferts et de la perte de téléphone n'est pas mesurée publiquement ; l'ampleur du surstock en contexte informel africain n'est pas consolidée.

---

# C. LES 15 NOUVELLES FONCTIONNALITÉS

## F1. Coffre-fort de preuves transactionnelles (+ garde anti-faux transfert)
- **Problème extrême** : P18 + P9 — litiges perdus faute de preuve et livraisons payées sur de « faux transferts ».
- **Utilisateur** : tout commerçant livrant ou encaissant mobile money à distance.
- **Fonctionnement** : à chaque vente livrée / paiement mobile money, un rituel en 2 gestes (photo de la remise ou de la confirmation de transfert + référence saisie) attache une preuve horodatée à la fiche ; la libération de marchandise sans référence concordante (montant + expéditeur + référence) déclenche un avertissement explicite « paiement non vérifié ». Le dossier de litige (existant) se pré-remplit depuis ces preuves.
- **Résultat** : litiges tranchés en minutes ; faux transferts bloqués avant départ de la marchandise.
- **Économie** : une livraison sauvée = la marge complète ; litiges évités = heures d'avocat/temps perdu.
- **Fréquence** : chaque livraison/encaissement à distance.
- **Pourquoi payer** : assurance visible contre des pertes totales, chiffrable au premier incident.
- **Différence** : Litiges (A4) prépare le dossier *après* le conflit ; ceci crée la preuve *avant*, au moment du geste.
- **Faisabilité** : **élevée** (photo + métadonnées ; les buckets de stockage existent déjà dans la plateforme).
- **Dépendances** : stockage d'images économique ; aucune API externe.

## F2. Caisse sous contrôle — anti-fraude employés et clôture journalière
- **Problème extrême** : P8 — la fraude interne silencieuse (perte médiane de cas ~141 k USD selon ACFE [S], schémas de 12 mois faute de contrôle).
- **Utilisateur** : boutiques et PME avec employés (vendeurs, caissiers, livreurs).
- **Fonctionnement** : comptes employés à droits limités ; journal des gestes sensibles (remise > seuil, annulation, sortie de stock hors vente, correction de prix) ; rituel de clôture quotidienne en 3 minutes (espèces comptées vs attendues + mobile money reçus vs déclarés) avec écart attribué au geste/responsable et résumé hebdomadaire au patron.
- **Résultat** : les écarts deviennent visibles le jour même ; l'effet dissuasif précède même la sanction.
- **Économie** : si la fraude/démarque interne vaut ne serait-ce que 1–2 % du CA, la fonction se paie chaque mois des dizaines de fois.
- **Fréquence** : quotidienne (clôture) + hebdomadaire (revue).
- **Pourquoi payer** : ROI démontrable en FCFA dès le premier écart expliqué ; nul ne désabonne un détecteur de vols.
- **Différence** : aucun module actuel ne journalise les gestes employés ni ne rapproche la caisse ; les mouvements de stock sont anonymes.
- **Faisabilité** : **moyenne** (rôles employés et journal d'audit à construire sur le modèle workspaces/permissions existant).
- **Dépendances** : gestion de membres existante à étendre ; aucune externe.

## F3. Dossier finançable — pack prêt-à-financer + score de régularité
- **Problème extrême** : P2 — sans dossier, pas de crédit fournisseur ni bancaire (écart ASS ≈ 331 Mds USD [S — IFC]).
- **Utilisateur** : PME cherchant stock, équipement ou crédit fournisseur.
- **Fonctionnement** : génération d'un dossier (PDF + lien) à partir des données réelles : CA mensuel 6–12 mois, taux de paiement à temps des propres clients, historique d'achats fournisseurs, valorisation du stock, soldes ; accompagné d'un **score de régularité** (« vos données sont vérifiables à X % ») et d'une check-list des pièces manquantes. Aucune promesse de crédit : un document honnête et complet.
- **Résultat** : des demandes de crédit fournisseur/bancaire enfin recevables ; des délais négociés plus longs parce que prouvés.
- **Économie** : un crédit fournisseur de 30 jours supplémentaires sur le fonds de roulement vaut souvent plus qu'une remise commerciale.
- **Fréquence** : épisodique (quelques fois par an) — mais événement fondateur.
- **Pourquoi payer** : la fonction qui « débloque de l'argent » se justifie seule ; les institutions exigent des documents — celui qui les produit proprement gagne.
- **Différence** : les rapports actuels sont internes ; ceci est un **artefact externe** destiné à un tiers (banque, fournisseur, bailleur), avec score de complétude.
- **Faisabilité** : **élevée sur les rapports** (exports existent ; packaging + scoring à ajouter).
- **Dépendances** : aucune API requise en V1 (document + lien) ; partenariats prêteurs en phase 2 uniquement, sans promesse.

## F4. Rupture zéro — réassort prédictif couplé à la trésorerie
- **Problème extrême** : P10/P11/P12 — ruptures qui font partir le client, surstock qui immobilise.
- **Utilisateur** : commerces à stock (détail, semi-gros, distribution).
- **Fonctionnement** : pour chaque produit suivi, vitesse de vente réelle (factures) + délai fournisseur réel (achats passés) → date de rupture projetée et quantité conseillée ; la proposition est **plafonnée par la prévision de trésorerie** (« vous pouvez commander X ; au-delà, tension de trésorerie le [date] ») ; commande fournisseur pré-remplie en un geste.
- **Résultat** : moins de rayons vides, moins de capital dormant, achats arbitrés avec le cash réel.
- **Économie** : bornes documentées de l'ordre de quelques % du CA en ventes perdues évitées [E — GMA] ; rotation améliorée = trésorerie libérée.
- **Fréquence** : hebdomadaire (revue des propositions), impact quotidien.
- **Pourquoi payer** : chaque rupture évitée est une vente encaissée de plus ; le lien cash évite la panne inverse.
- **Différence** : les alertes actuelles sont statiques (seuil fixe, A6) ; ceci est **prédictif et financier** (vitesse × délai × cash).
- **Faisabilité** : **moyenne** (les données vitesse/délai sont dans Ventes + Achats ; la projection est du calcul pur).
- **Dépendances** : aucune externe.

## F5. Machine à avis — demande systématique post-vente + réponses préparées
- **Problème extrême** : P5/P6 — invisibilité et réputation subie.
- **Utilisateur** : commerces locaux et services évaluables en ligne (Google d'abord).
- **Fonctionnement** : après un paiement/livraison réussi, message préparé envoyé par l'utilisateur via WhatsApp (1 clic, lien d'avis direct) ; suivi des demandes (envoyé/avis reçu) ; alerte avis négatif avec réponse préparée (l'utilisateur publie) ; tableau de bord simple (note moyenne, volume, part des clients sollicités).
- **Résultat** : le volume d'avis grimpe mécaniquement ; la note devient un actif qui attire des clients sans publicité.
- **Économie** : des clients organiques supplémentaires chaque mois ; une réponse rapide à un avis négatif « sauve » une partie du flux détourné.
- **Fréquence** : à chaque transaction réussie (le geste) — revue hebdomadaire.
- **Pourquoi payer** : la visibilité locale est de la demande récurrente gratuite ; les agences facturent cher ce que la machine fait à moindre coût.
- **Différence** : aucun module actuel ne sollicite ni ne suit les avis ; Marketing (A12) prépare des campagnes, pas de la réputation.
- **Faisabilité** : **élevée** (liens d'avis publics standard, messages préparés existants).
- **Dépendances** : liens publics Google/plateformes (gratuits) ; aucun envoi automatisé (conforme aux CGU et à la doctrine produit).

## F6. Kit découvrabilité locale — profil guidé + QR commerce + fiche partageable
- **Problème extrême** : P5 — être introuvable quand le client cherche.
- **Utilisateur** : commerces de proximité, artisans, services.
- **Fonctionnement** : parcours guidé (profil Google complet : photos, horaires, zone, WhatsApp), génération d'un QR code à poser en boutique (scan → WhatsApp + fiche), fiche d'identité partageable (coordonnées, horaires, catalogue en PDF généré depuis le catalogue — **lecture seule, aucune commande ni paiement**, donc sans lien avec la boutique native supprimée) ; compteur simple des scans/demandes.
- **Résultat** : la boutique physique devient un point d'entrée numérique ; les clients repartent avec le contact et reviennent via WhatsApp.
- **Économie** : flux entrant additionnel mesurable (scans → conversations).
- **Fréquence** : installation une fois, effet permanent ; revue mensuelle.
- **Pourquoi payer** : la porte d'entrée clients est le nerf du commerce local ; le kit coûte moins cher qu'une enseigne et travaille 24/7.
- **Différence** : aucun équivalent ; distinct de l'ancienne vitrine (aucune transaction : identité + contact, pas de boutique).
- **Faisabilité** : **élevée** (génération PDF/lien déjà maîtrisée via `sales/document.ts`).
- **Dépendances** : profil Google (gratuit, manuel) ; aucune API payante.

## F7. Équipe déléguée — tâches terrain validées par photo et passations
- **Problème extrême** : P19 — tout repose sur le patron ; les consignes verbales s'évaporent.
- **Utilisateur** : PME avec 2–15 employés (boutiques, dépôts, services itinérants).
- **Fonctionnement** : tâches assignées à un membre avec checklist courte utilisable sur téléphone bas de gamme ; validation par photo (livraison faite, rayon rempli, compteur relevé) ; journal de passation (fin de service : faits, incidents, restes à faire) lu par le remplaçant et visible du patron ; vue patron « exceptions seulement ».
- **Résultat** : l'activité continue sans le patron ; les engagements prennent date et preuve.
- **Économie** : journées de vente sauvées pendant les absences ; erreurs de passation supprimées.
- **Fréquence** : quotidienne (tournées, ouvertures/fermetures).
- **Pourquoi payer** : c'est la fonction qui rend l'entreprise *gérable à distance* — le rêve de tout dirigeant débordé.
- **Différence** : les tâches CRM (A2) sont l'agenda du patron ; ceci est l'**exécution déléguée et prouvée** par l'équipe.
- **Faisabilité** : **moyenne** (membres + checklist + photo ; même base que F1/F2).
- **Dépendances** : comptes membres légers (numéro de téléphone/appareil) ; aucune externe.

## F8. Hors-ligne d'abord — saisie sans réseau, synchronisation à la reconnexion
- **Problème extrême** : P20/P13/P15 — en zone à connectivité coûteuse/intermittente, un SaaS qui exige du réseau perd ses données (et ses utilisateurs) au premier jour de panne.
- **Utilisateur** : zones rurales et périurbaines, boutiques à connexion instable — une large part du marché cible.
- **Fonctionnement** : ventes, paiements et mouvements saisissables hors-ligne dans une file locale visible (« 12 éléments en attente »), synchronisation automatique dès le retour du réseau avec accusé de réception par élément et résolution de conflits simple (le serveur tranche, l'utilisateur voit) ; mode « essentiel » ultra-léger (texte seul) pour les connexions très faibles.
- **Résultat** : zéro vente perdue pour cause de réseau ; adoption réelle là où les concurrents web-only échouent.
- **Économie** : les ventes du jour de panne ne sont plus perdues ni ressaisies d'erreur.
- **Fréquence** : permanente (c'est un socle, pas un écran).
- **Pourquoi payer** : indirect — c'est le multiplicateur d'adoption de tout le produit sur les marchés ciblés ; argument commercial fort (« marche chez vous »).
- **Différence** : aucun module actuel ne fonctionne hors-ligne (les écritures exigent la réponse du serveur, par choix d'intégrité — voir A0).
- **Faisabilité** : **faible à moyenne** (le plus gros chantier technique du lot : file locale, idempotence, conflits).
- **Dépendances** : aucune externe ; investissement d'ingénierie interne.

## F9. Appels à cotation fournisseurs — RFQ WhatsApp et grille comparative
- **Problème extrême** : P12 — subir délais et prix d'un fournisseur unique.
- **Utilisateur** : commerçants achetant en gros, ateliers, prestataires.
- **Fonctionnement** : depuis un besoin (réassort F4 ou saisie libre), préparation d'une demande de prix identique envoyée par l'utilisateur à 3–5 fournisseurs (contacts RCC) via WhatsApp en 1 clic chacun ; réponses saisies dans une grille comparative (prix, délai, conditions) ; la commande est rédigée chez le mieux-disant avec l'historique conservé (délais réels par fournisseur — nourrit F4).
- **Résultat** : achats moins chers et adossés à une preuve de mise en concurrence ; alternatives prêtes en cas de défaillance.
- **Économie** : quelques % sur les achats = souvent plus que l'abonnement annuel, dès la première cotation.
- **Fréquence** : à chaque achat significatif (hebdomadaire/mensuelle selon le métier).
- **Pourquoi payer** : le gain se compte à la commande suivante.
- **Différence** : Achats (A7) enregistre la commande choisie ; ceci **crée la concurrence avant** l'achat et alimente les délais réels.
- **Faisabilité** : **moyenne** (préparation de messages + grille ; envoi par l'utilisateur).
- **Dépendances** : aucune API (WhatsApp de l'utilisateur) ; annuaires fournisseurs externes optionnels en phase 2.

## F10. Sentinelle trésorerie — jours de survie et actions en un clic
- **Problème extrême** : P1 — découvrir le trou de trésorerie quand il est déjà là.
- **Utilisateur** : tout dirigeant (le thermomètre quotidien de l'entreprise).
- **Fonctionnement** : un chiffre sentinelle chaque matin — « X jours de trésorerie au rythme actuel » — calculé (encaissements réels, dépenses récurrentes, échéances proches) avec ses 3 leviers d'action prêts : liste des créances à relancer aujourd'hui (n°1), dépenses engageables/reportables, promesses dues. Seuils d'alerte configurables ; journal des seuils franchis.
- **Résultat** : la trésorerie se pilote au quotidien au lieu d'être constatée ; les relances partent les jours où elles comptent.
- **Économie** : un découvert/retrait évité, un fournisseur payé à temps ; en creux, des faillites retardées.
- **Fréquence** : quotidienne (coup d'œil d'une seconde).
- **Pourquoi payer** : la survie financière est la première raison de payer un logiciel ; la sentinelle la rend tangible chaque matin.
- **Différence** : la prévision 4/8/12 semaines (A5) est une page qu'on consulte ; la sentinelle est un **signal quotidien avec actions** — même moteur, posture différente.
- **Faisabilité** : **élevée** (moteur de prévision existant).
- **Dépendances** : aucune.

## F11. Fidélité automatique — reconnaissance des bons clients sans programme compliqué
- **Problème extrême** : P4 (extension fidélisation) — les bons clients ne sont ni reconnus ni remerciés ; les fidéliser coûte moins cher que les remplacer.
- **Utilisateur** : commerces à clientèle récurrente (alimentation, beauté, services, quincaillerie…).
- **Fonctionnement** : reconnaissance calculée (top clients par valeur/ancienneté, anniversaires d'achat) ; carte de fidélité digitale simple par lien (tampons à chaque achat, seuil → avantage défini par le commerçant) ; messages préparés prêts aux dates clés (anniversaire, réassort attendu — lien avec la détection dormants).
- **Résultat** : le client fidèle se sent reconnu et revient ; le commerçant voit sa base se structurer en niveaux.
- **Économie** : rétention d'une poignée de gros clients = semaines de prospection économisées.
- **Fréquence** : à chaque achat (tampon) + événements datés.
- **Pourquoi payer** : « mes bons clients reviennent plus » devient visible dans les montants.
- **Différence** : Marketing (A12) prépare des campagnes ponctuelles ; ceci est un **mécanisme continu** adossé aux achats réels.
- **Faisabilité** : **moyenne** (ledger de tampons + règles simples ; page client par lien façon document existant).
- **Dépendances** : aucune externe.

## F12. Continuité business — sauvegardes programmées et récupération « téléphone perdu »
- **Problème extrême** : P20 — le téléphone perdu/ cassé efface la mémoire de l'entreprise.
- **Utilisateur** : tout entrepreneur mobile-first (donc quasi tous).
- **Fonctionnement** : sauvegarde automatique régulière des données métier (export complet lisible + restauration guidée sur nouvel appareil), « kit de secours » (lien de récupération, procédure en 5 étapes affichable, alerte SMS/e-mail de sauvegarde réalisée), et liste de réflexes sécurité (verrouillage, sessions actives révocables).
- **Résultat** : un téléphone perdu devient un mauvais souvenir d'une journée, pas une faillite de mémoire.
- **Économie** : la valeur d'un fichier clients + historique de prix négociés + créances — souvent irremplaçable.
- **Fréquence** : invisible au quotidien, vitale le jour J.
- **Pourquoi payer** : fonction « assurance » à forte charge émotionnelle ; coût marginal quasi nul pour SORAHNEX.
- **Différence** : aucun équivalent ; les exports CSV manuels actuels (A0) supposent que l'utilisateur y pense.
- **Faisabilité** : **élevée** (exports existants à automatiser + procédure).
- **Dépendances** : aucune.

## F13. Prix qui respirent — simulation d'impact d'une hausse fournisseur et prix suggérés
- **Problème extrême** : P17 — les hausses de coûts absorbées en silence jusqu'à vendre à perte.
- **Utilisateur** : commerçants dont les coûts d'achat bougent (import, change, saisons).
- **Fonctionnement** : quand un coût fournisseur change (saisie achat), simulation immédiate par produit (« à prix constant, votre marge passe de 22 % à 9 % ») et prix suggérés par paliers de marge cible, confrontés aux prix concurrents relevés en veille (A12) quand ils existent ; l'utilisateur applique ou non — jamais de changement automatique.
- **Résultat** : les prix suivent les coûts en jours, pas en mois ; la marge est défendue explicitement.
- **Économie** : la différence entre absorber et répercuter une hausse de 10 % sur les achats, sur un trimestre.
- **Fréquence** : à chaque mouvement de coût (hebdomadaire en période volatile).
- **Pourquoi payer** : protéger la marge est le travail du dirigeant ; l'outil le chiffre à chaque décision.
- **Différence** : Rentabilité (A6) constate ; ceci **projette et propose** avant l'impact.
- **Faisabilité** : **moyenne** (coûts/prix/veille déjà modélisés ; simulation = calcul pur).
- **Dépendances** : aucune externe (veille manuelle suffit en V1).

## F14. Après-vente programmée — garanties, maintenances et réassorts de service
- **Problème extrême** : P24 (fidélisation service) — après la vente, plus aucun contact jusqu'à ce que le client parte ailleurs.
- **Utilisateur** : vendeurs d'équipements, installateurs, réparateurs, salons, prestataires récurrents.
- **Fonctionnement** : échéances calculées depuis la facture (fin de garantie, maintenance due, révision, consommable à renouveler) avec file d'actions datées et messages préparés en 1 clic ; journal des passages réalisés (l'historique devient la preuve de service).
- **Résultat** : des revenus de service (maintenances, pièces, renouvellements) qui arrivent au lieu d'être perdus.
- **Économie** : chaque maintenance captée plutôt que perdue chez le concurrent.
- **Fréquence** : hebdomadaire (file d'échéances).
- **Pourquoi payer** : transformer l'après-vente en machine à revenus récurrents.
- **Différence** : Tâches (A2) est un agenda générique ; ceci est une **file calculée depuis les ventes et les garanties**, métier par métier.
- **Faisabilité** : **moyenne** (dates sur factures/produits + file + messages existants).
- **Dépendances** : aucune externe.

## F15. Conformité mensuelle guidée — checklist par régime et chiffres prêts à déclarer
- **Problème extrême** : P13/P15 — peur de la formalisation, échéances ratées, pénalités, temps perdu à reconstituer des chiffres au moment de déclarer.
- **Utilisateur** : entreprises formalisées ou en voie de l'être (tous pays francophones : les régimes diffèrent).
- **Fonctionnement** : checklist mensuelle du régime déclaré de l'entreprise (patente, taxes, cotisations — paramétrée par pays/régime, **sans conseil fiscal** : dates et montants calculés depuis les données SORAHNEX à recopier dans la déclaration officielle, avec avertissement systématique de vérification, dans la même doctrine que les Échéances actuelles) ; preuves de paiement des périodes passées archivées.
- **Résultat** : la déclaration devient une copie de chiffres déjà tenus au lieu d'une reconstruction de panique ; les pénalités de retard reculent.
- **Économie** : pénalités évitées + heures de fin de mois supprimées.
- **Fréquence** : mensuelle (pic à chaque échéance).
- **Pourquoi payer** : la conformité est une douleur récurrente et anxiogène — classique facteur d'abonnement.
- **Différence** : Échéances (A8) rappelle des dates ; ceci **prépare les chiffres** et archive les preuves, par régime.
- **Faisabilité** : **moyenne à faible selon l'ambition** — le moteur est simple ; le coût est la maintenance des référentiels par pays (à introduire pays par pays, jamais « Afrique » en bloc).
- **Dépendances** : référentiels fiscaux publics par pays (veille à maintenir) ; **aucun conseil fiscal** (cadrage juridique indispensable).

---

# D. CLASSEMENT DES 15 PROPOSITIONS

Notation 1 (faible) à 5 (fort) : **G** gravité, **M** marché, **F** fréquence, **P** volonté de payer, **D** différenciation, **Fai** faisabilité, **Dépl.** déploiement progressif Afrique → international. Total indicatif sur 35.

| # | Fonctionnalité | G | M | F | P | D | Fai | Dépl. | Total |
|---|---|---|---|---|---|---|---|---|---|
| F2 | Caisse sous contrôle (anti-fraude) | 5 | 4 | 5 | 5 | 5 | 3 | 4 | **31** |
| F1 | Coffre-fort de preuves | 4 | 5 | 5 | 4 | 5 | 4 | 5 | **32** |
| F10 | Sentinelle trésorerie | 5 | 5 | 5 | 4 | 3 | 5 | 5 | **32** |
| F4 | Rupture zéro prédictif | 4 | 5 | 4 | 4 | 3 | 4 | 5 | **29** |
| F3 | Dossier finançable | 5 | 5 | 2 | 5 | 5 | 4 | 3 | **29** |
| F6 | Kit découvrabilité locale | 4 | 5 | 2 | 4 | 4 | 5 | 4 | **28** |
| F8 | Hors-ligne d'abord | 5 | 5 | 5 | 3 | 5 | 2 | 5 | **30** |
| F12 | Continuité business | 4 | 5 | 1 | 4 | 4 | 5 | 5 | **28** |
| F5 | Machine à avis | 3 | 5 | 3 | 3 | 4 | 5 | 5 | **28** |
| F9 | Appels à cotation fournisseurs | 4 | 4 | 3 | 4 | 4 | 4 | 4 | **27** |
| F13 | Prix qui respirent | 4 | 4 | 3 | 4 | 4 | 4 | 4 | **27** |
| F7 | Équipe déléguée terrain | 4 | 4 | 4 | 4 | 4 | 3 | 4 | **27** |
| F11 | Fidélité automatique | 3 | 4 | 4 | 3 | 4 | 4 | 5 | **27** |
| F14 | Après-vente programmée | 3 | 3 | 3 | 4 | 4 | 4 | 4 | **25** |
| F15 | Conformité mensuelle guidée | 4 | 4 | 3 | 4 | 4 | 3 | 2 | **24** |

*Lecture : F8 obtient un total élevé par sa gravité/marché mais sa faisabilité (2) en fait un investissement de plateforme, pas une première fonction vendable — voir recommandation.*

---

# E. SCÉNARIOS CONCRETS AVANT / APRÈS — LES 5 MEILLEURES OPPORTUNITÉS

## Scénario 1 — F2 « Caisse sous contrôle » (boutique à Bamako, 3 employés)
**Avant.** Awa tient une boutique de cosmétiques avec deux vendeuses. Fin de mois, il manque l'équivalent de 180 000 FCFA en caisse et en stock. Personne ne sait si c'est une erreur, une remise « à une amie » ou un vol. Elle soupçonne tout le monde, se sent coupable, et ne change rien — le mois suivant recommence. *C'est exactement le profil ACFE : schéma de 12 mois, une seule personne contrôle tout, aucun contrôle* [S].
**Après.** Chaque vendeuse a son accès ; toute remise au-delà de 10 % et toute sortie de stock hors vente sont journalisées avec son nom. Chaque soir, Awa reçoit le récapitulatif en 30 secondes : attendu vs compté, les 2 gestes sensibles du jour. Un écart apparaît le premier jour — une remise de 25 % non autorisée à une cliente régulière : discussion calmée, règle claire, zéro accusation sans preuve. En un trimestre, les écarts inexpliqués chutent ; Awa peut enfin partir deux jours sans angoisse.
**Résultat mesurable** : démarque interne rendue visible dès J1 ; dissuasion immédiate ; ROI = les montants non perdus, comptés chaque semaine.

## Scénario 2 — F1 « Coffre-fort de preuves » (vendeur Instagram/WhatsApp à Dakar)
**Avant.** Moussa vend des chaussures via WhatsApp. Un « client » lui envoie une capture de transfert Orange Money, il livre 135 000 FCFA de marchandises… et ne reçoit jamais rien — le scénario exact des affaires de Dakar de novembre 2024 [T]. Quelques mois plus tard, un vrai client conteste une livraison : parole contre parole, Moussa rembourse « pour la paix ».
**Après.** Règle de la maison, inscrite avant le premier clic : pas de départ sans référence de transfert concordante photographiée *dans l'application* (montant + expéditeur + référence relus par Moussa et attachés à la commande). La tentative suivante déclenche l'alerte « paiement non vérifié » et la commande reste en préparation. Quand un client conteste une livraison, Moussa ouvre le dossier : photo de remise, heure, référence — le litige dure quatre minutes au lieu de quatre semaines.
**Résultat mesurable** : zéro livraison sur faux transfert ; litiges documentés en une ouverture de fiche.

## Scénario 3 — F10 « Sentinelle trésorerie » (grossiste quincaillerie à Abidjan)
**Avant.** Mariam sait compter sa caisse le soir, mais découvre chaque mois le même mur : le 12, le loyer et le fournisseur tombent alors que 40 % des factures du mois précédent sont encore impayées. Elle négocie dans l'urgence, paie des pénalités, et ses relances partent « quand elle a le temps » — trop tard.
**Après.** Chaque matin, son écran affiche : **« 19 jours de trésorerie »** au rythme actuel, avec les 3 causes du chiffre et les actions prêtes : 5 relances du jour (messages préparés en 1 clic), une dépense engageable à reporter de 6 jours, deux promesses qui tombent demain. Le 3 du mois, la sentinelle descend à 11 jours : elle lance les relances *ce jour-là*, obtient deux paiements avant le 12, et le loyer passe sans découvert.
**Résultat mesurable** : jours de trésorerie visibles en continu ; découvertes d'urgence remplacées par des actions datées : la trésorerie devient un instrument, quotidien, pas une surprise.

## Scénario 4 — F4 « Rupture zéro » (supérette de quartier à Dakar)
**Avant.** Le lait en poudre et les couches partent chaque week-end. Le grossiste livre en 4–6 jours quand tout va bien. Résultat : 3 jours de rayon vide par mois sur les deux produits qui font venir les clientes — et quand elles ne trouvent pas, elles achètent aussi le reste ailleurs. Les commandes se font « à l'œil » le lundi, trop tard pour le week-end.
**Après.** Le système calcule : « couches taille 3 : vendues 9/jour, reste 41, grossiste Y à 5 jours → rupture jeudi ; commande conseillée 120 unités ». Mariam valide avant la date, et comme la commande est plafonnée par sa trésorerie prévisionnelle, elle arbitre entre le lait et les couches en connaissance de cause. Les deux week-ends suivants sont pleins.
**Résultat mesurable** : jours de rupture par produit phare (avant/après) ; ventes du week-end récupérées ; stock moyen réduit sur les produits lents parallèlement surveillés.

## Scénario 5 — F3 « Dossier finançable » (artisan menuisier à Ouagadougou)
**Avant.** Seydou veut un crédit fournisseur de 60 jours pour livrer un gros chantier. Son fournisseur historique lui répond : « je ne te connais pas sur le papier ». Ses relevés mobile money montrent bien de l'activité, mais la banque comme le fournisseur demandent des états qu'il n'a jamais produits ; il renonce au chantier — ou l'avance de sa poche.
**Après.** En une génération, Seydou produit un dossier : CA mensuel sur 9 mois (issu de ses factures), 94 % de ses propres factures encaissées à temps, historique d'achats payés chez trois fournisseurs, stock valorisé, et un score de régularité de 87 % signalant le seul mois de données incomplet — qu'il complète avant d'envoyer. Le fournisseur accorde 45 jours. Le chantier est pris ; l'année suivante, la banque ouvre le dossier sans rire.
**Résultat mesurable** : délais de crédit fournisseur obtenus (jours) ; demandes acceptées qui étaient refusées faute de dossier — c'est la traduction directe de l'écart IFC de 331 milliards USD en histoires individuelles gagnées [S].

---

# F. RECOMMANDATION STRATÉGIQUE

**La question centrale** — « quelle fonctionnalité rendrait le produit indispensable ? » — reçoit ici une réponse en trois couches, parce qu'aucune fonction seule ne crée un fossé durable :

1. **La couche confiance** (F1 preuves + F2 caisse) : elle rend l'entreprise *auditable au quotidien*. C'est la seule qui transforme un soupçon permanent (vols, faux transferts, litiges) en faits datés. Les SaaS globaux vendent de la gestion ; presque aucun ne vend de la *preuve* adaptée au mobile money et à WhatsApp. C'est la différenciation la plus défendable du lot, et elle se construit avec des briques déjà maîtrisées (photos, journal, permissions).

2. **La couche cash** (F10 sentinelle + F4 rupture zéro, adossées aux modules Finance/Catalogue existants) : elle convertit les modules de *constat* en *pilotage quotidien*. C'est là que la rétention se joue : un dirigeant qui ouvre son « nombre de jours de trésorerie » chaque matin ne résilie plus.

3. **La couche croissance** (F3 dossier finançable, puis F5 avis / F6 découvrabilité) : elle transforme les données accumulées des couches 1–2 en argent extérieur (crédit, clients). F3 est l'arme commerciale la plus spectaculaire (« débloquez du financement grâce à vos propres données ») mais seulement crédible *après* les couches 1–2, car un dossier ne vaut que si les données sont fiables.

**Séquence recommandée** : F1 + F2 (socle commun : preuves, rôles, journal) → F10 (activation quotidienne immédiate) → F4 (commerce) → F3 (argument d'acquisition) → F5/F6 (demande entrante). **F8 (hors-ligne)** est le pari plateforme à financer dès que la traction le permet : sur les marchés ciblés, c'est le critère d'adoption n°1, mais son coût d'ingénierie l'interdit en première vague. **F15** doit rester dernier : sa valeur est réelle mais son coût de maintenance par pays est le plus élevé du lot.

**Avantage concurrentiel durable visé** : devenir « le système de confiance et de trésorerie des entreprises informelles qui grandissent » — un positionnement que ni les tableurs locaux ni les SaaS globaux n'occupent : les premiers gardent la donnée mais n'ont pas de moteur ; les seconds ont des moteurs mais ignorent WhatsApp, le mobile money, le COD et la preuve de remise. La donnée locale (références OM/Wave, délais fournisseurs réels, fiabilité de paiement par client) accumulée par les couches 1–2 devient alors un actif que personne ne peut copier vite.

**Extension internationale** : la séquence naturelle est francophone UEMOA/OHADA d'abord (FCFA, mêmes rails Orange Money/Moov/Wave, mêmes usages WhatsApp), puis les marchés anglophones à mobile money massif (mêmes mécaniques, autres langues/régimes), puis les commerçants de diaspora. Les briques « preuves + caisse + trésorerie » sont universelles ; seules F15 (conformité) et partiellement F6 (plateformes d'avis dominantes) sont locales.

**Garde-fous à tenir** : ne promettre le dossier finançable que comme *document* (jamais comme accès au crédit) ; aucun envoi automatisé agressif sur WhatsApp (liens initiés par l'utilisateur uniquement — CGU Meta et doctrine produit) ; F15 sans jamais franchir la ligne du conseil fiscal ; chaque fonction lancée avec sa mesure de valeur affichée (FCFA de démarque détectée, jours de trésorerie, jours sans rupture) — c'est cette preuve-là qui transforme un abonnement en habitude.

*Fin du rapport — aucune fonctionnalité n'a été développée dans le cadre de cette recherche.*
