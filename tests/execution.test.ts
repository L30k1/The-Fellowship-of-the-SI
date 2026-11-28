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
  for (const migration of ["202611280001_foundation.sql", "202611280002_project_team.sql", "202611280003_execution.sql", "202611280004_si.sql"]) {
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

  async function requestRun(projectId: string, kind: string, taskId: string | null = null) {
    return (await db.query<{ id: string }>("select public.request_si_run($1,$2,$3) as id", [projectId, taskId, kind])).rows[0].id;
  }
  async function claimRun(runId: string) {
    await db.exec("reset role; set role service_role");
    return (await db.query<{ job: { id: string; lease_token: string; attempts: number } | null }>("select public.claim_si_run($1) as job", [runId])).rows[0].job;
  }
  async function finishRun(runId: string, lease: string, result: unknown, manifest: unknown = {}) {
    await db.exec("reset role; set role service_role");
    await db.query("select public.finish_si_run($1,$2,$3::jsonb,$4::jsonb,null,'test-model',10)", [runId, lease, JSON.stringify(result), JSON.stringify(manifest)]);
  }
  async function siFixture() {
    await db.exec("reset role; update public.si_runs set created_at = now()-interval '2 minutes'");
    return fixture();
  }
  await t.test("las solicitudes de SI respetan roles y sus resultados no pueden falsificarse", async () => {
    const projectId = await siFixture(); await actor("member");
    await assert.rejects(requestRun(projectId, "plan"), /LEADER_REQUIRED/);
    await assert.rejects(requestRun(projectId, "assign"), /LEADER_REQUIRED/);
    const runId = await requestRun(projectId, "summary");
    assert.equal(await requestRun(projectId, "summary"), runId);
    await assert.rejects(db.query("select public.claim_si_run($1)", [runId]), /permission denied/);
    await assert.rejects(db.query("select lease_token from public.si_runs"), /permission denied/);
    await assert.rejects(db.query("update public.si_runs set result='{}' where id=$1", [runId]), /permission denied/);
    await actor("outsider");
    assert.equal((await db.query("select id from public.si_runs where id=$1", [runId])).rows.length, 0);
    await assert.rejects(requestRun(projectId, "summary"), /PROJECT_ACCESS_REQUIRED/);
  });
  await t.test("un trabajo de SI solo se procesa una vez por reserva y requiere la reserva correcta", async () => {
    const projectId = await siFixture(); const runId = await requestRun(projectId, "summary");
    const claimed = (await claimRun(runId))!;
    assert.equal(await claimRun(runId), null);
    await assert.rejects(finishRun(runId, users.outsider, { summary: "Resultado no autorizado" }), /SI_LEASE_EXPIRED/);
    await finishRun(runId, claimed.lease_token, { summary: "Resumen guardado del proyecto" });
    assert.equal(await claimRun(runId), null);
    await actor("leader");
    assert.equal((await db.query<{ status: string }>("select status from public.si_runs where id=$1", [runId])).rows[0].status, "completed");
  });
  await t.test("el líder revisa y ajusta planes; la aplicación es atómica y no se repite", async () => {
    const projectId = await siFixture(); const runId = await requestRun(projectId, "plan");
    const claimed = (await claimRun(runId))!;
    await finishRun(runId, claimed.lease_token, { tasks: [definition] });
    await actor("member");
    await assert.rejects(db.query("select public.apply_si_run($1,null)", [runId]), /LEADER_REQUIRED/);
    await actor("leader");
    await assert.rejects(db.query("select public.apply_si_run($1,$2::jsonb)", [runId, JSON.stringify([definition, { ...definition, assignee_id: users.outsider }])]), /ASSIGNEE_REQUIRED/);
    assert.equal((await db.query("select id from public.tasks where project_id=$1", [projectId])).rows.length, 0);
    await db.query("select public.apply_si_run($1,$2::jsonb)", [runId, JSON.stringify([{ ...definition, title: "Plan ajustado por el líder" }])]);
    assert.equal((await db.query<{ title: string }>("select title from public.tasks where project_id=$1", [projectId])).rows[0].title, "Plan ajustado por el líder");
    await assert.rejects(db.query("select public.apply_si_run($1,null)", [runId]), /SI_PROPOSAL_UNAVAILABLE/);
  });
  await t.test("las propuestas del chat exigen fuentes y rechazan versiones obsoletas", async () => {
    const projectId = await siFixture(); const taskId = await createTask(projectId);
    const message = (await db.query<{ id: string }>("select public.send_project_message($1,null,'Acordamos entregar el día quince de enero.') as id", [projectId])).rows[0].id;
    const runId = await requestRun(projectId, "audit"); const revision = (await row(taskId)).revision;
    const claimed = (await claimRun(runId))!;
    await finishRun(runId, claimed.lease_token, { proposals: [{ task_id: taskId, changes: { due_date: "2027-01-15" }, source_message_ids: [message] }] }, { task_revisions: { [taskId]: revision }, message_ids: [message] });
    await actor("leader");
    await mutate(projectId, taskId, "edit", { ...definition, title: "Cambio posterior al análisis" });
    await assert.rejects(db.query("select public.apply_si_run($1,null)", [runId]), /TASK_CHANGED/);
    const fresh = await requestRun(projectId, "audit"); const newRevision = (await row(taskId)).revision;
    const freshClaim = (await claimRun(fresh))!;
    await finishRun(fresh, freshClaim.lease_token, { proposals: [{ task_id: taskId, changes: { due_date: "2027-01-15" }, source_message_ids: [users.outsider] }] }, { task_revisions: { [taskId]: newRevision }, message_ids: [message] });
    await actor("leader");
    await assert.rejects(db.query("select public.apply_si_run($1,null)", [fresh]), /INVALID_SI_SOURCE/);
  });
  await t.test("la revisión real de SI habilita al líder y una revisión obsoleta no altera la tarea", async () => {
    const projectId = await siFixture(); const taskId = await createTask(projectId); await submit(projectId, taskId);
    const runId = await requestRun(projectId, "review", taskId);
    const claimed = (await claimRun(runId))!;
    await finishRun(runId, claimed.lease_token, { review: { approved: true, notes: "Requisitos verificados con las evidencias adjuntas." } });
    await actor("leader");
    assert.equal((await row(taskId)).review_state, "leader_pending");
    await mutate(projectId, taskId, "review", { approved: true, notes: "Aprobación final del líder." });
    assert.equal((await row(taskId)).status, "done");
    const second = await createTask(projectId); await submit(projectId, second);
    const staleRun = await requestRun(projectId, "review", second); const staleClaim = (await claimRun(staleRun))!;
    await actor("leader"); await mutate(projectId, second, "reopen", { reason: "Cambió el alcance de la entrega mientras se revisaba." });
    await finishRun(staleRun, staleClaim.lease_token, { review: { approved: true, notes: "Resultado de una versión que ya cambió." } });
    await actor("leader");
    assert.equal((await row(second)).review_state, "working");
    assert.equal((await db.query<{ status: string }>("select status from public.si_runs where id=$1", [staleRun])).rows[0].status, "failed");
  });
  await t.test("las reservas vencidas se recuperan con un máximo de tres intentos", async () => {
    const projectId = await siFixture(); const runId = await requestRun(projectId, "summary");
    for (let attempt = 1; attempt <= 3; attempt++) {
      assert.equal((await claimRun(runId))?.attempts, attempt);
      await db.exec("reset role");
      await db.query("update public.si_runs set lease_until=now()-interval '1 second' where id=$1", [runId]);
    }
    assert.equal(await claimRun(runId), null);
    await actor("leader");
    assert.equal((await db.query<{ status: string }>("select status from public.si_runs where id=$1", [runId])).rows[0].status, "failed");
  });
  await t.test("los cambios con fuentes válidas se aplican solo tras aprobación del líder", async () => {
    const projectId = await siFixture(); const taskId = await createTask(projectId);
    const message = (await db.query<{ id: string }>("select public.send_project_message($1,null,'Se aprueba cambiar la entrega al veinte de enero.') as id", [projectId])).rows[0].id;
    const runId = await requestRun(projectId, "audit"); const revision = (await row(taskId)).revision;
    const claimed = (await claimRun(runId))!;
    await finishRun(runId, claimed.lease_token, { proposals: [{ task_id: taskId, changes: { due_date: "2027-01-20" }, source_message_ids: [message] }] }, { task_revisions: { [taskId]: revision }, message_ids: [message] });
    await actor("member");
    assert.equal((await db.query<{ due_date: string }>("select due_date::text from public.tasks where id=$1", [taskId])).rows[0].due_date, "2027-01-10");
    await assert.rejects(db.query("select public.apply_si_run($1,null)", [runId]), /LEADER_REQUIRED/);
    await actor("leader"); await db.query("select public.apply_si_run($1,null)", [runId]);
    assert.equal((await db.query<{ due_date: string }>("select due_date::text from public.tasks where id=$1", [taskId])).rows[0].due_date, "2027-01-20");
  });
  await t.test("el límite diario se aplica incluso antes de llamar al proveedor", async () => {
    const projectId = await siFixture();
    await db.exec("reset role");
    await db.query("insert into public.si_runs(project_id,requested_by,kind,status) select $1,$2,'summary','completed' from generate_series(1,50)", [projectId, users.leader]);
    await actor("leader");
    await assert.rejects(requestRun(projectId, "summary"), /SI_DAILY_LIMIT/);
  });
});
