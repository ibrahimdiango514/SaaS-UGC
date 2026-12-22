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
-- Publication : seuls les modèles réellement configurés, tarifés, activés et
-- disponibles chez le fournisseur sont publiés, plafonnés à 20 par catégorie
-- ouverte. Aucun modèle n'est créé ni inventé par cette migration.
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
         'packs', jsonb_build_array(
           jsonb_build_object('pack_key', 'creator', 'label', 'Essentiel', 'price_xof', 5000, 'credits', 50, 'recommended', false),
           jsonb_build_object('pack_key', 'pro_creator', 'label', 'Créateur', 'price_xof', 15000, 'credits', 150, 'recommended', true),
           jsonb_build_object('pack_key', 'studio_business', 'label', 'Studio', 'price_xof', 35000, 'credits', 350, 'recommended', false)
         )
       ),
       updated_at = now()
 where setting_key = 'studio_pricing_config';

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

-- 6. Sélection professionnelle : au plus 20 modèles prêts par catégorie -----
-- Un modèle n'est publié que s'il est disponible chez le fournisseur, préparé
-- techniquement, configuré, tarifé et activé. Aucun modèle n'est créé ici.
create or replace function ugc_private.studio_publish_ready_selection(p_per_category integer default 20)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare v_count integer;
begin
  if p_per_category is null or p_per_category < 1 or p_per_category > 50 then
    raise exception 'invalid_limit';
  end if;

  with ranked as (
    select v.model_id, v.category_key,
           row_number() over (partition by v.category_key
                              order by v.sort_order, v.provider_model_id collate "C") as rn
      from saas_ugc.studio_commercial_catalog_v v
      join saas_ugc.studio_runtime_configs c on c.model_id = v.model_id
     where v.visibility in ('draft', 'listed', 'published')
       and v.category_key in (select category_key from saas_ugc.studio_commercial_categories where is_open)
       and v.api_available and v.technical_available and v.pricing_available and v.configured
       and coalesce(v.enabled, false)
       and coalesce(c.billing, 'metered') <> 'free'
  )
  update saas_ugc.studio_commercial_models cm
     set visibility = 'published', updated_at = now()
    from ranked r
   where cm.model_id = r.model_id
     and r.rn <= p_per_category
     and cm.visibility <> 'published';

  get diagnostics v_count = row_count;
  return v_count;
end $$;

revoke all on function ugc_private.studio_publish_ready_selection(integer) from public, anon, authenticated;
grant execute on function ugc_private.studio_publish_ready_selection(integer) to service_role;

select ugc_private.studio_publish_ready_selection(20);

commit;
