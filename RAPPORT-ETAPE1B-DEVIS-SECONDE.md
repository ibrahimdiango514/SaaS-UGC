# Étape 1 bis — tarification à la seconde : inventaire corrigé et devis réels

Date de lecture MuAPI : 2026-12-07. Aucune valeur écrite en base, aucun déploiement,
aucune migration, aucun paiement touché.

## 1. Le compte, corrigé

| Point | Chiffre annoncé | Vérifié sur les fichiers |
|---|---|---|
| Modèles à tarification dynamique | 863 | **863** |
| Sans paramètre de prix déclaré | 367 | **358 dynamiques** (367 = tous modèles, dont 9 à prix fixe) |
| Avec au moins un paramètre de prix | 496 | **505 dynamiques** |
| Durée maximale | « 30 s pour tous » | **jamais 30 s par défaut** : 242 modèles plafonnent sous 30 s |

Le chiffre 367 venait du recensement complet (878 modèles) : 358 modèles dynamiques
n'ont aucun paramètre de prix déclaré, et 9 modèles à prix fixe n'en ont pas non plus.
367 − 9 = 358. Les deux autres chiffres suivent : 863 − 358 = **505** modèles dynamiques
avec au moins un paramètre déclaré.

**Durées réellement lues dans les fiches** (357 modèles tarifables à la seconde) :

| Durée max | 8 s | 10 s | 12 s | 15 s | 16 s | 20 s | 25 s | 30 s | 60 s | 360 s |
|---|---|---|---|---|---|---|---|---|---|---|
| Modèles | 17 | 47 | 13 | 129 | 10 | 25 | 1 | 111 | 1 | 3 |

115 modèles atteignent 30 s ou plus ; **242 plafonnent sous 30 s**. Les 360 s sont des
modèles audio (Suno) ; l'unique 60 s est un script vidéo social.

## 2. Trois régimes (fichier `preuves/dynamiques-regime-modeles.csv`, 863 lignes)

