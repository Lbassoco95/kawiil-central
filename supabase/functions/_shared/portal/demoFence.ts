/**
 * Cerco de la empresa de demostración (B). Se aplica en el servidor, no en la pantalla.
 * Una empresa marcada is_demo en portal_companies:
 *  - nunca emite de verdad: las operaciones de emisión responden una simulación sin llamar al proveedor;
 *  - nunca toca certificados ni consultas al SAT: esas operaciones se rechazan;
 *  - queda fuera de métricas y de cobros (lo decide quien consulta con is_demo = false).
 */
export const DEMO_SIMULATED_OPS = new Set([
  "facturas.crear", "facturas.complemento_pago", "facturas.nota_credito", "facturas.solicitar_cancelacion",
]);

export const DEMO_BLOCKED_OPS = new Set([
  "csd.cargar", "csd.requisitos", "csd.revocar", "central/tickets.facturar",
]);

export type DemoFenceDecision =
  | { action: "pass" }
  | { action: "simulate" }
  | { action: "block" };

export function demoFence(op: string, companyIsDemo: boolean): DemoFenceDecision {
  if (!companyIsDemo) return { action: "pass" };
  if (DEMO_BLOCKED_OPS.has(op)) return { action: "block" };
  if (DEMO_SIMULATED_OPS.has(op)) return { action: "simulate" };
  return { action: "pass" };
}

export const DEMO_BLOCK_MESSAGE = "Esta acción no está disponible en la empresa de demostración: no usa certificados ni consulta al SAT.";

export function demoSimulatedResult(op: string) {
  return {
    simulada: true,
    operacion: op,
    estado: "simulado",
    mensaje: "Simulación: no se emitió ningún comprobante ni se contactó al proveedor de timbrado.",
  };
}
