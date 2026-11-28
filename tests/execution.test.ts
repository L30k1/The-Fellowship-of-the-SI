import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { taskSchema, progressSchema, evidenceSchema, reviewSchema } from "../src/modules/tasks/schemas";

test("validación de tareas, bloqueos y evidencias", () => {
  assert.equal(progressSchema.safeParse({ status: "done", progress: 100, block_reason: "" }).success, false);
  assert.equal(progressSchema.safeParse({ status: "blocked", progress: 30, block_reason: "" }).success, false);
  assert.equal(evidenceSchema.safeParse({ label: "Commit", url: "javascript:alert(1)" }).success, false);
  assert.equal(evidenceSchema.safeParse({ label: "Commit", url: "https://user:password@example.test/path" }).success, false);
  assert.equal(evidenceSchema.safeParse({ label: "Commit", url: "https://example.test/commit/123" }).success, true);
  assert.equal(reviewSchema.safeParse({ approved: "false", notes: "" }).success, false);
  assert.equal(taskSchema.safeParse({ title: "Actividad", description: "", acceptance_criteria: "Criterios claros de aceptación", evidence_requirements: "Un documento PDF", assignee_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", due_date: "2026-02-30", estimated_hours: 8 }).success, false);
});

test("flujo de ejecución y entregables con permisos reales de PostgreSQL", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const users = {
    leader: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", member: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    supervisor: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", outsider: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    reader: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  };
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin;
    create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid; $$;
    grant usage on schema auth to authenticated,anon; grant execute on function auth.uid() to authenticated,anon;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text unique);
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant select,insert,delete on storage.objects to authenticated;
  `);
  for (const migration of ["202611280001_foundation.sql", "202611280002_project_team.sql", "202611280003_execution.sql"]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${migration}`, import.meta.url), "utf8"));
  }
  for (const [name, id] of Object.entries(users)) await db.query("insert into auth.users values($1,$2,now())", [id, `${name}@example.test`]);
  async function actor(name: keyof typeof users) {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [users[name]]);
    await db.exec("set role authenticated");
  }
  async function fixture(supervisor = false) {
    await actor("leader");
    const { rows } = await db.query<{ id: string }>("select public.create_project('Entrega de equipo','Construir el resultado con evidencias y revisiones verificables.','business') as id");
    const id = rows[0].id;
    await db.exec("reset role");
    for (const name of ["member", "reader", ...(supervisor ? ["supervisor"] : [])] as (keyof typeof users)[]) {
      await db.query("insert into public.project_members(project_id,user_id,role) values($1,$2,$3)", [id, users[name], name === "supervisor" ? "supervisor" : "member"]);
    }
    await actor("leader");
    return id;
  }
  const definition = { title: "Preparar el entregable", description: "Descripción del resultado.", acceptance_criteria: "El resultado satisface todos los requisitos acordados.", evidence_requirements: "Un PDF o enlace al repositorio.", assignee_id: users.member, due_date: "2027-01-10", estimated_hours: 8 };
  async function row(taskId: string) {
    return (await db.query<{ revision: number; status: string; review_state: string; progress: number }>("select revision,status,review_state,progress from public.tasks where id=$1", [taskId])).rows[0];
  }
  async function mutate(projectId: string, taskId: string | null, operation: string, changes: Record<string, unknown> = {}) {
    const revision = taskId ? (await row(taskId))?.revision ?? 1 : undefined;
    const { rows } = await db.query<{ id: string }>("select public.mutate_task($1,$2,$3,$4::jsonb) as id", [projectId, taskId, operation, JSON.stringify({ revision, ...changes })]);
    return rows[0].id;
  }
  async function createTask(projectId: string) { await actor("leader"); return mutate(projectId, null, "create", definition); }
  async function submit(projectId: string, taskId: string) {
    await actor("member");
    await mutate(projectId, taskId, "evidence", { label: "Versión verificable", url: "https://example.test/entregable" });
    await mutate(projectId, taskId, "submit");
    return (await row(taskId)).revision;
  }
  async function si(taskId: string, revision: number | null, approved = true) {
    await db.exec("reset role; set role service_role");
    await db.query("select public.record_task_si_review($1,$2,$3,$4)", [taskId, revision, approved, "Observaciones técnicas de la entrega y sus requisitos."]);
  }

  await t.test("solo el líder define y asigna tareas; otras cuentas no acceden", async () => {
    const projectId = await fixture(); const taskId = await createTask(projectId);
    await actor("member");
    await assert.rejects(mutate(projectId, null, "create", definition), /LEADER_REQUIRED/);
    await assert.rejects(db.query("update public.tasks set status='done' where id=$1", [taskId]), /permission denied/);
    await actor("leader");
    await assert.rejects(mutate(projectId, null, "create", { ...definition, assignee_id: users.outsider }), /ASSIGNEE_REQUIRED/);
    await actor("outsider");
    assert.equal((await db.query("select id from public.tasks where id=$1", [taskId])).rows.length, 0);
    await assert.rejects(mutate(projectId, taskId, "progress", { status: "in_progress", progress: 10 }), /PROJECT_ACCESS_REQUIRED/);
    await actor("reader");
    await assert.rejects(mutate(projectId, taskId, "progress", { status: "in_progress", progress: 10 }), /TASK_OWNER_REQUIRED/);
  });

  await t.test("bloqueos, evidencias y versiones impiden saltarse el flujo", async () => {
    const projectId = await fixture(); const taskId = await createTask(projectId); await actor("member");
    await assert.rejects(mutate(projectId, taskId, "submit"), /EVIDENCE_REQUIRED/);
    await assert.rejects(mutate(projectId, taskId, "progress", { status: "done", progress: 100 }), /INVALID_PROGRESS/);
    const oldRevision = (await row(taskId)).revision;
    await mutate(projectId, taskId, "progress", { status: "blocked", progress: 25, block_reason: "Falta acceso al repositorio del equipo." });
    await assert.rejects(mutate(projectId, taskId, "progress", { revision: oldRevision, status: "in_progress", progress: 30 }), /TASK_CHANGED/);
    await assert.rejects(mutate(projectId, taskId, "submit"), /TASK_BLOCKED/);
    await mutate(projectId, taskId, "progress", { status: "in_progress", progress: 75 });
    await submit(projectId, taskId);
    assert.equal((await row(taskId)).review_state, "si_pending");
    await assert.rejects(mutate(projectId, taskId, "progress", { status: "in_progress", progress: 90 }), /TASK_UNDER_REVIEW/);
    await assert.rejects(db.query("select public.record_task_si_review($1,1,true,'Revisión inventada')", [taskId]), /permission denied/);
    await actor("leader");
    await assert.rejects(mutate(projectId, taskId, "review", { approved: true, notes: "" }), /REVIEW_NOT_ALLOWED/);
  });

  await t.test("la SI solo revisa la versión vigente y el líder cierra después", async () => {
    const projectId = await fixture(); const taskId = await createTask(projectId); const revision = await submit(projectId, taskId);
    await assert.rejects(si(taskId, null), /STALE_SI_REVIEW/);
    await assert.rejects(si(taskId, revision - 1), /STALE_SI_REVIEW/);
    await si(taskId, revision);
    await actor("leader");
    assert.equal((await row(taskId)).review_state, "leader_pending");
    await mutate(projectId, taskId, "review", { approved: true, notes: "La entrega cumple con los requisitos." });
    assert.equal((await row(taskId)).status, "done");
    await actor("member");
    await assert.rejects(mutate(projectId, taskId, "evidence", { label: "Cambio posterior", url: "https://example.test/otra" }), /TASK_FINISHED/);
  });

  await t.test("el supervisor tiene la revisión final y la configuración se fija al enviar", async () => {
    const projectId = await fixture(true); const taskId = await createTask(projectId);
    await db.query("select public.set_project_approval($1,'supervisor')", [projectId]);
    const revision = await submit(projectId, taskId);
    await si(taskId, revision);
    await actor("supervisor");
    await assert.rejects(mutate(projectId, taskId, "review", { approved: true, notes: "" }), /REVIEW_NOT_ALLOWED/);
    await actor("leader");
    await db.query("select public.set_project_approval($1,'leader')", [projectId]);
    await mutate(projectId, taskId, "review", { approved: true, notes: "Revisión operativa completa." });
    assert.equal((await row(taskId)).review_state, "supervisor_pending");
    await assert.rejects(mutate(projectId, taskId, "review", { approved: true, notes: "" }), /REVIEW_NOT_ALLOWED/);
    await actor("supervisor");
    await mutate(projectId, taskId, "review", { approved: true, notes: "Aceptación final del resultado." });
    assert.equal((await row(taskId)).status, "done");
  });

  await t.test("rechazar o reabrir exige revisiones nuevas y conserva el historial", async () => {
    const projectId = await fixture(); const taskId = await createTask(projectId); const firstRevision = await submit(projectId, taskId);
    await si(taskId, firstRevision, false);
    await actor("member");
    assert.equal((await row(taskId)).review_state, "changes_requested");
    await mutate(projectId, taskId, "submit");
    const secondRevision = (await row(taskId)).revision;
    await si(taskId, secondRevision);
    await actor("leader");
    await mutate(projectId, taskId, "review", { approved: false, notes: "Falta documentar el resultado de las pruebas." });
    await actor("member"); await mutate(projectId, taskId, "submit");
    const thirdRevision = (await row(taskId)).revision;
    await actor("leader");
    await mutate(projectId, taskId, "edit", { ...definition, title: "Entrega con requisitos actualizados" });
    await assert.rejects(si(taskId, thirdRevision), /STALE_SI_REVIEW/);
    await actor("leader");
    assert.equal((await row(taskId)).review_state, "working");
    assert.equal((await db.query("select id from public.task_reviews where task_id=$1", [taskId])).rows.length, 3);
  });

  await t.test("archivos privados: adjuntar bloquea su borrado y otras cuentas no los ven", async () => {
    const projectId = await fixture(); const taskId = await createTask(projectId); await actor("member");
    const path = `${projectId}/${taskId}/${users.member}/ffffffff-ffff-4fff-8fff-ffffffffffff.pdf`;
    await db.query("insert into storage.objects(bucket_id,name) values('fellowship-evidence',$1)", [path]);
    assert.equal((await db.query<{ allowed: boolean }>("select public.can_delete_task_object($1) as allowed", [path])).rows[0].allowed, true);
    await mutate(projectId, taskId, "evidence", { label: "Informe en PDF", storage_path: path, file_name: "informe.pdf" });
    assert.equal((await db.query<{ allowed: boolean }>("select public.can_delete_task_object($1) as allowed", [path])).rows[0].allowed, false);
    assert.equal((await db.query("delete from storage.objects where name=$1 returning id", [path])).rows.length, 0);
    await actor("reader");
    assert.equal((await db.query("select id from storage.objects where name=$1", [path])).rows.length, 1);
    await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values('fellowship-evidence',$1)", [`${projectId}/${taskId}/${users.reader}/ffffffff-ffff-4fff-8fff-ffffffffffff.pdf`]), /row-level security/);
    await actor("outsider");
    assert.equal((await db.query("select id from storage.objects where name=$1", [path])).rows.length, 0);
    assert.equal((await db.query("select id from public.task_evidence where task_id=$1", [taskId])).rows.length, 0);
  });

  await t.test("los mensajes respetan el proyecto y separan conversación general y actividad", async () => {
    const projectId = await fixture(); const taskId = await createTask(projectId);
    const otherProject = await fixture(); const otherTask = await createTask(otherProject);
    await actor("member");
    await db.query("select public.send_project_message($1,null,'Actualización general')", [projectId]);
    await db.query("select public.send_project_message($1,$2,'Avance de la actividad')", [projectId, taskId]);
    await assert.rejects(db.query("select public.send_project_message($1,$2,'Cruce indebido')", [projectId, otherTask]), /TASK_UNAVAILABLE/);
    assert.equal((await db.query("select id from public.project_messages where project_id=$1 and task_id is null", [projectId])).rows.length, 1);
    assert.equal((await db.query("select id from public.project_messages where task_id=$1", [taskId])).rows.length, 1);
    await actor("outsider");
    await assert.rejects(db.query("select public.send_project_message($1,null,'Mensaje ajeno')", [projectId]), /PROJECT_ACCESS_REQUIRED/);
    assert.equal((await db.query("select id from public.project_messages where project_id=$1", [projectId])).rows.length, 0);
  });
});
