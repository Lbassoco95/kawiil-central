/**
 * Alta pública por enlace (D). Núcleo sin red: el orden importa y se prueba.
 *  1. Textos legales publicados (si no hay, el alta está cerrada).
 *  2. Captcha y límites de intentos (cierra si no hay captcha configurado).
 *  3. Validación de RFC, régimen y código postal.
 *  4. Registro. La respuesta es idéntica exista o no el RFC.
 */
import { guardPublic, type PublicGuardDeps } from "./publicAuth.ts";
import { validarAlta, type AltaError } from "./altaValidacion.ts";

export interface AltaInput {
  email: string;
  captcha_token?: string;
  link_origin?: string;
  person_type: "fisica" | "moral";
  rfc: string;
  legal_name: string;
  regimes: string[];
  fiscal_zip: string;
  contact_name: string;
  contact_role?: string;
  contact_phone?: string;
  legal_rep_name?: string;
  legal_rep_email?: string;
  module_keys?: string[];
  constancia_path?: string;
  constancia_rfc?: string;
  accepted: boolean;
}

export interface AltaDeps {
  guard: PublicGuardDeps;
  legalVersions(): Promise<{ privacy: string | null; terms: string | null }>;
  submit(payload: Record<string, unknown>): Promise<void>;
  isDemoLink(origin: string | undefined): boolean;
  ip: string | null;
  now(): Date;
}

export type AltaResult =
  | { status: 200; body: { ok: true; message: string } }
  | { status: number; body: { error: string; message: string; campos?: AltaError[] } };

export const ALTA_OK = "Recibimos su solicitud. Le escribiremos al correo que indicó cuando la revisemos.";

export async function procesarAlta(deps: AltaDeps, i: AltaInput): Promise<AltaResult> {
  const v = await deps.legalVersions();
  if (!v.privacy || !v.terms) {
    return { status: 503, body: { error: "alta_cerrada", message: "El alta todavía no está abierta. Escriba a Kawiil." } };
  }
  const g = await guardPublic(deps.guard, { kind: "registro", captchaToken: i.captcha_token, ip: deps.ip, email: i.email });
  if (g.ok === false) return { status: g.status, body: { error: g.code, message: g.message } };
  if (i.accepted !== true) {
    return { status: 400, body: { error: "falta_aceptacion", message: "Debe aceptar el aviso de privacidad y los términos." } };
  }
  const campos = validarAlta({ tipo: i.person_type, rfc: i.rfc, regimenes: i.regimes, cpFiscal: i.fiscal_zip });
  if (campos.length) return { status: 400, body: { error: "datos_invalidos", message: "Revise los datos marcados.", campos } };
  await deps.submit({
    link_origin: i.link_origin ?? "general",
    is_demo: deps.isDemoLink(i.link_origin),
    person_type: i.person_type, rfc: i.rfc.trim().toUpperCase(), legal_name: i.legal_name.trim(),
    regimes: i.regimes, fiscal_zip: i.fiscal_zip, contact_name: i.contact_name.trim(), contact_role: i.contact_role,
    contact_email: i.email.trim().toLowerCase(), contact_phone: i.contact_phone,
    legal_rep_name: i.legal_rep_name, legal_rep_email: i.legal_rep_email, module_keys: i.module_keys ?? [],
    constancia_path: i.constancia_path, constancia_rfc: i.constancia_rfc ?? null, // la base marca revisión manual si falta o no coincide
    privacy_version: v.privacy, terms_version: v.terms, accepted_at: deps.now().toISOString(),
  });
  return { status: 200, body: { ok: true, message: ALTA_OK } };
}
