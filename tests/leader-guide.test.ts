import { test } from "node:test";
import assert from "node:assert/strict";
import { leaderNextStep, type GuideTask } from "../src/modules/projects/guidance";
import { leaderBriefSchema, leaderBriefMessage } from "../src/modules/projects/brief";
import { bulkInvitationsSchema } from "../src/modules/team/schemas";

const base = { projectId: "project", leaderId: "leader", memberCount: 1, pendingInvites: 0, tasks: [] as GuideTask[] };
const task: GuideTask = { id: "task", assignee_id: "leader", status: "pending", review_state: "working" };

test("el líder pasa de definir actividades a revisar el plan y añadir personas", () => {
  assert.equal(leaderNextStep(base).href, "/proyectos/project/si#plan-con-si");
  assert.equal(leaderNextStep({ ...base, plan: { id: "plan", status: "completed", taskCount: 3 } }).href, "/proyectos/project/si#si-run-plan");
  assert.match(leaderNextStep({ ...base, plan: { id: "plan", status: "completed", taskCount: 0 } }).title, /aclaraciones/);
  assert.equal(leaderNextStep({ ...base, tasks: [task] }).href, "/proyectos/project/equipo");
  assert.match(leaderNextStep({ ...base, tasks: [task], pendingInvites: 2 }).body, /2 invitaciones pendientes/);
  assert.equal(leaderNextStep({ ...base, tasks: [task], memberCount: 2 }).href, "/proyectos/project/si#asignaciones-si");
});

test("las revisiones y bloqueos tienen prioridad sobre distribuir trabajo", () => {
  const blocked: GuideTask = { ...task, id: "blocked", status: "blocked" };
  const review: GuideTask = { ...task, id: "review", status: "in_progress", review_state: "leader_pending" };
  assert.equal(leaderNextStep({ ...base, tasks: [blocked, review] }).href, "/proyectos/project/tareas/review");
  assert.equal(leaderNextStep({ ...base, tasks: [blocked] }).href, "/proyectos/project/tareas/blocked");
  assert.match(leaderNextStep({ ...base, memberCount: 2, tasks: [{ ...task, status: "done", review_state: "approved" }] }).title, /actividades actuales/);
  assert.match(leaderNextStep({ ...base, tasks: [{ ...task, status: "done", review_state: "approved" }] }).title, /actividades actuales/);
});

test("el contexto del líder cabe en un mensaje y conserva sus dudas", () => {
  const brief = leaderBriefSchema.parse({ outcome: "a".repeat(800), requirements: "b".repeat(1200), constraints: "c".repeat(700), questions: "d".repeat(700), target_date: "2027-01-10" });
  const message = leaderBriefMessage(brief);
  assert.ok(message.length <= 4000);
  assert.match(message, /Dudas que el líder necesita resolver/);
  assert.equal(leaderBriefSchema.safeParse({ ...brief, target_date: "2026-02-30" }).success, false);
});

test("las invitaciones múltiples validan roles, cantidad y correos repetidos sin distinguir mayúsculas", () => {
  assert.equal(bulkInvitationsSchema.safeParse([{ email: "persona@example.test", role: "member" }, { email: " PERSONA@EXAMPLE.TEST ", role: "supervisor" }]).success, false);
  assert.equal(bulkInvitationsSchema.safeParse([{ email: "persona@example.test", role: "leader" }]).success, false);
  assert.equal(bulkInvitationsSchema.safeParse(Array.from({ length: 11 }, (_, i) => ({ email: `persona${i}@example.test`, role: "member" }))).success, false);
  assert.equal(bulkInvitationsSchema.parse([{ email: "persona@example.test", role: "member" }, { email: "jefe@example.test", role: "supervisor" }]).length, 2);
});
