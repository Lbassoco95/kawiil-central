import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { checkCsdForUpload, hashUploadToken, linkExpiry, newUploadToken } from "../../../supabase/functions/_shared/satCertUploadLink.ts";

const mismo = (a: string, b: string) => a.slice(0, 12) === b.slice(0, 12);
const now = new Date("2026-12-08T12:00:00Z");
const vigente = { subjectRfc: "ABC010101AB1", notBefore: "2025-01-01T00:00:00Z", notAfter: "2029-01-01T00:00:00Z" };

describe("E2: carga del sello por el canal seguro", () => {
  it("acepta un sello vigente del RFC de la empresa", () => {
    expect(checkCsdForUpload(vigente, "ABC010101AB1", mismo, now).ok).toBe(true);
  });
  it("rechaza vencido, aún no vigente y RFC distinto", () => {
    expect(checkCsdForUpload({ ...vigente, notAfter: "2026-01-01T00:00:00Z" }, "ABC010101AB1", mismo, now)).toMatchObject({ ok: false, code: "certificado_vencido" });
    expect(checkCsdForUpload({ ...vigente, notBefore: "2027-01-01T00:00:00Z" }, "ABC010101AB1", mismo, now)).toMatchObject({ ok: false, code: "certificado_aun_no_vigente" });
    expect(checkCsdForUpload(vigente, "ZZZ010101ZZ9", mismo, now)).toMatchObject({ ok: false, code: "rfc_no_coincide" });
    expect(checkCsdForUpload(vigente, null, mismo, now)).toMatchObject({ ok: false, code: "rfc_no_coincide" });
  });
  it("el enlace caduca como máximo en 48 horas", () => {
    expect(linkExpiry(now, 9999).getTime() - now.getTime()).toBe(48 * 3600_000);
    expect(linkExpiry(now, 0).getTime() - now.getTime()).toBe(3600_000);
  });
  it("el token es aleatorio y solo se guarda su resumen", async () => {
    const a = newUploadToken(), b = newUploadToken();
    expect(a).not.toBe(b);
    expect(await hashUploadToken(a)).not.toContain(a);
    expect(await hashUploadToken(a)).toBe(await hashUploadToken(a));
  });
  it("el canal exige enlace para sellos y registra la autorización antes de emitirlo", () => {
    const src = readFileSync("supabase/functions/client-sat-certificates/index.ts", "utf8");
    expect(src).toContain('certType === "csd_sello"');
    expect(src.indexOf("sat_cert_consume_link")).toBeGreaterThan(0);
    const issue = src.slice(src.indexOf('action === "issue_link"'));
    expect(issue.indexOf("sat_certificate_authorizations")).toBeLessThan(issue.indexOf("sat_certificate_upload_links"));
  });
  it("el portal no recibe sellos", () => {
    const src = readFileSync("supabase/functions/portal-api/index.ts", "utf8");
    expect(src).toMatch(/canal_seguro/);
  });
});
