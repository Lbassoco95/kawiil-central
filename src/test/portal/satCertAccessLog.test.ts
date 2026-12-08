import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

/**
 * A5: toda función que descifra una credencial del SAT registra la lectura ANTES de descifrar,
 * el registro es de solo agregar y nunca guarda la credencial. Y satgo-facturas rechaza sesiones ajenas al equipo.
 */
const leer = (p: string) => readFileSync(p, "utf8");
const LECTORES = [
  "supabase/functions/satgo-facturas/index.ts",
  "supabase/functions/satgo-monthly/index.ts",
  "supabase/functions/satgo-query/index.ts",
  "supabase/functions/moffin-query/index.ts",
];

describe("A5 · registro de lecturas de credenciales", () => {
  for (const f of LECTORES) {
    it(`${f}: registra antes de descifrar y no descifra si no pudo registrar`, () => {
      const src = leer(f);
      const calls = [...src.matchAll(/await decryptFielSecret\(/g)].map((m) => m.index!);
      expect(calls.length).toBeGreaterThan(0);
      for (const at of calls) {
        const before = src.slice(0, at);
        expect(before.lastIndexOf("logCertReadRequested(")).toBeGreaterThan(-1);
      }
      expect(src).toMatch(/if \(!(t_?\w+|ticket\w*)\.ok\)/);
    });
  }
  it("la rotación de secretos registra antes de descifrar", () => {
    const src = leer("tools/portal/rotate-csd-secrets.mjs");
    expect(src.indexOf('registrarLectura(r.certificate_id, "requested"')).toBeLessThan(src.indexOf("await decrypt(c.key_ciphertext"));
  });
  it("el registro es de solo agregar y nunca guarda la credencial", () => {
    const sql = leer("supabase/migrations/20261208120000_sat_certificate_access_log.sql");
    expect(sql).toMatch(/BEFORE UPDATE OR DELETE OR TRUNCATE/);
    expect(sql).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(sql).not.toMatch(/ciphertext|password|jwe/i);
    const helper = leer("supabase/functions/_shared/satCertAccessLog.ts");
    expect(helper).not.toMatch(/ciphertext|password|jwe/i);
  });
  it("satgo-facturas rechaza una sesión sin perfil de organización antes de leer credenciales", () => {
    const src = leer("supabase/functions/satgo-facturas/index.ts");
    const guard = src.indexOf('return json({ error: "Perfil no encontrado" }, 403)');
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(src.indexOf("await listFielJobs()"));
    expect(src).toMatch(/callerOrgId && row\.organization_id !== callerOrgId/);
  });
  it("las funciones de descarga leen la vista solo de e.firma, no la tabla de certificados", () => {
    for (const f of ["satgo-facturas", "satgo-monthly", "satgo-query"]) {
      expect(leer(`supabase/functions/${f}/index.ts`)).not.toMatch(/from\(["']client_sat_certificates["']\)/);
    }
  });
});

describe("A5 · el certificado de sello no se carga desde el portal", () => {
  it("portal-api rechaza csd.cargar y csd.requisitos a sesiones del portal", () => {
    const src = readFileSync("supabase/functions/portal-api/index.ts", "utf8");
    expect(src).toMatch(/const cargarCsd: Handler = async \(ctx\) => \{\s*\/\/[^\n]*\n[^\n]*\n\s*if \(ctx\.isPortal\)/);
    expect(src).toMatch(/const requisitosCsd: Handler = async \(ctx\) => \{\s*if \(ctx\.isPortal\)/);
    expect(src).toMatch(/Certificado recibido por Kawiil/);
  });
});
