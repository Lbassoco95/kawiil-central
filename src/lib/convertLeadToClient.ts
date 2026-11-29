/**
 * Mensajes de `convert_lead_to_client` para la ficha del prospecto.
 * El alta real ocurre en la función de Postgres; aquí solo se explica el resultado.
 */

type ErrorLike = {
  message?: unknown;
  details?: unknown;
  hint?: unknown;
  code?: unknown;
};

function asRecord(value: unknown): ErrorLike | null {
  if (value && typeof value === "object") return value as ErrorLike;
  return null;
}

function pickString(value: unknown): string | null {
  if (typeof value === "string" && value.trim() && value !== "[object Object]") return value.trim();
  return null;
}

export function formatConvertLeadError(error: unknown, wonLabel = "Cerrado"): string {
  const rec = asRecord(error);
  const blob = [
    error instanceof Error ? error.message : pickString(error),
    pickString(rec?.message),
    pickString(rec?.details),
    pickString(rec?.hint),
    pickString(rec?.code),
  ]
    .filter(Boolean)
    .join(" ");

  if (/schema cache|could not find the function|PGRST202/i.test(blob)) {
    return "Guardar como cliente todavía no está publicado en la base. Aplica la migración y vuelve a intentar.";
  }
  if (blob.includes("lead_not_converted")) {
    return `Mueve el trato a ${wonLabel} para guardarlo como cliente.`;
  }
  if (blob.includes("lead_not_found")) {
    return "No encontramos este prospecto en tu organización.";
  }
  if (blob.includes("no_organization")) {
    return "No pudimos identificar tu organización. Recarga la sesión e inténtalo de nuevo.";
  }
  return "No pudimos guardar el cliente. Inténtalo de nuevo en un momento.";
}
