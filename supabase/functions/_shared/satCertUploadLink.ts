/**
 * E2: reglas de la carga del sello (CSD) por el canal seguro. Funciones puras: se prueban sin red ni base.
 * El enlace en claro solo existe en la respuesta al emitirlo; en la base se guarda su resumen.
 */
export const LINK_MAX_HOURS = 48;

export function newUploadToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

export async function hashUploadToken(token: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, "0")).join("");
}

export function linkExpiry(now: Date, hours: number): Date {
  const h = Math.min(Math.max(hours, 1), LINK_MAX_HOURS);
  return new Date(now.getTime() + h * 3600_000);
}

export type CsdUploadCheck = { ok: true } | { ok: false; code: string; message: string };

/** El sello subido debe estar vigente y ser del RFC de la empresa; no se admite excepción de RFC para sellos. */
export function checkCsdForUpload(
  cert: { subjectRfc: string | null; notBefore: string; notAfter: string },
  clientRfc: string | null,
  rfcMatches: (a: string, b: string) => boolean,
  now: Date,
): CsdUploadCheck {
  if (new Date(cert.notBefore).getTime() > now.getTime()) {
    return { ok: false, code: "certificado_aun_no_vigente", message: "El certificado todavía no está vigente." };
  }
  if (new Date(cert.notAfter).getTime() <= now.getTime()) {
    return { ok: false, code: "certificado_vencido", message: "El certificado está vencido." };
  }
  if (!clientRfc || !cert.subjectRfc || !rfcMatches(clientRfc, cert.subjectRfc)) {
    return { ok: false, code: "rfc_no_coincide", message: "El RFC del certificado no coincide con el de la empresa." };
  }
  return { ok: true };
}
