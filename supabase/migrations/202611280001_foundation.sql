begin;
create type public.project_context as enum ('business', 'academic');
create type public.project_role as enum ('leader', 'supervisor', 'member');
create type public.approval_mode as enum ('leader', 'supervisor');
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text not null check (char_length(trim(full_name)) between 2 and 120),
 organization text not null default '' check (char_length(organization) <= 160),
 education text not null default '' check (char_length(education) <= 1000),
 skills text[] not null default '{}',
 usual_roles text not null default '' check (char_length(usual_roles) <= 500),
 updated_at timestamptz not null default now()
);
create table public.projects (
 id uuid primary key default gen_random_uuid(),
 name text not null check (char_length(trim(name)) between 3 and 120),
 objective text not null check (char_length(trim(objective)) between 20 and 5000),
 context public.project_context not null,
 created_by uuid not null references auth.users(id),
 final_approval public.approval_mode not null default 'leader',
 created_at timestamptz not null default now()
);
create table public.project_members (
 project_id uuid not null references public.projects(id) on delete cascade,
 user_id uuid not null references auth.users(id),
 role public.project_role not null,
 joined_at timestamptz not null default now(),
 primary key (project_id, user_id)
);
create unique index one_leader_per_project on public.project_members(project_id) where role = 'leader';
create index memberships_by_user on public.project_members(user_id, project_id);
create table public.project_events (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references public.projects(id) on delete cascade,
 actor_id uuid not null references auth.users(id),
 event_type text not null,
 payload jsonb not null default '{}',
 created_at timestamptz not null default now()
);
create index events_by_project on public.project_events(project_id, created_at);
-- Evita recursión en las políticas de membresías.
create function public.is_project_member(target_project uuid)
returns boolean language sql stable security definer set search_path = '' as $$
 select exists (select 1 from public.project_members where project_id = target_project and user_id = auth.uid());
$$;
revoke all on function public.is_project_member(uuid) from public, anon;
grant execute on function public.is_project_member(uuid) to authenticated;
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.project_events enable row level security;
revoke all on public.profiles, public.projects, public.project_members, public.project_events from anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select on public.projects, public.project_members, public.project_events to authenticated;
create policy profile_read_self on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profile_insert_self on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy profile_update_self on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy project_read_member on public.projects for select to authenticated using (public.is_project_member(id));
create policy membership_read_member on public.project_members for select to authenticated using (public.is_project_member(project_id));
create policy event_read_member on public.project_events for select to authenticated using (public.is_project_member(project_id));
create function public.touch_profile()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end;
$$;
create trigger profiles_updated before update on public.profiles for each row execute function public.touch_profile();
-- La sesión determina al actor. Proyecto, membresía y evento se guardan juntos.
create function public.create_project(project_name text, project_objective text, project_context public.project_context)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); result_id uuid;
begin
 if actor is null then raise exception 'Se requiere una sesión autenticada.' using errcode = '42501'; end if;
 insert into public.projects(name, objective, context, created_by)
 values (trim(project_name), trim(project_objective), project_context, actor) returning id into result_id;
 insert into public.project_members(project_id, user_id, role) values (result_id, actor, 'leader');
 insert into public.project_events(project_id, actor_id, event_type, payload)
 values (result_id, actor, 'project.created', jsonb_build_object('name', trim(project_name), 'context', project_context));
 return result_id;
end;
$$;
revoke all on function public.create_project(text, text, public.project_context) from public, anon;
grant execute on function public.create_project(text, text, public.project_context) to authenticated;
commit;
