-- Business Grow 2 — synchronisation temps réel de module_records.
--
-- PRÉPARÉE le 28 décembre 2026 à la suite de la validation fonctionnelle.
-- NE PAS APPLIQUER sans autorisation explicite.
--
-- Pourquoi : aujourd'hui, `saas_business.module_records` n'est pas dans la
-- publication `supabase_realtime` (vérifié en lecture seule le 28/12/2026) :
-- aucun événement de changement n'est diffusé. L'application retombe donc
-- sur une relecture automatique toutes les 45 secondes, qu'elle affiche
-- honnêtement (« Actualisation automatique »). Ce filet reste en place
-- après cette migration ; il devient un secours, pas le canal principal.
--
-- Ce que fait cette migration (et rien d'autre) :
--   1. REPLICA IDENTITY FULL : le canal client filtre sur `workspace_id`
--      (colonne non clé primaire). Sans identité complète, les événements
--      UPDATE/DELETE ne portent que la clé primaire et le filtre ne peut
--      pas être évalué pour ces événements. Contrepartie assumée : chaque
--      écriture journalise l'image complète de la ligne (volumes PME :
--      sans objet).
--   2. Ajout de la table à la publication Temps réel.
--   3. Fonction d'appartenance pour l'utilisateur *connecté*
--      (`bg_is_my_workspace`) : `bg_can_workspace` n'a pas d'EXECUTE pour
--      le rôle `authenticated` (ACL vérifiée : postgres seulement), et
--      accorder un EXECUTE large ouvrirait un oracle d'appartenance sur
--      des couples (utilisateur, espace) arbitraires. Cette enveloppe
--      dérive l'utilisateur du JWT (`auth.uid()`), donc elle ne peut
--      répondre que pour l'appelant lui-même.
--   4. Politique SELECT pour `authenticated`, strictement alignée sur les
--      filtres applicatifs existants : ses propres lignes
--      (`user_id = auth.uid()`) dans un espace où il est membre/propriétaire
--      (`bg_is_my_workspace`). Ni plus large, ni plus étroit.
--
-- Contrôles inchangés : RLS forcée sur la table, politique historique
-- `owner_module_records` (rôle bg_owner, inchangée, le chemin Edge/SQL
-- scopé reste identique), aucune politique pour `anon`, écritures toujours
-- uniquement via les fonctions scopées (aucune politique INSERT/UPDATE/
-- DELETE ajoutée).
--
-- Retour arrière : dans l'ordre inverse —
--   drop policy bg_realtime_select_own_workspace on saas_business.module_records;
--   revoke execute on function saas_business.bg_is_my_workspace(uuid) from authenticated;
--   drop function saas_business.bg_is_my_workspace(uuid);
--   alter publication supabase_realtime drop table saas_business.module_records;
--   alter table saas_business.module_records replica identity default;
-- Effet du retour : les clients retombent sur la relecture 45 s existante ;
-- aucune donnée n'est modifiée ni perdue.

alter table saas_business.module_records replica identity full;

alter publication supabase_realtime add table saas_business.module_records;

create or replace function saas_business.bg_is_my_workspace(p_workspace_id uuid)
 returns boolean
 language sql
 stable
 security definer
 set search_path to 'pg_catalog', 'saas_ugc'
as $function$
  select saas_business.bg_can_workspace(auth.uid(), p_workspace_id, false)
$function$;

revoke execute on function saas_business.bg_is_my_workspace(uuid) from public;
grant execute on function saas_business.bg_is_my_workspace(uuid) to authenticated;

drop policy if exists bg_realtime_select_own_workspace on saas_business.module_records;
create policy bg_realtime_select_own_workspace
  on saas_business.module_records
  for select
  to authenticated
  using (
    user_id = auth.uid()
    and workspace_id is not null
    and saas_business.bg_is_my_workspace(workspace_id)
  );
