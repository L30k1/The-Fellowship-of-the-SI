import { z } from "zod";

export const leaderBriefPrefix = "Contexto del líder para planificar con SI.";

export const leaderBriefSchema = z.object({
  outcome: z.string().trim().min(10).max(800),
  requirements: z.string().trim().min(10).max(1200),
  constraints: z.string().trim().max(700),
  questions: z.string().trim().max(700),
  target_date: z.union([z.iso.date(), z.literal("")]),
});

export function leaderBriefMessage(brief: z.infer<typeof leaderBriefSchema>) {
  return [
    leaderBriefPrefix,
    `Resultado esperado: ${brief.outcome}`,
    `Requisitos indispensables: ${brief.requirements}`,
    brief.target_date ? `Fecha objetivo del proyecto: ${brief.target_date}` : "Fecha objetivo: por definir; la SI debe proponer un plazo y explicar sus supuestos.",
    brief.constraints ? `Restricciones y recursos: ${brief.constraints}` : "Restricciones y recursos: por confirmar.",
    brief.questions ? `Dudas que el líder necesita resolver con SI: ${brief.questions}` : "Guía al líder sobre información faltante y el siguiente paso.",
  ].join("\n\n");
}
