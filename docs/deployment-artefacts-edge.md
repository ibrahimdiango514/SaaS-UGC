# Déploiement des artefacts Edge — épinglage GitHub et stratégie post-fusion

## Mécanisme en place

Trois fonctions sont livrées par un **chargeur GitHub épinglé**
(`scripts/edge-github-loader.mjs`) : `business-grow`, `vyora-ai`,
`sorahnex-connect`.

- Le **bundle** (`supabase/functions/<slug>.edge.js`) est committé dans le dépôt.
- Le **chargeur** déployé (`supabase/functions/<slug>/loader.ts`, ~3,4 Ko) lit
  le bundle à un **commit précis** (`raw.githubusercontent.com/<repo>/<sha>/…`),
  vérifie sa taille et son **SHA-256**, puis seulement l'exécute. Bundle absent,
  tronqué ou modifié ⇒ jamais exécuté, réponse 503 explicite.
- Le canal de déploiement n'acceptant que des corps courts, ni le bundle
  (~36–108 Ko) ni un SQL de tranches ne peut être envoyé directement : c'est
  toute la raison de ce mécanisme. **Ne jamais recopier de base64 d'artefact
  dans `execute_query`** (incident du 2026-12-29 : requête tronquée acceptée,
  tranches corrompues).

Régénération des chargeurs :

```bash
# vyora-ai + sorahnex-connect (bundles commités)
PIN_COMMIT=<sha40> node scripts/make-github-loaders.mjs
# business-grow (bundle régénéré depuis les sources)
BG_PIN_COMMIT=<sha40> node scripts/build-business-grow-artifact.mjs
# les trois d'un coup :
PIN_COMMIT=<sha40> node scripts/repin-artifacts.mjs
```

Déploiement : envoyer le contenu de chaque `loader.ts` via le connecteur
Supabase (`update_edge_function`/`create_edge_function`, corps court) ou
`scripts/deploy-edge-functions.sh`. Vérifier ensuite la **version réellement
déployée** (`list_edge_functions`) et faire un appel fumée (réponse du handler,
pas de la passerelle : un `405`/`401` « métier » prouve que le bundle est chargé).

## Le problème du squash merge

Un chargeur épinglé sur un commit de branche fonctionne tant que ce commit est
atteignable sur GitHub. Or le test de garde-fou `tests/edge-pin-reachable.test.ts`
exige que le commit épinglé soit **un ancêtre de `main`** : après un squash
merge, le commit de branche n'entre pas dans l'historique de `main` (seul un
nouveau commit portant le même arbre y entre). Le bundle reste identique et
joignable un temps (références de PR), mais l'épingle devient fragile et les
tests échouent — à juste titre.

## Stratégie retenue (par ordre de préférence)

### A. Merge commit classique (recommandé pour cette PR)

Fusionner sans squash (`gh pr merge 101 --merge`) : le commit épinglé devient
un ancêtre de `main`, les chargeurs déployés restent valides tels quels.
Vérification post-fusion :

```bash
git fetch --unshallow origin   # le clone de test doit voir l'historique complet
npx vitest run tests/edge-pin-reachable.test.ts
```

Si tout est vert sur `main`, **rien à redéployer**.

### B. Squash merge imposé → réépinglage sur `main`

1. Sur un clone à jour de `main` (le commit de fusion) :
   ```bash
   PIN_COMMIT=$(git rev-parse HEAD) node scripts/repin-artifacts.mjs
   ```
   L'arbre étant identique à celui de la branche, les bundles régénérés sont
   identiques ; seuls les chargeurs changent (commit épinglé).
2. Committer les trois `loader.ts` (+ bundle `business-grow` si régénéré à
   l'identique il ne diffère pas) sur `main` :
   `chore(edges): réépingler les chargeurs sur le commit de fusion`.
3. Redéployer les trois chargeurs (même procédure que ci-dessus).
4. Vérifier `tests/edge-pin-reachable.test.ts` sur `main` (clone complet) et
   faire les appels fumée sur les trois fonctions.

À noter : les commits de la branche restent atteignables via
`refs/pull/<n>/head` et l'API GitHub tant que la PR existe, donc les anciens
chargeurs continuent de fonctionner pendant la fenêtre de réépinglage — mais
cette situation ne doit pas durer (la branche peut être supprimée).

### C. Évolution long terme : artefacts adressés par contenu

Stocker les bundles dans un bucket Supabase Storage public sous un nom
**adressé par contenu** (`artefacts/<sha256>.js`) : l'URL est immuable par
construction, indépendante de l'historique Git. Le chargeur ne changerait que
la constante d'URL + SHA-256. Avantages : plus de dépendance à la branche ni au
merge ; téléchargement depuis l'infrastructure Supabase elle-même. Coût :
nouvelle pièce (bucket, politique de lecture publique, procédure de publication
des artefacts dans le pipeline). À évaluer quand le nombre de fonctions
épinglées augmentera ; d'ici là, la stratégie A/B suffit.

## État au 2026-12-29 (branche `arena/99928e98-saas-ugc`)

- `vyora-ai` v32, `business-grow` v57, `sorahnex-connect` v1 : chargeurs épinglés
  sur le commit des bundles puis poussé (`8a0cede…`), vérifiés par appels HTTP réels.
- `vyora-ai-providers` reste livrée par tranches DB (ancien loader v31 + anciennes
  tranches cohérentes) ; sa republication régénérée (`20261127120000_…`) n'est pas
  appliquée — ne pas déployer son nouveau `loader.ts` sans appliquer la migration
  correspondante par le canal de migration habituel.
- Les 16 échecs de `tests/edge-pin-reachable.test.ts` avant fusion sont attendus
  (épingles sur commits de branche, absents de `main`) et se résorbent par la
  stratégie A ou B ci-dessus.
