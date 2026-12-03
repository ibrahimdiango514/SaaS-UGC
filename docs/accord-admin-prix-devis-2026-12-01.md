# Prix, devis et activation — ce qui est bloqué et les trois accords demandés

**Date : 2026-12-01 (UTC).** Branche de session `arena/ca0cfdd8-saas-ugc`.
Lecture seule : aucune génération, aucun crédit consommé, aucun `studio_enabled` modifié, aucune
écriture en base, aucun déploiement.

## 1. Appel MuAPI direct : toujours impossible depuis mon environnement

| Test (2026-12-01T04:3xZ) | Résultat |
| --- | --- |
| `GET https://api.muapi.ai/api/v1/models` | **`http=000`** — DNS résolu, TCP ouvert, poignée de main TLS coupée |
| `GET https://xbuuhfwobrafcbgtdgjx.supabase.co/rest/v1/` | **`http=000`** |
| `GET https://api.github.com` (témoin) | `200` |

Mon bac à sable n'a d'accès sortant que vers GitHub et les registres de paquets. Ni la clé MuAPI ni
la fonction Edge ne sont joignables d'ici, et la clé n'est pas lisible en SQL (elle vit dans les
secrets de la plateforme, pas dans la base). **Je ne peux donc pas produire de lecture datée de
maintenant**, et le CSV livré reste celui des dernières synchronisations serveur :

- catalogue : **2026-12-01T00:17:05Z** (878 références) ;
- tarifs : **2026-12-01T04:15:19Z** (415 modèles tarifés).

Trois voies permettent une lecture réellement fraîche, aucune ne m'est ouverte sans action de ta part :

1. cliquer « Synchroniser le catalogue public » dans l'administration (le serveur, lui, sort sur
   Internet) ;
2. exécuter côté serveur `node scripts/build-studio-catalogue.mjs` (≈ 879 requêtes MuAPI : le
   listing + une fiche par modèle) ;
3. élargir l'egress de mon environnement vers `api.muapi.ai` et `*.supabase.co`.

## 2. Écart 874 / 878

Quatre modèles sont apparus chez MuAPI après la génération du catalogue public (synchro de 18:17Z) :

| Identifiant (nom commercial non publié) | Catégorie MuAPI | Prix |
| --- | --- | --- |
| `seed-audio-1.5-stem-separation` | Audio to Audio | non publié |
| `seed-audio-1.5-text-to-audio` | Text to Audio | non publié |
| `seed-audio-1.5-video-dubbing` | Video to Audio | non publié |
| `seed-audio-1.5-video-translation` | Video to Video | non publié |

Ils sont déjà dans l'administration (878) et dans le CSV. Le catalogue du Studio reste à 874 parce
que `scripts/build-studio-catalogue.mjs` exige MuAPI pour récupérer le listing **et** les 878 fiches
de schéma ; hors ligne, le script refuse de tourner. Je n'ai pas fabriqué leurs fiches à la main :
cela reviendrait à inventer les paramètres affichés au propriétaire.

Après exécution serveur du script, les tests qui verrouillent 874 doivent passer à 878
(`tests/studio-catalogue.test.ts`), et les compteurs de cohérence (`syntheticRequiredFields`,
`arrayParams`, `intParams`, `byCategory`) doivent être recalculés par le script lui-même.

## 3. [ACCORD 1] — migration de lecture admin : prix, motifs, action par ligne

Aucune fonction de lecture admin n'expose aujourd'hui le prix : `studio_catalog_admin_models` ne
renvoie que identifiant, catégorie, accès, intégration, `studio_enabled`. Afficher les prix et les
motifs dans l'administration demande donc une migration. **Elle n'est pas appliquée.**

