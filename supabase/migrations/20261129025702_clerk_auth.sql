begin;

-- Clerk identities are mapped to internal UUIDs. No Supabase Auth account is
-- imported into Clerk or linked by email. Legacy IDs remain inert references.
create schema if not exists app_private;
revoke all on schema app_private from public,anon,authenticated;
create table public.app_users (
  id uuid primary key default gen_random_uuid(),
  clerk_user_id text,
  clerk_issuer text,
  email text,
  email_confirmed_at timestamptz,
  unique(clerk_issuer,clerk_user_id),
  check ((clerk_user_id is null) = (clerk_issuer is null))
);
alter table public.app_users enable row level security;
revoke all on public.app_users from public,anon,authenticated;
grant select,insert,update,delete on public.app_users to service_role;
insert into public.app_users(id) select id from auth.users;

create table app_private.revoked_clerk_users (
  issuer text not null, subject text not null, primary key(issuer,subject)
);
alter table app_private.revoked_clerk_users enable row level security;

-- Move application foreign keys, preserving their original ON DELETE behavior.
do $$
declare item record; definition text;
begin
  for item in select c.oid,c.conrelid::regclass as relation,c.conname
    from pg_constraint c join pg_class t on t.oid=c.conrelid
    join pg_namespace n on n.oid=t.relnamespace
    where c.contype='f' and c.confrelid='auth.users'::regclass and n.nspname='public'
  loop
    definition := replace(pg_get_constraintdef(item.oid),'REFERENCES auth.users','REFERENCES public.app_users');
    execute format('alter table %s drop constraint %I',item.relation,item.conname);
    execute format('alter table %s add constraint %I %s',item.relation,item.conname,definition);
  end loop;
end $$;

create function public.current_app_user_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.app_users where clerk_user_id=(auth.jwt()->>'sub')
    and clerk_issuer=(auth.jwt()->>'iss');
$$;
revoke all on function public.current_app_user_id() from public,anon;
grant execute on function public.current_app_user_id() to authenticated;

-- Only the server, after verifying Clerk, can bind an identity and verified email.
create function public.sync_clerk_user(clerk_id text,clerk_issuer text,verified_email text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  if clerk_id is null or clerk_id !~ '^user_[A-Za-z0-9]+$' or clerk_issuer is null or clerk_issuer !~ '^https://' then
    raise exception 'CLERK_IDENTITY_REQUIRED';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(clerk_issuer || '/' || clerk_id,0));
  if exists(select 1 from app_private.revoked_clerk_users r where r.issuer=clerk_issuer and r.subject=clerk_id) then
    raise exception 'ACCOUNT_DELETED';
  end if;
  insert into public.app_users(clerk_user_id,clerk_issuer,email,email_confirmed_at)
    values(clerk_id,clerk_issuer,lower(verified_email),case when verified_email is not null then now() end)
    on conflict on constraint app_users_clerk_issuer_clerk_user_id_key do update
      set email=excluded.email,email_confirmed_at=excluded.email_confirmed_at
    returning id into result_id;
  return result_id;
end;
$$;
revoke all on function public.sync_clerk_user(text,text,text) from public,anon,authenticated;
grant execute on function public.sync_clerk_user(text,text,text) to service_role;

-- Recreate application functions with Clerk-backed identity. Their grants,
-- transaction boundaries, leases, and permission checks remain in force.
create or replace function public.is_project_member(target_project uuid)
returns boolean language sql stable security definer set search_path = '' as $$
 select exists (select 1 from public.project_members where project_id = target_project and user_id = public.current_app_user_id());
$$;

create or replace function public.create_project(project_name text, project_objective text, project_context public.project_context)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.current_app_user_id(); result_id uuid;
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

create or replace function public.is_project_leader(target_project uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.project_members
    where project_id = target_project and user_id = public.current_app_user_id() and role = 'leader'
  );
$$;

