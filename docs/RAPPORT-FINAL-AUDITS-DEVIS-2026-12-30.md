# Rapport final — Audits devis gratuits des 14 catégories Studio (30 déc. 2026)

**Verdict : PAS ENCORE PRÊT pour le lancement commercial.** Couverture devis
complète sur mesures (voir ci-dessous), mais **aucune génération réelle
exécutée, aucun débit** : `verified = 0`, `operational = 0` (reconfirmés en base
à la clôture). Les « OK » de ce rapport sont des audits de devis gratuits
(`estimate-cost`), pas des validations réelles de génération.

## Couverture (vue catalogue `studio_commercial_catalog_v` relue à la clôture)

Vue : **1002 lignes**, dont **943 `enabled` (prêts)** et 59 non-enabled (les 56
bloqués historiques + 3 lignes sans équivalent dans les comptages antérieurs à
999 — sans impact : le périmètre audité est l'ensemble des `enabled`).

| Catégorie | Prêts | OK (devis) | Échecs réels | Corrections (traces) |
|---|---:|---:|---:|---:|
| audio | 28 | 28 | 0 | 3 |
| image-editing | 101 | 99 | 2 (gratuits) | 14 |
| image-generation | 86 | 86 | 0 | 18 |
| image-to-3d | 7 | 7 | 0 | 0 |
| lipsync-avatar | 17 | 17 | 0 | 0 |
| llm | 93 | 93 | 0 | 0 |
| lora | 15 | 15 | 0 | 0 |
| other | 72 | 72 | 0 | 57 |
| text-assistant | 64 | 64 | 0 | 31 |
| text-to-3d | 3 | 3 | 0 | 0 |
| training | 12 | 12 | 0 | 1 |
| video-editing | 102 | 100 | 2 (1 gratuit, 1 `PROVIDER_HTTP_400`) | 51 |
| video-from-image | 217 | 213 | 4 | 186 |
| video-generation | 126 | 126 | 0 | 92 |
| **Total** | **943** | **935** | **8** | **453** |

Détail salve par salve (identifiants pg_net, migrations fichier/DB, min→max par
modèle corrigé) : `docs/AUDITS-REGISTRE-2026-12-30.md` (registre durable).

## Échecs réels (8 — aucun coût inventé, aucun statut forcé)

Gratuits mesurés 0 USD, hors circuit commercial (3) :
`add-image-watermark` (image-editing), `add-video-watermark` (video-editing),
`gemini-omni-character` (vue : image-editing ; registre : classé
video-from-image/init — échec documenté une seule fois).

Payants sans aucun coût mesurable (5) :
- `seed-audio-1.5-video-translation` (video-editing) — `PROVIDER_HTTP_400`
  persistant après retry espacé.
- `kling-o1-reference-to-video` (video-from-image) — `PROVIDER_HTTP_400` 8/8,
  retry idem.
- `seedance-2.1-image-to-video` (video-from-image) — `PROVIDER_REQUEST_FAILED`
  27/27, retry idem.
- `veo-4-image-to-video` (video-from-image) — `PROVIDER_REQUEST_FAILED` 26/26,
  retry idem.
- `wan2.7-reference-to-video` (video-from-image) — `PROVIDER_REQUEST_FAILED`
  18/18, retry idem.

Temporaires distincts (résolus par retry espacé, **pas** des échecs réels) :
429 sur lignes isolées (VFI7 ×1, VFI12 ×5 modèles, VFI13 ×1, VFI14 ×2,
VFI18 ×4) et un 520 (VG3) — tous re-mesurés verts, coûts inchangés.

## Méthode (cycle obligatoire par anomalie)

Mesure `estimate-cost` gratuite avec source pg_net relue (matrices **et**
variantes — le verdict modèle du runtime ne reflète pas les variantes KO, cf.
IE3) → correction de plafond au maximum mesuré + crédits statiques alignés sur
le minimum mesuré (`ugc_private.studio_credits_for_margin`, trace
`estimate_cost_2026-12-30`) → vérification DB (plafond/trace/crédits + couverture
au max : `crédits_débités_max × 100 ≥ 2 × coût_max × 620`) → migration fichier
locale + version DB correspondante → ré-audit vert complet. Salves de 12
espacées ; curseurs d'offset SQL instables entre lectures → compositions par
noms explicites + contrôles exhaustifs par noms en fin de catégorie
(video-from-image : 15 rattrapages VFI18/VFI19 ; image-editing : 89 noms de
l'annexe écart + 10 sondes † confirmées IE9).

## Tarification vérifiée

Marge cible 50 %, 620 FCFA/USD, crédit = 100 FCFA, frais fixes 0.
Débit dynamique côté serveur : `crédits = max(1, ceil(coût_estimé × 12,4))` sur la
configuration demandée ; rejet si le coût estimé dépasse le plafond du modèle ;
`prix_xof = crédits × 100`. Marges au max mesuré : ≥ 50 % **avant frais** sur les
453 corrections (min observé 50,00 % théorique, plancher 1 crédit sur les
micro-coûts) — **marge nette non garantie** tant que les frais réels
(change, paiement) ne sont pas confirmés. Plafonds max : 56,1 USD
(seedance-2.5 intl/spicy → 696 crédits = 69 600 FCFA), 52,90 USD
(seedance-2.6-spicy-video-extend), 51 USD (seedance-2.5 divers), 42,542 USD
(seedance-2.5 video-editing).

## Limites restantes

- Audits `estimate-cost` uniquement : aucune génération réelle, aucun débit,
  aucune validation fournisseur de bout en bout (`verified=operational=0`).
- Coûts fournisseur susceptibles d'évoluer ; les plafonds sont ceux mesurés le
  30 déc. 2026. Les 429 temporaires observés imposent des salves espacées.
- Couverture = configurations déclarées au runtime (matrices durée/résolution
  et variantes) au moment de l'audit ; toute nouvelle configuration déclarée
  doit être ré-auditée.
- 59 lignes non-enabled de la vue hors périmètre (dont les 56 bloqués
  historiques) ; 8 échecs réels ci-dessus non auditables en l'état.

**Prochaine étape (hors périmètre de ce tour) : validation réelle de génération
sur un sous-ensemble représentatif avant tout lancement commercial.**
