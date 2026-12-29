# Priorité 3 — Parcours Business Grow ↔ Studio : bilan

## Le parcours, étape par étape (existant réutilisé + compléments)

1. **Business Grow identifie le produit** — l’agent choisit le produit le
   plus facturé (`chiffresParProduit`/`construireBriefStudio`, chiffres
   réels, manques affichés : coût inconnu, produit jamais facturé).
2. **L’Agent IA analyse et propose** — brief (produit, accroche, angle,
   cible, résumé, CTA) affiché avec ses sources chiffrées, plus un
   **script proposé en 4 temps** (accroche → démonstration → preuve par
   l’usage → appel à l’action) composé uniquement depuis le brief
   (`composerScriptVideo`) : aucun chiffre ni promesse inventés.
3. **Demande préparée dans Studio** — uniquement après confirmation
   explicite sur la carte de l’agent (RPC `studio_content_request_create`,
   aucun crédit consommé). Correction incluse : la navigation transmet
   désormais le vrai `ugcBrief` (contrat `buildStudioLocationStateFromBrief`)
   au lieu d’un simple drapeau — le brief arrive effectivement dans Studio.
4. **Studio affiche le devis en crédits** — le prompt est pré-rempli avec le
   brief ; Studio exige un devis exact confirmé avant toute génération
   (« Le coût en crédits doit être confirmé avant la génération »,
   génération bloquée sinon — comportement Studio existant, vérifié).
5. **Aucune génération sans confirmation** — compteur de générations du
   harnais à 0 jusqu’au clic explicite dans Studio (hors périmètre Grow).
6. **Créations terminées récupérées dans Grow** — nouveau panneau
   « Vidéos Studio — suivi des demandes » dans l’agent : statuts réels par
   RPC (`Envoyée à Studio`, `Acceptée`, `Génération en cours`,
   `Vidéo terminée`), et pour une création terminée :
   - **« Préparer une campagne avec cette vidéo »** → brouillon
     `bg2_social_posts` (textes du brief + URL réelle du fichier produit,
     jamais inventée) relu dans Connect avant tout envoi, journalisé ;
   - **« Utiliser dans un message »** → écran Modèles de messages avec le
     produit pré-rempli ;
   - lien direct vers le fichier vidéo produit.

Correction associée : le Shell resynchronise désormais l’écran affiché avec
l’URL (navigation directe vers une fonctionnalité sans rechargement).

## Validation

- Tests unitaires : 7/7 (`tests/business-studio-parcours.test.ts`) — script,
  statuts, extraction média sans URL fabriquée.
- Navigateur réel stateful (`scripts/validation-studio-parcours.mjs`) :
  **17/17 PASS** — brief+script → confirmation → RPC → Studio (prompt
  pré-rempli vérifié, 0 génération, 0 crédit) → retour Grow (statut
  « Vidéo terminée ») → brouillon de campagne avec le vrai fichier →
  message avec produit pré-rempli ; mobile 0 px. Captures 01–05.

## Limites restantes (héritées, hors périmètre)

- La bannière « Brief importé » de Studio dépend de l’état de navigation
  interne à Studio (consommé au changement d’outil) ; le pré-remplissage du
  prompt, lui, est effectif et vérifié. Comportement Studio préexistant,
  non reconstruit ici.
- Le suivi se rafraîchit à la demande (bouton Actualiser) : aucune
  notification temps réel des demandes Studio n’existe côté Grow.
- La génération et le paiement en crédits restent intégralement dans
  Studio, comme prévu : Grow ne déclenche ni ne débite rien.
