import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { OP_MODULE, opAllowed, moduleForOp } from "../../../supabase/functions/_shared/portal/modules.ts";

const api = readFileSync("supabase/functions/portal-api/index.ts", "utf8");

describe("C · módulos: regla en el servidor", () => {
  it("toda operación de módulo existe en la API", () => {
    for (const op of Object.keys(OP_MODULE)) expect(api, op).toContain(`"${op}"`);
  });
  it("usuario con solo Resumen y Facturas: rechaza Emisión y Buzón", () => {
    const b = ["resumen", "facturas"];
    expect(opAllowed("tablero.consultar", b)).toBe(true);
    expect(opAllowed("facturas.listar", b)).toBe(true);
    expect(opAllowed("facturas.crear", b)).toBe(false);
    expect(opAllowed("sat.notificaciones", b)).toBe(false);
  });
  it("las operaciones sin módulo (sesión, cuenta) no se bloquean", () => {
    expect(moduleForOp("sesion.actual")).toBeNull();
    expect(opAllowed("cuenta.eliminar", [])).toBe(true);
  });
  it("el despachador consulta los módulos antes de ejecutar", () => {
    expect(api.indexOf("moduleForOp(rest.join")).toBeLessThan(api.indexOf("await handler(ctx)"));
    expect(api).toMatch(/modulo_no_activo/);
  });
  it("ningún precio, plan ni campo comercial llega a la app", () => {
    const sql = readFileSync("kawiil-os/supabase/migrations/20261208130000_portal_module_catalog.sql", "utf8");
    expect(sql).toMatch(/GRANT SELECT \(key, name, description, status, sort\) ON public\.portal_modules TO authenticated/);
  });
});
