-- SORAHNEX Studio — tarification définitive par crédit (×2, marge 50 %) et
-- bibliothèque unique de 14 catégories.
--
-- Règles commerciales appliquées ici :
--   * 1 USD = 620 FCFA, 1 crédit = 100 FCFA ;
--   * majoration du coût fournisseur × 2 (marge cible 50 %), aucun frais fixe ;
--   * crédits = plafond(coût fournisseur USD × 620 × 2 ÷ 100), minimum 1 ;
--   * aucune génération gratuite : un modèle facturé 0 USD n'est ni publié ni
--     opérationnel (il est désactivé et masqué du catalogue commercial) ;
--   * vente de crédits uniquement : les packs valent exactement 100 FCFA le
--     crédit (Essentiel 5 000 = 50, Créateur 15 000 = 150, Studio 35 000 = 350).
--
-- Publication : AUCUNE publication automatique. Cette migration démarque
-- uniquement les modèles non vérifiés ou au-delà de 20 par catégorie. La
-- fonction manuelle de sélection exige un test réel réussi et la disponibilité
-- fournisseur ; un déclencheur interdit toute publication non vérifiée.
--
-- Périmètre : `saas_ugc.*` uniquement. Aucune table Grow n'est lue ni modifiée.
-- Additif et rejouable.

begin;

-- 1. Paramètres de prix : marge 50 %, aucun frais fixe ------------------------
alter table saas_ugc.studio_pricing_settings
  alter column margin_target set default 0.5000,
  alter column processing_cost_usd set default 0;

do $$
declare s saas_ugc.studio_pricing_settings%rowtype;
begin
  select * into s from saas_ugc.studio_pricing_settings where id for update;
  if not found then
    insert into saas_ugc.studio_pricing_settings
      (id, margin_target, usd_to_xof, credit_value_xof, processing_cost_usd)
    values (true, 0.5000, 620, 100, 0);
  elsif s.margin_target <> 0.5000 or s.processing_cost_usd <> 0
        or s.usd_to_xof <> 620 or s.credit_value_xof <> 100 then
    update saas_ugc.studio_pricing_settings
       set margin_target = 0.5000, usd_to_xof = 620, credit_value_xof = 100,
           processing_cost_usd = 0, updated_at = now()
     where id;
    insert into saas_ugc.studio_pricing_history
      (margin_target, usd_to_xof, credit_value_xof, processing_cost_usd, changed_by)
    values (0.5000, 620, 100, 0, null);
  end if;
end $$;

-- 2. Grille et packs : 100 FCFA le crédit, sans remise, sans abonnement ------
update saas_ugc.ugc_app_settings
   set setting_value = setting_value || jsonb_build_object(
         'usd_to_xof', 620,
         'credit_value_xof', 100,
         'target_margin_percent', 50,
         'processing_cost_usd', 0,
         'custom_recharge', jsonb_build_object('min_xof', 5000, 'max_xof', 350000, 'step_xof', 1000),
         'packs', jsonb_build_array(
           jsonb_build_object('pack_key', 'creator', 'label', 'Essentiel', 'price_xof', 5000, 'credits', 50, 'recommended', false),
           jsonb_build_object('pack_key', 'pro_creator', 'label', 'Créateur', 'price_xof', 15000, 'credits', 150, 'recommended', true),
           jsonb_build_object('pack_key', 'studio_business', 'label', 'Studio', 'price_xof', 35000, 'credits', 350, 'recommended', false)
         )
       ),
       updated_at = now()
 where setting_key = 'studio_pricing_config';

-- Barème unique de recharge : 100 FCFA le crédit, aucun palier dégressif.
insert into saas_ugc.ugc_app_settings(setting_key, setting_value)
values (
  'studio_recharge_ladder',
  jsonb_build_object(
    'min_xof', 5000, 'max_xof', 350000, 'step_xof', 1000, 'rounding_xof', 100,
    'tiers', jsonb_build_array(
      jsonb_build_object('min_credits', 1, 'max_credits', null, 'xof_per_credit', 100)
    )
  )
)
on conflict (setting_key) do update
  set setting_value = excluded.setting_value, updated_at = now();

-- 3. Fonction unique de crédits : ×2, plancher 1, coût nul refusé ------------
create or replace function ugc_private.studio_credits_for_margin(p_cost numeric)
returns integer
language plpgsql
stable
security definer
set search_path to ''
as $$
declare s saas_ugc.studio_pricing_settings%rowtype; v_price numeric; v_credits integer;
begin
  if p_cost is null or p_cost <= 0 or p_cost > 1000 then raise exception 'cost_invalid'; end if;
  select * into s from saas_ugc.studio_pricing_settings where id;
  if not found then raise exception 'pricing_not_configured'; end if;
  if s.margin_target < 0 or s.margin_target >= 1 or s.usd_to_xof <= 0 or s.credit_value_xof <= 0
     or s.processing_cost_usd < 0 then
    raise exception 'pricing_not_configured';
  end if;
  -- prix de vente = (coût + frais fixes) × change ÷ (1 − marge) ; avec marge
  -- 0,50 et frais 0, cela vaut exactement coût × 620 × 2.
  v_price := (p_cost + s.processing_cost_usd) * s.usd_to_xof / (1 - s.margin_target);
  v_credits := ceil(v_price / s.credit_value_xof)::integer;
  if v_credits < 1 then v_credits := 1; end if;
  if v_credits > 1000000 then raise exception 'credit_price_out_of_range'; end if;
  return v_credits;
