# Paiement des boutiques — encaissement marchand par entreprise

_Étude d'architecture (2026-12-28). Aucun compte réel n'est branché, aucun
paiement réel n'est activé par ce document. Toute création de compte
prestataire, tout test en production et toute migration associée feront
l'objet d'une autorisation séparée, comme pour la boutique (§5/§6bis du
rapport pré-déploiement)._

## 1. Le problème posé

SORAHNEX encaisse déjà ses propres revenus (crédits Studio, abonnements
Business Grow) via SasPay. Ce circuit **ne doit pas** être réutilisé pour les
boutiques : les clients d'une entreprise qui vendent dans leur boutique
doivent être payés **directement sur le compte marchand de cette
entreprise**. SORAHNEX ne doit à aucun moment détenir, mélanger ou reverser
les fonds des marchands — c'est à la fois une exigence réglementaire (ne pas
devenir un établissement de monnaie électronique sans licence) et une
exigence de confiance.

## 2. Principes directeurs

1. **Fonds jamais chez SORAHNEX.** Chaque entreprise connecte **son propre
   compte marchand** chez un prestataire agréé (PSP). L'argent du client va
   du client au marchand, via le prestataire. SORAHNEX ne voit que des
   notifications d'état.
2. **Isolation par marchand.** Les identifiants d'un marchand sont chiffrés
   côté serveur, rattachés à un seul `workspace_id`, jamais exposés au
   navigateur (même patron que les connexions d'intégrations existantes).
3. **Abstraction prestataire.** Le code boutique ne connaît qu'une interface
   interne (`createPayment`, `verifyWebhook`, `refund`, `getStatus`) ;
   chaque prestataire est un adaptateur. Ajouter un pays ou changer de
   prestataire ne touche pas le parcours d'achat.
4. **Le webhook signé fait foi — jamais le navigateur.** Confirmation d'une
   commande uniquement sur webhook vérifié (signature + montant + devise
   revérifiés côté serveur contre la commande en base). Le retour du
   navigateur sur la page boutique n'est qu'un affichage.
5. **Idempotence partout.** Une commande publique a déjà une clé
   d'idempotence (migration boutique). Le paiement réutilise la même clé
   côté prestataire : double clic, double webhook ou rejEU = un seul
   encaissement.
6. **Réconciliation.** Un travail planifié interroge le prestataire sur les
   paiements restés « en attente » (webhook manqué, coupure réseau) et
   rattrape les états — comme le `vyora-payments-reconcile` déjà en
   production pour SasPay.

## 3. Prestataires réellement compatibles avec nos marchés

Frais publiés relevés le 2026-12-28 (à re-vérifier avant signature ;
hors taxes locales sauf mention contraire).

| Prestataire | Couverture | Moyens | Frais publiés | Reversement au marchand | KYC marchand | Modèle multi-marchands |
|---|---|---|---|---|---|---|
| **CinetPay** | 9 pays francophones : CI, SN, **ML**, BF, BJ, TG, NE, GN, CM | Orange Money, MTN MoMo, Moov Money, Wave (selon pays), Visa/Mastercard | 1,5–3,5 % selon pays/moyen/volume. **Mali : Orange Money 2,5 %, Moov Money 2 %, cartes 3,5 %** | T+2/T+3 sur compte bancaire marchand ; retraits 0–300 XOF | Ouverture de compte marchand avec pièces d'identification d'entreprise ; validation jusqu'à ~5 jours ouvrés | Chaque entreprise ouvre son compte ; identifiants connectés dans Business Grow (à confirmer au contrat : programme plateformes/sous-marchands) |
| **PayDunya** (racheté par Peach Payments en 2025) | 6 pays d'Afrique de l'Ouest, profondeur Sénégal | Wave, Orange Money, Free Money, Moov Money, MTN MoMo (CI), Visa/Mastercard | **2,5 % + 100 XOF fixes** par transaction (5,8 % effectifs sur un panier de 3 000 XOF ; négligeable au-delà de 20 000 XOF) | T+3 jours ouvrés (SN), T+5 hors SN | Compte marchand standard ; « business account » avec sous-comptes : 100 000 XOF de configuration | Sous-comptes natifs sur l'offre business |
| **Flutterwave** | 14 pays africains (NG, KE, GH, ZA, EG, TZ, UG, RW, ZM, MW, CM, CI, SN…) + US/UK/EU — **pas le Mali** dans la liste publiée | Cartes, mobile money (M-Pesa, MTN, Airtel, Orange, Wave…), virements, USSD | Cartes locales ~1,4–3,8 %, internationales 4,8 % ; mobile money 2–3,5 % selon pays (KE 2,9 %, SN 2,0 %, CI 2,5 %) | T+1 local publié ; **split payments / sous-comptes natifs** (une commission plateforme peut être prélevée, le reste va au sous-compte marchand) | Compte marchand + vérification d'entreprise ; licences locales dans 7 pays (dont **BCEAO Sénégal depuis mai 2025**) ; pas de licence propre au Kenya/CI/Cameroun (via partenaires) | Le plus mature : sous-comptes + répartition automatique commission/marchand |
| **Paystack** (Stripe) | NG, GH, KE, ZA, EG | Cartes, mobile money, virements, USSD | NG : 1,5 % + 100 NGN (local) ; KE M-Pesa 1,5 % ; GH 1,95 % | T+1/T+2 selon pays | Compte marchand par pays | Comptes séparés par entité ; pas de split natif équivalent |
| **DPO Pay** (Network International) | 20+ pays, surtout Est/Afrique australe | Cartes, mobile money (M-Pesa, Airtel…), virements | **Sur devis, non publiés** | Selon contrat | Onboarding commercial (sales-led), plus lent | Comptes marchands directs |
| **Opérateurs directs** (Orange Money API marchand, M-Pesa Daraja…) | Par pays/opérateur | USSD/endpoint opérateur | Tarifs négociés (souvent les plus bas à volume) | Direct | Statut marchand chez l'opérateur + conformité par pays | Aucun : un contrat par opérateur et par pays |

**Lecture pour SORAHNEX :**

- **Le Mali et l'UEMOA francophone** ne sont couverts ni par Flutterwave ni
  par Paystack dans leurs listes publiées. Pour le marché de lancement
  (Bamako, zone XOF), les couvre-feux réalistes sont **CinetPay** (largeur
  UEMOA, Mali inclus, PSP agréé BCEAO) et **PayDunya** (rapidité au Sénégal,
  mais frais fixes par transaction défavorables aux petits paniers).
- **Flutterwave** devient le choix naturel dès l'expansion anglophone
  (NG/KE/GH) grâce à ses sous-comptes/splits natifs — le seul à offrir dès
  le départ un vrai modèle « plateforme + marchands ».
- **DPO** reste une option Est/Sud si un marché kenyan/tanzanien devient
  prioritaire, au prix d'un cycle commercial plus long.
- Les **API directes d'opérateurs** (Orange Money Mali, M-Pesa) ne se
  justifient qu'à partir de volumes mensuels importants (typiquement
  > 10–30 M XOF/mois par pays) : marges meilleures, mais N contrats.

