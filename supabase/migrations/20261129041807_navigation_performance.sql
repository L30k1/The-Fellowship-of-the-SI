begin;
-- This is a freshness timestamp for profile/email data, not a session cache.
-- Clerk still verifies every request; PostgreSQL still checks the live mapping
-- and project membership for every operation.
alter table public.app_users add column clerk_synced_at timestamptz not null default '-infinity';
alter table public.app_users alter column clerk_synced_at set default now();

create function public.get_app_session_identity()
returns table(id uuid,email text,needs_refresh boolean)
language sql stable security definer set search_path = '' as $$
  select u.id,u.email,u.clerk_synced_at < now()-interval '5 minutes'
  from public.app_users u
  where u.clerk_user_id=(auth.jwt()->>'sub') and u.clerk_issuer=(auth.jwt()->>'iss');
$$;
revoke all on function public.get_app_session_identity() from public,anon;
grant execute on function public.get_app_session_identity() to authenticated;

create or replace function public.sync_clerk_user(clerk_id text,clerk_issuer text,verified_email text)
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
      set email=excluded.email,email_confirmed_at=excluded.email_confirmed_at,clerk_synced_at=now()
    returning id into result_id;
  return result_id;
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
  if not exists(select 1 from public.app_users where id=actor and clerk_synced_at > now()-interval '1 minute') then
    raise exception 'IDENTITY_REFRESH_REQUIRED' using errcode='42501';
  end if;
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
-- Match the latest-run and pending-plan queries without scanning all kinds.
create index si_runs_by_context on public.si_runs(project_id,task_id,created_at desc);
create index si_pending_plans on public.si_runs(project_id,created_at desc)
  where task_id is null and kind='plan' and status in ('queued','running','completed');
commit;
