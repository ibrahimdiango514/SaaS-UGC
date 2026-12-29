# SORAHNEX Connect — Réseaux sociaux Zernio : Phase 3 (sections A–E + inventaire complet)

**Date :** 29 décembre 2026 · **Branche :** `arena/99928e98-saas-ugc` · **PR :** #101 (non fusionnée)
**Statut :** code prêt et vérifié localement — **Edge non déployée, migrations non appliquées**
(20261228230000 / 20261228240000), aucun achat. La clé plateforme `ZERNIO_API_KEY` est
configurée en secret serveur Supabase (vérifiée présente le 28/12/2026, jamais en clair ici).

Suite de : `phase0-socle.md` (socle) et `zernio-phase2.md` (intégration initiale, 11 plateformes).

---

## 1. Tests réels exécutés le 29/12/2026 (lecture seule, côté serveur)

La sandbox n'a pas de sortie directe vers l'API Zernio : les sondes ont été exécutées
**depuis la base Supabase du projet** via `pg_net` (lecture seule), avec la clé plateforme
côté serveur. Les réponses ont été lues puis **supprimées** (`net._http_response` nettoyée :
0 ligne restante). Aucune clé n'a été écrite dans le dépôt, les logs ou ce document.

| Sonde | Résultat réel | Interprétation |
|---|---|---|
| `GET /v2/profiles?limit=1` | **HTTP 200**, 1 profil (« Default ») | ✅ Authentification Bearer réelle confirmée. La clé fonctionne. |
| `GET /v2/platforms` | **HTTP 404** `endpoint_not_found` | Cet endpoint n'existe pas : l'inventaire passe par `/v2/operations`. |
| `GET /v2/operations` | **HTTP 200**, catalogue complet (~396 Ko) | Liste officielle des opérations v2 (méthode, chemin, idempotence). |
| `GET /v2/accounts?limit=5` | **HTTP 200**, `data: []` | Aucun compte social connecté sur le profil par défaut de la plateforme. |

Aucun appel d'écriture n'a été fait chez Zernio (pas de profil créé, pas de connexion
démarrée) : ces écritures attendent le déploiement de l'Edge et un workspace de test (§5).

Endpoints officiels confirmés dans le catalogue `/v2/operations` (extrait pertinent) :
`GET /v2/profiles`, `POST /v2/connections` (+ `/{id}`, `/complete`, `/options`),
`GET /v2/accounts`, `GET/POST /v2/posts`, `POST /v2/posts/{postId}/retries`,
`POST /v2/posts/validations`, `POST /v2/media/uploads` (+ `/complete`),
`GET /v2/metrics/posts`, `GET /v2/metrics/accounts`, `GET /v2/conversations`,
`POST /v2/messages`, `GET/POST /v2/comments` (+ réponses). Le retry et les commentaires
existent donc réellement en v2 — voir §2 et §4 pour ce qui est câblé ou non.

## 2. Inventaire complet des plateformes (16)

Source : guide officiel « Connecting accounts » (tableau des valeurs `platform`) +
page `/platforms` — vérifiés le 29/12/2026. Zernio annonce 73 plateformes au total
(publicité, CRM, analytics…) ; **16 servent la publication/les canaux** ci-dessous.
Parité UI ↔ serveur verrouillée par `tests/zernio-inventory.test.ts`.

| Plateforme | Slug Zernio | Catégorie SORAHNEX | Publication | Connectable | Média requis | Program. | Stats | Commentaires | Messages privés |
|---|---|---|---|---|---|---|---|---|---|
| Facebook Pages | `facebook` | Réseaux sociaux | Complète | ✅ | — | ✅ | ✅ | ✅ | ✅ |
| Instagram | `instagram` | Images & visuel | Complète | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| TikTok | `tiktok` | Vidéo | Complète | ✅ | ✅ | ✅ | ✅ | ✅ | — |
| LinkedIn | `linkedin` | Professionnel & local | Complète | ✅ | — | ✅ | ✅ | — | — |
| YouTube | `youtube` | Vidéo | Complète | ✅ | ✅ | ✅ | ✅ | ✅ | — |
| X (Twitter) | `twitter` | Réseaux sociaux | Complète | ✅ | — | ✅ | ✅ | ✅ | — |
| Pinterest | `pinterest` | Images & visuel | Complète | ✅ | ✅ | ✅ | ✅ | — | — |
| Threads | `threads` | Réseaux sociaux | Complète | ✅ | — | ✅ | ✅ | ✅ | — |
| Bluesky | `bluesky` | Réseaux sociaux | Complète | ✅ | — | ✅ | ✅ | ✅ | — |
| Google Business Profile | `googlebusiness` | Professionnel & local | Complète | ✅ | — | ✅ | — | — | — |
| WhatsApp Business | `whatsapp` | Canaux de discussion | Canal (messagerie) | ✅ | — | — | — | — | ✅ |
| Telegram | `telegram` | Canaux de discussion | Canal | ✅ | — | ✅ | — | — | ✅ |
| Discord | `discord` | Canaux de discussion | Canal | ✅ | — | ✅ | — | — | ✅ |
| Slack | `slack` | Canaux de discussion | Canal | ✅ | — | ✅ | — | — | ✅ |
| Snapchat | `snapchat` | Vidéo | — | ❌ **Bêta fermée** | — | — | — | — | — |
| Reddit | `reddit` | Réseaux sociaux | — | ❌ **Indisponible** | — | — | — | — | — |

