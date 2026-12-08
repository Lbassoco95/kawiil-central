import { describe, expect, it } from "vitest";
import {
  coincideConConstancia, digitoVerificadorRfc, regimenCompatible, rfcConDigitoValido, validarAlta,
} from "../../../supabase/functions/_shared/portal/altaValidacion.ts";

describe("D · validación del alta en el servidor", () => {
  it("RFC de pruebas del SAT: el dígito verificador cuadra", () => {
    expect(rfcConDigitoValido("EKU9003173C9")).toBe(true);
    expect(digitoVerificadorRfc("EKU9003173C")).toBe("9");
  });
  it("un RFC con el dígito alterado se rechaza", () => {
    expect(rfcConDigitoValido("EKU9003173C8")).toBe(false);
    expect(validarAlta({ tipo: "moral", rfc: "EKU9003173C8", regimenes: ["601"], cpFiscal: "06600" })).toContain("rfc_digito");
  });
  it("estructura inválida", () => {
    expect(validarAlta({ tipo: "moral", rfc: "ABC", regimenes: ["601"], cpFiscal: "06600" })).toContain("rfc_estructura");
    expect(validarAlta({ tipo: "moral", rfc: "EKU9013323C9", regimenes: ["601"], cpFiscal: "06600" })).toContain("rfc_estructura"); // fecha imposible
  });
  it("RFC genérico no sirve para un alta", () => {
    expect(validarAlta({ tipo: "fisica", rfc: "XAXX010101000", regimenes: ["612"], cpFiscal: "06600" })).toContain("rfc_generico");
  });
  it("12 posiciones solo para moral y 13 solo para física", () => {
    expect(validarAlta({ tipo: "fisica", rfc: "EKU9003173C9", regimenes: ["612"], cpFiscal: "06600" })).toContain("rfc_longitud");
  });
  it("régimen compatible con el tipo de persona", () => {
    expect(regimenCompatible("601", "moral")).toBe(true);
    expect(regimenCompatible("601", "fisica")).toBe(false);
    expect(validarAlta({ tipo: "moral", rfc: "EKU9003173C9", regimenes: ["612"], cpFiscal: "06600" })).toContain("regimen_incompatible");
    expect(validarAlta({ tipo: "moral", rfc: "EKU9003173C9", regimenes: ["601"], cpFiscal: "06600" })).toEqual([]);
  });
  it("código postal y régimen obligatorios", () => {
    const e = validarAlta({ tipo: "moral", rfc: "EKU9003173C9", regimenes: [], cpFiscal: "66" });
    expect(e).toEqual(expect.arrayContaining(["regimen_requerido", "cp_invalido"]));
  });
  it("RFC distinto al de la constancia → revisión manual", () => {
    expect(coincideConConstancia("EKU9003173C9", "EKU9003173C9")).toBe(true);
    expect(coincideConConstancia("EKU9003173C9", "XYZ010101AB1")).toBe(false);
    expect(coincideConConstancia("EKU9003173C9", null)).toBe(false);
  });
});

describe("invitar exige onboarding listo", () => {
  it("consulta portal_invite_allowed antes de crear la cuenta", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("supabase/functions/portal-api/index.ts", "utf8");
    const i = src.indexOf("const invitar: Handler");
    const body = src.slice(i, i + 3000);
    expect(body.indexOf("portal_invite_allowed")).toBeGreaterThan(0);
    expect(body.indexOf("portal_invite_allowed")).toBeLessThan(body.indexOf("auth.admin.createUser"));
  });
});
