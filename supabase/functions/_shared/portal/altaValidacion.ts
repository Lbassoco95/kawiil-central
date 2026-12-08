/**
 * D2: validaciones del alta por enlace, hechas en el servidor.
 * Estructura y dígito verificador del RFC, longitud por tipo de persona y régimen compatible.
 * La compatibilidad de régimen sigue la columna «persona física / persona moral» del catálogo c_RegimenFiscal;
 * el catálogo cargado en el repositorio es provisional (ver su _meta): SIN CONFIRMAR contra el archivo oficial del SAT.
 */
import { isRfcFormat, normalizeRfc, RFC_GENERICOS, isCpFiscal } from "./validate.ts";

export type TipoPersona = "fisica" | "moral";

const VALOR: Record<string, number> = (() => {
  const t: Record<string, number> = {};
  "0123456789".split("").forEach((c, i) => (t[c] = i));
  "ABCDEFGHIJKLMN".split("").forEach((c, i) => (t[c] = 10 + i));
  t["&"] = 24;
  "OPQRSTUVWXYZ".split("").forEach((c, i) => (t[c] = 25 + i));
  t[" "] = 37;
  t["Ñ"] = 38;
  return t;
})();

/** Dígito verificador del RFC (módulo 11). */
export function digitoVerificadorRfc(rfcSinDigito: string): string {
  const base = rfcSinDigito.length === 11 ? ` ${rfcSinDigito}` : rfcSinDigito; // moral: se rellena a 12
  let suma = 0;
  for (let i = 0; i < 12; i++) {
    const v = VALOR[base[i]];
    if (v === undefined) return "?";
    suma += v * (13 - i);
  }
  const r = 11 - (suma % 11);
  return r === 11 ? "0" : r === 10 ? "A" : String(r);
}

export function rfcConDigitoValido(raw: string): boolean {
  const rfc = normalizeRfc(raw);
  return digitoVerificadorRfc(rfc.slice(0, -1)) === rfc.slice(-1);
}

/** Personas a las que aplica cada régimen (catálogo c_RegimenFiscal del SAT; confirmar con el archivo oficial). */
const REGIMEN_PERSONA: Record<string, TipoPersona[]> = {
  "601": ["moral"], "603": ["moral"], "605": ["fisica"], "606": ["fisica"],
  "607": ["fisica", "moral"], "608": ["fisica"], "609": ["moral"], "610": ["fisica", "moral"],
  "611": ["fisica"], "612": ["fisica"], "614": ["fisica"], "615": ["fisica"], "616": ["fisica"],
  "620": ["moral"], "621": ["fisica"], "622": ["fisica", "moral"], "623": ["moral"],
  "624": ["moral"], "625": ["fisica"], "626": ["fisica", "moral"],
};
export const regimenCompatible = (regimen: string, persona: TipoPersona) =>
  (REGIMEN_PERSONA[regimen] ?? []).includes(persona);

export interface AltaContribuyente {
  tipo: TipoPersona;
  rfc: string;
  regimenes: string[];
  cpFiscal: string;
}
export type AltaError =
  | "tipo_invalido" | "rfc_estructura" | "rfc_digito" | "rfc_generico" | "rfc_longitud"
  | "regimen_requerido" | "regimen_incompatible" | "cp_invalido";

/** Devuelve los problemas; vacío = válido. Los mensajes para la persona se arman en la pantalla. */
export function validarAlta(a: AltaContribuyente): AltaError[] {
  const errs: AltaError[] = [];
  if (a.tipo !== "fisica" && a.tipo !== "moral") return ["tipo_invalido"];
  const rfc = normalizeRfc(a.rfc);
  if (RFC_GENERICOS.includes(rfc)) errs.push("rfc_generico");
  else if (!isRfcFormat(rfc)) errs.push("rfc_estructura");
  else {
    const esperado = a.tipo === "fisica" ? 13 : 12;
    if (rfc.length !== esperado) errs.push("rfc_longitud");
    if (!rfcConDigitoValido(rfc)) errs.push("rfc_digito");
  }
  if (!a.regimenes?.length) errs.push("regimen_requerido");
  else if (a.regimenes.some((r) => !regimenCompatible(r, a.tipo))) errs.push("regimen_incompatible");
  if (!isCpFiscal(a.cpFiscal)) errs.push("cp_invalido");
  return errs;
}

/** ¿El RFC capturado coincide con el de la constancia? Si no, el alta pasa a revisión manual (sin avisarle a la persona). */
export function coincideConConstancia(capturado: string, delPdf: string | null | undefined): boolean {
  return !!delPdf && normalizeRfc(capturado) === normalizeRfc(delPdf);
}
