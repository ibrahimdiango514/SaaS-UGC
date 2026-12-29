# Bilan de validation — Lot 3 : création vidéo Studio chiffrée et confirmée depuis l'agent

Date : 2026-12-29 · Branche : `arena/99928e98-saas-ugc` (PR #101) · Chemin : écran **Agent IA** d Business Grow → panneau « Créer une vidéo Studio » → suivi des demandes. Suite des Lots 1–2.

## Le parcours en 10 étapes, tel qu'il est réellement implémenté

1. **Comprendre** : le brief part des chiffres réels de l'entreprise (produit le plus vendu, quantités facturées, marge connue ou `null`) via le constructeur existant `construireBriefStudio` ; les sources sont affichées, les manques sont nommés — rien n'est estimé.
2. **Brief** : produit modifiable + script en 4 temps (`composerScriptVideo`) éditable avant tout envoi.
3. **Modèles adaptés** : catalogue Studio réel (`listVideoModels`) filtré aux modèles activés et non « coming soon » ; service réel du catalogue (`listServices`, actifs) ; paramètres éditables uniquement dans le schéma déclaré du modèle (durée/format/résolution en choix par liste, mêmes règles `supportedParams` que Studio), le reste vaut les défauts du modèle.
4. **Coût réel en crédits** : devis **serveur** via l'endpoint d'estimation existant (`estimateVideo`, aucune génération, aucun débit), résumé par `creditSummary` — le même calcul que dans Studio. Solde réel via `getQuota` (`reelora_quota_status`).
5. **Présentation** : modèle, service, paramètres transmis, coût en crédits, solde, reste après génération, validité du devis — tout en un coup d'œil avant confirmation.
6. **Confirmation explicite** : case de vérification + bouton libellé du coût (« Confirmer et transmettre à Studio — N crédits au lancement dans Studio »). **Bloquée** tant que le devis n'est pas exact et frais, le solde suffisant, le service actif et le modèle disponible (`peutConfirmerVideo`, testée) : sans devis serveur exact, l'interface dit « coût non confirmé » et ne substitue **aucun montant local**.
7. **Transmission** : demande Studio créée par la RPC existante (`studio_content_request_create`, **0 crédit pour la demande**), enrichie du modèle, du service, des paramètres et du devis ; ouverture de Studio avec le brief pré-rempli (handoff P3 inchangé). La génération — et son débit — se lancent dans Studio, où le devis est **revérifié** : aucun contournement de la facturation, aucune génération payante avant la confirmation explicite de l'étape 6.
8. **Suivi** : panneau existant « Vidéos Studio — suivi des demandes » (statuts RPC réels, actualisation manuelle).
9. **Résultat réel** : premier média exploitable de la demande (`mediaDepuisDemande`, jamais d'URL inventée) ; s'il n'y a pas d'URL directe, le panneau le dit au lieu d'afficher une fausse vidéo.
10. **Vidéo dans le chatbot** : lecteur intégré (`<video controls>`) dans le fil de suivi, téléchargement et ouverture du fichier, boutons campagne/message du lot P3 conservés.

## Vérifications réellement exécutées

- **Unitaires** : `tests/business-agent-video-wizard.test.ts` (filtrage des modèles adaptés, paramètres curatés du schéma, fusion avec types préservés, porte de confirmation : 8 combinaisons bloquées/autorisées).
- **Suites touchées** : 14 fichiers, **226/226 PASS** (dont non-régression Edge, ai-core, moteur local, écrans agent).
- **Navigateur** (magasin mocké stateful, aucune écriture sur le projet réel, aucune génération) : `scripts/validation-agent-studio.mjs` — **20/20 PASS** : brief auto « Riz parfumé 25 kg » depuis une facture seedée, script pré-rempli, modèle désactivé absent du catalogue proposé, durée 10 choisie dans le schéma, devis indisponible → coût non confirmé + confirmation bloquée vérifiée, devis exact 120 crédits/solde 500/reste 380 affichés, payload de devis capturé (`duration: 10`, script), transmission capturée (modèle, service, paramètres, devis 120), demande terminée → statut réel, lecteur vidéo intégré avec la source réelle de la demande, téléchargement proposé, aucun débordement mobile. Captures : `01-devis-exact-avant-confirmation.png`, `02-demande-transmise.png`, `03-video-dans-le-chat.png`, `04-agent-mobile.png`.
- **Non-régression** : parcours Studio P3 **17/17** (`validation-studio-parcours.mjs`), agent IA **17/17** (`validation-agent-ia.mjs`).
- **Typecheck et build** : propres.

## Nature des preuves

- Mock navigateur (fonctions vidéo, RPC demandes, catalogue de services, quota) : **aucune écriture sur Supabase réel**, aucune génération fournisseur, aucun débit de crédits.
- Le devis réel contre l'endpoint vidéo déployé et une génération réelle restent à constater en environnement déployé (déploiement hors périmètre, aucune génération payante sans autorisation explicite).

## Limites connues (honnêtes)

- Studio pré-remplit le **prompt** depuis le brief (handoff P3) ; il ne présélectionne pas automatiquement le modèle choisi dans Grow — le modèle/service/paramètres/devis sont enregistrés dans la demande et affichés dans le suivi, et l'interface prévient que le devis sera revérifié dans Studio.
- Les paramètres éditables depuis Grow sont bornés aux choix par liste du schéma (durée/format/résolution) ; les paramètres avancés se règlent dans Studio, avec les mêmes défauts par ailleurs.
- Le suivi reste en actualisation manuelle (pas de notification temps réel) ; si la demande ne fournit pas d'URL directe, l'aperçu dans le chat est remplacé par un renvoi explicite vers Studio.
