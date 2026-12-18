-- Les deux modèles Seedance 2.0 Extend sont des capacités de prolongement,
-- pas des générations texte-vers-vidéo : ils rejoignent la catégorie
-- commerciale « Édition vidéo et prolongement » comme les 13 autres Extend.
update saas_ugc.studio_commercial_models cm
   set category_key = 'video-editing'
  from saas_ugc.studio_ai_models m
 where m.id = cm.model_id
   and m.provider_model_id in ('seedance-2-extend', 'seedance-2-vip-extend')
   and cm.category_key <> 'video-editing';