## 4. Architecture recommandée

### 4.1 Modèle de données (migration future, autorisation séparée)

- `merchant_payment_connections` : `workspace_id` (unique par prestataire),
  `provider` (`cinetpay` | `paydunya` | `flutterwave`…), référence du compte
  marchand chez le prestataire (id/sous-compte), identifiants **chiffrés**
  (référence vers le coffre existant des connexions), statut
  (`pending_kyc` | `active` | `suspended`), compte de reversement déclaré,
  moyens activés par pays.
- `storefront_orders` (existe déjà) : ajout par migration dédiée —
  `payment_status` (`unpaid` | `pending` | `paid` | `failed` | `refunded`
  | `partially_refunded`), `payment_provider`, `payment_reference`,
  `paid_at`. Le statut commercial de la commande (`nouvelle` → `livree`)
  reste orthogonal : une commande peut être payée et en préparation, etc.
- `payment_events` : journal immutable des webhooks et transitions
  (preuve pour les litiges et la réconciliation).

### 4.2 Parcours d'achat

1. Le client valide son panier ; la commande est créée en base (existant :
   prix recalculés côté serveur, clé d'idempotence).
2. Le serveur crée un paiement chez le prestataire **du marchand de cette
   boutique** (montant/devise relus en base, jamais du client), avec la clé
   d'idempotence de la commande.
3. Le client paie (redirection hébergée ou USSD/prompt mobile money selon
   le prestataire et le moyen choisi).
4. Le prestataire notifie par **webhook signé** → la fonction Edge vérifie
   la signature, relit la commande, contrôle montant + devise + référence,
   puis passe `payment_status = paid`, inscrit l'événement, et notifie
   l'entreprise dans Business Grow (notification + commande marquée).
   Réponse immédiate au prestataire ; tout invalid → rejet journalisé.
5. La page de retour affiche l'état réel relu en base — jamais une
   confirmation déduite de l'URL.

### 4.3 Échecs, annulations, remboursements, litiges

- **Échec/expiration** : `payment_status = failed`, commande conservée
  (le marchand peut relancer un lien de paiement), client informé.
- **Remboursement** : action owner dans Business Grow → appel API
  prestataire authentifié avec les identifiants du marchand → webhook de
  remboursement confirme → `payment_status = refunded`, ligne d'historique
  de commande, notification. Jamais de remboursement « à la main » sans
  trace prestataire.
- **Annulation de commande payée** : même chemin (remboursement d'abord,
  annulation ensuite) — l'UI doit refuser l'annulation simple d'une
  commande payée sans remboursement confirmé.
- **Litiges/chargebacks cartes** : le prestataire notifie ; l'événement est
  journalisé et remonté au marchand avec les pièces à fournir (preuve de
  livraison). SORAHNEX ne plaide pas à la place du marchand.
- **Réconciliation planifiée** : balayage des `pending` anciens → statut
  prestataire → rattrapage ou échec définitif.

### 4.4 Connexion d'un marchand (parcours entreprise)

1. Dans Business Grow → Boutique → Paiements : choisir le prestataire,
   créer/relier son compte marchand (KYC chez le prestataire : RCCM/ID
   fiscal, pièce d'identité du dirigeant, RIB/compte de reversement —
   la liste exacte dépend du prestataire et du pays).
2. Coller les clés API **du marchand** (vue serveur uniquement) ; test de
   connexion en mode bac à sable du prestataire.
3. Activer les moyens par pays ; la boutique affiche « Payer » avec les
   moyens réellement actifs pour sa devise/pays.
4. Tableau de bord : encaissements du jour, frais prestataire visibles,
   remboursements, exports — aucun de ces chiffres n'est calculé par
   SORAHNEX à partir des montants clients, ils viennent des événements
   prestataire confirmés.

## 5. Phasage recommandé

| Phase | Périmètre | Condition |
|---|---|---|
| **1 — Lancement francophone** | Adaptateur CinetPay (ML/UEMOA), parcours §4.2–4.3, connexion par marchand | Comptes marchands tests (sandbox) créés par l'exploitant ; contrats/KYC relus |
| **2 — Expansion** | Adaptateur Flutterwave (NG/KE/GH/ZA…), sous-comptes/split si SORAHNEX prend une commission plateforme un jour | Décision commission explicite (sinon marchand payé à 100 %) |
| **3 — Volume** | API directes opérateurs par pays stratégique ; comparaison de coûts automatisée | Volumes suffisants par pays |

Alternative Sénégal-first : démarrer par PayDunya (mise en route rapide,
sandbox excellent) puis ajouter CinetPay pour l'UEMOA. Le coût fixe de
100 XOF/transaction rend PayDunya moins adaptée aux paniers < 10 000 XOF
dès le départ — arbitre : panier moyen visé au lancement.

## 6. Décisions qui reviennent à l'exploitant

1. Prestataire(s) de lancement et création des comptes marchands
   (démarche KYC de chaque entreprise — SORAHNEX ne peut pas la faire à sa
   place).
2. Commission plateforme éventuelle (modèle Flutterwave split) ou 100 %
   reversé au marchand (modèle CinetPay/PayDunya par compte propre).
   Par défaut recommandé : **aucune commission prélevée par SORAHNEX sur
   les encaissements boutiques** au lancement.
3. Autorisation d'une migration dédiée (tables §4.1) — présentée avant
   application, comme la migration boutique.
4. Mode bac à sable prestataire pour les tests d'intégration (aucun
   paiement réel sans autorisation explicite).

## 7. Sources (relevés le 2026-12-28)

- CinetPay — grille tarifaire officielle (Mali : Orange Money 2,5 %, Moov
  Money 2 %, cartes 3,5 %) : https://cinetpay.com/pricing
- Flutterwave — tarifs de réception publiés par pays :
  https://www.flutterwave.com/ke/support/pricing/pricing-for-receiving-payment
  ; sous-comptes/split : https://developer.flutterwave.com/docs/split-payments
- Comparatifs 2026 (Paystack, DPO, PayDunya 2,5 % + 100 XOF, T+3/T+5) :
  analyses de marché citées en bibliographie du rapport de commercialisation.
