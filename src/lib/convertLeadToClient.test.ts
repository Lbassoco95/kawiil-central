import { describe, expect, it } from "vitest";
import { formatConvertLeadError } from "./convertLeadToClient";

describe("formatConvertLeadError", () => {
  it("pide la etapa ganada con el nombre del tablero", () => {
    expect(formatConvertLeadError(new Error("lead_not_converted"), "Cerrado")).toBe(
      "Mueve el trato a Cerrado para guardarlo como cliente.",
    );
  });

  it("explica si la función aún no está en la API", () => {
    expect(
      formatConvertLeadError({
        code: "PGRST202",
        message: "Could not find the function public.convert_lead_to_client in the schema cache",
      }),
    ).toMatch(/migración/);
  });

  it("cubre prospecto y organización ausentes", () => {
    expect(formatConvertLeadError("lead_not_found")).toMatch(/prospecto/);
    expect(formatConvertLeadError("no_organization")).toMatch(/organización/);
  });

  it("deja un siguiente paso cuando el fallo no tiene código", () => {
    expect(formatConvertLeadError(new Error("timeout"))).toMatch(/Inténtalo de nuevo/);
  });
});
