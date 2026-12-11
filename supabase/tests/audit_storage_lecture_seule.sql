-- Audit Storage — LECTURE SEULE.
-- À exécuter dans le SQL Editor du projet existant, ou via psql en lecture.
-- Aucune écriture, aucune suppression, aucun changement de politique.
--
-- But : prouver l'état réel des buckets, des politiques et des objets, sans
-- passer par l'API et sans exposer de clé.

-- 1. Buckets : visibilité, taille max, types autorisés.
select id,
       name,
       public,
       file_size_limit,
       allowed_mime_types,
       created_at
from storage.buckets
order by id;

-- 2. Politiques Storage : une ligne par action.
select policyname,
       cmd,
       roles,
       qual,
       with_check
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
order by policyname, cmd;

-- 3. Objets : nombre, volume, espaces distincts, dossiers Studio.
select bucket_id,
       count(*) as objets,
       pg_size_pretty(sum((metadata->>'size')::bigint)) as volume,
       count(distinct split_part(name, '/', 1)) as espaces,
       count(*) filter (where name like '%/studio-inputs/%') as entrees,
       count(*) filter (where name like '%/studio-results/%') as resultats,
       count(*) filter (where name like '%/studio-thumbs/%') as miniatures
from storage.objects
group by bucket_id;

-- 4. Objets sans ligne de bibliothèque (candidats orphelins), lecture seule.
select o.bucket_id, o.name, o.created_at
from storage.objects o
left join public.vyora_files f
  on f.storage_path = o.name
where o.bucket_id = 'ugc-assets'
  and f.id is null
order by o.created_at desc
limit 50;

-- 5. Lignes de bibliothèque sans objet (métadonnées orphelines).
select f.id, f.storage_path, f.created_at
from public.vyora_files f
left join storage.objects o
  on o.bucket_id = 'ugc-assets' and o.name = f.storage_path
where o.id is null
order by f.created_at desc
limit 50;

-- 6. Espaces distincts : au moins deux propriétaires pour tester l'isolation.
select owner_id, count(*) as fichiers
from public.vyora_files
group by owner_id
having count(*) > 0
order by fichiers desc
limit 10;
