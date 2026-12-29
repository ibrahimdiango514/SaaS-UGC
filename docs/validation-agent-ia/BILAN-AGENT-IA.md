# Agent IA Business Grow — bilan du chantier

## Ce qui a été branché (sans nouvelle migration, sans nouveau backend)

- **Moteur local déterministe** (`src/business/agent/moteurLocal.ts`) : analyse
  les questions en français et répond depuis les données réelles déjà chargées
  par le workspace (même `BGCharge` que les 19 écrans) — relances (étape,
  montant réellement dû, message prêt à copier), priorités urgentes (socle
  `construireBriefing`, 3 max), marges et ventes à perte, anticipation des
  ruptures, clients à risque d'inactivité, tâches prioritaires, échéances &
  conformité, veille concurrentielle, performance commerciale, trésorerie,
  rapport de situation, brief vidéo Studio.
- **Repli local automatique** : quand le fournisseur IA distant est
  indisponible (`providerAvailable=false`) ou l'envoi échoue, l'agent répond
  en local au lieu de rester muet — bandeau explicite « Mode local actif »,
  sources et date de relecture affichées dans chaque réponse.
- **Actions préparées puis confirmées** (cartes Confirmer/Refuser, journal
  de l'agent avec statuts honnêtes, `executee` seulement avec enregistrement
  réel, `echouee` journalisée en cas d'échec) :
  - `planifier_relance`, `creer_tache` (socle, fiches réelles) ;
  - relance pour un client nommé (détection du contact, « rien à relancer »
    quand aucune créance échue — jamais d'invention) ;
  - `planifier_action_crm` : prochaine action inscrite sur la fiche contact ;
  - `enregistrer_observation_veille` : concurrent nommé + prix relevé →
    signal de veille (`bg2_competitor_signals`, source manuelle) ;
  - `preparer_rapport` : rapport agrégé enregistré dans l'historique ;
  - `preparer_video_studio` : demande de création vidéo préparée dans Studio
    via le handoff existant (`studio_content_request_create`) — **aucune
    génération payante**, le devis et la confirmation restent dans Studio.
- **Interface** : réponses structurées rendues sans HTML injecté (titres,
  puces, gras), 14 suggestions rapides, historique de conversations et
  journal latéral inchangés, rendu mobile vérifié.

## Validation

- Tests unitaires du moteur : 17/17 (`tests/business-agent-moteur-local.test.ts`)
  — chaque intention, client nommé sans créance, données vides sans invention.
- Suite complète : 4588 verts ; seuls les 15 échecs préexistants
  `edge-pin-reachable` (environnementaux, pins d'artefacts absents du clone)
  subsistent, inchangés.
- Typecheck et build verts.
- Navigateur réel (backend stateful intercepté, harnais
  `scripts/validation-agent-ia.mjs`) : **17/17 PASS** — relance confirmée →
  rappel réellement écrit dans le magasin + entrée de journal `executee` ;
  tâche créée dans le CRM après confirmation ; demande Studio créée via RPC
  puis navigation vers Studio (aucune génération cliquée) ; veille relue
  (Boutique Nord, 17 000 XOF) ; mobile sans débordement. Captures 01–06.

## Limites assumées (inchangées)

- Les outils financiers du socle (`creer_facture`, `enregistrer_paiement`…)
  restent en « acceptation seule » : l'agent ne les exécute pas à la place des
  écrans dédiés ; il prépare et explique.
- Le moteur local est déterministe : il ne traite que les intentions
  cartographiées ; toute autre question retombe honnêtement sur les priorités
  du moment (aucune réponse inventée). Le fournisseur IA distant, quand il
  répond, reste le canal principal des questions libres.
- Aucune collecte externe : veille = saisies/imports existants ; conformité =
  obligations déclarées avec source, jamais de règle inventée.
