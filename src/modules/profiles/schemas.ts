import { z } from "zod";

export const profileSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  organization: z.string().trim().max(160),
  education: z.string().trim().max(1000),
  skills: z.string().max(2000).transform(value => value.split(",").map(s => s.trim()).filter(Boolean)),
  usual_roles: z.string().trim().max(500),
});
