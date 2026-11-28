import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const people = {
  leader: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  member: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  supervisor: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  outsider: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  unconfirmed: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
};

test("migraciones y permisos de equipo en PostgreSQL local", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  // Solo se simula la identidad de Supabase; las tablas, funciones y RLS reales
  // se ejecutan desde las mismas migraciones que utiliza la aplicación.
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
  `);
  for (const migration of ["202611280001_foundation.sql", "202611280002_project_team.sql"]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${migration}`, import.meta.url), "utf8"));
  }
  for (const [name, id] of Object.entries(people)) {
    await db.query("insert into auth.users(id,email,email_confirmed_at) values ($1,$2,$3)", [id, `${name}@example.test`, name === "unconfirmed" ? null : new Date().toISOString()]);
  }

  async function actor(name: keyof typeof people | "anon") {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [name === "anon" ? "" : people[name]]);
    await db.exec(`set role ${name === "anon" ? "anon" : "authenticated"}`);
  }
  async function project() {
    await actor("leader");
    const { rows } = await db.query<{ id: string }>("select public.create_project('Proyecto de equipo', 'Construir una entrega comprobable junto con el equipo.', 'academic') as id");
    return rows[0].id;
  }
  async function invite(id: string, email: string, role = "member") {
    await actor("leader");
    const { rows } = await db.query<{ invitation_id: string; token: string }>("select * from public.create_project_invitation($1,$2,$3)", [id, email, role]);
    return rows[0];
  }
  async function accept(token: string) {
    const { rows } = await db.query<{ id: string }>("select public.accept_project_invitation($1) as id", [token]);
    return rows[0].id;
  }

  await t.test("las políticas originales siguen aislando cuentas y escrituras", async () => {
    await db.exec("reset role");
    await db.exec(await readFile(new URL("../supabase/tests/access-control.sql", import.meta.url), "utf8"));
  });

  await t.test("solo el líder crea invitaciones y el token no se almacena ni se expone en lecturas", async () => {
    const id = await project();
    const invitation = await invite(id, " MEMBER@EXAMPLE.TEST ");
    assert.match(invitation.token, /^[a-f0-9]{64}$/);
    await assert.rejects(db.query("select token_hash from public.project_invitations"), /permission denied/);
    await assert.rejects(invite(id, "member@example.test"), /INVITATION_PENDING/);
    await assert.rejects(invite(id, "outsider@example.test", "leader"), /INVALID_ROLE/);
    await db.exec("reset role");
    const stored = await db.query<{ token_hash: string }>("select token_hash from public.project_invitations where id=$1", [invitation.invitation_id]);
    assert.notEqual(stored.rows[0].token_hash, invitation.token);
    const events = await db.query("select payload from public.project_events where project_id=$1", [id]);
    assert.equal(JSON.stringify(events.rows).includes(invitation.token), false);
    await actor("outsider");
    assert.equal((await db.query("select id from public.project_invitations")).rows.length, 0);
    await assert.rejects(db.query("select public.create_project_invitation($1,'outsider@example.test','member')", [id]), /LEADER_REQUIRED/);
    await assert.rejects(db.query("select public.revoke_project_invitation($1)", [invitation.invitation_id]), /LEADER_REQUIRED/);
  });

  await t.test("aceptación ligada al correo confirmado, sin elevación ni membresías duplicadas", async () => {
    const id = await project();
    const invitation = await invite(id, "member@example.test");
    await actor("outsider");
    await assert.rejects(accept(invitation.token), /INVITATION_UNAVAILABLE/);
    assert.equal((await db.query("select id from public.projects where id=$1", [id])).rows.length, 0);
    await actor("anon");
    await assert.rejects(accept(invitation.token), /permission denied/);
    const unconfirmed = await invite(id, "unconfirmed@example.test");
    await actor("unconfirmed");
    await assert.rejects(accept(unconfirmed.token), /EMAIL_CONFIRMATION_REQUIRED/);
    await actor("member");
    assert.equal(await accept(invitation.token), id);
    assert.equal(await accept(invitation.token), id);
    const membership = await db.query<{ role: string }>("select role from public.project_members where project_id=$1 and user_id=$2", [id, people.member]);
    assert.deepEqual(membership.rows, [{ role: "member" }]);
    assert.equal((await db.query("select id from public.project_events where project_id=$1 and event_type='member.joined'", [id])).rows.length, 1);
    await assert.rejects(db.query("select public.set_project_member_role($1,$2,'supervisor')", [id, people.member]), /LEADER_REQUIRED/);
    await assert.rejects(db.query("select public.set_project_approval($1,'supervisor')", [id]), /LEADER_REQUIRED/);
  });

  await t.test("las invitaciones vencidas y revocadas no permiten incorporarse", async () => {
    const id = await project();
    const old = await invite(id, "member@example.test");
    await db.exec("reset role");
    await db.query("update public.project_invitations set expires_at=now()-interval '1 second' where id=$1", [old.invitation_id]);
    await actor("member");
    await assert.rejects(accept(old.token), /INVITATION_UNAVAILABLE/);
    const fresh = await invite(id, "member@example.test");
    await db.query("select public.revoke_project_invitation($1)", [fresh.invitation_id]);
    await actor("member");
    await assert.rejects(accept(fresh.token), /INVITATION_UNAVAILABLE/);
    assert.equal((await db.query("select id from public.projects where id=$1", [id])).rows.length, 0);
  });

  await t.test("el modo de aprobación exige un supervisor y protege al último", async () => {
    const id = await project();
    await assert.rejects(db.query("select public.set_project_approval($1,'supervisor')", [id]), /SUPERVISOR_REQUIRED/);
    const invitation = await invite(id, "supervisor@example.test", "supervisor");
    await actor("supervisor");
    await accept(invitation.token);
    await assert.rejects(db.query("select public.set_project_approval($1,'supervisor')", [id]), /LEADER_REQUIRED/);
    await actor("leader");
    await db.query("select public.set_project_approval($1,'supervisor')", [id]);
    await assert.rejects(db.query("select public.set_project_member_role($1,$2,'member')", [id, people.supervisor]), /SUPERVISOR_REQUIRED/);
    await assert.rejects(db.query("select public.set_project_member_role($1,$2,'supervisor')", [id, people.leader]), /MEMBER_ROLE_LOCKED/);
    await db.query("select public.set_project_approval($1,'leader')", [id]);
    await db.query("select public.set_project_member_role($1,$2,'member')", [id, people.supervisor]);
    const mode = await db.query<{ final_approval: string }>("select final_approval from public.projects where id=$1", [id]);
    assert.equal(mode.rows[0].final_approval, "leader");
    assert.equal((await db.query("select id from public.project_events where project_id=$1 and event_type='member.role_changed'", [id])).rows.length, 1);
  });

  await t.test("solo los compañeros ven perfiles y las escrituras siguen limitadas al propietario", async () => {
    const id = await project();
    await db.query("insert into public.profiles(id,full_name) values ($1,'Líder de prueba')", [people.leader]);
    const invitation = await invite(id, "member@example.test");
    await actor("member");
    await accept(invitation.token);
    assert.equal((await db.query("select id from public.profiles where id=$1", [people.leader])).rows.length, 1);
    const update = await db.query("update public.profiles set full_name='Cambio indebido' where id=$1 returning id", [people.leader]);
    assert.equal(update.rows.length, 0);
    await actor("outsider");
    assert.equal((await db.query("select id from public.profiles where id=$1", [people.leader])).rows.length, 0);
  });
});
