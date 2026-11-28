import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("el borrado de cuentas respeta identidad, proyectos compartidos, archivos e historial", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid; $$;
    grant usage on schema auth to authenticated,anon; grant execute on function auth.uid() to authenticated,anon;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text unique,owner uuid references auth.users(id),owner_id text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant select,insert,delete on storage.objects to authenticated;
  `);
  for (const name of ["202611280001_foundation.sql", "202611280002_project_team.sql", "202611280003_execution.sql", "202611280004_si.sql", "202611280005_account_deletion.sql"]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), "utf8"));
  }
  async function actor(id: string | null) {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id ?? ""]);
    await db.exec(id ? "set role authenticated" : "set role anon");
  }
  async function person() {
    const id = randomUUID();
    await db.exec("reset role");
    await db.query("insert into auth.users values($1,$2,now())", [id, `${id}@example.test`]);
    await db.query("insert into public.profiles(id,full_name) values($1,'Nombre privado')", [id]);
    return id;
  }
  async function project(leader: string, member?: string) {
    await actor(leader);
    const { rows } = await db.query<{ id: string }>("select public.create_project('Proyecto verificable','Crear un resultado verificable para el equipo.','business') as id");
    const id = rows[0].id;
    await db.exec("reset role");
    if (member) await db.query("insert into public.project_members(project_id,user_id,role) values($1,$2,'member')", [id, member]);
    return id;
  }
  async function task(projectId: string, assignee: string) {
    await db.exec("reset role");
    return (await db.query<{ id: string }>(`insert into public.tasks(project_id,title,acceptance_criteria,evidence_requirements,assignee_id,due_date,estimated_hours)
      values($1,'Entregar resultado','Resultado cumple todos los requisitos.','Documento PDF',$2,'2027-01-10',8) returning id`, [projectId, assignee])).rows[0].id;
  }
  const remove = () => db.query("select public.delete_my_account('BORRAR MI CUENTA')");

  await t.test("exige sesión y confirmación exacta; no admite elegir otra cuenta", async () => {
    const id = await person();
    await actor(null);
    await assert.rejects(remove(), /permission denied/);
    await actor(id);
    await assert.rejects(db.query("select public.delete_my_account('borrar')"), /ACCOUNT_CONFIRMATION_REQUIRED/);
    await assert.rejects(db.query("select public.delete_my_account('BORRAR MI CUENTA',$1::uuid)", [id]), /does not exist/);
    await db.exec("reset role");
    assert.equal((await db.query("select id from auth.users where id=$1", [id])).rows.length, 1);
  });

  await t.test("borra perfil y proyectos individuales con todas sus dependencias", async () => {
    const id = await person(); const other = await person();
    const projectId = await project(id); const taskId = await task(projectId, id);
    await db.query("insert into public.project_messages(project_id,task_id,author_id,body) values($1,$2,$3,'Mensaje propio')", [projectId, taskId, id]);
    await db.query("insert into public.task_evidence(task_id,submitted_by,label,url) values($1,$2,'Documento','https://example.test/file')", [taskId, id]);
    await actor(id); await remove(); await db.exec("reset role");
    assert.equal((await db.query("select id from auth.users where id=$1", [id])).rows.length, 0);
    assert.equal((await db.query("select id from public.profiles where id=$1", [id])).rows.length, 0);
    assert.equal((await db.query("select id from public.projects where id=$1", [projectId])).rows.length, 0);
    assert.equal((await db.query("select id from auth.users where id=$1", [other])).rows.length, 1);
  });

  await t.test("transfiere liderazgo y archivos compartidos; invalida revisiones pendientes y elimina acceso con tokens anteriores", async () => {
    const leader = await person(); const member = await person();
    const projectId = await project(leader, member); const taskId = await task(projectId, leader);
    await db.query("update public.tasks set review_state='si_pending' where id=$1", [taskId]);
    await db.query("insert into storage.objects(bucket_id,name,owner,owner_id) values('fellowship-evidence',$1,$2,$3)", [`${projectId}/${taskId}/file.pdf`, leader, leader]);
    await actor(leader);
    assert.deepEqual((await db.query("select * from public.account_deletion_files()")).rows, []);
    await remove();
    assert.equal((await db.query("select id from public.projects")).rows.length, 0);
    await assert.rejects(db.query("select public.create_project('Otro proyecto','Objetivo suficientemente largo.','business')"));
    await actor(member);
    assert.equal((await db.query<{ role: string }>("select role from public.project_members where user_id=$1", [member])).rows[0].role, "leader");
    assert.deepEqual((await db.query("select assignee_id,revision,review_state from public.tasks where id=$1", [taskId])).rows, [{ assignee_id: null, revision: 2, review_state: "working" }]);
    await db.exec("reset role");
    assert.equal((await db.query<{ owner_id: string }>("select owner_id from storage.objects where name=$1", [`${projectId}/${taskId}/file.pdf`])).rows[0].owner_id, member);
  });

  await t.test("conserva mensajes y revisiones terminadas de una persona eliminada sin su perfil", async () => {
    const leader = await person(); const member = await person();
    const projectId = await project(leader, member); const taskId = await task(projectId, member);
    await db.query("update public.tasks set status='done',review_state='approved',progress=100 where id=$1", [taskId]);
    await db.query("insert into public.task_reviews(task_id,task_revision,stage,actor_id,approved,notes) values($1,1,'leader',$2,true,'Revisión histórica')", [taskId, member]);
    await db.query("insert into public.project_messages(project_id,author_id,body) values($1,$2,'Aportación compartida')", [projectId, member]);
    await actor(member); await remove(); await actor(leader);
    assert.equal((await db.query<{ author_id: string | null }>("select author_id from public.project_messages where project_id=$1", [projectId])).rows[0].author_id, null);
    assert.equal((await db.query<{ actor_id: string | null }>("select actor_id from public.task_reviews where task_id=$1", [taskId])).rows[0].actor_id, null);
    assert.equal((await db.query<{ status: string }>("select status from public.tasks where id=$1", [taskId])).rows[0].status, "done");
    await assert.rejects(db.query("update public.tasks set status='done' where id=$1", [taskId]), /permission denied/);
  });

  await t.test("los archivos individuales bloquean el borrado hasta retirarlos mediante Storage", async () => {
    const id = await person(); const projectId = await project(id); const taskId = await task(projectId, id);
    const name = `${projectId}/${taskId}/file.pdf`;
    await db.query("insert into storage.objects(bucket_id,name,owner,owner_id) values('fellowship-evidence',$1,$2,$3)", [name, id, id]);
    await actor(id);
    assert.deepEqual((await db.query("select * from public.account_deletion_files()")).rows, [{ bucket_id: "fellowship-evidence", name }]);
    await assert.rejects(remove(), /ACCOUNT_FILES_REMAIN/);
    await db.exec("reset role");
    assert.equal((await db.query("select id from auth.users where id=$1", [id])).rows.length, 1);
    await db.query("delete from storage.objects where name=$1", [name]);
    await actor(id); await remove();
  });
});
