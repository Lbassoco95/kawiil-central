/**
 * Registro de lecturas de credenciales del SAT (A5).
 * Se escribe ANTES de descifrar; si no se puede escribir, no se descifra.
 * Nunca recibe ni guarda la credencial: solo quién, para qué cliente, con qué propósito y el resultado.
 */
// deno-lint-ignore no-explicit-any
type Admin = { from: (t: string) => any };

export type CertReadEntry = {
  functionName: string;
  clientId: string | null;
  organizationId?: string | null;
  credentialKind: "fiel" | "csd_sello" | "ciec";
  purpose: string;
  trigger: "cron" | "staff" | "operator_tool";
  actorUserId?: string | null;
};

export type CertReadTicket = { ok: true; requestId: string } | { ok: false };

export async function logCertReadRequested(admin: Admin, e: CertReadEntry): Promise<CertReadTicket> {
  const requestId = crypto.randomUUID();
  const { error } = await admin.from("sat_certificate_access_log").insert({
    function_name: e.functionName,
    client_id: e.clientId,
    organization_id: e.organizationId ?? null,
    credential_kind: e.credentialKind,
    purpose: e.purpose,
    trigger_kind: e.trigger,
    actor_user_id: e.actorUserId ?? null,
    outcome: "requested",
    request_id: requestId,
  });
  if (error) {
    console.error("sat_certificate_access_log: no se pudo registrar; no se descifra", error.message);
    return { ok: false };
  }
  return { ok: true, requestId };
}

/** Resultado de la lectura; solo códigos, nunca texto que pueda traer material de la credencial. */
export async function logCertReadOutcome(
  admin: Admin,
  e: CertReadEntry,
  ticket: { requestId: string },
  outcome: "completed" | "failed",
  detailCode?: string,
): Promise<void> {
  const { error } = await admin.from("sat_certificate_access_log").insert({
    function_name: e.functionName,
    client_id: e.clientId,
    organization_id: e.organizationId ?? null,
    credential_kind: e.credentialKind,
    purpose: e.purpose,
    trigger_kind: e.trigger,
    actor_user_id: e.actorUserId ?? null,
    outcome,
    request_id: ticket.requestId,
    detail: detailCode ? detailCode.slice(0, 60) : null,
  });
  if (error) console.error("sat_certificate_access_log: resultado sin registrar", error.message);
}
