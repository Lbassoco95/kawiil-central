import { Link } from "react-router-dom";
import AuthShell from "../components/AuthShell";

/** Página pública que piden las tiendas: cómo solicitar la eliminación de la cuenta sin instalar la app. */
export default function EliminarCuenta() {
  return (
    <AuthShell title="Eliminar mi cuenta">
      <div className="space-y-3 text-sm">
        <p>Puede eliminar su cuenta de Kawiil OS en cualquier momento.</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Ingrese a Kawiil OS con su correo y contraseña.</li>
          <li>Vaya a <strong>Cuenta</strong> y elija <strong>Eliminar mi cuenta</strong>.</li>
          <li>Confirme. Le mostramos qué se elimina y qué información debemos conservar por obligación legal, y por cuánto tiempo.</li>
        </ol>
        <p>Si ya no puede ingresar, escriba al equipo de Kawiil desde el correo con el que se registró y lo atendemos.</p>
        <p><Link className="text-primary underline" to="/ingresar">Ir a ingresar</Link></p>
      </div>
    </AuthShell>
  );
}
