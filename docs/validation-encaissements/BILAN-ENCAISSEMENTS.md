# Bilan — Encaissement direct depuis la Sentinelle + finalisation des partages sécurisés

Date de validation navigateur : session du 2026-12-25 (harnais stateful, magasin mocké — aucune écriture sur le projet Supabase réel).

## Ce qui est livré et réellement opérationnel

### Encaissement direct (axe commercialisation : paiements et suivi des encaissements)
- La Sentinelle trésorerie gagne un panneau **« Créances ouvertes — encaisser »** : chaque créance réelle avec solde restant (montant, échéance ou « sans échéance », retard en jours, déjà encaissé) propose un bouton **Encaisser**.
- Le formulaire réutilise la **même validation métier** que l'écran Documents (`validatePayment`) : montant strictement positif, aucun dépassement du solde, aucun doublon (référence/montant/date ou idempotence), aucune date future, créance soldée/annulée/en litige non encaissable.
- L'écriture passe par le magasin `payments` partagé avec le module Finances (`bg.storesCommuns.payments`, désormais exposé par `useBusinessGrowData`) : le paiement est visible partout où les créances sont suivies, et le solde restant se recalcule immédiatement.
- Confirmation **visible après fermeture du formulaire** (« Encaissement enregistré — nouveau solde restant : X ») ; quand le solde atteint zéro, la créance quitte la liste des créances ouvertes.
- Devise affichée : celle des factures du workspace (convention existante de l'écran Accords), repli XOF.

### Partages sécurisés de documents — compléments frontend
- **Expiration du lien** à la création (« Sans limite », « 7 jours », « 30 jours »), transmise à la RPC de création ; l'événement d'historique du document le mentionne.
- **Section « Liens de partage »** dans le détail d'un document : liens sécurisés (vues, première consultation, réponse client quand la migration est appliquée) et liens simples (mode repli), avec les vraies données serveur uniquement.
- **Révocation** d'un lien sécurisé depuis cette section (`bg_document_share_revoke`) : suppression serveur + suppression du miroir local + événement d'historique. Sans migration appliquée, l'action échoue avec un message explicite — jamais un faux statut.

## Migration `20261229090000_business_grow_document_shares.sql` — auditée, corrigée, NON appliquée
Voir le plan d'application et les risques résiduels présentés à l'utilisateur dans la conversation. Corrections apportées au fichier (aucune application sans autorisation explicite) :
- syntaxe de longueurs invalide (`NOT IN (1..80)`) remplacée par des bornes explicites ;
- fonctions pgcrypto qualifiées (`extensions.digest`, `extensions.gen_random_bytes`) et extension créée dans le schéma `extensions` ;
- ajout de la RPC de révocation `bg_document_share_revoke` (authentifiée, workspace vérifié) ;
- liste des partages bornée (`limit 500`).

## Preuves
- Harnais navigateur `scripts/validation-encaissements.mjs` : **12/12 PASS** — créance de 120 000 XOF en retard, encaissement partiel 50 000 (confirmation + nouveau solde 70 000), dépassement rejeté (« dépasse le solde »), solde 70 000 → créance clôturée, magasin : 2 paiements réels rattachés à la créance, mobile 0 px de débordement. Captures : `01-sentinelle-creances.png`, `02-apres-encaissement-partiel.png`, `03-creance-soldee.png`, `04-sentinelle-mobile.png` ; rapport : `rapport-validation-encaissements.json`.
- Tests ciblés finance/prévision : **79/79** (`business-cash-prevision`, `finance-lot-d`, `sales-catalog-cash`, `business-finance-litiges`).
- Routes Business Grow : **88/88**. Typecheck propre. Build vert.

## Limites restantes (honnêtes)
- La migration des partages sécurisés reste **non appliquée** : tant qu'elle ne l'est pas, les liens créés depuis l'écran Documents utilisent le mode repli explicite (fragment) et aucun statut « consulté » n'est jamais fabriqué. L'expiration et la révocation côté serveur deviennent effectives uniquement après application autorisée.
- L'encaissement est un enregistrement déclaratif (moyen, date, référence libres) : aucun encaissement bancaire automatique, aucun lien avec unterminal de paiement — par conception, rien n'est présenté comme un encaissement bancaire confirmé par un tiers.
- Pas de notification temps réel après encaissement partiel multi-utilisateurs : l'actualisation suit le rechargement habituel des magasins.
  