create or replace function public.shares_project(target_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.project_members viewer
    join public.project_members teammate on teammate.project_id = viewer.project_id
    where viewer.user_id = public.current_app_user_id() and teammate.user_id = target_user
  );
$$;

create or replace function public.create_project_invitation(
  target_project uuid, invite_email text, invite_role public.project_role
)
returns table (invitation_id uuid, token text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := public.current_app_user_id();
  normalized_email text := lower(trim(invite_email));
  raw_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  new_id uuid;
  deadline timestamptz;
begin
  perform 1 from public.projects where id = target_project for update;
  if not public.is_project_leader(target_project) then
    raise exception 'LEADER_REQUIRED' using errcode = '42501';
  end if;
  if invite_role is null or invite_role not in ('member', 'supervisor') then
    raise exception 'INVALID_ROLE' using errcode = '22023';
  end if;
  if normalized_email is null or char_length(normalized_email) > 254
    or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'INVALID_EMAIL' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.project_members m join public.app_users u on u.id = m.user_id
    where m.project_id = target_project and lower(u.email) = normalized_email
  ) then raise exception 'ALREADY_MEMBER'; end if;
  if exists (
    select 1 from public.project_invitations
    where project_id = target_project and email = normalized_email
      and accepted_at is null and revoked_at is null and project_invitations.expires_at > now()
  ) then raise exception 'INVITATION_PENDING'; end if;
  -- Libera el índice de invitaciones que ya expiraron para este correo.
  update public.project_invitations set revoked_at = now()
    where project_id = target_project and email = normalized_email
      and accepted_at is null and revoked_at is null and project_invitations.expires_at <= now();
  insert into public.project_invitations(project_id, email, role, token_hash, created_by)
    values (target_project, normalized_email, invite_role,
      encode(sha256(convert_to(raw_token, 'UTF8')), 'hex'), actor)
    returning id, project_invitations.expires_at into new_id, deadline;
  insert into public.project_events(project_id, actor_id, event_type, payload)
    values (target_project, actor, 'invitation.created',
      jsonb_build_object('invitation_id', new_id, 'role', invite_role));
  return query select new_id, raw_token, deadline;
end;
$$;

