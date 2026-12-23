# SORAHNEX Studio — Phase 3.1 : workspace vidéo en trois zones

Aperçu visuel de la refonte du workspace vidéo, à partir du commit `1246618`.
Même composant que `/app/studio`, en mode aperçu : données d'exemple, aucune génération réelle, aucun débit.

## Ce qui change

- **Navigation permanente** : le rail vertical de catégories reste affiché à gauche sur ordinateur (`lg` et plus).
  La catégorie active est marquée (fond cyan, bordure, barre latérale). Changer de catégorie garde le workspace ouvert.
  Sur mobile, un tiroir compact reste disponible via le bouton « Catégories ».
- **Trois zones** : gauche = catégories ; centre = description, références importées et aperçu/résultat ; droite = modèle sélectionné, modèles, réglages, devis et générer.
- **Modèle identifiable sans grandes cartes** : un panneau « Modèle sélectionné » (nom, description, capacités réelles) puis une liste compacte de modèles.
- **Zone de description premium** : grande zone de texte, indications, compteur, exemples de prompts (vidéo) cliquables.
  Les références s'ajoutent par fichier, sans champ URL ; un fichier peut être remplacé ou retiré.
- **Paramètres dynamiques** : durée, résolution, format d'image, puis options réelles du modèle (son, intensité, options avancées).
  Aucune option n'est ajoutée si le modèle ne la déclare pas.
- **Devis et génération** : devis exact en crédits dans la colonne droite, bouton « Générer » compact et état explicite (devis manquant, fichier requis, description manquante…).
  Sur mobile, la barre basse mesure 57 px et le contenu garde une marge basse pour ne rien masquer.

## Captures

| Fichier | Écran |
| --- | --- |
| `01-desktop-1440.png` | Texte → Vidéo, desktop 1440 px |
| `02-desktop-devis.png` | Description saisie, devis d'exemple affiché |
| `03-desktop-image-video.png` | Image → Vidéo, référence par fichier |
| `04-desktop-montage.png` | Montage vidéo, modèle Restyle vidéo |
| `05-desktop-extend.png` | Prolonger, durées réelles 4 / 8 s |
| `06-desktop-resultat.png` | Résultat d'exemple et historique |
| `07-mobile-390.png` | Mobile 390 px |
| `08-mobile-tiroir.png` | Tiroir de catégories mobile |

Galerie : ouvrir `index.html`.

## Vérifié

- TypeScript `npx tsc -b` : OK.
- Build `npm run build` : OK.
- Tests Studio (9 fichiers, 117 tests) : OK.
- Parcours navigateur de l'aperçu : changement de catégorie, changement de modèle, devis, génération simulée, mobile, tiroir.

## Non vérifié

- Parcours réel `/app/studio` avec authentification, backend `studio-runtime`, devis serveur réel et génération payante : non testé (règle : aucun débit réel, aucune migration, aucun déploiement).
