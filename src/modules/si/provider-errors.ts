export class SIProviderError extends Error {
  constructor(code: string, readonly retryAfterSeconds = 0, readonly httpStatus?: number) {
    super(code);
    this.name = "SIProviderError";
  }
}

export function providerError(status: number, body: unknown, retryAfter: string | null, now = Date.now()) {
  const error = (body && typeof body === "object" && "error" in body ? body.error : null) as { code?: unknown; type?: unknown; status?: unknown; message?: unknown; details?: { reason?: string; retryDelay?: string }[] } | null;
  const details = Array.isArray(error?.details) ? error.details : [];
  if (status === 400 && details.some(detail => ["API_KEY_INVALID", "API_KEY_EXPIRED"].includes(detail?.reason ?? ""))) return new SIProviderError("SI_AUTH_ERROR");
  if (status === 400 && error?.status === "FAILED_PRECONDITION") return new SIProviderError("SI_PRECONDITION_ERROR", 0, status);
  if (status === 400) {
    const schemaError = typeof error?.message === "string" && /schema|responseJsonSchema|response_json_schema|constraint|nesting/i.test(error.message);
    return new SIProviderError(schemaError ? "SI_SCHEMA_ERROR" : "SI_REQUEST_ERROR", 0, status);
  }
  if (status === 402) return new SIProviderError("SI_CREDIT_ERROR", 0, status);
  const code = typeof error?.code === "string" ? error.code : "";
  const quota: Record<string, string> = {
    credit_balance_exhausted: "SI_CREDIT_ERROR",
    organization_spend_limit_exceeded: "SI_SPEND_ERROR",
    project_spend_limit_exceeded: "SI_SPEND_ERROR",
    organization_usage_limit_exceeded: "SI_USAGE_ERROR",
    billing_hard_limit_reached: "SI_SPEND_ERROR",
    insufficient_quota: "SI_QUOTA_ERROR",
  };
  if (Object.hasOwn(quota, code)) return new SIProviderError(quota[code]);
  if (error?.type === "insufficient_quota") return new SIProviderError("SI_QUOTA_ERROR");
  if (code === "model_not_found" || status === 404) return new SIProviderError("SI_MODEL_ERROR");
  if (status === 401 || status === 403) return new SIProviderError("SI_AUTH_ERROR");
  if (status === 429 || status === 503) {
    const delay = details.find(detail => typeof detail?.retryDelay === "string" && /^\d+(\.\d+)?s$/.test(detail.retryDelay))?.retryDelay;
    const seconds = retryAfter && /^\d+(\.\d+)?$/.test(retryAfter.trim())
      ? Number(retryAfter) : retryAfter ? (Date.parse(retryAfter) - now) / 1000 : delay ? Number(delay.slice(0, -1)) : NaN;
    // Preserve long provider delays without keeping a server request asleep.
    return new SIProviderError(status === 429 ? "SI_RATE_ERROR" : "SI_BUSY_ERROR", Number.isFinite(seconds) ? Math.max(1, Math.ceil(seconds)) : 60);
  }
  return new SIProviderError("SI_PROVIDER_ERROR", 0, status);
}

// One coordinator per server process. Database leases still protect individual jobs
// across processes; provider account limits remain shared across all deployments.
export class SIRunGate {
  private tail: Promise<void> = Promise.resolve();
  private pending = new Set<string>();
  private nextAllowedAt = 0;
  constructor(private now = Date.now) {}

  pause(seconds: number) {
    this.nextAllowedAt = Math.max(this.nextAllowedAt, this.now() + seconds * 1000);
  }

  async run(id: string, work: () => Promise<void>) {
    if (this.pending.has(id)) return;
    this.pending.add(id);
    const queued = this.tail.then(async () => {
      // Leave the job queued in the database. The authenticated poll will resume it.
      if (this.now() < this.nextAllowedAt) return;
      await work();
    });
    this.tail = queued.catch(() => {});
    try { await queued; } finally { this.pending.delete(id); }
  }
}
