begin;

alter table public.project_events alter column actor_id drop not null;
alter table public.project_events add column source text not null default 'user' check (source in ('user','si'));
alter table public.project_events add constraint event_actor_source check ((source = 'user' and actor_id is not null) or (source = 'si' and actor_id is null));

create type public.task_status as enum ('pending','in_progress','blocked','done');
create type public.task_review_state as enum ('working','si_pending','leader_pending','supervisor_pending','changes_requested','approved');
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  title text not null check (char_length(trim(title)) between 3 and 160),
  description text not null default '' check (char_length(description) <= 5000),
  acceptance_criteria text not null check (char_length(trim(acceptance_criteria)) between 10 and 5000),
  evidence_requirements text not null check (char_length(trim(evidence_requirements)) between 5 and 2000),
  assignee_id uuid not null,
  due_date date not null,
  estimated_hours numeric(8,2) not null check (estimated_hours > 0 and estimated_hours <= 10000),
  status public.task_status not null default 'pending',
  progress integer not null default 0 check (progress between 0 and 100),
  block_reason text not null default '' check (char_length(block_reason) <= 2000),
  review_state public.task_review_state not null default 'working',
  approval_mode public.approval_mode not null default 'leader',
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(project_id,id),
  foreign key(project_id,assignee_id) references public.project_members(project_id,user_id),
  check ((status = 'done') = (review_state = 'approved')),
  check (status <> 'blocked' or char_length(trim(block_reason)) >= 5),
  check (status <> 'pending' or progress = 0)
);
create index tasks_by_project on public.tasks(project_id,created_at);
create table public.task_evidence (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id),
  submitted_by uuid not null references auth.users(id),
  label text not null check (char_length(trim(label)) between 3 and 160),
  url text check (url ~ '^https://[^[:space:]]+$' and char_length(url) <= 2048),
  storage_path text unique,
  file_name text check (char_length(file_name) <= 160),
  created_at timestamptz not null default now(),
  check ((url is not null) <> (storage_path is not null))
);
create index evidence_by_task on public.task_evidence(task_id,created_at);
create table public.task_reviews (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id),
  task_revision integer not null,
  stage text not null check (stage in ('si','leader','supervisor')),
  actor_id uuid references auth.users(id),
  approved boolean not null,
  notes text not null check (char_length(notes) <= 10000),
  created_at timestamptz not null default now(),
  unique(task_id,task_revision,stage),
  check ((stage = 'si' and actor_id is null) or (stage <> 'si' and actor_id is not null))
);
create table public.project_messages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  task_id uuid,
  author_id uuid not null references auth.users(id),
  body text not null check (char_length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now(),
  foreign key(project_id,task_id) references public.tasks(project_id,id)
);
create index messages_by_channel on public.project_messages(project_id,task_id,created_at);

create function public.can_read_task(target_task uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.tasks where id = target_task and public.is_project_member(project_id));
$$;
revoke all on function public.can_read_task(uuid) from public,anon;
grant execute on function public.can_read_task(uuid) to authenticated;

alter table public.tasks enable row level security;
alter table public.task_evidence enable row level security;
alter table public.task_reviews enable row level security;
alter table public.project_messages enable row level security;
revoke all on public.tasks,public.task_evidence,public.task_reviews,public.project_messages from anon,authenticated;
grant select on public.tasks,public.task_evidence,public.task_reviews,public.project_messages to authenticated;
create policy tasks_read_team on public.tasks for select to authenticated using (public.is_project_member(project_id));
create policy evidence_read_team on public.task_evidence for select to authenticated using (public.can_read_task(task_id));
create policy reviews_read_team on public.task_reviews for select to authenticated using (public.can_read_task(task_id));
create policy messages_read_team on public.project_messages for select to authenticated using (public.is_project_member(project_id));

create function public.can_access_task_object(object_name text, write_access boolean)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  if object_name !~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}\.(jpg|png|webp|pdf|txt)$' then return false; end if;
  return exists (
    select 1 from public.tasks t where t.project_id::text = split_part(object_name,'/',1)
      and t.id::text = split_part(object_name,'/',2) and public.is_project_member(t.project_id)
      and (not write_access or (
        split_part(object_name,'/',3) = auth.uid()::text
        and (t.assignee_id = auth.uid() or public.is_project_leader(t.project_id))
        and t.review_state in ('working','changes_requested') and t.status <> 'done'
      ))
  );