end $$;

revoke all on function ugc_private.studio_credits_for_margin(numeric) from public, anon, authenticated;

-- 4. Bibliothèque unique : les 14 catégories officielles ---------------------
insert into saas_ugc.studio_commercial_categories
  (category_key, label_fr, description, icon, sort_order, is_open)
values
  ('image-generation', 'Text-to-Image', 'Créer une image à partir d’une description écrite.', 'image', 10, true),
  ('image-editing', 'Image Editing', 'Modifier, nettoyer ou améliorer une image existante.', 'wand', 20, true),
  ('video-generation', 'Text-to-Video', 'Créer une vidéo à partir d’une description écrite.', 'video', 30, true),
  ('video-from-image', 'Image-to-Video', 'Animer une image fixe, avec ou sans instruction écrite.', 'play', 40, true),
  ('video-editing', 'Video Editing & Extend', 'Transformer, remonter, appliquer un effet ou prolonger une vidéo.', 'scissors', 50, true),
  ('audio', 'Audio & Voice', 'Générer, transformer ou transcrire de la voix et de la musique.', 'audio', 60, true),
  ('lipsync-avatar', 'Lipsync & Avatars', 'Faire parler un avatar ou synchroniser des lèvres sur une piste audio.', 'user', 70, true),
  ('image-to-3d', 'Image-to-3D', 'Transformer une image en objet 3D.', 'cube', 80, true),
  ('text-to-3d', 'Text-to-3D', 'Créer un objet 3D à partir d’une description écrite.', 'box', 85, true),
  ('training', 'LoRA Training', 'Entraîner un style, un visage ou un produit récurrent.', 'brain', 90, true),
  ('text-assistant', 'Text Generation', 'Rédiger, optimiser et transformer du contenu texte.', 'type', 91, true),
  ('llm', 'LLM & Assistants', 'Assistants et modèles de langage pour raisonner et dialoguer.', 'brain', 92, true),
  ('lora', 'LoRA Styles & Faces', 'Appliquer un style ou un visage LoRA à une génération.', 'layers', 95, true),
  ('other', 'Other Tools', 'Outils complémentaires hors des familles principales.', 'sparkles', 200, true)
on conflict (category_key) do update
  set label_fr = excluded.label_fr,
      description = excluded.description,
      icon = excluded.icon,
      sort_order = excluded.sort_order,
      is_open = excluded.is_open,
      updated_at = now();

update saas_ugc.studio_commercial_categories set is_open = false, updated_at = now()
 where category_key = '3d';

-- 5. Aucune génération gratuite ---------------------------------------------
update saas_ugc.studio_runtime_configs
   set enabled = false
 where billing = 'free' and enabled is true;

update saas_ugc.studio_commercial_models cm
   set visibility = 'hidden', updated_at = now()
 where cm.visibility <> 'hidden'
   and exists (select 1 from saas_ugc.studio_runtime_configs c
                where c.model_id = cm.model_id and c.billing = 'free');

-- 6. Publication sécurisée : aucun test réel = aucun modèle publié ----------
-- 6a. Démarque les modèles publiés non vérifiés, non disponibles, gratuits,
-- sans tarif ou dont la catégorie est fermée, puis applique la limite de 20
-- modèles publiés par catégorie. Ne publie jamais rien automatiquement.
create or replace function ugc_private.studio_enforce_catalog_publication(p_limit integer default 20)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_unverified integer := 0;
  v_over integer := 0;
  v_remaining integer := 0;
begin
  if p_limit is null or p_limit < 1 or p_limit > 20 then
    raise exception 'invalid_limit';
  end if;

  with bad as (
    select cm.model_id
      from saas_ugc.studio_commercial_models cm
      join saas_ugc.studio_ai_models m on m.id = cm.model_id
      left join saas_ugc.studio_runtime_configs c on c.model_id = cm.model_id
     where cm.visibility = 'published'
       and (c.model_id is null
            or not coalesce(c.enabled, false)
            or c.billing is distinct from 'metered'
            or c.credits is null or c.credits < 1
            or c.max_cost_usd is null or c.max_cost_usd <= 0
            or c.verified_at is null
            or c.verified_hash is distinct from ugc_private.studio_spec_hash(cm.model_id)
            or m.account_access is distinct from 'available'
            or m.provider_enabled is not true
            or m.coming_soon is true
            or m.public_catalog_present is not true
            or not exists (
              select 1 from saas_ugc.studio_commercial_categories cat
               where cat.category_key = cm.category_key and cat.is_open
            ))
  )
  update saas_ugc.studio_commercial_models cm
     set visibility = 'draft', updated_at = now()
    from bad
   where cm.model_id = bad.model_id;
  get diagnostics v_unverified = row_count;

  with ranked as (
    select cm.model_id,
           row_number() over (partition by cm.category_key
                              order by coalesce(cm.sort_order, 100), m.provider_model_id collate "C") as rn
      from saas_ugc.studio_commercial_models cm
      join saas_ugc.studio_ai_models m on m.id = cm.model_id
     where cm.visibility = 'published'
  )
  update saas_ugc.studio_commercial_models cm
     set visibility = 'draft', updated_at = now()
    from ranked r
   where cm.model_id = r.model_id
     and r.rn > p_limit;
  get diagnostics v_over = row_count;

  select count(*) into v_remaining
    from saas_ugc.studio_commercial_models cm
   where cm.visibility = 'published';

  return jsonb_build_object(
    'demoted_unverified', v_unverified,
    'demoted_over_limit', v_over,
    'published_remaining', v_remaining
  );
