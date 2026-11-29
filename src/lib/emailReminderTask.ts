/**
 * Un recordatorio de correo se guarda como tarea (no como un aviso suelto),
 * para poder asignarlo a una actividad del despacho y que la app lo notifique.
 */

export type EmailReminderSource = {
  id?: string;
  subject?: string;
  bodyPreview?: string;
  from?: { emailAddress?: { name?: string; address?: string } };
};

export type EmailReminderInput = {
  email: EmailReminderSource;
  dueDate: string;
  dueTime: string;
  activityId: string;
  activityName: string | null;
  assigneeId: string;
};

export type EmailReminderTaskPayload = {
  title: string;
  description: string;
  due_date: string;
  priority: "media";
  status: "pendiente";
  assigned_to?: string;
  activity_id?: string;
  source_email_id?: string;
  source_email_subject?: string;
  source_email_from?: string;
  tags: string[];
  /** No mostrar el aviso genérico de "tarea creada": el flujo avisa con el recordatorio. */
  quiet: true;
};

export function buildEmailReminderTask(input: EmailReminderInput): EmailReminderTaskPayload {
  const subject = (input.email.subject || "").trim();
  const senderName = input.email.from?.emailAddress?.name?.trim() || "";
  const senderEmail = input.email.from?.emailAddress?.address?.trim() || "";
  const title = subject ? `Revisar: ${subject}` : "Revisar correo";
  const who = [senderName, senderEmail && senderEmail !== senderName ? `<${senderEmail}>` : ""]
    .filter(Boolean)
    .join(" ");
  const preview = (input.email.bodyPreview || "").replace(/\s+/g, " ").trim().slice(0, 500);
  const lines = [
    who ? `Correo de: ${who}` : "",
    subject ? `Asunto: ${subject}` : "",
    input.dueTime ? `Avisar a las ${input.dueTime}` : "",
    input.activityName ? `Actividad: ${input.activityName}` : "",
    preview,
  ].filter(Boolean);

  return {
    title,
    description: lines.join("\n"),
    due_date: input.dueDate,
    priority: "media",
    status: "pendiente",
    assigned_to: input.assigneeId || undefined,
    activity_id: input.activityId || undefined,
    source_email_id: input.email.id || undefined,
    source_email_subject: subject || undefined,
    source_email_from: senderEmail || senderName || undefined,
    tags: ["recordatorio", "correo"],
    quiet: true,
  };
}

export function emailReminderNotice(input: { taskTitle: string; activityName: string | null }): {
  type: "email_reminder";
  title: string;
  body: string;
  entity_type: "task";
} {
  const title = "Recordatorio listo para revisar";
  const body = input.activityName
    ? `«${input.taskTitle}» quedó como tarea de la actividad «${input.activityName}». Ábrela para confirmar que se creó.`
    : `«${input.taskTitle}» quedó como tarea. Ábrela para asignarla a una actividad.`;
  return { type: "email_reminder", title, body, entity_type: "task" };
}

/** Cuentas vinculadas no tienen "marcar no leído"; la principal sí puede volver a leerse. */
export function readTogglePlan(
  emailId: string,
  isRead: boolean,
): { action: "read" | "unread"; label: string } | { action: "none"; label: string } {
  const linked = emailId.startsWith("outlook:") || emailId.startsWith("gmail:");
  if (!isRead) return { action: "read", label: "Marcar como leído" };
  if (linked) return { action: "none", label: "Ya está leído" };
  return { action: "unread", label: "Marcar como no leído" };
}
