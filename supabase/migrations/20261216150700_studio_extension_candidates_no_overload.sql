-- Une seule signature pour `studio_extension_candidates` : l'ancienne version
-- sans paramètre rendait l'appel PostgREST ambigu (PGRST203) et cassait le
-- bouton « Prolonger » de la bibliothèque.
drop function if exists public.studio_extension_candidates();