```sql
-- [ACCORD 1] Additif, lecture seule : aucune donnée métier modifiée.
-- 1) Exposition du prix catalogue + du moteur de motifs dans la lecture paginée.
create or replace function public.studio_catalog_admin_models(
  p_query text default '', p_category text default '', p_status text default '',
  p_after text default '', p_limit integer default 50
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_result jsonb;
begin
  perform ugc_private.reelora_assert_admin();
  -- validations d'entrée inchangées (query/category/status/after/limit)
  with base as (
    select m.provider_model_id, m.provider_key, m.display_name, m.category,
           m.public_catalog_present, m.account_access, m.integration_status,
           m.studio_enabled, m.adapter_key, m.coming_soon, m.last_seen_at,
           d.status as detail_status, d.http_status as detail_http_status,
           v.cost_usd, v.cost_currency, v.synced_at as price_synced_at,
           (m.metadata->>'dynamic_pricing')::boolean as dynamic_pricing,
           coalesce(i.blockers, '[]'::jsonb) as blockers,
           q.amount_usd as quoted_amount_usd, q.quoted_at, q.test_passed_at
    from saas_ugc.studio_ai_models m
    left join saas_ugc.studio_ai_model_details d on d.model_id = m.id
    left join saas_ugc.ugc_video_models v on v.model_id = m.provider_model_id
    left join saas_ugc.studio_model_integrations i on i.model_id = m.id
    left join lateral (
      select amount_usd, created_at as quoted_at, test_passed_at
      from saas_ugc.studio_model_quotes
      where model_id = m.id order by created_at desc limit 1
    ) q on true
    where m.provider_key = 'muapi'
  ), matches as (
    select b.*,
      case
        when b.test_passed_at is not null and b.quoted_amount_usd is not null then 'activate'
        when b.quoted_amount_usd is not null then 'real_test'
        when b.cost_usd is not null then 'devis'
        when b.coming_soon then 'coming_soon'
        else 'price_unpublished'
      end as action_key,
      case
        when b.test_passed_at is not null and b.quoted_amount_usd is not null
          then 'Devis et test réel validés : activation possible (action administrateur).'
        when b.quoted_amount_usd is not null
          then 'Devis vérifié : lancer le test réel avant activation.'
        when b.cost_usd is not null
          then 'Prix catalogue ' || to_char(b.cost_usd, 'FM999990.0000') ||
               ' USD non vérifié : lancer le devis.'
        when b.coming_soon then 'Annoncé « bientôt disponible » par le fournisseur.'
        else 'Prix non publié par le fournisseur : aucun devis possible.'
      end as action_label
    from base b
    where /* filtres identiques à la version actuelle */
      (p_query = '' or strpos(lower(b.provider_model_id || ' ' || b.display_name || ' ' || b.category), lower(p_query)) > 0)
      and (p_category = '' or b.category = p_category)
  )
  select jsonb_build_object(/* to_jsonb identique, colonnes ajoutées incluses */ 'items', '[]'::jsonb, 'total', 0, 'next_cursor', null)
    into v_result;
  return v_result;
end $$;

-- 2) Table des devis vérifiés (aucune ligne écrite sans [ACCORD 2]).
create table if not exists saas_ugc.studio_model_quotes (
  id uuid primary key default gen_random_uuid(),
  model_id uuid not null references saas_ugc.studio_ai_models(id) on delete cascade,
  params jsonb not null,              -- durée/résolution réellement envoyées
  amount_usd numeric(12,6),           -- montant renvoyé par estimate-cost (null si absent)
  currency text check (currency in ('USD','USDT')),
  provider_request_id text,
  test_passed_at timestamptz,         -- renseigné par un test réel ultérieur
  created_at timestamptz not null default now()
);
alter table saas_ugc.studio_model_quotes enable row level security;
create index if not exists studio_model_quotes_model_idx on saas_ugc.studio_model_quotes(model_id, created_at desc);
revoke all on saas_ugc.studio_model_quotes from anon, authenticated;
```

Effet attendu sur l'administration, une fois appliquée :

