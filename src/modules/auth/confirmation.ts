import { z } from "zod";
import { safeInvitationPath } from "@/modules/team/schemas";

export function safeAuthDestination(value: unknown, origin?: string): string {
  if (value === "/perfil" || value === "/proyectos") return value;
  const invitation = safeInvitationPath(value);
  if (invitation) return invitation;
  if (origin && typeof value === "string") {
    try {
      const nested = new URL(value);
      if (nested.origin === origin && !nested.username && !nested.password && nested.pathname === "/auth/confirm") return safeAuthDestination(nested.searchParams.get("next"));
    } catch { /* Un destino inválido vuelve al perfil. */ }
  }
  return "/perfil";
}

export function publicAppOrigin(input: { appUrl?: string; renderUrl?: string; requestOrigin?: string; production?: boolean }) {
  const configured = input.appUrl?.trim() || input.renderUrl?.trim();
  if (configured) {
    const url = new URL(configured);
    if (url.username || url.password || url.pathname !== "/" || url.search || url.hash ||
      (url.protocol !== "https:" && !(url.protocol === "http:" && !input.production && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))) {
      throw new Error("PUBLIC_ORIGIN_INVALID");
    }
    return url.origin;
  }
  if (input.production) throw new Error("PUBLIC_ORIGIN_REQUIRED");
  const url = new URL(input.requestOrigin || "http://127.0.0.1:3000");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error("PUBLIC_ORIGIN_INVALID");
  return url.origin;
}

export function confirmationUrl(origin: string, next: unknown) {
  const url = new URL("/auth/confirm", origin);
  url.searchParams.set("next", safeAuthDestination(next));
  return url.href;
}

export function authCallbackDestination(origin: string, requestedNext: unknown, success: boolean) {
  const next = safeAuthDestination(requestedNext, origin);
  const destination = new URL(success ? next : "/acceso", origin);
  if (!success) {
    if (next.startsWith("/invitaciones/")) destination.searchParams.set("next", next);
    destination.searchParams.set("mensaje", "No pudimos abrir la sesión automáticamente. Si ya confirmaste el correo, inicia sesión con tu contraseña. Si el enlace venció, solicita otro con Reenviar confirmación.");
  }
  return destination;
}

export const emailConfirmationSchema = z.object({
  token_hash: z.string().min(20).max(512).regex(/^[a-zA-Z0-9_-]+$/),
  type: z.enum(["email", "signup"]),
});

export function authMessage(code?: string) {
  const messages: Record<string, string> = {
    email_not_confirmed: "Tu correo todavía no está confirmado. Usa el enlace más reciente o pulsa Reenviar confirmación.",
    invalid_credentials: "El correo o la contraseña no coinciden. Revisa los datos e intenta de nuevo.",
    otp_expired: "El enlace ya se utilizó o venció. Si ya confirmaste tu correo, inicia sesión; si no, solicita otro con Reenviar confirmación.",
    over_email_send_rate_limit: "El servicio alcanzó su límite de correos. Espera antes de solicitar otro; utiliza el enlace más reciente recibido.",
    over_request_rate_limit: "Se hicieron demasiados intentos. Espera un momento y vuelve a intentarlo.",
    user_already_exists: "Puedes iniciar sesión con esta cuenta o reenviar su confirmación si sigue pendiente.",
  };
  return messages[code ?? ""] ?? "No pudimos completar el acceso. Revisa los datos o vuelve a intentarlo.";
}

export async function confirmEmailToken(input: unknown, verify: (params: z.infer<typeof emailConfirmationSchema>) => Promise<{ error: { code?: string } | null }>) {
  const parsed = emailConfirmationSchema.safeParse(input);
  if (!parsed.success) return { error: "El enlace de confirmación está incompleto. Solicita uno nuevo desde la página de acceso." };
  try {
    const { error } = await verify(parsed.data);
    return error ? { error: authMessage(error.code) } : { error: null };
  } catch { return { error: "No pudimos conectar con el servicio de confirmación. Vuelve a intentarlo." }; }
}

export async function exchangeConfirmationCode(code: unknown, exchange: (value: string) => Promise<{ error: unknown }>) {
  if (typeof code !== "string" || code.length < 10 || code.length > 2048 || !/^[a-zA-Z0-9_-]+$/.test(code)) return false;
  try { return !(await exchange(code)).error; } catch { return false; }
}
