-- Ejecutar únicamente en una instancia de desarrollo con la migración aplicada.
-- Toda la prueba se revierte al terminar. Ante un fallo, ejecutar ROLLBACK.
begin;
insert into auth.users(id, email) values
 ('11111111-1111-4111-8111-111111111111', 'access-test-a@example.test'),
 ('22222222-2222-4222-8222-222222222222', 'access-test-b@example.test');

set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select public.create_project('Proyecto de prueba', 'Verificar el aislamiento entre las cuentas del equipo.', 'academic');
insert into public.profiles(id, full_name) values (auth.uid(), 'Cuenta de prueba');
do $$
begin
 if (select count(*) from public.projects) <> 1 then raise exception 'El creador no ve su proyecto'; end if;
 if (select count(*) from public.project_members where role = 'leader') <> 1 then raise exception 'No se creó la membresía'; end if;
 if (select count(*) from public.project_events) <> 1 then raise exception 'No se registró la apertura'; end if;
 begin
  update public.project_members set role = 'supervisor';
  raise exception 'Se permitió alterar una membresía directamente';
 exception when insufficient_privilege then null;
 end;
end;
$$;

select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
do $$
begin
 if exists (select 1 from public.projects) then raise exception 'Se filtró un proyecto ajeno'; end if;
 if exists (select 1 from public.project_members) then raise exception 'Se filtraron membresías ajenas'; end if;
 if exists (select 1 from public.project_events) then raise exception 'Se filtraron eventos ajenos'; end if;
 if exists (select 1 from public.profiles) then raise exception 'Se filtró un perfil ajeno'; end if;
 update public.profiles set full_name = 'Cambio indebido' where id = '11111111-1111-4111-8111-111111111111';
 if found then raise exception 'Se permitió modificar un perfil ajeno'; end if;
end;
$$;

reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$
begin
 begin
  perform public.create_project('Acceso anónimo', 'Esta operación debe ser rechazada por los permisos.', 'business');
  raise exception 'Se permitió crear un proyecto anónimo';
 exception when insufficient_privilege then null;
 end;
end;
$$;
rollback;
