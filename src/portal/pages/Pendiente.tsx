import { Navigate } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import { Notice } from "../components/ui";
import { usePortal } from "../lib/session";
import { db } from "../lib/supabase";

/**
 * Fase 1: sin alta automática. La empresa la publica/vincula Kawiil desde central.
 * Fase 2 (futura) permitirá que el usuario dé de alta datos solo.
 */
export default function Pendiente() {
  const { me } = usePortal();
  if (me?.status === "activa" && (me.clients?.length ?? 0) > 0) return <Navigate to="/" replace />;

  return (
    <AuthShell title="Su cuenta está pendiente">
      <Notice tone="wait" title="Pendiente de vinculación">
        Si ya es cliente de Kawiil, el equipo de Kawiil validará su solicitud y vinculará esta cuenta ({me?.email}) con su empresa.
        Mientras tanto no verá datos ni módulos.
      </Notice>
      <Notice tone="info" title="Acceso solo con alta validada">
        Kawiil OS solo muestra lo que su empresa tiene contratado y activado. Si aún no tiene cuenta, pida a Kawiil su enlace de alta.
      </Notice>
      <button className="mt-4 w-full text-sm underline" onClick={() => db.auth.signOut()}>Cerrar sesión</button>
    </AuthShell>
  );
}
