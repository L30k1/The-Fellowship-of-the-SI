import { test } from "node:test";
import assert from "node:assert/strict";
import { projectSchema } from "../src/modules/projects/schemas";
import { profileSchema } from "../src/modules/profiles/schemas";

test("un proyecto requiere objetivo suficiente y contexto válido", () => {
  assert.equal(projectSchema.safeParse({ name: "Portal", objective: "Breve", context: "business" }).success, false);
  assert.equal(projectSchema.safeParse({ name: "Portal", objective: "Construir el portal del equipo con entregas verificables.", context: "academic" }).success, true);
});

test("el perfil normaliza habilidades sin entradas vacías", () => {
  const result = profileSchema.parse({ full_name: "Ana Pérez", organization: "", education: "", skills: " Diseño, , Comunicación ", usual_roles: "" });
  assert.deepEqual(result.skills, ["Diseño", "Comunicación"]);
});