end $$;

revoke all on function ugc_private.studio_enforce_catalog_publication(integer) from public, anon, authenticated;
grant execute on function ugc_private.studio_enforce_catalog_publication(integer) to service_role;

-- 6b. Sélection MANUELLE (service_role) : exige un test réel réussi, la
-- disponibilité fournisseur, un modèle payant tarifé et une catégorie ouverte.
create or replace function ugc_private.studio_publish_ready_selection(p_per_category integer default 20)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare v_count integer;
begin
  if p_per_category is null or p_per_category < 1 or p_per_category > 20 then
    raise exception 'invalid_limit';
  end if;

  with candidates as (
    select cm.model_id,
           row_number() over (partition by cm.category_key
                              order by coalesce(cm.sort_order, 100), m.provider_model_id collate "C") as rn,
           (select count(*) from saas_ugc.studio_commercial_models p
             where p.category_key = cm.category_key and p.visibility = 'published') as published_count
      from saas_ugc.studio_commercial_models cm
      join saas_ugc.studio_ai_models m on m.id = cm.model_id
      join saas_ugc.studio_runtime_configs c on c.model_id = cm.model_id
      join saas_ugc.studio_commercial_categories cat
        on cat.category_key = cm.category_key and cat.is_open
     where cm.visibility in ('draft', 'listed')
       and c.enabled and c.billing = 'metered'
       and c.credits is not null and c.credits >= 1
       and c.max_cost_usd is not null and c.max_cost_usd > 0
       and c.verified_at is not null
       and c.verified_hash = ugc_private.studio_spec_hash(cm.model_id)
       and m.account_access = 'available'
       and m.provider_enabled is true
       and m.coming_soon is not true
       and m.public_catalog_present is true
  )
  update saas_ugc.studio_commercial_models cm
     set visibility = 'published', updated_at = now()
    from candidates r
   where cm.model_id = r.model_id
     and r.published_count + r.rn <= p_per_category;

  get diagnostics v_count = row_count;
  perform ugc_private.studio_enforce_catalog_publication(p_per_category);
  return v_count;
end $$;

revoke all on function ugc_private.studio_publish_ready_selection(integer) from public, anon, authenticated;
grant execute on function ugc_private.studio_publish_ready_selection(integer) to service_role;

-- 6c. Déclencheur : impossible de publier un modèle non vérifié ou de dépasser
-- 20 modèles publiés dans une catégorie, même par un autre chemin SQL.
create or replace function ugc_private.studio_publication_guard()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare v_count integer;
begin
  if new.visibility <> 'published' then return new; end if;
  if tg_op = 'UPDATE' and old.visibility = 'published' then return new; end if;

  if new.model_id is null or not exists (
    select 1
      from saas_ugc.studio_runtime_configs c
      join saas_ugc.studio_ai_models m on m.id = c.model_id
      join saas_ugc.studio_commercial_categories cat
        on cat.category_key = new.category_key and cat.is_open
     where c.model_id = new.model_id
       and c.enabled and c.billing = 'metered'
       and c.credits is not null and c.credits >= 1
       and c.max_cost_usd is not null and c.max_cost_usd > 0
       and c.verified_at is not null
       and c.verified_hash = ugc_private.studio_spec_hash(new.model_id)
       and m.account_access = 'available'
       and m.provider_enabled is true
       and m.coming_soon is not true
       and m.public_catalog_present is true
  ) then
    raise exception 'model_not_verified_or_unavailable';
  end if;

  select count(*) into v_count
    from saas_ugc.studio_commercial_models cm
   where cm.category_key = new.category_key
     and cm.visibility = 'published'
     and cm.model_id <> new.model_id;
  if v_count >= 20 then raise exception 'category_published_limit_reached'; end if;
  return new;
end $$;

revoke all on function ugc_private.studio_publication_guard() from public, anon, authenticated;
drop trigger if exists studio_commercial_models_publication_guard on saas_ugc.studio_commercial_models;
create trigger studio_commercial_models_publication_guard
  before insert or update on saas_ugc.studio_commercial_models
  for each row execute function ugc_private.studio_publication_guard();

-- 6d. Aucune publication automatique : on démarque seulement l'existant.
select ugc_private.studio_enforce_catalog_publication(20);

commit;
