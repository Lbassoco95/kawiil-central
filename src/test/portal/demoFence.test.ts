import { describe, expect, it } from "vitest";
import { demoFence } from "../../../supabase/functions/_shared/portal/demoFence.ts";
import { readFileSync } from "node:fs";

describe("cerco de la empresa de demostración", () => {
  it("empresa real: todo pasa", () => {
    for (const op of ["facturas.crear", "csd.cargar", "tablero.consultar"]) expect(demoFence(op, false).action).toBe("pass");
  });
  it("empresa de demostración: emisión simulada, certificados bloqueados", () => {
    expect(demoFence("facturas.crear", true).action).toBe("simulate");
    expect(demoFence("facturas.nota_credito", true).action).toBe("simulate");
    expect(demoFence("csd.cargar", true).action).toBe("block");
    expect(demoFence("csd.revocar", true).action).toBe("block");
    expect(demoFence("tablero.consultar", true).action).toBe("pass");
  });
  it("el despachador aplica el cerco antes de ejecutar el manejador", () => {
    const src = readFileSync("supabase/functions/portal-api/index.ts", "utf8");
    expect(src.indexOf("demoFence(rest.join")).toBeGreaterThan(0);
    expect(src.indexOf("demoFence(rest.join")).toBeLessThan(src.indexOf("data: await handler(ctx)"));
  });
});
