begin;

create table public.si_runs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  task_id uuid,
  task_revision integer,
  requested_by uuid not null references auth.users(id),
  kind text not null check (kind in ('plan','assign','summary','unblock','audit','review')),
  status text not null default 'queued' check (status in ('queued','running','completed','failed','applied')),
  result jsonb,
  input_manifest jsonb not null default '{}',
  applied_changes jsonb,
  error_message text,
  attempts integer not null default 0,
  lease_token uuid,
  lease_until timestamptz,
  model text,
  usage_tokens integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key(project_id,task_id) references public.tasks(project_id,id)
);
create index si_runs_by_project on public.si_runs(project_id,created_at desc);
alter table public.si_runs enable row level security;
revoke all on public.si_runs from anon,authenticated;
grant select (id,project_id,task_id,task_revision,requested_by,kind,status,result,input_manifest,applied_changes,error_message,attempts,created_at,updated_at)
  on public.si_runs to authenticated;
grant select on public.projects,public.project_members,public.profiles,public.tasks,public.task_evidence,public.task_reviews,public.project_messages to service_role;
create policy si_runs_read_team on public.si_runs for select to authenticated using(public.is_project_member(project_id));

create function public.request_si_run(target_project uuid,target_task uuid,run_kind text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor_role public.project_role; item public.tasks%rowtype; existing_id uuid; new_id uuid;
begin
  perform 1 from public.projects where id = target_project for update;
  select role into actor_role from public.project_members where project_id = target_project and user_id = auth.uid();
  if actor_role is null then raise exception 'PROJECT_ACCESS_REQUIRED' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
  if run_kind not in ('plan','assign','summary','unblock','audit','review') or run_kind is null then raise exception 'INVALID_SI_REQUEST'; end if;
  if run_kind in ('plan','assign') and actor_role <> 'leader' then raise exception 'LEADER_REQUIRED' using errcode = '42501'; end if;
  if target_task is not null then
    select * into item from public.tasks where id = target_task and project_id = target_project;
    if not found then raise exception 'TASK_UNAVAILABLE'; end if;
  end if;
  if run_kind in ('review','unblock') and target_task is null then raise exception 'TASK_UNAVAILABLE'; end if;
  if run_kind = 'review' and (item.review_state <> 'si_pending' or (actor_role <> 'leader' and item.assignee_id <> auth.uid())) then
    raise exception 'REVIEW_NOT_ALLOWED' using errcode = '42501';
  end if;
  if run_kind = 'unblock' and item.status <> 'blocked' then raise exception 'TASK_NOT_BLOCKED'; end if;
  select id into existing_id from public.si_runs where project_id = target_project and task_id is not distinct from target_task
    and kind = run_kind and status in ('queued','running')
    and (run_kind <> 'review' or task_revision = item.revision) order by created_at desc limit 1;
  if existing_id is not null then return existing_id; end if;
  if (select count(*) from public.si_runs where project_id = target_project and created_at > now()-interval '24 hours') >= 50 then raise exception 'SI_DAILY_LIMIT'; end if;
  if (select count(*) from public.si_runs where requested_by = auth.uid() and created_at > now()-interval '1 minute') >= 5 then raise exception 'SI_RATE_LIMIT'; end if;
  insert into public.si_runs(project_id,task_id,task_revision,requested_by,kind)
    values(target_project,target_task,item.revision,auth.uid(),run_kind) returning id into new_id;
  insert into public.project_events(project_id,actor_id,event_type,payload)
    values(target_project,auth.uid(),'si.requested',jsonb_build_object('run_id',new_id,'kind',run_kind,'task_id',target_task));
  return new_id;
end;
$$;

create function public.claim_si_run(target_run uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare item public.si_runs%rowtype;
begin
  select * into item from public.si_runs where id = target_run for update;
  if item.status = 'running' and item.lease_until <= now() and item.attempts >= 3 then
    update public.si_runs set status = 'failed',error_message = 'Se agotaron los intentos de procesamiento. Crea una solicitud nueva.',lease_token = null,lease_until = null,updated_at = now() where id = item.id;
    return null;
  end if;
  if not found or item.status in ('completed','applied') or item.attempts >= 3
    or (item.status = 'running' and item.lease_until > now()) then return null; end if;
  update public.si_runs set status = 'running',attempts = attempts+1,lease_token = gen_random_uuid(),
    lease_until = now()+interval '5 minutes',error_message = null,updated_at = now()
    where id = item.id returning * into item;
  return to_jsonb(item);
end;
$$;

create function public.mark_si_unavailable(target_run uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.si_runs set status = 'failed',attempts = 3,lease_token = null,lease_until = null,
    error_message = 'El servidor no pudo iniciar la SI. Revisa las credenciales de Render y crea una solicitud nueva.',updated_at = now()
    where id = target_run and (requested_by = auth.uid() or public.is_project_leader(project_id))
      and (status = 'queued' or (status = 'running' and lease_until <= now()));
end;
$$;

create function public.retry_si_run(target_run uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.si_runs set status = 'queued',error_message = null,updated_at = now()
    where id = target_run and (requested_by = auth.uid() or public.is_project_leader(project_id))
      and status = 'failed' and attempts < 3;
end;
$$;

create function public.finish_si_run(target_run uuid,expected_lease uuid,run_result jsonb,manifest jsonb,failure_message text,used_model text,token_count integer)
returns void language plpgsql security definer set search_path = '' as $$
declare item public.si_runs%rowtype; current_task public.tasks%rowtype; target_project uuid; failure text;
begin
  select project_id into target_project from public.si_runs where id = target_run;
  perform 1 from public.projects where id = target_project for update;
  select * into item from public.si_runs where id = target_run for update;
  if not found or item.status <> 'running' or item.lease_token is distinct from expected_lease or item.lease_until < now() then raise exception 'SI_LEASE_EXPIRED'; end if;
  failure := nullif(left(failure_message,500),'');
  if failure is null and (run_result is null or jsonb_typeof(run_result) <> 'object') then raise exception 'INVALID_SI_RESULT'; end if;
  if failure is null and item.kind = 'review' then
    select * into current_task from public.tasks where id = item.task_id;
    if current_task.revision is distinct from item.task_revision or current_task.review_state <> 'si_pending' then
      failure := 'La entrega cambió durante la revisión. Envía la versión actual para revisarla.';
    else
      perform public.record_task_si_review(item.task_id,item.task_revision,(run_result->'review'->>'approved')::boolean,run_result->'review'->>'notes');
    end if;
  end if;
  update public.si_runs set status = case when failure is null then 'completed' else 'failed' end,
    result = case when failure is null then run_result else null end,input_manifest = coalesce(manifest,'{}'),
    error_message = failure,model = used_model,usage_tokens = token_count,lease_token = null,lease_until = null,updated_at = now() where id = item.id;
  insert into public.project_events(project_id,actor_id,source,event_type,payload)
    values(item.project_id,null,'si',case when failure is null then 'si.completed' else 'si.failed' end,jsonb_build_object('run_id',item.id,'kind',item.kind,'task_id',item.task_id));
end;
$$;

create function public.apply_si_run(target_run uuid,amended_tasks jsonb default null)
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
    values(target_project,auth.uid(),'si.proposal_applied',jsonb_build_object('run_id',item.id,'kind',item.kind));
end;
$$;

revoke all on function public.request_si_run(uuid,uuid,text) from public,anon;
revoke all on function public.apply_si_run(uuid,jsonb) from public,anon;
grant execute on function public.request_si_run(uuid,uuid,text) to authenticated;
grant execute on function public.apply_si_run(uuid,jsonb) to authenticated;
revoke all on function public.mark_si_unavailable(uuid) from public,anon;
grant execute on function public.mark_si_unavailable(uuid) to authenticated;
revoke all on function public.retry_si_run(uuid) from public,anon;
grant execute on function public.retry_si_run(uuid) to authenticated;
revoke all on function public.claim_si_run(uuid) from public,anon,authenticated;
revoke all on function public.finish_si_run(uuid,uuid,jsonb,jsonb,text,text,integer) from public,anon,authenticated;
grant execute on function public.claim_si_run(uuid) to service_role;
grant execute on function public.finish_si_run(uuid,uuid,jsonb,jsonb,text,text,integer) to service_role;

commit;
