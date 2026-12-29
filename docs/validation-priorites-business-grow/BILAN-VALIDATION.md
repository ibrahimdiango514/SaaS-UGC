# Validation Business Grow — priorités P1 à P4 (29/12/2026)

Validation navigateur réelle des quatre chantiers livrés en commits distincts
sur `arena/99928e98-saas-ugc` : `fdd3c16` (P1), `6159ece` (P2), `35aaa21` (P3),
`66fe8aa` (P4). Aucun audit général recommencé : seuls les parcours fonctionnels
des écrans livrés ont été exercés.

## Méthode

- Harnais dédié : `scripts/validation-priorites-business-grow.mjs`.
  Le navigateur charge la vraie application Vite ; les appels Supabase/Edge sont
  interceptés par un magasin **stateful** en mémoire, de sorte que chaque
  création, modification et suppression faite dans l'interface est **relue après
  rechargement complet de la page**. Aucune écriture dans le projet Supabase
  réel, aucune migration, aucun déploiement.
- Captures desktop (1440 px) et mobile (390 px) affichées avec la mention
  « Données de démonstration — aucune donnée réelle », dans ce dossier :
  `01-litiges`, `02-prix-revient`, `03-crm-pilote`, `04-briefing-agent`,
  `05-accords-relances`, `06-veille`, `07-conformite`.
- Résultat : **91/91 contrôles PASS** (création/modification/suppression et
  persistance après rechargement pour chaque chantier, navigation latérale,
  absence de débordement horizontal desktop et mobile sur les sept écrans).
  Un premier passage a été interrompu par un délai de rechargement sous charge
  machine ; le délai d'attente du harnais a été porté à 45 s et le passage
  complet est ensuite passé au vert de bout en bout.
- Harnais de routes mis à jour (il ne couvrait pas `litiges`, `veille`,
  `conformite`) : **82/82 PASS** contre 73 cas auparavant.
- Seules erreurs console observées : le WebSocket temps réel Supabase, bloqué
  par le réseau confiné de l'environnement de validation (aucune autre erreur).

## Défauts constatés et corrigés pendant la validation

1. **Accords échelonnés en mobile** : la colonne de texte des relances était
   écrasée par les badges sur la même ligne. Largeur minimale de lecture
   ajoutée (`min-w-[210px]`) : les badges passent sous le texte en mobile.
2. **Harnais de routes** : les destinations `litiges`, `veille`, `conformite`
   n'étaient pas exercées ; elles sont désormais dans
   `scripts/test-routes-business-grow.mjs` (82 cas).
3. **Documentation** : `RAPPORT-GROW-FINALISATION.md` décrivait encore la
   PR #97 comme ouverte. État réel vérifié sur GitHub : **PR #97 MERGED le
   28/12/2026 à 16:43 UTC** ; la ligne a été corrigée.
4. Le recouvrement de la barre de navigation basse mobile dans les captures
   pleine page est un artefact de capture : le contenu mobile a bien un
   `pb-28` de dégagement. Les tableaux larges défilent dans leur conteneur
   (`overflow-x-auto`), sans débordement du document (contrôlé).

## Vérification Git

- Branche distante `arena/99928e98-saas-ugc` = `66fe8aa` (testée par
  `git ls-remote`) ; les quatre commits P1–P4 sont des ancêtres de `HEAD`.
- **PR #101 OPEN**, tête `66fe8aa`, et ses quatre derniers commits sont
  exactement `fdd3c16 6159ece 35aaa21 66fe8aa` (12 commits au total, aucun
  antérieur perdu, base `ef7525d` de `main` présente).
- **PR #97 MERGED** le 28/12/2026 (branche `arena/e59c6467-saas-ugc`).
- Les quatre `artifacts/*.html` protégés sont intacts ; Zernio reste figé.

## Inventaire consolidé Business Grow

Espaces transverses : **Agent IA** (conversation, opérations rapides,
priorités du briefing) · **Centre de pilotage** (Briefing quotidien,
Business Intelligence) · **SORAHNEX Connect** (espace connexions, gelé).

19 écrans métier exposés par le Shell :

| Groupe | Écrans |
|---|---|
| Vendre | CRM intelligent, Répondre d'abord, Tournée commerciale, Rendez-vous tenus, Parrainage mesuré, Veille concurrentielle (P3) |
| Trésorerie & marges | Sentinelle trésorerie, Accords échelonnés (+ relances P2), Prix de revient réel (+ fuites P1), Dossiers de litige (P1), Dossier finançable |
| Stock & production | Rupture zéro, Déstockage des dormants, Production du jour & pertes, Fiabilité fournisseurs |
| Confiance & contrôle | Caisse sous contrôle, Coffre-fort de preuves, Échéances & conformité (P4), Carnet véhicule |

Fonctionnalités récentes branchées et validées ici : dossiers de litige,
fuites de marge, pilote CRM (planification + capture), priorités de l'agent
(3 maximum), relances progressives par créance, veille concurrentielle
(manuel + CSV, sources affichées), échéances et conformité (obligations
déclarées et sourcées, agenda, historique avec justificatifs).

## Manques réels uniquement (rien d'autre n'est rouvert)

1. **Socle Agent IA partiel** : briefing branché ; le registre d'outils, le
   journal annulable et l'autonomie par action restent des briques prêtes,
   non exposées complètement dans l'interface.
2. **Devis/factures** : lien partageable, statut « vu » et langue du document
   absents.
3. **Modèles de messages hors recouvrement** (SAV, situations commerciales)
   absents — seuls les modèles de recouvrement existent.
4. **Déclencheur « du chiffre à la vidéo »** depuis une donnée Grow absent.
5. **Saisie par photo ou par voix** absente (rien n'est simulé).
6. **Intégrations externes non activées** : SORAHNEX Connect / Zernio est
   préparé mais non déployé (Edge non déployée, migrations non appliquées,
   secret webhook absent, tests réels à deux workspaces et décision
   tarifaire en attente) ; boutiques et paiements restent `backend_pending`.
7. **Limites assumées, pas des régressions** : aucune collecte automatique
   en veille (saisie manuelle et import CSV uniquement, sources affichées) ;
   aucun référentiel d'obligations par pays en conformité (chaque échéance
   est déclarée et sourcée par l'entreprise, jamais inventée).
8. **Test sur Android physique non réalisé** : validation responsive faite
   en navigateur uniquement ; elle ne remplace pas un test matériel.