create or replace function public.revoke_project_invitation(target_invitation uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare target_project uuid;
begin
  select project_id into target_project from public.project_invitations where id = target_invitation;
  perform 1 from public.projects where id = target_project for update;
  if not public.is_project_leader(target_project) then
    raise exception 'LEADER_REQUIRED' using errcode = '42501';
  end if;
  update public.project_invitations set revoked_at = now()
    where id = target_invitation and accepted_at is null and revoked_at is null;
  if found then
    insert into public.project_events(project_id, actor_id, event_type, payload)
      values (target_project, public.current_app_user_id(), 'invitation.revoked', jsonb_build_object('invitation_id', target_invitation));
  end if;
end;
$$;

create or replace function public.accept_project_invitation(invitation_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := public.current_app_user_id();
  actor_email text;
  target_project uuid;
  invitation public.project_invitations%rowtype;
begin
  if actor is null then raise exception 'SESSION_REQUIRED' using errcode = '42501'; end if;
  select lower(email) into actor_email from public.app_users where id = actor and email_confirmed_at is not null;
  if actor_email is null then raise exception 'EMAIL_CONFIRMATION_REQUIRED'; end if;
  if invitation_token is null or invitation_token !~ '^[a-f0-9]{64}$' then
    raise exception 'INVITATION_UNAVAILABLE';
  end if;
  select project_id into target_project from public.project_invitations
    where token_hash = encode(sha256(convert_to(invitation_token, 'UTF8')), 'hex');
  -- Todas las mutaciones de equipo adquieren primero el bloqueo del proyecto.
  perform 1 from public.projects where id = target_project for update;
  select * into invitation from public.project_invitations
    where token_hash = encode(sha256(convert_to(invitation_token, 'UTF8')), 'hex') for update;
  if not found or invitation.email <> actor_email then raise exception 'INVITATION_UNAVAILABLE'; end if;
  if invitation.accepted_by = actor then return invitation.project_id; end if;
  if invitation.accepted_at is not null or invitation.revoked_at is not null or invitation.expires_at <= now() then
    raise exception 'INVITATION_UNAVAILABLE';
  end if;
  if exists (select 1 from public.project_members where project_id = invitation.project_id and user_id = actor) then
    raise exception 'ALREADY_MEMBER';
  end if;
  insert into public.project_members(project_id, user_id, role) values (invitation.project_id, actor, invitation.role);
  update public.project_invitations set accepted_at = now(), accepted_by = actor where id = invitation.id;
  insert into public.project_events(project_id, actor_id, event_type, payload)
    values (invitation.project_id, actor, 'member.joined', jsonb_build_object('role', invitation.role));
  return invitation.project_id;
end;
$$;

create or replace function public.set_project_member_role(target_project uuid, target_user uuid, new_role public.project_role)
returns void language plpgsql security definer set search_path = '' as $$
declare previous_role public.project_role; mode public.approval_mode;
begin
  select final_approval into mode from public.projects where id = target_project for update;
  if not public.is_project_leader(target_project) then
    raise exception 'LEADER_REQUIRED' using errcode = '42501';
  end if;
  if new_role is null or new_role not in ('member', 'supervisor') then
    raise exception 'INVALID_ROLE' using errcode = '22023';
  end if;
  select role into previous_role from public.project_members where project_id = target_project and user_id = target_user;
  if previous_role is null or previous_role = 'leader' then raise exception 'MEMBER_ROLE_LOCKED'; end if;
  if previous_role = new_role then return; end if;
  if previous_role = 'supervisor' and new_role = 'member' and mode = 'supervisor'
    and not exists (select 1 from public.project_members where project_id = target_project and role = 'supervisor' and user_id <> target_user)
  then raise exception 'SUPERVISOR_REQUIRED'; end if;
  update public.project_members set role = new_role where project_id = target_project and user_id = target_user;
  insert into public.project_events(project_id, actor_id, event_type, payload)
    values (target_project, public.current_app_user_id(), 'member.role_changed',
      jsonb_build_object('user_id', target_user, 'previous_role', previous_role, 'role', new_role));
end;
$$;

create or replace function public.set_project_approval(target_project uuid, approval public.approval_mode)
returns void language plpgsql security definer set search_path = '' as $$
declare previous_mode public.approval_mode;
begin
  select final_approval into previous_mode from public.projects where id = target_project for update;
  if not public.is_project_leader(target_project) then
    raise exception 'LEADER_REQUIRED' using errcode = '42501';
  end if;
  if approval is null then raise exception 'INVALID_APPROVAL' using errcode = '22023'; end if;
  if approval = 'supervisor' and not exists (
    select 1 from public.project_members where project_id = target_project and role = 'supervisor'
  ) then raise exception 'SUPERVISOR_REQUIRED'; end if;
  if previous_mode = approval then return; end if;
  update public.projects set final_approval = approval where id = target_project;
  insert into public.project_events(project_id, actor_id, event_type, payload)
    values (target_project, public.current_app_user_id(), 'project.approval_changed', jsonb_build_object('previous_mode', previous_mode, 'mode', approval));
end;
$$;

create or replace function public.can_access_task_object(object_name text, write_access boolean)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  if object_name !~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}\.(jpg|png|webp|pdf|txt)$' then return false; end if;
  return exists (
    select 1 from public.tasks t where t.project_id::text = split_part(object_name,'/',1)
      and t.id::text = split_part(object_name,'/',2) and public.is_project_member(t.project_id)
      and (not write_access or (
        split_part(object_name,'/',3) = public.current_app_user_id()::text
        and (t.assignee_id = public.current_app_user_id() or public.is_project_leader(t.project_id))
        and t.review_state in ('working','changes_requested') and t.status <> 'done'
      ))
  );
end;
$$;

create or replace function public.can_delete_task_object(object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select split_part(object_name,'/',3) = public.current_app_user_id()::text
    and public.can_access_task_object(object_name,false)
    and not exists(select 1 from public.task_evidence where storage_path = object_name);
$$;

create or replace function public.mutate_task(target_project uuid, target_task uuid, operation text, changes jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := public.current_app_user_id(); item public.tasks%rowtype; actor_role public.project_role;
  mode public.approval_mode; next_status public.task_status; next_progress integer;
  assignee uuid; result_id uuid; event_name text; stage_name text; verdict boolean;
  notes text; object_path text; link text; reason text;
begin
  select final_approval into mode from public.projects where id = target_project for update;
  select role into actor_role from public.project_members where project_id = target_project and user_id = actor;
  if actor_role is null then raise exception 'PROJECT_ACCESS_REQUIRED' using errcode = '42501'; end if;
  if changes is null or jsonb_typeof(changes) <> 'object' then raise exception 'INVALID_TASK_DATA'; end if;
  if operation = 'create' then
    if actor_role <> 'leader' then raise exception 'LEADER_REQUIRED' using errcode = '42501'; end if;
    assignee := (changes->>'assignee_id')::uuid;
    if not exists(select 1 from public.project_members where project_id = target_project and user_id = assignee) then raise exception 'ASSIGNEE_REQUIRED'; end if;
    insert into public.tasks(project_id,title,description,acceptance_criteria,evidence_requirements,assignee_id,due_date,estimated_hours)
      values(target_project,trim(changes->>'title'),coalesce(changes->>'description',''),trim(changes->>'acceptance_criteria'),
        trim(changes->>'evidence_requirements'),assignee,(changes->>'due_date')::date,(changes->>'estimated_hours')::numeric)
      returning id into result_id;
    event_name := 'task.created';
  else
    select * into item from public.tasks where id = target_task and project_id = target_project for update;
    if not found then raise exception 'TASK_UNAVAILABLE'; end if;
    if item.revision is distinct from (changes->>'revision')::integer then raise exception 'TASK_CHANGED'; end if;
    result_id := item.id;
    if operation = 'reopen' then
      if actor_role <> 'leader' then raise exception 'LEADER_REQUIRED' using errcode = '42501'; end if;
      if char_length(trim(coalesce(changes->>'reason',''))) < 10 then raise exception 'REASON_REQUIRED'; end if;
      update public.tasks set status = 'in_progress', review_state = 'working', progress = least(progress,95), block_reason = '', revision = revision+1, updated_at = now() where id = item.id;
      event_name := 'task.reopened';
    elsif operation = 'review' then
      verdict := (changes->>'approved')::boolean; notes := trim(coalesce(changes->>'notes',''));
      if verdict is null or (not verdict and char_length(notes) < 10) then raise exception 'REASON_REQUIRED'; end if;
      if item.review_state = 'leader_pending' and actor_role = 'leader' then stage_name := 'leader';
      elsif item.review_state = 'supervisor_pending' and actor_role = 'supervisor' then stage_name := 'supervisor';
      else raise exception 'REVIEW_NOT_ALLOWED' using errcode = '42501'; end if;
      insert into public.task_reviews(task_id,task_revision,stage,actor_id,approved,notes) values(item.id,item.revision,stage_name,actor,verdict,notes);
      if not verdict then
        update public.tasks set review_state = 'changes_requested', progress = 95, status = 'in_progress', updated_at = now() where id = item.id;
      elsif stage_name = 'leader' and item.approval_mode = 'supervisor' then
        update public.tasks set review_state = 'supervisor_pending', updated_at = now() where id = item.id;
      else
        update public.tasks set review_state = 'approved', status = 'done', progress = 100, updated_at = now() where id = item.id;
      end if;
      event_name := case when verdict then 'task.review_approved' else 'task.changes_requested' end;
    else
      if actor_role <> 'leader' and item.assignee_id <> actor then raise exception 'TASK_OWNER_REQUIRED' using errcode = '42501'; end if;
      if item.status = 'done' then raise exception 'TASK_FINISHED'; end if;
      if operation = 'edit' then
        if actor_role <> 'leader' then raise exception 'LEADER_REQUIRED' using errcode = '42501'; end if;
        assignee := (changes->>'assignee_id')::uuid;
        if not exists(select 1 from public.project_members where project_id = target_project and user_id = assignee) then raise exception 'ASSIGNEE_REQUIRED'; end if;
        update public.tasks set title = trim(changes->>'title'), description = coalesce(changes->>'description',''),
          acceptance_criteria = trim(changes->>'acceptance_criteria'), evidence_requirements = trim(changes->>'evidence_requirements'),
          assignee_id = assignee, due_date = (changes->>'due_date')::date, estimated_hours = (changes->>'estimated_hours')::numeric,
          status = case when progress > 0 then 'in_progress'::public.task_status else 'pending'::public.task_status end,
          progress = least(progress,99), block_reason = '', review_state = 'working', revision = revision+1, updated_at = now() where id = item.id;
        event_name := 'task.updated';
      else
        if item.review_state not in ('working','changes_requested') then raise exception 'TASK_UNDER_REVIEW'; end if;
        if operation = 'progress' then
          next_status := (changes->>'status')::public.task_status; next_progress := (changes->>'progress')::integer;
          reason := trim(coalesce(changes->>'block_reason',''));
          if next_status is null or next_status = 'done' or next_progress is null or next_progress not between 0 and 99 then raise exception 'INVALID_PROGRESS'; end if;
          if next_status = 'blocked' and char_length(reason) < 5 then raise exception 'BLOCK_REASON_REQUIRED'; end if;
          update public.tasks set status = next_status, progress = case when next_status = 'pending' then 0 else next_progress end,
            block_reason = case when next_status = 'blocked' then reason else '' end, revision = revision+1, updated_at = now() where id = item.id;
          event_name := case when next_status = 'blocked' then 'task.blocked' else 'task.progress_updated' end;
        elsif operation = 'evidence' then
          object_path := nullif(changes->>'storage_path',''); link := nullif(changes->>'url','');
          if object_path is not null and (not public.can_access_task_object(object_path,true)
            or split_part(object_path,'/',2) <> item.id::text
            or not exists(select 1 from storage.objects where bucket_id = 'fellowship-evidence' and name = object_path))
          then raise exception 'EVIDENCE_UNAVAILABLE'; end if;
          insert into public.task_evidence(task_id,submitted_by,label,url,storage_path,file_name)
            values(item.id,actor,trim(changes->>'label'),link,object_path,left(changes->>'file_name',160));
          update public.tasks set revision = revision+1, updated_at = now() where id = item.id;
          event_name := 'task.evidence_added';
        elsif operation = 'submit' then
          if item.status = 'blocked' then raise exception 'TASK_BLOCKED'; end if;
          if not exists(select 1 from public.task_evidence where task_id = item.id) then raise exception 'EVIDENCE_REQUIRED'; end if;
          update public.tasks set status = 'in_progress', progress = 100, review_state = 'si_pending', approval_mode = mode,
            revision = revision+1, updated_at = now() where id = item.id;
          event_name := 'task.submitted';
        else raise exception 'INVALID_TASK_OPERATION'; end if;
      end if;
    end if;
  end if;
  insert into public.project_events(project_id,actor_id,event_type,payload)
    values(target_project,actor,event_name,jsonb_strip_nulls(jsonb_build_object('task_id',result_id,
      'reason',case when operation = 'reopen' then changes->>'reason' when event_name = 'task.blocked' then changes->>'block_reason' else null end,
      'stage',stage_name,'changes',changes - 'url' - 'storage_path' - 'file_name',
      'previous',case when operation in ('edit','progress','reopen') then jsonb_build_object('title',item.title,'assignee_id',item.assignee_id,'due_date',item.due_date,'progress',item.progress,'status',item.status,'revision',item.revision) else null end)));
  return result_id;
end;
$$;

create or replace function public.send_project_message(target_project uuid, target_task uuid, message_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  if not public.is_project_member(target_project) then raise exception 'PROJECT_ACCESS_REQUIRED' using errcode = '42501'; end if;
  if target_task is not null and not exists(select 1 from public.tasks where id = target_task and project_id = target_project) then raise exception 'TASK_UNAVAILABLE'; end if;
  insert into public.project_messages(project_id,task_id,author_id,body) values(target_project,target_task,public.current_app_user_id(),trim(message_body)) returning id into result_id;
  insert into public.project_events(project_id,actor_id,event_type,payload) values(target_project,public.current_app_user_id(),'message.sent',jsonb_build_object('task_id',target_task,'message_id',result_id));
  return result_id;
end;
$$;

create or replace function public.request_si_run(target_project uuid,target_task uuid,run_kind text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor_role public.project_role; item public.tasks%rowtype; existing_id uuid; new_id uuid;
begin
  perform 1 from public.projects where id = target_project for update;
  select role into actor_role from public.project_members where project_id = target_project and user_id = public.current_app_user_id();
  if actor_role is null then raise exception 'PROJECT_ACCESS_REQUIRED' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(public.current_app_user_id()::text,0));
  if run_kind not in ('plan','assign','summary','unblock','audit','review') or run_kind is null then raise exception 'INVALID_SI_REQUEST'; end if;
  if run_kind in ('plan','assign') and actor_role <> 'leader' then raise exception 'LEADER_REQUIRED' using errcode = '42501'; end if;
  if target_task is not null then
    select * into item from public.tasks where id = target_task and project_id = target_project;
    if not found then raise exception 'TASK_UNAVAILABLE'; end if;
  end if;
  if run_kind in ('review','unblock') and target_task is null then raise exception 'TASK_UNAVAILABLE'; end if;
  if run_kind = 'review' and (item.review_state <> 'si_pending' or (actor_role <> 'leader' and item.assignee_id <> public.current_app_user_id())) then
    raise exception 'REVIEW_NOT_ALLOWED' using errcode = '42501';
  end if;
  if run_kind = 'unblock' and item.status <> 'blocked' then raise exception 'TASK_NOT_BLOCKED'; end if;
  select id into existing_id from public.si_runs where project_id = target_project and task_id is not distinct from target_task
    and kind = run_kind and status in ('queued','running')
    and (run_kind <> 'review' or task_revision = item.revision) order by created_at desc limit 1;
  if existing_id is not null then return existing_id; end if;
  if (select count(*) from public.si_runs where project_id = target_project and created_at > now()-interval '24 hours') >= 50 then raise exception 'SI_DAILY_LIMIT'; end if;
  if (select count(*) from public.si_runs where requested_by = public.current_app_user_id() and created_at > now()-interval '1 minute') >= 5 then raise exception 'SI_RATE_LIMIT'; end if;
  insert into public.si_runs(project_id,task_id,task_revision,requested_by,kind)
    values(target_project,target_task,item.revision,public.current_app_user_id(),run_kind) returning id into new_id;
  insert into public.project_events(project_id,actor_id,event_type,payload)
    values(target_project,public.current_app_user_id(),'si.requested',jsonb_build_object('run_id',new_id,'kind',run_kind,'task_id',target_task));
  return new_id;
end;
$$;

create or replace function public.mark_si_unavailable(target_run uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.si_runs set status = 'failed',attempts = 3,lease_token = null,lease_until = null,
    error_message = 'El servidor no pudo iniciar la SI. Revisa las credenciales de Render y crea una solicitud nueva.',updated_at = now()
    where id = target_run and (requested_by = public.current_app_user_id() or public.is_project_leader(project_id))
      and (status = 'queued' or (status = 'running' and lease_until <= now()));
end;
$$;

create or replace function public.retry_si_run(target_run uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.si_runs set status = 'queued',error_message = null,updated_at = now()
    where id = target_run and (requested_by = public.current_app_user_id() or public.is_project_leader(project_id))
      and status = 'failed' and attempts < 3;
end;
$$;

create or replace function public.apply_si_run(target_run uuid,amended_tasks jsonb default null)
returns void language plpgsql security definer set search_path = '' as $$
declare item public.si_runs%rowtype; target_project uuid; proposal jsonb; current_task public.tasks%rowtype;
  values_to_apply jsonb; source_id text; count_items integer; expected_revision integer;
begin
  select project_id into target_project from public.si_runs where id = target_run;
  perform 1 from public.projects where id = target_project for update;
  if not public.is_project_leader(target_project) then raise exception 'LEADER_REQUIRED' using errcode = '42501'; end if;
  select * into item from public.si_runs where id = target_run for update;
  if item.status <> 'completed' or item.kind not in ('plan','assign','audit') then raise exception 'SI_PROPOSAL_UNAVAILABLE'; end if;
  if item.kind = 'plan' then
    values_to_apply := coalesce(amended_tasks,item.result->'tasks');
    if jsonb_typeof(values_to_apply) <> 'array' then raise exception 'INVALID_SI_RESULT'; end if;
    count_items := jsonb_array_length(values_to_apply);
    if count_items not between 1 and 15 then raise exception 'INVALID_SI_RESULT'; end if;
    for proposal in select value from jsonb_array_elements(values_to_apply) loop
      perform public.mutate_task(target_project,null,'create',proposal);
    end loop;
  else
    values_to_apply := item.result->'proposals';
    if jsonb_typeof(values_to_apply) <> 'array' or jsonb_array_length(values_to_apply) not between 1 and 10 then raise exception 'INVALID_SI_RESULT'; end if;
    for proposal in select value from jsonb_array_elements(values_to_apply) loop
      select * into current_task from public.tasks where id = (proposal->>'task_id')::uuid and project_id = target_project;
      expected_revision := (item.input_manifest->'task_revisions'->>current_task.id::text)::integer;
      if not found or expected_revision is null or current_task.revision <> expected_revision then raise exception 'TASK_CHANGED'; end if;
      if item.kind = 'audit' then
        if jsonb_array_length(proposal->'source_message_ids') = 0 then raise exception 'INVALID_SI_SOURCE'; end if;
        for source_id in select jsonb_array_elements_text(proposal->'source_message_ids') loop
          if not (item.input_manifest->'message_ids') ? source_id then raise exception 'INVALID_SI_SOURCE'; end if;
        end loop;
      end if;
      perform public.mutate_task(target_project,current_task.id,'edit',
        to_jsonb(current_task) || jsonb_strip_nulls(proposal->'changes') || jsonb_build_object('revision',current_task.revision));
    end loop;
  end if;
  update public.si_runs set status = 'applied',applied_changes = values_to_apply,updated_at = now() where id = item.id;
  insert into public.project_events(project_id,actor_id,event_type,payload)
    values(target_project,public.current_app_user_id(),'si.proposal_applied',jsonb_build_object('run_id',item.id,'kind',item.kind));
end;
$$;
alter policy profile_read_self on public.profiles using (id=(select public.current_app_user_id()));
alter policy profile_insert_self on public.profiles with check (id=(select public.current_app_user_id()));
alter policy profile_update_self on public.profiles using (id=(select public.current_app_user_id())) with check (id=(select public.current_app_user_id()));

create function public.clerk_account_files(target_user uuid)
returns table(bucket_id text, name text)
language plpgsql security definer set search_path = '' as $$
declare actor uuid := target_user;
begin
  if actor is null or not exists(select 1 from public.app_users where id=actor) then
    raise exception 'ACCOUNT_SESSION_REQUIRED' using errcode='42501';
  end if;
  return query select o.bucket_id,o.name from storage.objects o
    where (o.owner_id=actor::text or o.owner=actor or o.owner_id=(select clerk_user_id from public.app_users where id=actor)) and not exists(
      select 1 from public.project_members mine
      where mine.user_id=actor and o.bucket_id='fellowship-evidence'
        and split_part(o.name,'/',1)=mine.project_id::text
        and exists(select 1 from public.project_members other where other.project_id=mine.project_id and other.user_id<>actor)
    );
end $$;

create function public.cleanup_clerk_account(target_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := target_user; account_email text; project record; successor uuid;
begin
  select email into account_email from public.app_users where id=actor for update;
  if not found then raise exception 'ACCOUNT_SESSION_REQUIRED' using errcode='42501'; end if;
  -- Lock projects in stable order while leadership and membership change.
  perform p.id from public.projects p join public.project_members m on m.project_id=p.id
    where m.user_id=actor order by p.id for update of p;
  if exists(select 1 from public.clerk_account_files(actor)) then raise exception 'ACCOUNT_FILES_REMAIN'; end if;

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
      update storage.objects set owner=null,owner_id=coalesce((select clerk_user_id from public.app_users where id=successor),successor::text)
        where bucket_id='fellowship-evidence' and split_part(name,'/',1)=project.id::text and (owner_id=actor::text or owner=actor or owner_id=(select clerk_user_id from public.app_users where id=actor));
    end if;
  end loop;
  -- A departed assignee invalidates pending reviews; completed history survives.
  update public.tasks set revision=revision+1,review_state='working',updated_at=now()
    where assignee_id=actor and status<>'done';
  -- A departing last supervisor must not leave an impossible review stage.
  update public.projects p set final_approval='leader'
    where p.id in (select project_id from public.project_members where user_id=actor)
      and not exists(select 1 from public.project_members m where m.project_id=p.id and m.role='supervisor' and m.user_id<>actor);
  update public.tasks t set approval_mode='leader',review_state='working',revision=revision+1,progress=least(progress,95),updated_at=now()
    where t.approval_mode='supervisor' and t.status<>'done'
      and t.project_id in (select project_id from public.project_members where user_id=actor)
      and not exists(select 1 from public.project_members m where m.project_id=t.project_id and m.role='supervisor' and m.user_id<>actor);
  delete from public.project_invitations where accepted_by=actor or email=lower(account_email);
  -- Foreign keys clear attribution and remove memberships/profile. The identity
  -- mapping disappears, so old Clerk tokens can no longer resolve an actor.
  delete from public.app_users where id=actor;
end $$;

revoke all on function public.clerk_account_files(uuid),public.cleanup_clerk_account(uuid) from public,anon,authenticated;
grant execute on function public.clerk_account_files(uuid) to service_role;
-- cleanup_clerk_account is internal: only the definer below can execute it.

create function public.delete_clerk_user(clerk_id text,clerk_issuer text)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(clerk_issuer || '/' || clerk_id,0));
  select id into actor from public.app_users u where u.clerk_user_id=clerk_id and u.clerk_issuer=delete_clerk_user.clerk_issuer;
  if actor is not null then perform public.cleanup_clerk_account(actor); end if;
  insert into app_private.revoked_clerk_users(issuer,subject) values(clerk_issuer,clerk_id) on conflict do nothing;
end;
$$;
revoke all on function public.delete_clerk_user(text,text) from public,anon,authenticated;
grant execute on function public.delete_clerk_user(text,text) to service_role;
-- The former self-deletion endpoints must not continue deleting Supabase users.
revoke all on function public.account_deletion_files(),public.delete_my_account(text) from public,anon,authenticated;
commit;
