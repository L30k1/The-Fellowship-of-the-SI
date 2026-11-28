begin;

-- Keep team history after an account disappears, without retaining its profile.
do $$
declare item record; constraint_name text;
begin
  for item in select * from (values
    ('projects','created_by'), ('project_events','actor_id'),
    ('project_invitations','created_by'), ('project_invitations','accepted_by'),
    ('task_evidence','submitted_by'), ('task_reviews','actor_id'),
    ('project_messages','author_id'), ('si_runs','requested_by')
  ) as columns_to_update(table_name,column_name) loop
    select c.conname into constraint_name from pg_constraint c
      join pg_attribute a on a.attrelid=c.conrelid and a.attnum=any(c.conkey)
      where c.conrelid=format('public.%I',item.table_name)::regclass
      and c.confrelid='auth.users'::regclass and a.attname=item.column_name;
    execute format('alter table public.%I alter column %I drop not null',item.table_name,item.column_name);
    execute format('alter table public.%I drop constraint %I',item.table_name,constraint_name);
    execute format('alter table public.%I add foreign key (%I) references auth.users(id) on delete set null',item.table_name,item.column_name);
  end loop;
end $$;

alter table public.project_events drop constraint event_actor_source;
alter table public.project_events add constraint event_actor_source check (source <> 'si' or actor_id is null);
alter table public.task_reviews drop constraint task_reviews_check;
alter table public.task_reviews add constraint task_review_actor_source check (stage <> 'si' or actor_id is null);
alter table public.project_invitations drop constraint project_invitations_check;
alter table public.project_invitations add constraint invitation_acceptance_actor check (accepted_by is null or accepted_at is not null);

alter table public.tasks alter column assignee_id drop not null;
alter table public.tasks drop constraint tasks_project_id_assignee_id_fkey;
alter table public.tasks add foreign key(project_id,assignee_id)
  references public.project_members(project_id,user_id) on delete set null (assignee_id);
alter table public.project_members drop constraint project_members_user_id_fkey;
alter table public.project_members add foreign key(user_id) references auth.users(id) on delete cascade;

-- The server removes these files through the Storage API, never by deleting
-- storage metadata. Files belonging to shared projects are retained instead.
create function public.account_deletion_files()
returns table(bucket_id text, name text)
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null or not exists(select 1 from auth.users where id=actor) then
    raise exception 'ACCOUNT_SESSION_REQUIRED' using errcode='42501';
  end if;
  return query select o.bucket_id,o.name from storage.objects o
    where (o.owner_id=actor::text or o.owner=actor) and not exists(
      select 1 from public.project_members mine
      where mine.user_id=actor and o.bucket_id='fellowship-evidence'
        and split_part(o.name,'/',1)=mine.project_id::text
        and exists(select 1 from public.project_members other where other.project_id=mine.project_id and other.user_id<>actor)
    );
end $$;

create function public.delete_my_account(confirmation text)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); account_email text; project record; successor uuid;
begin
  if confirmation is distinct from 'BORRAR MI CUENTA' then raise exception 'ACCOUNT_CONFIRMATION_REQUIRED'; end if;
  select email into account_email from auth.users where id=actor for update;
  if not found then raise exception 'ACCOUNT_SESSION_REQUIRED' using errcode='42501'; end if;
  -- Lock projects in stable order while leadership and membership change.
  perform p.id from public.projects p join public.project_members m on m.project_id=p.id
    where m.user_id=actor order by p.id for update of p;
  if exists(select 1 from public.account_deletion_files()) then raise exception 'ACCOUNT_FILES_REMAIN'; end if;

  for project in select p.id,m.role from public.projects p join public.project_members m on m.project_id=p.id where m.user_id=actor loop
    select m.user_id into successor from public.project_members m
      where m.project_id=project.id and m.user_id<>actor
      order by (m.role='leader') desc,(m.role='member') desc,m.joined_at,m.user_id limit 1;
    if successor is null then
      -- Only remove projects with no other participants.
      delete from public.si_runs where project_id=project.id;
      delete from public.project_messages where project_id=project.id;
      delete from public.task_reviews where task_id in (select id from public.tasks where project_id=project.id);
      delete from public.task_evidence where task_id in (select id from public.tasks where project_id=project.id);
      delete from public.tasks where project_id=project.id;
      delete from public.projects where id=project.id;
    else
      if project.role='leader' then
        update public.project_members set role='member' where project_id=project.id and user_id=actor;
        update public.project_members set role='leader' where project_id=project.id and user_id=successor;
      end if;
      -- Reassign ownership, keeping the actual shared files and their paths.
      update storage.objects set owner=successor,owner_id=successor::text
        where bucket_id='fellowship-evidence' and split_part(name,'/',1)=project.id::text and (owner_id=actor::text or owner=actor);
    end if;
  end loop;
  -- A departed assignee invalidates pending reviews; completed history survives.
  update public.tasks set revision=revision+1,review_state='working',updated_at=now()
    where assignee_id=actor and status<>'done';
  delete from public.project_invitations where accepted_by=actor or email=lower(account_email);
  -- Foreign keys clear attribution, remove memberships/profile, and invalidate
  -- refresh sessions. Old access tokens cannot access projects without membership.
  delete from auth.users where id=actor;
end $$;

revoke all on function public.account_deletion_files(), public.delete_my_account(text) from public,anon;
grant execute on function public.account_deletion_files(), public.delete_my_account(text) to authenticated;
commit;
