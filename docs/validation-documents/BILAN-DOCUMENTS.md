# Priorité 1 — Devis & factures partageables : bilan

## Fonctionnalités opérationnelles (branche `arena/99928e98-saas-ugc`)

- **Écran « Devis & factures »** (nouvelle fonctionnalité du Shell, catégorie
  Vendre) : onglets Devis / Factures / Commandes, création de documents
  **depuis un client du CRM**, lignes issues du catalogue ou libres
  (quantité, prix, remise %, TVA %), dates, devise, conditions affichées sur
  le document, numérotation séquentielle par type/année (`nextNumber`).
- **PDF propre** : document imprimable existant réutilisé (multilingue),
  ouverture fiable par URL Blob (`ouvrirImprimable`) — le même rendu sert
  l'aperçu vendeur et la page client.
- **Partage par lien sécurisé** : jeton généré et haché côté serveur
  (instantané du document seul exposé), expiration optionnelle, révocation
  par suppression. La page publique (`/partage/document#s=…`) enregistre la
  consultation **au moment réel de l'ouverture** et permet au client
  d'**accepter/refuser un devis**. Côté vendeur : badges « Consulté le … »
  et « Accepté par le client via le lien le … » uniquement sur données RPC.
- **Statuts honnêtes** : brouillon → envoyé (marquage explicite du vendeur,
  jamais déduit d'une copie) → consulté (RPC seulement) → accepté/refusé
  (client via lien, ou vendeur) → converti ; facture : brouillon → émise →
  partiellement payée / payée / en retard (calculés depuis les paiements
  réels, `computeInvoiceView`).
- **Paiements partiels et complets** : enregistrement validé
  (`validatePayment` : solde, anti-doublon, dates), créance liée créée
  automatiquement à l'émission, statuts recalculés, historique des
  encaissements visible dans le détail.
- **Historique complet** par document (`bg2_document_events`) : création,
  envoi, lien créé, consultation (via stats RPC), réponse client, paiements,
  conversions — datés, visibles dans le détail.

## Migration préparée — AUTORISATION REQUISE AVANT APPLICATION

`supabase/migrations/20261229090000_business_grow_document_shares.sql`
(table `saas_business.bg_document_shares` + RPC create/list/open/respond,
jeton SHA-256, RLS fermée, accès workspace verrouillé). **Non appliquée.**
Tant qu'elle ne l'est pas, l'écran affiche explicitement « suivi des
consultations non actif » et retombe sur l'ancien lien fragment (lecture
seule, aucun « consulté » fabriqué). Aucune autre migration n'est requise
pour ce chantier (historique/partages-miroir = catégories `bg2_*`
autorisées par motif, déjà en production).

## Validation

- Tests unitaires : 8/8 (`tests/businessgrow-documents.test.ts`) — dont la
  garantie « fragment ≠ consulté ».
- Navigateur réel stateful (`scripts/validation-documents.mjs`, RPC de
  partage simulées = migration appliquée dans le mock) : **23/23 PASS** —
  création devis → envoyé → lien → page publique (vue enregistrée) →
  acceptation client → badges vendeur → commande → facture → émission →
  rejet d'un paiement supérieur au solde → partiel 10 000 → solde 27 000 →
  soldée ; PDF imprimable généré ; mobile sans débordement. Captures 01–07.
- Routes Business Grow : 83/83 (destination `documents` ajoutée).
- Typecheck et build verts.
