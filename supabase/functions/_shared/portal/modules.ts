/**
 * Regla de módulos en el servidor (C). Cada operación de la API que pertenece a un módulo
 * se rechaza si la persona no lo tiene activo en esa empresa. Un módulo no activado no responde.
 * Las operaciones que no aparecen aquí no son de ningún módulo (sesión, cuenta, legal, archivos con dueño).
 */
export type ModuleKey =
  | "resumen" | "facturas" | "emision" | "tickets" | "constancia_opinion" | "buzon"
  | "documentos" | "mensajes" | "seguimientos" | "contabilidad" | "reloj_checador";

export const OP_MODULE: Record<string, ModuleKey> = {
  "tablero.consultar": "resumen",
  "alertas.listar": "resumen",
  "facturas.listar": "facturas",
  "facturas.periodo": "facturas",
  "facturas.detalle": "facturas",
  "facturas.cargar": "emision",
  "facturas.validar": "emision",
  "facturas.crear": "emision",
  "facturas.complemento_pago": "emision",
  "facturas.nota_credito": "emision",
  "facturas.solicitar_cancelacion": "emision",
  "catalogos.buscar": "emision",
  "plantillas.listar": "emision",
  "plantillas.guardar": "emision",
  "plantillas.cargar": "emision",
  "clientes.listar": "emision",
  "clientes.guardar": "emision",
  "sat.notificaciones": "buzon",
  "documentos.listar": "documentos",
  "documentos.descargar": "documentos",
  "tickets.listar": "tickets",
  "tickets.registrar": "tickets",
  "mensajes.listar": "mensajes",
  "mensajes.leer": "mensajes",
  "mensajes.enviar": "mensajes",
};

export function moduleForOp(op: string): ModuleKey | null {
  return OP_MODULE[op] ?? null;
}

/** Decide si una persona con estos módulos puede llamar la operación. */
export function opAllowed(op: string, modules: readonly string[]): boolean {
  const m = moduleForOp(op);
  return m === null || modules.includes(m);
}
