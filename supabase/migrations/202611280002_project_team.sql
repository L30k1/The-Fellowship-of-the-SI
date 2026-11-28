begin;

create function public.is_project_leader(target_project uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.project_members
    where project_id = target_project and user_id = auth.uid() and role = 'leader'
  );
$$;
revoke all on function public.is_project_leader(uuid) from public, anon;
grant execute on function public.is_project_leader(uuid) to authenticated;

create function public.shares_project(target_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.project_members viewer
    join public.project_members teammate on teammate.project_id = viewer.project_id
    where viewer.user_id = auth.uid() and teammate.user_id = target_user
  );
$$;
revoke all on function public.shares_project(uuid) from public, anon;
grant execute on function public.shares_project(uuid) to authenticated;
create policy profile_read_teammate on public.profiles for select to authenticated
  using (public.shares_project(id));

create table public.project_invitations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  email text not null check (
    email = lower(trim(email)) and char_length(email) between 3 and 254
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  role public.project_role not null check (role in ('supervisor', 'member')),
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id),
  revoked_at timestamptz,
  check ((accepted_at is null) = (accepted_by is null)),
  check (accepted_at is null or revoked_at is null)
);
create unique index one_pending_invitation on public.project_invitations(project_id, email)
  where accepted_at is null and revoked_at is null;
create index invitations_by_project on public.project_invitations(project_id, created_at);
alter table public.project_invitations enable row level security;
revoke all on public.project_invitations from anon, authenticated;
-- Los hashes no se exponen mediante la API de lectura, ni al líder.
grant select (id, project_id, email, role, created_by, created_at, expires_at, accepted_at, revoked_at)
  on public.project_invitations to authenticated;
create policy invitation_read_leader on public.project_invitations for select to authenticated
  using (public.is_project_leader(project_id));

create function public.create_project_invitation(
  target_project uuid, invite_email text, invite_role public.project_role
)
returns table (invitation_id uuid, token text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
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
    select 1 from public.project_members m join auth.users u on u.id = m.user_id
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

create function public.revoke_project_invitation(target_invitation uuid)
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
      values (target_project, auth.uid(), 'invitation.revoked', jsonb_build_object('invitation_id', target_invitation));
  end if;
end;
$$;

create function public.accept_project_invitation(invitation_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  actor_email text;
  target_project uuid;
  invitation public.project_invitations%rowtype;
begin
  if actor is null then raise exception 'SESSION_REQUIRED' using errcode = '42501'; end if;
  select lower(email) into actor_email from auth.users where id = actor and email_confirmed_at is not null;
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

create function public.set_project_member_role(target_project uuid, target_user uuid, new_role public.project_role)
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
    values (target_project, auth.uid(), 'member.role_changed',
      jsonb_build_object('user_id', target_user, 'previous_role', previous_role, 'role', new_role));
end;
$$;

create function public.set_project_approval(target_project uuid, approval public.approval_mode)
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
    values (target_project, auth.uid(), 'project.approval_changed', jsonb_build_object('previous_mode', previous_mode, 'mode', approval));
end;
$$;

revoke all on function public.create_project_invitation(uuid, text, public.project_role) from public, anon;
revoke all on function public.revoke_project_invitation(uuid) from public, anon;
revoke all on function public.accept_project_invitation(text) from public, anon;
revoke all on function public.set_project_member_role(uuid, uuid, public.project_role) from public, anon;
revoke all on function public.set_project_approval(uuid, public.approval_mode) from public, anon;
grant execute on function public.create_project_invitation(uuid, text, public.project_role) to authenticated;
grant execute on function public.revoke_project_invitation(uuid) to authenticated;
grant execute on function public.accept_project_invitation(text) to authenticated;
grant execute on function public.set_project_member_role(uuid, uuid, public.project_role) to authenticated;
grant execute on function public.set_project_approval(uuid, public.approval_mode) to authenticated;

commit;
