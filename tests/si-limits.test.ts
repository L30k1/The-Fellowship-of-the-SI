import { test } from "node:test";
import assert from "node:assert/strict";
import { providerError, SIRunGate } from "../src/modules/si/provider-errors";
import { siError } from "../src/modules/si/schemas";

test("los rechazos de Gemini distinguen formato, solicitud, requisitos y fallos del proveedor", () => {
  for (const [status, body, expected] of [
    [400, { error: { status: "INVALID_ARGUMENT", message: "responseJsonSchema is too complex: secret-debug" } }, "SI_SCHEMA_ERROR"],
    [400, { error: { status: "INVALID_ARGUMENT", message: "unsupported parameter secret-debug" } }, "SI_REQUEST_ERROR"],
    [400, { error: { status: "FAILED_PRECONDITION" } }, "SI_PRECONDITION_ERROR"],
    [402, {}, "SI_CREDIT_ERROR"],
    [500, { error: { message: "secret-debug" } }, "SI_PROVIDER_ERROR"],
  ] as const) {
    const error = providerError(status, body, null);
    assert.equal(error.message, expected);
    assert.equal(error.httpStatus, status);
    assert.notEqual(siError(error.message), siError("unknown"));
    assert.equal(siError(error.message).includes("secret-debug"), false);
  }
});

test("interpreta claves inválidas y RetryInfo de Gemini sin exponer detalles", () => {
  assert.equal(providerError(400, { error: { details: [{ reason: "API_KEY_INVALID" }] } }, null).message, "SI_AUTH_ERROR");
  const error = providerError(429, { error: { status: "RESOURCE_EXHAUSTED", details: [{ retryDelay: "32.5s" }] } }, null);
  assert.equal(error.message, "SI_RATE_ERROR");
  assert.equal(error.retryAfterSeconds, 33);
});

test("distingue créditos, gasto y cuota por código o tipo sin filtrar detalles del proveedor", () => {
  for (const [code, expected] of Object.entries({ credit_balance_exhausted: "SI_CREDIT_ERROR", project_spend_limit_exceeded: "SI_SPEND_ERROR", organization_spend_limit_exceeded: "SI_SPEND_ERROR", billing_hard_limit_reached: "SI_SPEND_ERROR", organization_usage_limit_exceeded: "SI_USAGE_ERROR", insufficient_quota: "SI_QUOTA_ERROR" })) {
    const error = providerError(429, { error: { code, type: "insufficient_quota", message: "secret-debug" } }, "60");
    assert.equal(error.message, expected);
    assert.equal(error.retryAfterSeconds, 0);
    assert.equal(siError(error.message).includes("secret-debug"), false);
  }
  assert.equal(providerError(429, { error: { type: "insufficient_quota" } }, null).message, "SI_QUOTA_ERROR");
  assert.equal(providerError(404, { error: { code: "model_not_found" } }, null).message, "SI_MODEL_ERROR");
});

test("respeta Retry-After numérico y fecha; los límites temporales no se confunden con cuota", () => {
  const now = Date.parse("2026-11-28T12:00:00Z");
  assert.equal(providerError(429, {}, "2.5", now).retryAfterSeconds, 3);
  assert.equal(providerError(429, {}, "Sat, 28 Nov 2026 12:02:00 GMT", now).retryAfterSeconds, 120);
  assert.equal(providerError(429, {}, "incorrecto", now).retryAfterSeconds, 60);
  assert.equal(providerError(429, null, null).message, "SI_RATE_ERROR");
  assert.equal(providerError(429, { error: { code: "constructor" } }, null).message, "SI_RATE_ERROR");
  assert.equal(providerError(503, {}, "3600").retryAfterSeconds, 3600);
});

test("serializa solicitudes distintas y evita duplicados antes de reclamar trabajos", async () => {
  const gate = new SIRunGate();
  const events: string[] = [];
  let release!: () => void;
  const blocker = new Promise<void>(resolve => { release = resolve; });
  const first = gate.run("one", async () => { events.push("start"); await blocker; events.push("end"); });
  const duplicate = gate.run("one", async () => { events.push("duplicate"); });
  const second = gate.run("two", async () => { events.push("second"); });
  await Promise.resolve();
  assert.deepEqual(events, ["start"]);
  release();
  await Promise.all([first, duplicate, second]);
  assert.deepEqual(events, ["start", "end", "second"]);
});

test("durante una pausa no consume intentos ni llama al proveedor; se recupera tras fallos", async () => {
  let now = 0;
  const gate = new SIRunGate(() => now);
  let calls = 0;
  await gate.run("one", async () => { calls++; gate.pause(120); });
  await gate.run("two", async () => { calls++; });
  assert.equal(calls, 1);
  now = 120000;
  await assert.rejects(gate.run("two", async () => { throw new Error("test"); }));
  await gate.run("two", async () => { calls++; });
  assert.equal(calls, 2);
});