end;
$$;
create function public.can_delete_task_object(object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select split_part(object_name,'/',3) = auth.uid()::text
    and public.can_access_task_object(object_name,false)
    and not exists(select 1 from public.task_evidence where storage_path = object_name);
$$;
revoke all on function public.can_access_task_object(text,boolean) from public,anon;
revoke all on function public.can_delete_task_object(text) from public,anon;
grant execute on function public.can_access_task_object(text,boolean) to authenticated;
grant execute on function public.can_delete_task_object(text) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values ('fellowship-evidence','fellowship-evidence',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf','text/plain'])
  on conflict(id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
create policy task_files_read on storage.objects for select to authenticated
  using (bucket_id = 'fellowship-evidence' and public.can_access_task_object(name,false));
create policy task_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'fellowship-evidence' and public.can_access_task_object(name,true));
-- Los objetos vinculados a evidencias son inmutables; solo se limpian subidas sin vincular.
create policy task_files_cleanup on storage.objects for delete to authenticated
  using (bucket_id = 'fellowship-evidence' and public.can_delete_task_object(name));

create function public.mutate_task(target_project uuid, target_task uuid, operation text, changes jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid(); item public.tasks%rowtype; actor_role public.project_role;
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

-- Solo el servidor de confianza de la SI puede escribir esta revisión.
create function public.record_task_si_review(target_task uuid, expected_revision integer, approved boolean, review_notes text)
returns void language plpgsql security definer set search_path = '' as $$
declare item public.tasks%rowtype; target_project uuid;
begin
  select project_id into target_project from public.tasks where id = target_task;
  perform 1 from public.projects where id = target_project for update;
  select * into item from public.tasks where id = target_task for update;
  if not found or expected_revision is null or item.revision <> expected_revision or item.review_state <> 'si_pending' then raise exception 'STALE_SI_REVIEW'; end if;
  if approved is null or char_length(trim(coalesce(review_notes,''))) < 10 then raise exception 'REASON_REQUIRED'; end if;
  insert into public.task_reviews(task_id,task_revision,stage,approved,notes) values(item.id,item.revision,'si',approved,review_notes);
  update public.tasks set review_state = case when approved then 'leader_pending'::public.task_review_state else 'changes_requested'::public.task_review_state end,
    progress = case when approved then 100 else 95 end, updated_at = now() where id = item.id;
  insert into public.project_events(project_id,actor_id,source,event_type,payload)
    values(item.project_id,null,'si',case when approved then 'task.si_approved' else 'task.si_rejected' end,jsonb_build_object('task_id',item.id));
end;
$$;

create function public.send_project_message(target_project uuid, target_task uuid, message_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  if not public.is_project_member(target_project) then raise exception 'PROJECT_ACCESS_REQUIRED' using errcode = '42501'; end if;
  if target_task is not null and not exists(select 1 from public.tasks where id = target_task and project_id = target_project) then raise exception 'TASK_UNAVAILABLE'; end if;
  insert into public.project_messages(project_id,task_id,author_id,body) values(target_project,target_task,auth.uid(),trim(message_body)) returning id into result_id;
  insert into public.project_events(project_id,actor_id,event_type,payload) values(target_project,auth.uid(),'message.sent',jsonb_build_object('task_id',target_task,'message_id',result_id));
  return result_id;
end;
$$;

revoke all on function public.mutate_task(uuid,uuid,text,jsonb) from public,anon;
grant execute on function public.mutate_task(uuid,uuid,text,jsonb) to authenticated;
revoke all on function public.send_project_message(uuid,uuid,text) from public,anon;
grant execute on function public.send_project_message(uuid,uuid,text) to authenticated;
revoke all on function public.record_task_si_review(uuid,integer,boolean,text) from public,anon,authenticated;
grant execute on function public.record_task_si_review(uuid,integer,boolean,text) to service_role;

do $$
begin
  if exists(select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists(select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'project_events')
  then alter publication supabase_realtime add table public.project_events; end if;
end;
$$;

commit;
