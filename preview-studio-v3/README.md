# SORAHNEX Studio — refonte UX/UI (aperçu avant validation)

Refonte de l'espace de création du Studio, inspirée de la référence visuelle
fournie : noir profond, blanc, accent cyan, bibliothèque verticale de catégories
à gauche, un seul espace de création, grandes zones d'aperçu.

## Examiner l'aperçu

- Route d'aperçu public : `/apercu-studio` (aucune connexion, aucun backend).
- Elle rend le **même composant** que le Studio réel (`/app/studio`) avec
  `preview` : données d'exemple, solde d'exemple (350 crédits), devis d'exemple
  étiqueté « Exemple », génération simulée localement (environ 1,7 s).
- Un bandeau fixe rappelle : « Aperçu visuel du Studio · données d'exemple,
  aucune génération réelle, aucun débit. »
- Le Studio réel accepte aussi `?apercu=1` sur `/app/studio`.

Aucune génération payante n'est lancée. Aucune migration n'est appliquée.
Aucune Edge Function ni production n'est modifiée.

## Ce que montre la refonte

- **Rail vertical de catégories** : Vidéo (Texte → Vidéo, Image → Vidéo,
  Montage vidéo, Prolonger), Image, Audio & Voix, Avatars & Lipsync.
  Seules les catégories qui ont au moins un modèle publié apparaissent.
  Sur téléphone, le rail devient un tiroir (« Catégories »).
- **Rester dans l'espace** : un clic sur une catégorie change le titre,
  l'explication courte, les modèles, les réglages et l'aperçu sur place.
  Aucune page ni étape intermédiaire.
- **Colonne de configuration adaptée au modèle** :
  1. cartes de modèles élégantes (nom, description, durée, formats,
     résolutions, entrées réelles, badge « Fichier requis ») ;
  2. description / prompt dont le libellé et l'aide suivent la fonction
     (Texte → Vidéo, Image → Vidéo, Montage, Prolonger) ;
  3. références importées uniquement si le modèle les déclare
     (image, vidéo, audio), avec import privé — jamais de champ URL ;
  4. réglages réels du modèle : durée (options ou plage de la fiche,
     plafonnée à 30 s), format, résolution, options obligatoires et
     options avancées repliées ;
  5. devis en crédits et bouton « Générer · N crédits » épinglés en bas de
     colonne, sans recouvrir les réglages (la colonne défile en interne).
- **Scène d'aperçu / résultat** : état d'attente avec inspirations, progression
  en quatre étapes, résultat (image ou vidéo), bouton « Réutiliser les
  réglages », action « Prolonger » quand le modèle la déclare.
- **Historique** : sous l'aperçu sur grand écran, après la configuration sur
  téléphone.
- **Barre mobile** : catégories, modèle courant, solde, et barre de génération
  fixe au-dessus de la navigation basse.

## Captures (1440×1000 et 390×844)

| Fichier | Contenu |
| --- | --- |
| `screenshots/final-01-desktop-1440.png` | Texte → Vidéo à l'ouverture : rail, modèles, prompt, devis en attente |
| `screenshots/final-02-desktop-quote.png` | Description saisie : devis d'exemple 10 crédits, solde après 340, bouton actif |
| `screenshots/final-08-desktop-settings.png` | Défilement de la colonne : réglages du modèle visibles au-dessus du devis |
| `screenshots/final-03-desktop-result.png` | Résultat d'exemple après génération simulée |
| `screenshots/final-04-desktop-image-video.png` | Catégorie Image → Vidéo : modèles, badge « Fichier requis », aperçu |
| `screenshots/final-05-mobile-390.png` | Téléphone : barre catégories, aperçu, barre Générer |
| `screenshots/final-06-mobile-390-full.png` | Téléphone, page complète : aperçu, configuration, réglages, historique |
| `screenshots/final-07-mobile-drawer.png` | Téléphone : tiroir des catégories ouvert |

Galerie HTML : ouvrir `preview-studio-v3/index.html`.

## Vérifications effectuées

- `npx tsc -b` : OK.
- `npm run build` : OK.
- Tests Studio (`npx vitest run tests/studio-*.test.ts tests/studio-*.test.tsx`) :
  66 fichiers, 637 tests au total ; les 2 échecs initiaux du nouveau test
  d'espace de travail ont été corrigés, puis les fichiers modifiés ont re-passé.
- Parcours vérifié dans le navigateur (aperçu) : catégories et modèles listés,
  changement de modèle (aria-pressed), devis d'exemple 10 crédits, génération
  simulée jusqu'au « Résultat d'exemple », ajout à l'historique, catégorie
  Image → Vidéo, tiroir mobile ; aucune erreur JavaScript dans la console.

## Limites connues

- L'aperçu utilise des fiches d'exemple (`src/studio/workspace/preview.ts`) :
  les noms, durées et options montrent la mise en page, ils ne déclarent aucun
  modèle opérationnel en production.
- Le Studio réel (`/app/studio`) garde le même câblage serveur : liste publiée
  (`catalog_published`), devis (`requestRuntimeQuote`), génération
  (`startRuntimeJob`) et suivi (`readRuntimeJob`). Ce parcours réel n'a pas été
  lancé ici (aucune génération payante, aucun déploiement).
- Le lien « Catalogue complet » vers `/app/studio/boutique` n'apparaît que dans
  le Studio réel (mode aperçu : badge « Aperçu visuel » à la place).
