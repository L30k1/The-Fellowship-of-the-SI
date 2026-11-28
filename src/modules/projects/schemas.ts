import { z } from "zod";

export const projectSchema = z.object({
  name: z.string().trim().min(3).max(120),
  objective: z.string().trim().min(20).max(5000),
  context: z.enum(["business", "academic"]),
});

