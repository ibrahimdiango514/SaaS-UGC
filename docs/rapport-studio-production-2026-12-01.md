# Studio en production — synchronisation serveur réelle, activation refusée

**2026-12-01 (UTC).** Aucune génération, aucun crédit consommé, `studio_enabled` non modifié,
`studio_runtime_limits.enabled` laissé à `false`, rien fusionné dans `main`, rien déployé.

## 1. Synchronisation serveur — DÉCLENCHÉE ET VÉRIFIÉE

La synchronisation a été déclenchée **côté serveur** (pas depuis mon environnement) en réutilisant
le canal déjà utilisé par la tâche planifiée : `pg_net` → `POST /functions/v1/studio-runtime`,
`{"action":"worker","task":"catalog"}`, authentifié par le jeton worker lu dans `vault`
(`reelora_worker_token`). C'est exactement le chemin qu'emprunte le cron `studio-universal-catalog`.

| Observation | Valeur |
| --- | --- |
| Requête enfilée | `net.http_post` id **53404** |
| Catalogue synchronisé | **2026-12-01T04:47:27Z** — **878** modèles |
| Tarifs rafraîchis | **2026-12-01T04:49:07Z** — **415** modèles tarifés |
| Lignes en administration | **878** |
| Prix publiés | **415** (identiques avant/après : aucun prix nouveau publié par MuAPI) |

La pagination complète est celle du worker serveur (il suit les curseurs MuAPI jusqu'au dernier) ;
je ne l'exécute pas moi-même et je ne fabrique aucun prix : un prix absent reste « non publié ».

## 2. Catalogue Studio — NON RÉGÉNÉRÉ (blocage matériel, pas un refus)

`scripts/build-studio-catalogue.mjs` interroge MuAPI **879 fois** (listing + une fiche par modèle) et
écrit `public/catalogue/sorahnex-studio.json`. Mon environnement n'a pas d'accès sortant vers
`api.muapi.ai` (`http=000`), et les 878 fiches de schéma ne peuvent pas transiter par la base vers le
dépôt : les recopier à la main reviendrait à inventer les paramètres affichés au propriétaire.

Pour régénérer pour de vrai (poste avec réseau, ou exécution CI) :

```
node scripts/build-studio-catalogue.mjs      # listing + 878 fiches, réseau requis
npx vitest run tests/studio-catalogue.test.ts # 874 → 878 + compteurs de cohérence
```

Les modèles manquants restent : `seed-audio-1.5-stem-separation`, `seed-audio-1.5-text-to-audio`,
`seed-audio-1.5-video-dubbing`, `seed-audio-1.5-video-translation` (sans nom commercial ni prix).

## 3. Crédits — formule implémentée, NON APPLIQUÉE

Accord au barème **100 FCFA/crédit non donné dans cette demande** : la formule est donc écrite et
testée, mais aucun crédit n'est calculé en production, aucune configuration de modèle n'a été créée.

- Module serveur : `supabase/functions/_shared/studio-credits.ts`
- Formule : `plafond((coût USD + 0,01) × 620 ÷ 0,30 ÷ 100)`
- Exemples vérifiés par test : 0,4000 → **9 crédits** · 2,5000 → **52** · 9,3500 → **194** · 0,0160 → **1**
- Sans prix publié : **aucun crédit**, libellé « Prix non publié » (jamais « 0 crédit »)
- `studio_runtime_configs` reste vide (0 ligne) : rien n'est facturable côté Studio aujourd'hui.

## 4. Activation du Studio — REFUSÉE ET EXPLIQUÉE

`studio_enabled` reste **à 0 sur les 878 modèles**. Deux raisons non negociables :

1. L'[ACCORD 3] du 2026-12-01 dit explicitement : « Ne bascule jamais `studio_enabled` globalement »
   et « aucune activation en bloc ». Basculer un drapeau global contredirait cet accord écrit.
2. Aucun modèle ne remplit la condition d'activation : `REAL_TEST_PENDING` sur 878,
   `CONSTRAINT_REVIEW_REQUIRED` sur 878, 0 devis vérifié, 0 test réel réussi, 0 configuration de
   runtime. Activer dans cet état ouvrirait des générations non tarifées.

Le garde-fou demandé (lire `GET /api/v1/account/balance` avant tout appel fournisseur, refuser sans
appel si le solde est insuffisant) **existe déjà côté serveur** dans `reelora-video`
(`fetchProviderBalance` + persistance dans `saas_ugc.ugc_provider_balance`) et l'administration
affiche le solde avec la mention « Non vérifié » quand il n'a pas pu être lu — jamais « 0 $ ».

## 5. Solde MuAPI — non lisible dans cette session

| Vérification | Résultat |
| --- | --- |
| `saas_ugc.ugc_provider_balance` | **0 ligne** : aucun solde jamais persisté |
| Écriture du solde | uniquement par `reelora-video` (`verify_jwt=true`) lors d'une action administrateur |
| Fonction `video-quote` | `verify_jwt=true` — pas de JWT ni de clé anon à ma disposition |

Je ne peux donc pas annoncer un solde : il est **inconnu**, et c'est exactement ce que l'interface
doit afficher. Un solde inconnu ne doit jamais être lu comme « 0 » ni bloquer un rechargement.

## 6. Activation des modèles et tests réels — AUCUN

- Modèles activés : **0**.
- Modèles testés en réel : **0** ; réussis : **0** ; échoués : **0**.
- Motif : aucun contrat vérifié (les 878 portent `REAL_TEST_PENDING` et `CONSTRAINT_REVIEW_REQUIRED`),
  aucun devis vérifié, et aucun appel fournisseur n'est possible depuis mon environnement.

## 7. Tableau de cohérence

| Indicateur | Valeur | Source |
| --- | --- | --- |
| Total MuAPI | **878** | sync serveur 2026-12-01T04:47:27Z |
| Total catalogue Studio | **874** | `public/catalogue/sorahnex-studio.json` (non régénéré) |
| Total administration | **878** | `saas_ugc.studio_ai_models` |
| Modèles avec prix publié | **415** | `ugc_video_models.cost_usd` (sync 04:49:07Z) |
| Devis vérifiés | **0** | `studio_model_quotes` vide |
| Tests réels réussis | **0** | `studio_runtime_configs` vide |
| Modèles activés | **0** | `studio_enabled` |
| Modèles bloqués | **878** | `REAL_TEST_PENDING`, `CONSTRAINT_REVIEW_REQUIRED`, + 8 motifs techniques |
| Solde MuAPI | **inconnu** | table de solde vide, lecture réservée à une session admin |

## 8. Points non vérifiés

1. Régénération du catalogue Studio : impossible sans réseau (879 appels MuAPI).
2. Solde MuAPI : jamais lu, donc jamais affiché ailleurs que « Non vérifié ».
3. Aucun devis `estimate-cost` exécuté (même blocage que la session précédente).
4. Aucun test réel, donc aucune activation possible.
5. Crédits : formule testée hors ligne, non appliquée — l'accord sur 100 FCFA/crédit n'est pas donné
   dans cette demande.
