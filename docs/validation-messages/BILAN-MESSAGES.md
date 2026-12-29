# Priorité 2 — Modèles de messages commerciaux : bilan

## Fonctionnalités opérationnelles

- **Bibliothèque professionnelle** (`src/business/growth/messages.ts`) :
  les 11 scénarios demandés (premier contact, présentation d’offre, relance
  commerciale, relance après devis, confirmation de commande, confirmation
  de paiement, livraison, fidélisation, réactivation, gestion des objections,
  recouvrement), chacun décliné en **WhatsApp / SMS / e-mail** adaptés au
  canal (forme courte pour SMS, objet pour l’e-mail).
- **Variables dynamiques liées au CRM** : `{{client}}`, `{{entreprise}}`,
  `{{produit}}`, `{{montant}}`, `{{date}}`, `{{echeance}}`, `{{numero}}`,
  `{{lien}}` — remplies automatiquement depuis le client choisi, le produit
  du catalogue et le document lié (devis/facture : numéro, montant calculé,
  échéance). Une variable non renseignée est **signalée** (« À renseigner »)
  et reste visible dans l’aperçu : jamais de valeur inventée.
- **Copie et ouverture, jamais d’envoi simulé** : bouton « Copier le
  message » (presse-papiers réel), « Ouvrir dans WhatsApp » (`wa.me`
  pré-rempli vers le numéro du client), SMS et e-mail (`sms:`/`mailto:`).
  Mention permanente à l’écran : copier ou ouvrir n’enregistre aucun envoi ;
  l’envoi reste le geste de l’utilisateur dans son application.
- **Personnalisation persistée** : « Créer ma version » enregistre un modèle
  par scénario/canal dans `bg2_message_templates` (catégorie autorisée par
  le motif `bg2_*` déjà en production — aucune migration). Le modèle
  personnalisé prime sur la base ; suppression possible (bouton armé),
  retour au modèle de base. Isolation par workspace via les RPC scopées
  existantes.

## Validation

- Tests unitaires : 9/9 (`tests/business-messages.test.ts`) — couverture
  11×3, remplissage/variables manquantes, priorité personnalisé > base.
- Navigateur réel stateful (`scripts/validation-messages.mjs`) :
  **19/19 PASS** — bibliothèque 11/11, client+devis injectés (DEV-2026-0001,
  37 000 XOF), copie vérifiée au presse-papiers réel, lien `wa.me` pré-rempli
  (non ouvert), variantes SMS (compteur) et e-mail (objet), modèle
  personnalisé persisté après rechargement puis supprimé, mobile 0 px de
  débordement. Captures 01–04.
- Routes Business Grow : destination `messages` ajoutée au harnais.
- Typecheck et build verts.
