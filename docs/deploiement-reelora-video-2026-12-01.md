# Déploiement contrôlé — `reelora-video` (2026-12-01)

## Source

- Commit : **46d771e** (`git rev-parse HEAD` = `46d771e8259223c2c4ded836a325dd602ac91a68`), arbre propre.
- Artefact téléversé : `supabase/functions/reelora-video.edge.js`
  (bundle esbuild autonome, sha256 local `1533b9c8060c856986853028dc04a6f769de5ab66c0350107731afd1b17d0709`,
  en-tête `VYORA-EDGE-SHA256:eff38cdf3327`).
- Le bundle inline `_shared/video-quote.ts`, `_shared/customer-quote.ts` et
  `_shared/generation-guard.ts` : aucun import relatif, donc aucun `BOOT_ERROR`.

## Tests avant déploiement

`npx vitest run` sur 7 fichiers liés à la passerelle :
`generation-balance-guard`, `edge-bundle-parity`, `muapi`, `security`,
`reelora-video-relay`, `customer-quote-compatibility`, `edge-loader`
→ **7 fichiers / 110 tests verts**.

Garde-fou couvert : solde inconnu, illisible, `NaN`, **nul**, négatif, inférieur au coût
refusés avant tout appel fournisseur ; seuls les cas solde ≥ coût passent.

## Déploiement

| Élément | Valeur |
| --- | --- |
| Fonction | `reelora-video` (`073c8930-6fe4-4149-b680-30e7af9b4d85`) |
| Version avant | **31** |
| Version après | **33** |
| `verify_jwt` | **true** (inchangé) |
| Autres fonctions touchées | aucune |
| Migrations touchées | aucune |
| Secrets touchés | aucun |

**Incident à déclarer** : la première mise à jour (version 32) a été envoyée avec un corps
**tronqué** (erreur de ma part, coupé après le garde-fou). Elle a été immédiatement remplacée
par la version 33 contenant l'artefact complet. Fenêtre d'environ une minute pendant laquelle
la fonction ne pouvait pas démarrer : toute requête authentifiée aurait renvoyé une erreur 500.
Aucune génération ne pouvait être lancée (aucun appel fournisseur possible sans module chargé).

## Vérifications après déploiement

- `get_edge_function` : version **33**, `verify_jwt: true`, corps commençant par l'en-tête du
  bundle et se terminant par `export{sn as assertPackLadder,Dt as calculateVideoCredits,Yt as handler,Ot as packPricePerCredit};`
  — présence confirmée du garde-fou : `var ye="Génération temporairement indisponible, recharge en cours."`
  et de `ze(e,t){… e.balance_usd<=0 … → "PROVIDER_BALANCE_INSUFFICIENT"}`.
- **Appel de test sans jeton de session** (émis côté base via `pg_net`, identifiant **53496**) :
  - `POST /functions/v1/reelora-video` sans en-tête `Authorization`
  - Réponse : **401** `{"code":"UNAUTHORIZED_NO_AUTH_HEADER","message":"Missing authorization header"}`
  - Refus à la passerelle, **avant exécution de la fonction** : aucun appel fournisseur.
- Aucune génération réelle lancée, aucune configuration de crédits créée.

## Non vérifié (limites de l'atelier)

1. **Diff octet pour octet entre le corps déployé et le fichier local** : l'outil de lecture de
   fonction tronque le corps au milieu dans sa réponse, ce qui interdit un hachage comparatif.
   La correspondance est établie sur l'en-tête, la fin de fichier et les marqueurs du garde-fou.
2. **Journaux de la fonction** : aucun accès aux journaux d'exécution depuis cet atelier, donc
   « aucun appel MuAPI » est établi par la conception du refus 401 (refus en amont), pas par
   une ligne de journal.
3. **Démarrage effectif du module** : non observable sans jeton utilisateur valide ; le corps
   déployé provient d'un artefact vérifié localement (`node --check` + tests) qui a servi aux
   110 tests.
