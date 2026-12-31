# Bilan — Suivi des devis envoyés sans réponse (relances)

Date de validation navigateur : session du 2026-12-25 (harnais stateful, magasin mocké — aucune écriture sur le projet Supabase réel, aucune dépendance à la migration `20261229090000`).

## Ce qui est livré et réellement opérationnel
Un panneau **« Suivi des devis envoyés »** intégré à l'écran Devis & factures (onglet Devis), sans modifier les fonctionnalités existantes :

- **Lignes de suivi** pour chaque devis non brouillon : numéro (cliquable → ouvre le détail du devis), client, montant total calculé des lignes réelles, date de marquage « envoyé » et **nombre de jours sans réponse**, badge de catégorie. Les brouillons sont honnêtement écartés du suivi et comptés à part (« X devis brouillon(s), pas encore envoyé(s), hors de ce suivi »).
- **Filtres avec compteurs** : Tous, En attente, À relancer, Acceptés, Refusés, Expirés — catégories déduites uniquement du statut réel du devis, de sa date de validité (`quoteIsExpired` du modèle ventes) et du seuil de relance (**3 jours** sans réponse, `SEUIL_RELANCE_DEVIS_JOURS`). Un devis converti est rangé avec les acceptés (il a été accepté avant conversion). Trié pour la relance : à relancer d'abord, plus anciens en tête.
- **Relance pré-remplie** depuis le scénario P2 `relance_apres_devis` (modèle personnalisé du workspace prioritaire, comme dans l'écran Messages) avec les informations exactes : client, numéro, montant + devise, échéance de validité. Les variables introuvables sont **signalées, jamais inventées** — notamment le lien du devis, dont le jeton n'est jamais conservé et ne peut donc pas être reconstruit : l'interface invite à créer un lien de partage depuis le détail puis à le coller.
- **Trois canaux sans envoi automatique** : copie au presse-papiers, ouverture WhatsApp (`wa.me`), SMS (`sms:`) ou e-mail (`mailto:`) pré-remplis, avec les coordonnées réelles du contact CRM. Mention permanente : copier/ouvrir n'envoie rien.
- **Journalisation datée et honnête** : chaque préparation écrit un événement `relance` dans l'historique du devis (« Relance copiée via WhatsApp pour DEV-… — aucun envoi automatique ; aucune consultation ni réponse du client n’est enregistrée »). Contrairement aux autres événements d'historique, l'échec d'écriture de la relance **remonte à l'écran** : impossible de croire à une relance tracée alors qu'elle ne l'est pas.
- **Aucun statut « consulté »** : la date affichée est celle du marquage vendeur, présentée comme telle ; rien n'est déduit d'une ouverture de lien, et le panneau ne dépend pas de la migration des partages sécurisés.

## Preuves
- Harnais navigateur `scripts/validation-suivi-devis.mjs` : **17/17 PASS** — six devis seedés (brouillon, envoyé récent, envoyé 6 j à relancer, accepté, refusé, expiré) : compteurs exacts par filtre, brouillon hors suivi, « 6 j sans réponse » + 37 000, aucun « consulté le » fabriqué, filtre Expirés correct, aperçu pré-rempli avec numéro/montant/client exacts et lien signalé manquant, copie → événement `relance` daté au magasin avec détail honnête, historique du détail, **rechargement de page** (panneau et événement persistent), transition accepté → « À relancer » vidé, mobile 0 px. Captures : `01-suivi-devis.png`, `02-relance-preremplie.png`, `03-apres-acceptation.png`, `04-suivi-mobile.png` ; rapport : `rapport-validation-suivi-devis.json`.
- Tests unitaires `tests/businessgrow-documents.test.ts` : **13/13** (dont 5 nouveaux : seuil de relance, catégories par statut, expiration prioritaire, jours jamais négatifs, tri pour la relance, aller-retour de l'événement `relance`).
- Non-régression : harnais documents **23/23**, routes Business Grow **88/88**. Typecheck propre, build vert.

## Limites restantes (honnêtes)
- La « date d'envoi » est la date du **marquage vendeur** (`updatedAt`), faute de champ `sentAt` dédié sur le devis : si un devis est édité après son envoi, l'ancienneté repart de l'édition. C'est présenté comme un marquage, jamais comme une réception client.
- Le lien du devis reste à coller manuellement dans le message (variable signalée) tant que le jeton ne peut pas être retrouvé — seuls les partages sécurisés avec migration appliquée donneront un jour un suivi de consultation réel, séparé de ce suivi commercial.
- Aucune relance automatique programmée : la préparation et l'envoi restent des gestes explicites de l'utilisateur, l'historique ne prouve que la préparation.
- Le seuil de 3 jours est fixe (constante du modèle) ; il n'est pas encore réglable par workspace.

## Distinction des environnements
Toutes les preuves ci-dessus sont **locales** (magasin mocké, harnais stateful). Aucune vérification sur le Supabase réel n'a été faite pour cet axe ; les écritures passent par les mêmes catégories Edge existantes que le reste de l'écran Documents (`bg2_document_events`), sans migration.
