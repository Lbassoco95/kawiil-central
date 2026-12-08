import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import AuthShell from "../components/AuthShell";
import { Notice } from "../components/ui";
import Turnstile, { turnstileSiteKey, type TurnstileHandle } from "../components/Turnstile";
import { db } from "../lib/supabase";
import { validarAlta, type AltaError, type TipoPersona } from "../../../supabase/functions/_shared/portal/altaValidacion";

const MENSAJES: Record<AltaError, string> = {
  tipo_invalido: "Elija si es persona física o moral.",
  rfc_generico: "Ese RFC es genérico; indique el RFC propio.",
  rfc_estructura: "El RFC no tiene un formato válido.",
  rfc_longitud: "La longitud del RFC no corresponde al tipo de persona.",
  rfc_digito: "El RFC no es válido: revise los caracteres.",
  regimen_requerido: "Indique al menos un régimen fiscal.",
  regimen_incompatible: "Ese régimen no corresponde al tipo de persona.",
  cp_invalido: "El código postal fiscal debe tener 5 dígitos.",
};

/** Alta por enlace: persona física o moral. Solo recibe la solicitud; Kawiil la revisa antes de activar nada. */
export default function Alta() {
  const [params] = useSearchParams();
  const [tipo, setTipo] = useState<TipoPersona>("moral");
  const [f, setF] = useState({ rfc: "", nombre: "", regimen: "", cp: "", contacto: "", correo: "", telefono: "", acepto: false });
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [errs, setErrs] = useState<AltaError[]>([]);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const widget = useRef<TurnstileHandle>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF((p) => ({ ...p, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problemas = validarAlta({ tipo, rfc: f.rfc, regimenes: f.regimen ? [f.regimen.trim()] : [], cpFiscal: f.cp });
    setErrs(problemas);
    if (problemas.length) return;
    setBusy(true);
    const { data, error } = await db.functions.invoke("portal-alta", {
      body: {
        email: f.correo.trim(), captcha_token: captcha, link_origin: params.get("o") ?? "general", person_type: tipo,
        rfc: f.rfc.trim().toUpperCase(), legal_name: f.nombre.trim(), regimes: [f.regimen.trim()], fiscal_zip: f.cp.trim(),
        contact_name: f.contacto.trim(), contact_phone: f.telefono.trim() || undefined, accepted: f.acepto,
      },
    });
    setBusy(false);
    widget.current?.reset();
    if (error) {
      let m = "No se pudo enviar. Intente de nuevo.";
      try { m = (await (error as { context?: Response }).context?.json())?.message ?? m; } catch { /* sin cuerpo */ }
      setMsg({ tone: "bad", text: m });
    } else setMsg({ tone: "ok", text: (data as { message: string }).message });
  };

  return (
    <AuthShell title="Solicitar el alta de su empresa">
      <form onSubmit={submit} className="space-y-4">
        <div role="radiogroup" aria-label="Tipo de persona" className="flex gap-4">
          {(["moral", "fisica"] as const).map((t) => (
            <label key={t} className="flex items-center gap-2 text-sm">
              <input type="radio" name="tipo" checked={tipo === t} onChange={() => setTipo(t)} />
              {t === "moral" ? "Persona moral" : "Persona física"}
            </label>
          ))}
        </div>
        <div><Label htmlFor="rfc">RFC</Label><Input id="rfc" required value={f.rfc} onChange={set("rfc")} autoCapitalize="characters" /></div>
        <div><Label htmlFor="nombre">{tipo === "moral" ? "Razón social" : "Nombre completo"}</Label><Input id="nombre" required value={f.nombre} onChange={set("nombre")} /></div>
        <div><Label htmlFor="reg">Régimen fiscal (clave del SAT, por ejemplo 601)</Label><Input id="reg" required value={f.regimen} onChange={set("regimen")} /></div>
        <div><Label htmlFor="cp">Código postal fiscal</Label><Input id="cp" required inputMode="numeric" maxLength={5} value={f.cp} onChange={set("cp")} /></div>
        <div><Label htmlFor="con">Nombre de la persona de contacto</Label><Input id="con" required value={f.contacto} onChange={set("contacto")} /></div>
        <div><Label htmlFor="correo">Correo electrónico</Label><Input id="correo" type="email" required value={f.correo} onChange={set("correo")} /></div>
        <div><Label htmlFor="tel">Teléfono (opcional)</Label><Input id="tel" type="tel" value={f.telefono} onChange={set("telefono")} /></div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={f.acepto} onChange={set("acepto")} required />
          <span>He leído y acepto el <Link className="underline" to="/legal/aviso_privacidad">aviso de privacidad</Link> y los <Link className="underline" to="/legal/terminos">términos</Link>.</span>
        </label>
        {errs.length > 0 && <Notice tone="bad">{errs.map((x) => MENSAJES[x]).join(" ")}</Notice>}
        <Turnstile ref={widget} onToken={setCaptcha} />
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        <Button type="submit" className="w-full" disabled={busy || !captcha || !turnstileSiteKey()}>{busy ? "Enviando…" : "Enviar solicitud"}</Button>
        <p className="text-xs text-muted-foreground">Esta solicitud no activa su cuenta: el equipo de Kawiil la revisa y le responde por correo. No le pedimos certificados ni contraseñas del SAT aquí.</p>
      </form>
    </AuthShell>
  );
}
