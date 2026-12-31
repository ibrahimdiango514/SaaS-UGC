# Bilan de validation — Lot 2 : documents joints et dictée vocale

Date : 2026-12-29 · Branche : `arena/99928e98-saas-ugc` (PR #101) · Chemin : écran **Agent IA** d Business Grow → pièces jointes du composer et bouton microphone. Suite du Lot 1 (`docs/validation-agent-outils/`).

## Ce qui a été livré

1. **Documents joints au chat** (bouton trombone, à côté de la photo du Lot 1) : PDF, Word (.docx), Excel (.xlsx), CSV/TSV/TXT/MD/JSON. Le texte est **extrait réellement dans le navigateur** avant envoi — PDF par pdf.js (réutilise l'extraction de l'assistant Studio : un PDF scanné sans couche texte est signalé, jamais « lu »), DOCX par mammoth (nouvelle dépendance déclarée), XLSX par le parseur maison sans dépendance déjà en place, texte lu directement. Bornes : 8 Mo par fichier, 3 documents et 12 000 caractères extraits par document (24 000 au total), appliquées côté client **et** revalidées côté serveur (`parseDocumentInputs` dans l'Edge, rejets nommés `documentsIgnores` affichés à l'utilisateur). L'ancien format binaire .doc est refusé avec explication (convertir en .docx/PDF) plutôt que transmis vide. Puces avant envoi (nom + caractères extraits, retirables), noms sur la bulle utilisateur, mention honnête : *les fichiers eux-mêmes ne sont pas conservés dans l'historique* — seul le texte extrait part avec le message en cours, et le message conservé en base ne contient que le texte saisi (comme les images du Lot 1).
2. **Dictée vocale** (bouton microphone dans le composer) : `getUserMedia` + `MediaRecorder` avec compteur et états explicites (enregistrement → transcription en cours → texte ou erreur). La transcription est une **action serveur réelle** (`messages.transcribe` dans l'Edge `business-grow`) : elle découvre un modèle de transcription (whisper, voxtral…) dans le catalogue d'un fournisseur **réellement configuré** du registre, puis appelle son endpoint standard `/audio/transcriptions` en multipart. Aucun modèle adapté ou aucun fournisseur configuré ⇒ **503 explicite affichée telle quelle** dans l'interface (« Aucun modèle de transcription vocale n’est disponible chez les fournisseurs configurés ») — aucun texte n'est jamais inventé. Le texte transcrit est inséré dans la zone de saisie pour vérification avant envoi (note « Transcription reçue (modèle) : vérifiez-la, puis envoyez »), plutôt qu'envoyé aveuglément : une erreur de dictée ne part pas à l'agent sans relecture. Erreurs gérées : micro refusé/indisponible, navigateur sans support, enregistrement vide, transcription vide.

## Vérifications réellement exécutées

- **Unitaires/intégration** : `tests/business-agent-documents-vocal.test.ts` (bornes serveur des documents, classification des formats, transcription fournisseur contre fetcher factice — catalogue, multipart, en-tête d'autorisation, aucun modèle ⇒ erreur explicite, aucune clé ⇒ `TRANSCRIPTION_NOT_CONFIGURED` sans appel) ; 5 tests handler ajoutés à `tests/business-grow-edge.test.ts` (texte des documents transmis au modèle mais absent du message conservé, rejets nommés, transcription 503 sans service, succès avec service, format audio refusé, aucun modèle ⇒ 503 intelligible).
- **Suites touchées** : 13 fichiers, **220/220 PASS** (dont non-régression Edge, ai-core, moteur local, écrans agent).
- **Navigateur** (magasin mocké stateful, aucune écriture sur le projet réel) : `scripts/validation-agent-documents.mjs` — **15/15 PASS** : puce texte, refus explicite du .doc, vrai .docx minimal extrait par mammoth, payload `documents` capturé avec les deux textes réels (« 42 500 », « 785 000 »), noms sur la bulle, enregistrement micro (appareil factice Chromium), erreur 503 de transcription affichée telle quelle, transcription réussie insérée dans la saisie, aucun débordement mobile. Captures : `01-documents-joints.png`, `02-transcription-indisponible.png`, `03-transcription-reussie.png`, `04-agent-mobile.png`.
- **Non-régression des lots précédents** : `validation-agent-ia.mjs` **17/17** (repli local, handoff Studio) et `validation-agent-outils.mjs` **11/11** (photo du Lot 1 — sélecteur resserré sur l'input image, le second input document ne change aucune assertion).
- **Typecheck et build** : propres sur tout le dépôt.

## Nature des preuves

- Mock navigateur + fetch factice en tests : **aucune écriture sur Supabase réel**, aucun appel fournisseur facturé, aucun test sur microphone réel (appareil factice Chromium — `getUserMedia`/`MediaRecorder` réels, source audio simulée), aucun test Android physique.
- La transcription contre un fournisseur réel reste à constater en environnement déployé : l'Edge `business-grow` doit être redéployée avec ce code **et** un fournisseur configuré doit exposer un modèle de transcription dans son catalogue — déploiement/configuration hors périmètre de ce lot (aucun déploiement sans autorisation explicite). Tant que ce n'est pas le cas, le bouton microphone répond honnêtement 503 plutôt que de simuler.

## Limites connues (honnêtes)

- OCR absent : un PDF scanné ou un Word en images est signalé (« joignez des photos des pages »), pas « lu ».
- Le .doc ancien, le .xls ancien et les formats vidéo ne sont pas joints au chat (refus explicites) ; les images passent toujours par le bouton photo du Lot 1.
- La dictée remplit la saisie pour relecture puis envoi manuel (choix de sûreté documenté plus haut, pas d'envoi aveugle).
- Documents et voix sont désormais dans la conversation ; le coût Studio confirmé dans la conversation reste le Lot 3, les tâches de fond et la recherche web le Lot 5.
