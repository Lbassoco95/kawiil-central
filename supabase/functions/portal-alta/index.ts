/**
 * portal-alta — recibe la solicitud de alta por enlace (persona física o moral).
 * Pública (verify_jwt = false): se protege con captcha, límites por IP y por correo, y textos legales publicados.
 * No crea cuentas ni empresas: solo registra la solicitud; Kawiil la revisa y la aprueba.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { corsHeaders, json } from "../_shared/portal/http.ts";
import { clientIp, turnstileSiteverify } from "../_shared/portal/publicAuth.ts";
import { sha256Hex } from "../_shared/portal/hash.ts";
import { procesarAlta, type AltaInput } from "../_shared/portal/altaSolicitud.ts";

const envInt = (k: string, d: number) => {
  const n = Number(Deno.env.get(k));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : d;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let body: Partial<AltaInput>;
  try { body = await req.json(); } catch { return json({ error: "json_invalido", message: "Solicitud no válida." }, 400); }

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const salt = Deno.env.get("PORTAL_RL_SALT") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const secret = Deno.env.get("TURNSTILE_SECRET_KEY");
  const demoOrigins = (Deno.env.get("PORTAL_ALTA_DEMO_ORIGIN") ?? "").split(",").map((x) => x.trim()).filter(Boolean);

  try {
    const r = await procesarAlta({
      ip: clientIp(req.headers),
      now: () => new Date(),
      isDemoLink: (o) => !!o && demoOrigins.includes(o),
      guard: {
        turnstileSecret: secret,
        verifyTurnstile: (t, ip) => turnstileSiteverify(secret!, t, ip),
        async rateLimit(bucket, keyHash, limit, windowSeconds) {
          const { data, error } = await admin.rpc("portal_rate_limit_hit", { _bucket: bucket, _key_hash: keyHash, _limit: limit, _window_seconds: windowSeconds });
          return error || !data ? { allowed: false } : (data as { allowed: boolean });
        },
        hash: (v) => sha256Hex(new TextEncoder().encode(`${salt}|${v}`)),
        routeGuardOk: async () => true, // aquí no se crea cuenta: el cerco de rutas no aplica
        limits: {
          ipPerWindow: envInt("PORTAL_RL_IP_PER_WINDOW", 10),
          emailPerWindow: envInt("PORTAL_RL_EMAIL_PER_WINDOW", 3),
          windowSeconds: envInt("PORTAL_RL_WINDOW_SECONDS", 3600),
        },
      },
      async legalVersions() {
        const pick = async (k: string) => {
          const { data } = await admin.rpc("portal_current_legal", { _kind: k });
          const row = Array.isArray(data) ? data[0] : data;
          // Un texto provisional (is_placeholder) no cuenta como publicado: el alta sigue cerrada.
          if (!row || row.is_placeholder === true) return null;
          return (row.version as string | undefined) ?? (row.id as string | undefined) ?? null;
        };
        return { privacy: await pick("aviso_privacidad"), terms: await pick("terminos") };
      },
      async submit(payload) {
        const { error } = await admin.rpc("portal_signup_submit", { _p: payload });
        if (error) throw new Error("registro_fallido");
      },
    }, body as AltaInput);
    return json(r.body, r.status);
  } catch (e) {
    console.error("portal-alta", e instanceof Error ? e.message : "error");
    return json({ error: "interno", message: "Ocurrió un error. Intente de nuevo." }, 500);
  }
});
