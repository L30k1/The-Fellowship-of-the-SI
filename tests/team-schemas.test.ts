import { test } from "node:test";
import assert from "node:assert/strict";
import { invitationSchema, invitationTokenSchema, memberRoleSchema, safeInvitationPath, teamError } from "../src/modules/team/schemas";

test("la invitación normaliza el correo y no permite invitar líderes", () => {
  assert.deepEqual(invitationSchema.parse({ email: "  PERSONA@EJEMPLO.COM ", role: "supervisor" }), { email: "persona@ejemplo.com", role: "supervisor" });
  assert.equal(invitationSchema.safeParse({ email: "persona@ejemplo.com", role: "leader" }).success, false);
  assert.equal(invitationSchema.safeParse({ email: "correo inválido", role: "member" }).success, false);
});

test("los tokens y los retornos de acceso se restringen a invitaciones locales", () => {
  const path = `/invitaciones/${"a".repeat(64)}`;
  assert.equal(safeInvitationPath(path), path);
  for (const invalid of ["https://example.com", "//example.com", "/proyectos", `${path}?next=https://example.com`, `${path}/..`, undefined]) {
    assert.equal(safeInvitationPath(invalid), undefined);
  }
  assert.equal(invitationTokenSchema.safeParse("corto").success, false);
  assert.equal(memberRoleSchema.safeParse({ userId: "ajeno", role: "member" }).success, false);
});

test("los errores no exponen detalles internos de PostgreSQL", () => {
  assert.equal(teamError("detalle interno"), "No pudimos completar la operación. Intenta de nuevo.");
  assert.match(teamError("INVITATION_UNAVAILABLE"), /no está disponible/);
  assert.match(teamError("missing", "PGRST202"), /segunda migración/);
});