Restrictions affichées dans l'interface (jamais masquées) :

- **Snapchat** : bêta fermée chez Zernio → « Non connectable pour le moment » (pas de bouton).
- **Reddit** : Reddit bloque les applications tierces → idem, refusé aussi côté serveur (422).
- **X** : exige des crédits prépayés côté plateforme Zernio (sinon 402, message clair).
- **Instagram** : compte Business ou Créateur requis (connexion via Meta).
- **TikTok** : statistiques détaillées via compte Business connecté.
- **Bluesky / Telegram** : flux par identifiants (pas d'OAuth classique), guidé par Zernio —
  le champ exact de réponse sera validé au premier test réel (§5).
- **WhatsApp** : messagerie professionnelle, frais par conversation côté Zernio.
- Sélection supplémentaire chez Zernio : Pages Facebook, organisations LinkedIn, boards Pinterest.

## 3. Espace « Réseaux sociaux » en sections A–E

Onglet **Réseaux sociaux** (`?tab=social`) de SORAHNEX Connect → `SocialPanel`
(`src/businessgrow/SocialZernio.tsx`), catalogue = `src/connect/social-platforms.ts`.

- **A · Découvrir** — les 16 plateformes : avatar coloré, nom, catégorie, accroche,
  capacités (programmation, statistiques, commentaires, messages privés, média requis),
  notes de sélection/restrictions, badge « Disponible » / « Bientôt » / « N connecté(s) »,
  bouton « Connecter mon compte » (grisé tant que le service n'est pas en ligne ;
  absent pour les non-connectables). Recherche texte + filtres par catégorie +
  « Connectables uniquement ». Visible en lecture même avant activation.
- **B · Mes comptes connectés** — avatar/nom/@pseudo, état (« Connecté » ou
  « Reconnexion requise » → bouton **Reconnecter**), **Déconnecter** (confirmé),
  multi-comptes par plateforme, bouton d'actualisation. Activation du profil en tête si besoin.
- **C · Publications** — compositeur multi-réseaux (texte, médias par lien HTTPS ou
  téléversement presigné, destinations multiples avec mention « média requis »,
  modes Publier / Programmer / Brouillon), **confirmation explicite** avant tout envoi,
  contrôle local des médias obligatoires (même règle que le serveur) ; brouillons
  préparés (Agent IA / Studio) rechargeables ; **calendrier éditorial** mensuel des
  programmations/brouillons datés ; historique avec statuts, erreurs, **Actualiser**
  et **Relancer** (destinations échouées uniquement, via l'endpoint officiel).
- **D · Statistiques** — filtres **réseau / compte / période** (7/30/90 jours, toute la
  période) appliqués aux comptages de vos publications SORAHNEX (publiées, programmées,
  échecs — par réseau) + bouton « Charger les métriques Zernio » qui affiche les
  métriques réellement renvoyées par `GET /v2/metrics/posts` (champs variables selon les
  réseaux ; réponse brute consultable). **Aucun chiffre estimé ou inventé.**
- **E · Messages et interactions** — boîte de réception centralisée
  (`GET /v2/conversations`) et réponses confirmées (`POST /v2/messages`, `confirmed:true`
  exigé serveur). **Commentaires** : endpoints officiels confirmés dans le catalogue
  (§1) mais **non câblés** dans cette version (paramètres à valider au premier test réel) —
  l'écran le dit explicitement au lieu de prétendre la fonction disponible.

Transverses inchangées : profil Zernio par workspace (`externalId` = workspace), isolation
stricte, clé plateforme serveur uniquement, handoff Studio → compositeur, Agent IA =
brouillons uniquement, toute publication réelle exige la confirmation humaine.

## 4. Nouveautés serveur (Edge `sorahnex-connect`, toujours non déployée)

- **Slugs étendus** à la liste officielle complète (16) dans `logic.ts` :
  ajout de `googlebusiness`, `whatsapp`, `telegram`, `discord`, `slack`.
- **`isZernioPlatformConnectable()`** : Reddit et Snapchat refusés (422) au démarrage de
  connexion, en plus du masquage UI — jamais présentés comme connectables, des deux côtés.
- **Relance officielle** : `zernio.posts.retry` appelle désormais
  `POST /v2/posts/{postId}/retries` (202 + job, destinations échouées uniquement,
  filtre `platforms` optionnel) au lieu de recréer le post — ce qui republierait ce qui
  a déjà réussi. Garde 409 explicite (état non relançable / doublon actif).
- **Pinterest** rejoint Instagram/TikTok/YouTube dans le garde « média requis » serveur.
- `analytics.posts` et `inbox.conversations` acceptent une `limit` bornée (1–100).

## 5. Tests réels préparés — à exécuter après déploiement (autorisation requise)

Dans l'ordre, sur un workspace de test jetable (jamais un vrai client) :

1. Déployer l'Edge + appliquer les migrations 20261228230000 et 20261228240000 ;
   créer le webhook Zernio et poser `ZERNIO_WEBHOOK_SECRET`.
2. `zernio.status` → `configured: true, reachable: true` (clé déjà en place).
3. `zernio.profile.ensure` → profil créé avec `externalId` = workspace de test ;
   revérifier `GET /v2/profiles?externalId=…`.
4. `connect.start` Facebook → URL OAuth Zernio réelle renvoyée ; terminer l'autorisation
   avec un compte de test jetable ; `accounts.list` ne montre que ce compte.
5. Deuxième workspace de test : vérifier l'isolation (aucun compte du premier visible).
6. `posts.create` sans `confirmed` → refus 403 ; avec confirmation → post réel sur le
   compte de test ; suivi par webhook `post.published` + `posts.refresh`.
7. Forcer un échec (compte déconnecté) → `posts.retry` → 202, destinations échouées relancées.
8. `analytics.posts` → forme réelle des métriques pour brancher l'affichage D au plus juste.
9. `inbox.conversations` / `inbox.reply` (confirmé) sur le compte de test.
10. Valider les paramètres de `GET /v2/comments` sur la doc d'API, puis câbler la
    lecture/réponse aux commentaires en section E.
11. Cas limites : X sans crédits (402), Instagram sans média (refus local), Snapchat/Reddit (422).

## 6. Limites connues

- **Non déployé** : tant que l'Edge et les migrations ne sont pas en place, l'écran affiche
  honnêtement « pas encore en ligne » et le catalogue reste en lecture. Rien n'est simulé.
- **Coûts Zernio** : modèle usage-based — profils gratuits, comptes connectés et actions
  facturés (comptes sociaux, crédits X prépayés, conversations WhatsApp). À surveiller
  avant l'ouverture aux entreprises clientes.
- **Bluesky/Telegram** : flux d'identifiants guidé par Zernio ; si la réponse ne contient
  pas `authUrl`, l'écran affiche l'erreur réelle (correction au premier test, §5.4).
- **Rotation de clé conseillée** : la clé plateforme a transité par la conversation du
  28/12/2026 lors de sa configuration ; la faire tourner côté Zernio puis mettre à jour
  le secret reste la décision de l'administration (aucune action prise ici).

## 7. Vérifications locales (29/12/2026)

- `npx tsc --noEmit` ✅ · `npm run typecheck:edge` ✅ · `npm run build` ✅
- Suites ciblées **57/57** : `connect-phase0` (11), `zernio-logic` (12),
  `zernio-inventory` (4, nouveau), `security` (19), `integration-parity` (8),
  `studio-preview-coverage` (3).
- Harnais de routes Business Grow **73/73** ; captures Connect **16/16**
  (`captures-phase0/05-reseaux-sociaux.png` : navigation A–E + catalogue, état honnête).
- Sondes réelles lecture seule (§1) : auth ✅ 200 — écritures Zernio : **non exécutées**.


---

**Mise à jour Phase 4 (29 décembre 2026).** Commentaires désormais câblés (réponses publiques et privées gardées), validation par destination avant envoi, textes propres par compte (`customContent`), analytics par portée documentée, bug de handoff Studio corrigé. Voir `zernio-phase4.md`.
