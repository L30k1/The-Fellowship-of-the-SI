"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { projectSchema } from "@/modules/projects/schemas";

export async function createProject(form: FormData) {
  const { client } = await requireUser();
  const parsed = projectSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect("/proyectos/nuevo?mensaje=Escribe%20un%20nombre%20y%20un%20objetivo%20de%20al%20menos%2020%20caracteres.");
  const { data, error } = await client.rpc("create_project", { project_name: parsed.data.name, project_objective: parsed.data.objective, project_context: parsed.data.context });
  if (error || !data) redirect("/proyectos/nuevo?mensaje=No%20se%20pudo%20crear%20el%20proyecto.%20Revisa%20la%20conexión%20y%20la%20migración.");
  revalidatePath("/proyectos");
  redirect(`/proyectos/${data}`);
}