| État de la ligne | Action affichée |
| --- | --- |
| prix non publié | « Prix non publié par le fournisseur » (aucun bouton) |
| prix publié, non vérifié | « Lancer le devis » |
| devis fait, test réel en attente | « Lancer le test réel » |
| test réel réussi | « Activer » (réservé aux administrateurs) |

Sur les 878 lignes actuelles : **415** auraient l'action « Lancer le devis », **455** l'explication
« prix non publié » (dont 8 déjà annoncés « bientôt »), **0** l'action « Activer ».

## 4. [ACCORD 2] — devis `estimate-cost` : échantillon de 20 modèles

Proposition : **20 modèles**, 1 appel `POST /api/v1/models/{nom}/estimate-cost` par borne
(durée minimale et durée maximale déclarées par la fiche), soit **au plus 40 appels**, sans génération.

| Catégorie | Modèle | Prix base USD |
| --- | --- | --- |
| Audio to Video | sync-lipsync | 0,0400 |
| Audio to Video | latent-sync | 0,0400 |
| Audio to Video | creatify-lipsync | 0,0400 |
| Audio to Video | kling-v1-avatar-pro | 0,6500 |
| Audio to Video | kling-v2-avatar-pro | 0,7500 |
| Image to Video | seedance-pro-i2v-fast | 0,0600 |
| Image to Video | vidu-q2-turbo-start-end-video | 0,0600 |
| Image to Video | vidu-q2-reference | 0,0650 |
| Image to Video | seedance-2.5-intl-omni-reference-4k | 9,3500 |
| Image to Video | seedance-2.5-spicy-image-to-video-4k | 9,3500 |
| Text to Video | wan2.2-5b-fast-t2v | 0,0160 |
| Text to Video | grok-imagine-extend | 0,0500 |
| Text to Video | hunyuan-fast-text-to-video | 0,0500 |
| Text to Video | seedance-2.5-intl-text-to-video-4k | 9,3500 |
| Text to Video | seedance-2.5-spicy-text-to-video-4k | 9,3500 |
| Video to Video | mmaudio-v2-video-to-video | 0,0100 |
| Video to Video | video-background-remover | 0,0100 |
| Video to Video | seedance-2-watermark-remover | 0,0250 |
| Video to Video | seedance-2.5-intl-video-edit-4k | 9,3500 |
| Video to Video | seedance-2.5-intl-video-extend-4k | 9,3500 |

**Coût estimé** : `estimate-cost` est un endpoint de devis, pas de génération. MuAPI ne publie pas de
tarif d'appel pour cet endpoint : coût attendu **0 USD**, à confirmer par la première réponse.
Aucun crédit Studio n'est débité. Les 40 réponses seraient stockées dans `studio_model_quotes`
(écriture) — accord nécessaire pour la table **et** pour les appels.

## 5. [ACCORD 3] — activation

Rien n'est activé : `studio_enabled` = 0 sur les 878 lignes, `REAL_TEST_PENDING` sur 878,
`CONSTRAINT_REVIEW_REQUIRED` sur 878, et aucun `ugc_provider_cost_events` enregistré (0 test réel
n'a jamais tourné). L'activation reste impossible tant que prix vérifié + test réel ne sont pas
acquis ; aucune activation automatique n'est prévue.

## 6. Points non vérifiés

1. Aucun appel MuAPI depuis mon environnement (catalogue et devis) : `http=000` sur les deux hôtes.
2. Aucun `estimate-cost` exécuté : 0 prix vérifié par devis sur 878.
3. Les prix image, texte, audio et 3D ne sont publiés ni par MuAPI ni en base : « non publié ».
4. Le coût d'un appel `estimate-cost` n'est pas documenté par MuAPI (0 USD attendu).
5. Les 4 modèles `seed-audio-1.5-*` n'ont pas de nom commercial publié.
6. La migration et la table proposées ici sont des **brouillons** : non appliquées, non testées en
   base.
