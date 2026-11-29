import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("Clerk conserva aislamiento, invitaciones, archivos y revocación en PostgreSQL", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid; $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb; $$;
    grant usage on schema auth to authenticated,anon;
    grant execute on function auth.uid(),auth.jwt() to authenticated,anon;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text unique,owner uuid references auth.users(id),owner_id text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant select,insert,delete on storage.objects to authenticated;
    insert into auth.users values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','old@example.test',now());
  `);
  const migrations = new URL("../supabase/migrations/", import.meta.url);
  for (const name of (await readdir(migrations)).filter(name => name.endsWith(".sql")).sort()) {
    await db.exec(await readFile(new URL(name, migrations), "utf8"));
  }
  const issuer = "https://test.clerk.accounts.dev";
  async function actor(subject: string, iss = issuer) {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ sub: subject, iss })]);
    await db.exec("set role authenticated");
  }
  async function sync(subject: string, email: string | null, iss = issuer) {
    await db.exec("reset role; set role service_role");
    return (await db.query<{ id: string }>("select public.sync_clerk_user($1,$2,$3) as id", [subject, iss, email])).rows[0].id;
  }
  const leader = await sync("user_leader", "leader@example.test");
  const member = await sync("user_member", "member@example.test");
  const supervisor = await sync("user_supervisor", "supervisor@example.test");
  const outsider = await sync("user_outsider", "outsider@example.test");
  let project: string;

  await t.test("solo el servidor vincula identidades, sin heredar cuentas por correo", async () => {
    assert.equal(await sync("user_leader", "leader@example.test"), leader);
    assert.notEqual(await sync("user_new", "old@example.test"), "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    assert.notEqual(await sync("user_leader", "leader@example.test", "https://other.clerk.accounts.dev"), leader);
    await actor("user_leader");
    assert.equal((await db.query<{ id: string }>("select public.current_app_user_id() as id")).rows[0].id, leader);
    await assert.rejects(db.query("select public.sync_clerk_user('user_fake',$1,'leader@example.test')", [issuer]), /permission denied/);
    await assert.rejects(db.query("select * from public.app_users"), /permission denied/);
    await actor("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "https://old.supabase.co/auth/v1");
    assert.equal((await db.query<{ id: string | null }>("select public.current_app_user_id() as id")).rows[0].id, null);
    await assert.rejects(db.query("select public.create_project('Ataque','Objetivo suficientemente largo.','business')"));
  });
  await t.test("la identidad ligera solo devuelve la cuenta del token y detecta datos antiguos", async () => {
    await actor("user_leader");
    const current = () => db.query<{ id: string; email: string | null; needs_refresh: boolean }>("select * from public.get_app_session_identity()");
    assert.deepEqual((await current()).rows, [{ id: leader, email: "leader@example.test", needs_refresh: false }]);
    await db.exec("reset role");
    await db.query("update public.app_users set clerk_synced_at=now()-interval '10 minutes' where id=$1", [leader]);
    await actor("user_leader");
    assert.equal((await current()).rows[0].needs_refresh, true);
    await sync("user_leader", "leader@example.test");
    await actor("user_leader");
    assert.equal((await current()).rows[0].needs_refresh, false);
    await actor("user_missing");
    assert.deepEqual((await current()).rows, []);
    await actor("user_leader", "https://wrong.clerk.accounts.dev");
    assert.deepEqual((await current()).rows, []);
  });
  await t.test("los roles e invitaciones siguen usando correo verificado y RLS", async () => {
    await actor("user_leader");
    project = (await db.query<{ id: string }>("select public.create_project('Proyecto Clerk','Entregar un resultado verificable en equipo.','business') as id")).rows[0].id;
    const invite = async (email: string, role: string) => (await db.query<{ token: string }>("select * from public.create_project_invitation($1,$2,$3)", [project, email, role])).rows[0].token;
    const token = await invite("member@example.test", "member");
    const supToken = await invite("supervisor@example.test", "supervisor");
    await sync("user_member", null);
    await actor("user_member");
    await assert.rejects(db.query("select public.accept_project_invitation($1)", [token]), /EMAIL_CONFIRMATION_REQUIRED/);
    await sync("user_member", "member@example.test");
    await db.exec("reset role");
    await db.query("update public.app_users set clerk_synced_at=now()-interval '2 minutes' where id=$1", [member]);
    await actor("user_member");
    await assert.rejects(db.query("select public.accept_project_invitation($1)", [token]), /IDENTITY_REFRESH_REQUIRED/);
    await sync("user_member", "member@example.test");
    await actor("user_member");
    await db.query("select public.accept_project_invitation($1)", [token]);
    await actor("user_supervisor");
    await db.query("select public.accept_project_invitation($1)", [supToken]);
    await actor("user_outsider");
    assert.equal((await db.query("select id from public.projects")).rows.length, 0);
    await assert.rejects(db.query("select public.mutate_task($1,null,'create','{}')", [project]), /PROJECT_ACCESS_REQUIRED/);
    await actor("user_member");
    await assert.rejects(db.query("select public.set_project_approval($1,'leader')", [project]), /LEADER_REQUIRED/);
  });
  await t.test("Storage acepta el propietario Clerk y solo permite limpiar archivos sin vincular", async () => {
    await actor("user_leader");
    const task = (await db.query<{ id: string }>("select public.mutate_task($1,null,'create',$2::jsonb) as id", [project, JSON.stringify({ title: "Entregar documento", acceptance_criteria: "Documento completo y comprobable.", evidence_requirements: "Documento PDF", assignee_id: member, due_date: "2027-01-10", estimated_hours: 2 })])).rows[0].id;
    const path = `${project}/${task}/${member}/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.pdf`;
    await actor("user_member");
    await db.query("insert into storage.objects(bucket_id,name,owner_id) values('fellowship-evidence',$1,'user_member')", [path]);
    await actor("user_outsider");
    assert.equal((await db.query("select * from storage.objects")).rows.length, 0);
    await actor("user_member");
    await db.query("select public.mutate_task($1,$2,'evidence',$3::jsonb)", [project, task, JSON.stringify({ revision: 1, label: "Documento", storage_path: path, file_name: "doc.pdf" })]);
    assert.equal((await db.query("delete from storage.objects returning id")).rows.length, 0);
    await db.exec("reset role; set role service_role");
    assert.deepEqual((await db.query("select * from public.clerk_account_files($1)", [member])).rows, []);
  });
  await t.test("borrado de cuenta invalida tokens anteriores y no deja revisiones sin supervisor", async () => {
    await actor("user_leader");
    await db.query("select public.set_project_approval($1,'supervisor')", [project]);
    await actor("user_supervisor");
    await assert.rejects(db.query("select public.delete_clerk_user('user_leader',$1)", [issuer]), /permission denied/);
    await assert.rejects(db.query("select public.delete_my_account('BORRAR MI CUENTA')"), /permission denied/);
    await db.exec("reset role; set role service_role");
    await db.query("select public.delete_clerk_user('user_supervisor',$1)", [issuer]);
    await db.query("select public.delete_clerk_user('user_supervisor',$1)", [issuer]);
    await assert.rejects(sync("user_supervisor", "supervisor@example.test"), /ACCOUNT_DELETED/);
    await actor("user_supervisor");
    assert.deepEqual((await db.query("select * from public.get_app_session_identity()")).rows, []);
    assert.equal((await db.query("select id from public.projects")).rows.length, 0);
    await actor("user_leader");
    assert.equal((await db.query<{ mode: string }>("select final_approval as mode from public.projects where id=$1", [project])).rows[0].mode, "leader");
    assert.notEqual(outsider, supervisor);
  });
  await t.test("la limpieza exige retirar archivos privados con owner_id de Clerk", async () => {
    const person = await sync("user_solo", "solo@example.test");
    await actor("user_solo");
    const singleProject = (await db.query<{ id: string }>("select public.create_project('Proyecto individual','Un entregable para una sola persona.','academic') as id")).rows[0].id;
    const task = (await db.query<{ id: string }>("select public.mutate_task($1,null,'create',$2::jsonb) as id", [singleProject, JSON.stringify({ title: "Preparar evidencia", acceptance_criteria: "Documento que satisface los requisitos.", evidence_requirements: "Archivo PDF", assignee_id: person, due_date: "2027-01-10", estimated_hours: 2 })])).rows[0].id;
    const path = `${singleProject}/${task}/${person}/cccccccc-cccc-4ccc-8ccc-cccccccccccc.pdf`;
    await db.query("insert into storage.objects(bucket_id,name,owner_id) values('fellowship-evidence',$1,'user_solo')", [path]);
    await db.exec("reset role; set role service_role");
    assert.deepEqual((await db.query("select * from public.clerk_account_files($1)", [person])).rows, [{ bucket_id: "fellowship-evidence", name: path }]);
    await assert.rejects(db.query("select public.delete_clerk_user('user_solo',$1)", [issuer]), /ACCOUNT_FILES_REMAIN/);
    await db.exec("reset role");
    await db.query("delete from storage.objects where name=$1", [path]);
    await db.exec("set role service_role");
    await db.query("select public.delete_clerk_user('user_solo',$1)", [issuer]);
    assert.equal((await db.query("select id from public.projects where id=$1", [singleProject])).rows.length, 0);
  });
  await t.test("al salir el líder se transfiere el archivo al identificador Clerk del sucesor", async () => {
    await db.exec("reset role; set role service_role");
    await db.query("select public.delete_clerk_user('user_leader',$1)", [issuer]);
    await actor("user_member");
    assert.equal((await db.query<{ role: string }>("select role from public.project_members where project_id=$1 and user_id=$2", [project, member])).rows[0].role, "leader");
    assert.equal((await db.query<{ owner_id: string }>("select owner_id from storage.objects")).rows[0].owner_id, "user_member");
    await actor("user_leader");
    assert.equal((await db.query("select id from public.projects")).rows.length, 0);
  });
});