| Régime | Nombre | Ce que cela veut dire |
|---|---|---|
| **par seconde** | **357** | la fiche déclare un champ de durée (287 plage, 70 liste) : coût par seconde possible |
| **forfait** | **148** | un paramètre de prix existe, mais pas la durée (résolution, qualité, nombre d'images) : crédit forfaitaire |
| **forfait sans paramètre** | **358** | aucun champ de prix déclaré : crédit forfaitaire de base, aucune déclinaison |
| *dont prix non publié (7)* | | aucun crédit, comme à l'étape 1 |

Extension de vidéo : **29 modèles** (nom `…-extend` en catégorie vidéo, ou champ
d'extension explicite) — familles seedance, grok, veo3.1, flux-3, gemini-omni, ltx,
pixverse, wan. Le coût d'extension suit le même devis par seconde quand la durée est
facturée.

Cas particulier : `wan2.7-video-edit` déclare une durée minimale de 0 s, ce qui n'est pas
une erreur — la fiche dit « 0 for input length » (garder la durée de la vidéo d'entrée),
plafond 10 s.

## 3. Devis réels : méthode et preuve d'innocuité

- Endpoint : `POST https://api.muapi.ai/api/v1/models/{nom}/estimate-cost`, même corps
  que la génération. **Aucune clé n'est nécessaire** : l'endpoint est public.
- Documenté comme devis : « the exact USD cost », et « Estimating is free and generates
  nothing » (muapi.ai/docs/pricing, docs.composio.dev/toolkits/muapi).
- Constat sur les 148 réponses : **aucun en-tête `X-MuAPI-Cost-USD`, aucun
  `X-Account-Balance`** — donc aucun débit, aucune génération, aucun `request_id`.
- Certains modèles refusent un devis incomplet (`COST_CALC_FAILED `'audio'`` pour
  `pixverse-v5.5-t2v`, `'quality'` pour `ai-video-effects`) : le champ manquant a été
  complété **avec la valeur par défaut de la fiche** (`audio=false`, `multi_clip=false`,
  `quality="medium"`), jamais avec une valeur inventée. Le détail est dans la colonne
  `champs_completes` du CSV.

**Échantillon** : 20 modèles, 12 familles, 5 catégories (7 texte→vidéo, 8 image→vidéo,
3 vidéo→vidéo, 1 texte→audio, 1 audio→vidéo), **148 devis demandés, 148 reçus**,
0 indisponible. Durées devisées : borne basse, borne haute, et point intermédiaire de la
fiche ; toutes les résolutions acceptées (3 au maximum : basse, médiane, haute).

## 4. Linéarité

| Relation coût/durée | Séries (modèle × résolution) |
|---|---|
| linéaire | **40** (dont plusieurs à l'arrondi au centime près) |
| non linéaire | **6** — `pixverse-v5.5-t2v` (360p, 720p, 1080p), `ltx-2.5-fast-audio-to-video` (720p, 1080p, 1440p) |
| non vérifiable | **5** — durée proposée en liste de 2 valeurs seulement (5 ou 10 s) |

Les 6 non linéaires ne sont pas interpolées : coût réel par palier.
- `pixverse-v5.5-t2v` 720p : 5 s = 0,50 $ · 8 s = 1,00 $ · 10 s = 1,10 $ (paliers de 8 s).
- `ltx-2.5-fast-audio-to-video` 720p : 2 s = 0,18 $ · 11 s = 0,45 $ · 20 s = 0,45 $ (coût plafonné).

## 5. Coût et crédits par seconde

Formule inchangée : `crédits = plafond((coût + 0,01) ÷ 0,0645161290)`, minimum 1,
avec `0,0645161290 = (1 − 0,60) × 100 ÷ 620`.

Extraits de l'échantillon (détail complet : `preuves/devis-echantillon-20-modeles.csv`) :

| Modèle | Résolution | Durée | Coût max | $/s | Crédits à durée max |
|---|---|---|---|---|---|
| minimax-h3-max-turbo | 480p | 5–15 s | 0,375 $ | 0,025 | 6 |
| grok-imagine-video-1-5-lite | 720p | 1–15 s | 0,525 $ | 0,035 | 9 |
| gemini-omni-flash-1-1 | 720p | 4–10 s | 1,00 $ | 0,10 | 16 |
| kling-4.0-keyframe | 1080p | 3–30 s | 7,05 $ | 0,235 | 110 |
| kling-4.0-keyframe | 4k | 3–30 s | 16,47 $ | 0,549 | 256 |
| seedance-2.5-intl-video-edit | 4k | 4–30 s | 42,54 $ | 1,215 | 660 |

Coût par seconde observé : de 0,001 $ (mmaudio) à 1,215 $ (seedance 4k), médiane 0,117 $.

**Point à trancher avant écriture** : le `+ 0,01` de la grille est un frais fixe **par
génération**. Appliqué littéralement « au coût par seconde », il gonfle le prix :
`minimax-h3-max` 1080p (0,208 $/s) donne 4 crédits/s, soit 60 crédits pour 15 s, alors que
la grille sur le coût total donne 49 crédits. Les deux colonnes sont livrées
(`credits_par_seconde_cout_pur`, `credits_par_seconde_avec_frais`) : je recommande de
**conserver le coût par seconde comme donnée, et de calculer les crédits sur le coût total
de la génération** — un crédit par seconde multiplié par la durée surcharge de 10 à 25 %.

## 6. Non vérifié / à valider

1. Le coût par seconde des **506 autres modèles dynamiques** (148 forfait + 357 déjà
   devisés) n'est pas encore établi : seul l'échantillon de 20 est devisé.
2. Les 5 séries à deux durées ne peuvent pas être contrôlées en linéarité : tableau de
   deux points seulement.
3. MuAPI ne publie pas la règle interne de ses paliers (pixverse, ltx-audio) : le coût est
   mesuré, pas expliqué.
4. La grille de crédits n'est pas encore appliquée à la seconde dans le code : rien n'a été
   modifié dans le Studio ni en base.

## 7. Fichiers

- `scripts/devis-dynamiques-muapi.mjs` — inventaire, devis réels, contrôles (`--verifier`).
- `preuves/dynamiques-regime-modeles.csv` — 863 modèles : régime, durée min/max/pas, résolutions, extension (29).
- `preuves/dynamiques-durees-resume.csv` — totaux par catégorie.
- `preuves/dynamiques-max-sous-30s.csv` — 242 modèles plafonnant sous 30 s.
- `preuves/devis-echantillon-20.csv` — 148 devis réels (requête exacte, coût, statut).
- `preuves/devis-echantillon-20-modeles.csv` — 51 séries : linéarité, coût/s, crédits.
- `preuves/credits-modeles-marge60.csv` — colonne `regime_credits` ajoutée (ferme 15,
  par seconde 357, forfait 499, aucun crédit 7), toutes les autres valeurs inchangées.
