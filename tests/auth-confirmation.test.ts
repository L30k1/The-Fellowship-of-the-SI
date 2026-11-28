import { test } from "node:test";
import assert from "node:assert/strict";
import { publicAppOrigin, safeAuthDestination, confirmationUrl, authCallbackDestination, confirmEmailToken, exchangeConfirmationCode, authMessage } from "../src/modules/auth/confirmation";

const origin = "https://fellowship-test.onrender.com";
const invitation = `/invitaciones/${"a".repeat(64)}`;

test("los correos usan el origen publicado y no una cabecera manipulada o localhost en producción", () => {
  assert.equal(publicAppOrigin({ renderUrl: origin, requestOrigin: "https://otro.example", production: true }), origin);
  assert.equal(publicAppOrigin({ appUrl: "https://equipo.example", renderUrl: origin, production: true }), "https://equipo.example");
  for (const invalid of ["http://localhost:3000", "https://usuario:clave@equipo.example", "https://equipo.example/ruta", "https://equipo.example?next=otro"]) {
    assert.throws(() => publicAppOrigin({ appUrl: invalid, production: true }));
  }
  assert.throws(() => publicAppOrigin({ requestOrigin: origin, production: true }), /PUBLIC_ORIGIN_REQUIRED/);
  assert.equal(publicAppOrigin({ requestOrigin: "http://localhost:3000" }), "http://localhost:3000");
  assert.equal(publicAppOrigin({ requestOrigin: "http://127.0.0.1:3000" }), "http://127.0.0.1:3000");
});

test("la invitación se conserva en el correo y solo se permiten destinos internos conocidos", () => {
  const url = new URL(confirmationUrl(origin, invitation));
  assert.equal(url.pathname, "/auth/confirm");
  assert.equal(url.searchParams.get("next"), invitation);
  assert.equal(safeAuthDestination(url.href, origin), invitation);
  assert.equal(safeAuthDestination("/perfil"), "/perfil");
  for (const invalid of ["https://otro.example", "//otro.example", "/invitaciones/corto", "/%2f%2fotro.example", `https://otro.example/auth/confirm?next=${invitation}`, `https://usuario@fellowship-test.onrender.com/auth/confirm?next=${invitation}`]) {
    assert.equal(safeAuthDestination(invalid, origin), "/perfil");
  }
});

test("una confirmación en otro navegador permite volver al acceso sin perder la invitación", async () => {
  const success = await exchangeConfirmationCode("authorization_code_12345", async () => ({ error: null }));
  assert.equal(authCallbackDestination(origin, invitation, success).pathname, invitation);
  const missingVerifier = await exchangeConfirmationCode("authorization_code_12345", async () => ({ error: { code: "bad_code_verifier", message: "secret-debug" } }));
  const destination = authCallbackDestination(origin, invitation, missingVerifier);
  assert.equal(destination.pathname, "/acceso");
  assert.equal(destination.searchParams.get("next"), invitation);
  assert.equal(destination.href.includes("secret-debug"), false);
  assert.equal(destination.href.includes("authorization_code_12345"), false);
});

test("solo se verifican tokens de confirmación válidos y se controla su vencimiento", async () => {
  let calls = 0;
  const verify = async () => { calls++; return { error: null }; };
  assert.equal((await confirmEmailToken({ token_hash: "b".repeat(64), type: "email" }, verify)).error, null);
  assert.equal(calls, 1);
  assert.ok((await confirmEmailToken({ token_hash: "b".repeat(64), type: "recovery" }, verify)).error);
  assert.ok((await confirmEmailToken({ token_hash: "corto", type: "email" }, verify)).error);
  assert.equal(calls, 1);
  const expired = await confirmEmailToken({ token_hash: "b".repeat(64), type: "email" }, async () => ({ error: { code: "otp_expired", message: "secret-debug" } }));
  assert.match(expired.error!, /ya se utilizó o venció/);
  assert.equal(expired.error!.includes("secret-debug"), false);
  assert.match(authMessage("email_not_confirmed"), /Reenviar confirmación/);
  assert.match(authMessage("over_email_send_rate_limit"), /límite de correos/);
});

test("un código incompleto no inicia intercambios y los fallos de red no exponen detalles", async () => {
  let calls = 0;
  assert.equal(await exchangeConfirmationCode(null, async () => { calls++; return { error: null }; }), false);
  assert.equal(calls, 0);
  assert.equal(await exchangeConfirmationCode("valid_code_123456", async () => { throw new Error("secret-debug"); }), false);
});
