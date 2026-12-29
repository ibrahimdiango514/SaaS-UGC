# Bilan — Sorties de stock à l'émission de facture

Date de validation navigateur : session du 2026-12-25 (harnais stateful, magasin mocké — aucune écriture sur le projet Supabase réel).

## Le manque comblé
L'émission d'une facture créait bien la créance, mais **aucune sortie de stock** n'était enregistrée pour les produits suivis : vendre ne faisait pas baisser le stock, les ruptures restaient invisibles et les marges étaient faussées. La fonction métier existait déjà (`orderStockMovements`, catalogue : idempotente par commande, ruptures calculées avant toute écriture) mais n'avait **aucun appelant**.

## Ce qui est livré et réellement opérationnel
- À l'émission de la facture, les lignes avec un produit du catalogue **suivi en stock** (`trackStock`) créent leurs mouvements de sortie via `orderStockMovements` + le magasin `movements` (`bg.storesCommuns.movements`, désormais exposé par `useBusinessGrowData`), avec la clé d'idempotence du modèle. Une réémission ne peut pas doubler la sortie.
- **Stock insuffisant = comportement honnête** : la facture est émise et la créance créée, mais aucun mouvement n'est inventé pour le produit en rupture (jamais de quantité négative fabriquée). L'insuffisance est signalée dans l'événement d'historique du document (« Attention stock insuffisant : … ») et par une **alerte visible dans le détail de la facture** (« Stock non sorti pour : … »), avec la marche à suivre (entrée de stock depuis l'écran Stock).
- Les produits non suivis et les lignes libres ne créent aucune sortie, comme avant.
- La sortie est calculée sur le stock **du moment de l'émission** (`bg.products` / `bg.movements` chargés), produits groupés par ligne comme le modèle l'exige déjà.

## Preuves
- Harnais navigateur `scripts/validation-stock-emission.mjs` : **10/10 PASS** — devis riz (stock 20, vente 2) → commande → facture → émission : magasin `bg_module_stock_movements` contient 1 sortie réelle (produit p1, quantité 2, rattachée à la facture) ; second parcours huile (stock 1, vente 5) → émission réussie, alerte « Stock non sorti pour » visible, historique « Attention stock insuffisant », aucune sortie inventée, aucune quantité négative ; mobile 0 px. Captures : `01-emission-avec-sortie-stock.png`, `02-emission-avec-rupture.png`, `03-documents-mobile.png` ; rapport : `rapport-validation-stock-emission.json`.
- Tests ciblés : **35/35** (`businessgrow-documents`, `sales-catalog-cash` — ce dernier couvre `orderStockMovements`). Typecheck propre, build vert.

## Limites restantes (honnêtes)
- La sortie a lieu à l'**émission** : une commande livrée mais non facturée ne sort pas encore le stock (comportement inverse possible plus tard, sur décision).
- Après une rupture signalée, il n'y a pas de bouton « réessayer la sortie » dans le détail : l'utilisateur enregistre l'entrée de stock puis, si la facture est déjà émise, la sortie manuelle reste à passer depuis l'écran Stock (l'alerte disparaît dès qu'une sortie liée existe).
- Annuler une facture émise ne réintègre pas automatiquement le stock (`orderReturnMovements` existe dans le modèle, pas encore branché — l'annulation de facture n'est d'ailleurs pas exposée dans l'écran Documents).
