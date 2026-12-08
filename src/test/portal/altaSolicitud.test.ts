import { describe, expect, it } from "vitest";
import { procesarAlta, type AltaDeps, type AltaInput } from "../../../supabase/functions/_shared/portal/altaSolicitud.ts";

const base: AltaInput = {
  email: "a@b.mx", captcha_token: "ok", person_type: "moral", rfc: "KAW010101AB1".slice(0, 12), legal_name: "Empresa SA",
  regimes: ["601"], fiscal_zip: "06600", contact_name: "Ana", accepted: true,
};
function deps(over: Partial<AltaDeps> & { captcha?: boolean; legal?: boolean; calls?: string[] } = {}): AltaDeps {
  const calls = over.calls ?? [];
  return {
    ip: "1.1.1.1", now: () => new Date("2026-12-08T00:00:00Z"), isDemoLink: () => false,
    legalVersions: async () => (over.legal === false ? { privacy: null, terms: null } : { privacy: "p1", terms: "t1" }),
    submit: async () => { calls.push("submit"); },
    guard: {
      turnstileSecret: "s", verifyTurnstile: async () => ({ success: over.captcha !== false, errorCodes: [] }),
      rateLimit: async () => ({ allowed: true }), hash: async (v) => v, routeGuardOk: async () => true,
      limits: { ipPerWindow: 10, emailPerWindow: 3, windowSeconds: 3600 },
    },
    ...over,
  } as AltaDeps;
}

describe("alta pública", () => {
  it("cerrada si no hay textos legales publicados", async () => {
    const calls: string[] = [];
    const r = await procesarAlta(deps({ legal: false, calls }), base);
    expect(r.status).toBe(503);
    expect(calls).toEqual([]);
  });
  it("sin captcha válido no registra nada", async () => {
    const calls: string[] = [];
    const r = await procesarAlta(deps({ captcha: false, calls }), base);
    expect(r.status).toBe(403);
    expect(calls).toEqual([]);
  });
  it("sin captcha configurado cierra (fail-closed)", async () => {
    const d = deps(); d.guard.turnstileSecret = null;
    expect((await procesarAlta(d, base)).status).toBe(503);
  });
  it("exige aceptar los textos", async () => {
    expect((await procesarAlta(deps(), { ...base, accepted: false })).status).toBe(400);
  });
  it("rechaza RFC mal formado sin registrar", async () => {
    const calls: string[] = [];
    const r = await procesarAlta(deps({ calls }), { ...base, rfc: "XXX" });
    expect(r.status).toBe(400);
    expect(calls).toEqual([]);
  });
  it("límite de intentos por IP", async () => {
    const d = deps(); d.guard.rateLimit = async () => ({ allowed: false });
    expect((await procesarAlta(d, base)).status).toBe(429);
  });
});
