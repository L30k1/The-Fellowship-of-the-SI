import { test } from "node:test";
import assert from "node:assert/strict";
import { canApproveFinal, canCompleteTask } from "../src/modules/projects/rules.ts";
const reviewed = { evidenceCount: 1, siApproved: true, leaderApproved: true, supervisorApproved: false, approvalMode: "leader" as const };
test("un integrante no puede otorgar aprobación final", () => {
 assert.equal(canApproveFinal("member", "leader"), false);
 assert.equal(canApproveFinal("member", "supervisor"), false);
});
test("el supervisor es obligatorio cuando tiene la aprobación final", () => {
 assert.equal(canApproveFinal("leader", "supervisor"), false);
 assert.equal(canApproveFinal("supervisor", "supervisor"), true);
 assert.equal(canCompleteTask({ ...reviewed, approvalMode: "supervisor" }), false);
 assert.equal(canCompleteTask({ ...reviewed, approvalMode: "supervisor", supervisorApproved: true }), true);
});
test("no se permite terminar sin evidencia ni las dos revisiones", () => {
 assert.equal(canCompleteTask(reviewed), true);
 assert.equal(canCompleteTask({ ...reviewed, evidenceCount: 0 }), false);
 assert.equal(canCompleteTask({ ...reviewed, siApproved: false }), false);
 assert.equal(canCompleteTask({ ...reviewed, leaderApproved: false }), false);
});
