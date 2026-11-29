/**
 * Un recordatorio de correo se guarda como tarea para poder colgarlo
 * de una tarea que ya existe, de un proyecto, o de un proyecto sencillo
 * creado en ese momento. La app avisa para que se revise.
 */

export type EmailReminderSource = {
  id?: string;
  subject?: string;
  bodyPreview?: string;
  from?: { emailAddress?: { name?: string; address?: string } };
};

export type EmailReminderPlacement =
  | {
      kind: "task";
      taskId: string;
      taskTitle: string;
      projectId?: string | null;
      clientId?: string | null;
    }
  | {
      kind: "project";
      projectId: string;
      projectName: string;
      clientId?: string | null;
    }
  | {
      kind: "new_project";
      projectId: string;
      projectName: string;
      clientId?: string | null;
    };

export type EmailReminderInput = {
  email: EmailReminderSource;
  dueDate: string;
  dueTime: string;
  assigneeId: string;
  placement: EmailReminderPlacement;
};

export type EmailReminderTaskPayload = {
  title: string;
  description: string;
  due_date: string;
  priority: "media";
  status: "pendiente";
  assigned_to?: string;
  project_id?: string;
  client_id?: string;
  parent_task_id?: string;
  is_subtask?: true;
  source_email_id?: string;
  source_email_subject?: string;
  source_email_from?: string;
  tags: string[];
  /** No mostrar el aviso genérico de "tarea creada": el flujo avisa con el recordatorio. */
  quiet: true;
};

export type SimpleProjectDraft = {
  name: string;
  description: string;
  client_id: string | null;
  status: "activo";
  responsible_user_id: string | null;
  phases: [];
  service_tags: ["correo"];
};

const PROJECT_REF_PREFIX = "project:";

function senderLine(email: EmailReminderSource): { who: string; emailAddress: string; subject: string } {
  const subject = (email.subject || "").trim();
  const senderName = email.from?.emailAddress?.name?.trim() || "";
  const emailAddress = email.from?.emailAddress?.address?.trim() || "";
  const who = [senderName, emailAddress && emailAddress !== senderName ? `<${emailAddress}>` : ""]
    .filter(Boolean)
    .join(" ");
  return { who, emailAddress, subject };
}

export function suggestedSimpleProjectName(subject: string | null | undefined): string {
  const clean = (subject || "").replace(/\s+/g, " ").trim();
  if (!clean || clean === "(sin asunto)") return "Seguimiento de correo";
  return clean.length > 90 ? `${clean.slice(0, 87).trimEnd()}…` : clean;
}

/** Proyecto mínimo: nombre, cliente opcional y esta tarea. Sin fases ni plantilla. */
export function buildSimpleProjectDraft(input: {
  name: string;
  email: EmailReminderSource;
  clientId: string;
  assigneeId: string;
}): SimpleProjectDraft {
  const { who, subject } = senderLine(input.email);
  const name = input.name.replace(/\s+/g, " ").trim() || suggestedSimpleProjectName(subject);
  const description = [
    "Proyecto sencillo para dar seguimiento a un correo. Sin fases ni plantilla.",
    who ? `De: ${who}` : "",
    subject ? `Asunto: ${subject}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  return {
    name,
    description,
    client_id: input.clientId || null,
    status: "activo",
    responsible_user_id: input.assigneeId || null,
    phases: [],
    service_tags: ["correo"],
  };
}

export function placementProjectId(placement: EmailReminderPlacement): string | null {
  const id = placement.projectId?.trim();
  return id || null;
}

export function projectRef(projectId: string | null | undefined): string | null {
  const id = projectId?.trim();
  return id ? `${PROJECT_REF_PREFIX}${id}` : null;
}

export function projectIdFromReminderRef(entityRef: string | null | undefined): string | null {
  if (!entityRef?.startsWith(PROJECT_REF_PREFIX)) return null;
  const id = entityRef.slice(PROJECT_REF_PREFIX.length).trim();
  return id || null;
}

export function emailReminderReviewPath(input: { taskId: string; projectId?: string | null }): string {
  const taskId = encodeURIComponent(input.taskId);
  const projectId = input.projectId?.trim();
  if (projectId) return `/proyectos/${projectId}?tab=tareas&taskId=${taskId}`;
  return `/tareas?taskId=${taskId}`;
}

export function buildEmailReminderTask(input: EmailReminderInput): EmailReminderTaskPayload {
  const { who, emailAddress, subject } = senderLine(input.email);
  const title = subject ? `Revisar: ${subject}` : "Revisar correo";
  const preview = (input.email.bodyPreview || "").replace(/\s+/g, " ").trim().slice(0, 500);
  const place =
    input.placement.kind === "task"
      ? `Tarea: ${input.placement.taskTitle}`
      : `Proyecto: ${input.placement.projectName}`;
  const lines = [
    who ? `Correo de: ${who}` : "",
    subject ? `Asunto: ${subject}` : "",
    input.dueTime ? `Avisar a las ${input.dueTime}` : "",
    place,
    preview,
  ].filter(Boolean);
  const projectId = placementProjectId(input.placement) ?? undefined;
  const clientId = input.placement.clientId?.trim() || undefined;

  return {
    title,
    description: lines.join("\n"),
    due_date: input.dueDate,
    priority: "media",
    status: "pendiente",
    assigned_to: input.assigneeId || undefined,
    project_id: projectId,
    client_id: clientId,
    parent_task_id: input.placement.kind === "task" ? input.placement.taskId : undefined,
    is_subtask: input.placement.kind === "task" ? true : undefined,
    source_email_id: input.email.id || undefined,
    source_email_subject: subject || undefined,
    source_email_from: emailAddress || who || undefined,
    tags: ["recordatorio", "correo"],
    quiet: true,
  };
}

export function emailReminderNotice(input: {
  taskTitle: string;
  placement: EmailReminderPlacement;
}): {
  type: "email_reminder";
  title: string;
  body: string;
  entity_type: "task";
  entity_ref: string | null;
  reviewLabel: string;
} {
  const title = "Recordatorio listo para revisar";
  const projectId = placementProjectId(input.placement);
  let body: string;
  if (input.placement.kind === "task") {
    body = projectId
      ? `«${input.taskTitle}» quedó como pendiente de la tarea «${input.placement.taskTitle}», dentro de su proyecto.`
      : `«${input.taskTitle}» quedó como pendiente de la tarea «${input.placement.taskTitle}».`;
  } else if (input.placement.kind === "new_project") {
    body = `Abrimos el proyecto sencillo «${input.placement.projectName}» y dejamos «${input.taskTitle}» como su primera tarea.`;
  } else {
    body = `«${input.taskTitle}» quedó como tarea del proyecto «${input.placement.projectName}».`;
  }
  return {
    type: "email_reminder",
    title,
    body,
    entity_type: "task",
    entity_ref: projectRef(projectId),
    reviewLabel: projectId ? "Abrir proyecto" : "Revisar tarea",
  };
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
