import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

/**
 * El texto visible del portal no puede traer nombres internos.
 * Revisa cadenas entre comillas y texto entre etiquetas de cada archivo.
 */
const ROOT = path.resolve(__dirname, "../../portal");
const PROHIBIDOS = [
  /fixture/i, /wizard/i, /kawiil-central/i, /\bcentral\b/i, /savio/i, /facturapi/i,
  /cero inventado/i, /cablear/i, /\bAPI\b/, /\bRPC\b/, /espejo/i,
  /\bdemo\b/i, /\b(tu|tus|te)\b(?= \p{L})/iu, /\b(Elige|Escribe|Emite|Revisa|Selecciona|Descarga)\b/,
];

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) return archivos(p);
    return /\.(tsx|ts)$/.test(n) ? [p] : [];
  });
}

function textos(src: string): string[] {
  const sin = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  const out: string[] = [];
  for (const m of sin.matchAll(/"([^"\n]{3,})"|`([^`]{3,})`/g)) out.push(m[1] ?? m[2]);
  for (const m of sin.matchAll(/>([^<>{}\n]{3,})</g)) out.push(m[1]);
  // Texto de JSX en líneas propias (sin código: llamadas, asignaciones, claves).
  for (const m of sin.matchAll(/^\s+([A-ZÁÉÍÓÚa-záéíóú][^<>{}=;\n]{8,})$/gm)) {
    if (!/\w\(|\)|=>|^\w+:\s|\.\w+\b[,;]?$/.test(m[1])) out.push(m[1]);
  }
  return out;
}

// Cadenas técnicas que no se muestran (rutas, claves, módulos).
const IGNORAR = /^(\.{0,2}\/|@|v1\/|[a-z_]+\.[a-z_.]+$|https?:|[a-z0-9_-]+$|.*\.(tsx?|css|json)$)/;

describe("texto visible sin jerga interna", () => {
  const permitidos = ["lib/api.ts", "lib/supabase.ts", "lib/tipoCambio.ts", "lib/demoStore.ts", "lib/demo.ts", "lib/dataMode.ts", "lib/designPreview.ts", "lib/session.tsx"];
  for (const f of archivos(ROOT)) {
    const rel = path.relative(ROOT, f);
    if (permitidos.includes(rel) || /^(design\/types|components\/Turnstile)/.test(rel)) continue;
    it(rel, () => {
      const malos = textos(readFileSync(f, "utf8"))
        .filter((t) => !IGNORAR.test(t.trim()))
        .filter((t) => PROHIBIDOS.some((r) => r.test(t)));
      expect(malos).toEqual([]);
    });
  }
});
