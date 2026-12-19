# SORAHNEX Studio — Catégories commerciales 3D

Date : 18 décembre 2026

## Architecture retenue

La clé commerciale historique `3d` (« Objets 3D ») est une catégorie parapluie
créée par la migration `20261211180000_studio_commercial_catalog.sql`. Elle
n'est plus alimentée depuis la migration `20261216130000_studio_pricing_markup_categories.sql`
(commit `5abacd1`), qui a séparé les modèles 3D en deux catégories commerciales
spécifiques :

| Catégorie commerciale | Clé | Modèles publiés |
| --- | --- | --- |
| Image vers 3D | `image-to-3d` | 7 |
| Texte vers 3D | `text-to-3d` | 3 |

Total : **10 modèles 3D publiés et activés**, tous rattachés à `image-to-3d` ou
`text-to-3d`. La catégorie `3d` reste déclarée dans
`saas_ugc.studio_commercial_categories` (`is_open=true`) mais ne contient aucun
modèle publié.

## Correspondance fournisseur → catégorie commerciale

`ugc_private.studio_commercial_category_for(p_model)` applique :

- `Image to 3D` → `image-to-3d` ;
- `Text to 3D` → `text-to-3d` ;
- aucun modèle fournisseur n'est rattaché à la clé `3d`.

Les modèles 3D concernés (Meshy 6 / Meshy v7 / Tripo3D H3.1 / Tripo3D P1)
proviennent des catégories fournisseur `Image to 3D` et `Text to 3D`.

## Famille de quota distincte

La famille de quota interne `model_3d` (règle `studio_family_rules` de clé
`3d`, motif de détection dans le nom de catégorie) est une notion de quota,
distincte des catégories commerciales. Elle ne crée pas de catégorie boutique et
n'impose aucun modèle supplémentaire.

## Décision

Aucun modèle n'est déplacé et aucune migration n'est ajoutée :

- les modèles 3D sont correctement exposés dans les 14 catégories commerciales
  alimentées ;
- la clé `3d` est conservée comme clé historique déclarée, vide, sans exposition
  de modèles ;
- le test `tests/studio-commercial-catalog.test.ts` vérifie cette séparation.
