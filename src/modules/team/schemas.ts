import { z } from "zod";

export const invitationTokenSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const teamRoleSchema = z.enum(["member", "supervisor"]);
export const invitationSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  role: teamRoleSchema,
});
export const bulkInvitationsSchema = z.array(invitationSchema).min(1).max(10).refine(
  invitations => new Set(invitations.map(invitation => invitation.email)).size === invitations.length,
  { message: "Cada correo debe aparecer una sola vez." },
);
export const memberRoleSchema = z.object({ userId: z.uuid(), role: teamRoleSchema });

// Solo se admite volver a una invitación local; nunca a una URL arbitraria.
export function safeInvitationPath(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  return /^\/invitaciones\/[a-f0-9]{64}$/.test(value) ? value : undefined;
}

export type TeamActionState = {
  error?: string;
  message?: string;
  invitationId?: string;
  invitationPath?: string;
  invitations?: { id: string; email: string; role: "member" | "supervisor"; path: string }[];
  failures?: string[];
};

export function teamError(message: string, code?: string) {
  const messages: Record<string, string> = {
    LEADER_REQUIRED: "Solo el líder puede gestionar el equipo.",
    INVALID_ROLE: "Selecciona integrante o supervisor.",
    INVALID_EMAIL: "Escribe un correo válido.",
    ALREADY_MEMBER: "Esta cuenta ya pertenece al proyecto.",
    INVITATION_PENDING: "Ya existe una invitación pendiente para ese correo. Revócala si necesitas generar otro enlace.",
    INVITATION_UNAVAILABLE: "La invitación no está disponible para esta cuenta. Comprueba el correo, la vigencia del enlace o pide una invitación nueva al líder.",
    IDENTITY_REFRESH_REQUIRED: "Actualiza tu sesión y vuelve a aceptar la invitación.",
    EMAIL_CONFIRMATION_REQUIRED: "Confirma el correo de tu cuenta antes de aceptar la invitación.",
    MEMBER_ROLE_LOCKED: "El rol del líder no puede cambiarse desde esta opción.",
    SUPERVISOR_REQUIRED: "Debe haber al menos un supervisor en el equipo para mantener esa aprobación final.",
  };
  if (["PGRST202", "PGRST204", "PGRST205"].includes(code ?? "")) {
    return "Primero aplica la segunda migración en Supabase para habilitar la gestión del equipo.";
  }
  return messages[message] ?? "No pudimos completar la operación. Intenta de nuevo.";
}
