import { describe, expect, it } from "vitest";
import {
  buildEmailReminderTask,
  buildSimpleProjectDraft,
  emailReminderNotice,
  emailReminderReviewPath,
  projectIdFromReminderRef,
  readTogglePlan,
  suggestedSimpleProjectName,
} from "./emailReminderTask";

const email = {
  id: "msg-1",
  subject: "Oficios de solicitud",
  bodyPreview: "Hola Polo, gracias por el paquete.",
  from: { emailAddress: { name: "Joan Colome", address: "joan@example.com" } },
};

describe("buildEmailReminderTask", () => {
  it("crea el recordatorio como pendiente de una tarea que ya existe", () => {
    const task = buildEmailReminderTask({
      email,
      dueDate: "2026-12-01",
      dueTime: "09:30",
      assigneeId: "user-1",
      placement: {
        kind: "task",
        taskId: "task-9",
        taskTitle: "Declaración de marzo",
        projectId: "proj-9",
        clientId: "cli-1",
      },
    });

    expect(task.title).toBe("Revisar: Oficios de solicitud");
    expect(task.status).toBe("pendiente");
    expect(task.parent_task_id).toBe("task-9");
    expect(task.is_subtask).toBe(true);
    expect(task.project_id).toBe("proj-9");
    expect(task.client_id).toBe("cli-1");
    expect(task.source_email_id).toBe("msg-1");
    expect(task.tags).toEqual(["recordatorio", "correo"]);
    expect(task.description).toContain("Tarea: Declaración de marzo");
    expect(task.quiet).toBe(true);
  });

  it("crea el recordatorio como tarea de un proyecto", () => {
    const task = buildEmailReminderTask({
      email,
      dueDate: "2026-12-01",
      dueTime: "09:00",
      assigneeId: "user-1",
      placement: {
        kind: "project",
        projectId: "proj-2",
        projectName: "Cierre anual",
        clientId: "cli-2",
      },
    });

    expect(task.project_id).toBe("proj-2");
    expect(task.client_id).toBe("cli-2");
    expect(task.parent_task_id).toBeUndefined();
    expect(task.is_subtask).toBeUndefined();
    expect(task.description).toContain("Proyecto: Cierre anual");
  });

  it("deja la primera tarea dentro del proyecto sencillo recién creado", () => {
    const task = buildEmailReminderTask({
      email: { subject: "" },
      dueDate: "2026-12-02",
      dueTime: "",
      assigneeId: "",
      placement: {
        kind: "new_project",
        projectId: "proj-new",
        projectName: "Seguimiento de correo",
        clientId: null,
      },
    });
    expect(task.title).toBe("Revisar correo");
    expect(task.project_id).toBe("proj-new");
    expect(task.assigned_to).toBeUndefined();
    expect(task.client_id).toBeUndefined();
  });
});

describe("buildSimpleProjectDraft", () => {
  it("arma un proyecto sin fases, con el nombre del asunto", () => {
    expect(suggestedSimpleProjectName("  Oficios de solicitud  ")).toBe("Oficios de solicitud");
    expect(suggestedSimpleProjectName("")).toBe("Seguimiento de correo");
    expect(suggestedSimpleProjectName("x".repeat(120)).endsWith("…")).toBe(true);

    const draft = buildSimpleProjectDraft({
      name: "  Oficios de solicitud ",
      email,
      clientId: "cli-2",
      assigneeId: "user-1",
    });
    expect(draft.name).toBe("Oficios de solicitud");
    expect(draft.status).toBe("activo");
    expect(draft.phases).toEqual([]);
    expect(draft.service_tags).toEqual(["correo"]);
    expect(draft.client_id).toBe("cli-2");
    expect(draft.responsible_user_id).toBe("user-1");
    expect(draft.description).toContain("Sin fases ni plantilla");
    expect(draft.description).toContain("Joan Colome");
  });
});

describe("emailReminderNotice", () => {
  it("avisa que quedó pendiente de una tarea", () => {
    const notice = emailReminderNotice({
      taskTitle: "Revisar: SAT",
      placement: { kind: "task", taskId: "t1", taskTitle: "Declaración", projectId: null, clientId: null },
    });
    expect(notice.type).toBe("email_reminder");
    expect(notice.body).toContain("Declaración");
    expect(notice.reviewLabel).toBe("Revisar tarea");
    expect(notice.entity_ref).toBeNull();
    expect(emailReminderReviewPath({ taskId: "task-1", projectId: null })).toBe("/tareas?taskId=task-1");
  });

  it("abre el proyecto cuando el recordatorio quedó ahí", () => {
    const notice = emailReminderNotice({
      taskTitle: "Revisar: SAT",
      placement: { kind: "new_project", projectId: "proj-1", projectName: "SAT marzo", clientId: null },
    });
    expect(notice.body).toContain("proyecto sencillo");
    expect(notice.body).toContain("SAT marzo");
    expect(notice.reviewLabel).toBe("Abrir proyecto");
    expect(projectIdFromReminderRef(notice.entity_ref)).toBe("proj-1");
    expect(emailReminderReviewPath({ taskId: "task-1", projectId: "proj-1" })).toBe(
      "/proyectos/proj-1?tab=tareas&taskId=task-1",
    );
  });
});

describe("readTogglePlan", () => {
  it("marca como leído cuando el correo sigue sin leer", () => {
    expect(readTogglePlan("abc", false)).toEqual({ action: "read", label: "Marcar como leído" });
  });

  it("permite volver a marcarlo como no leído en la cuenta principal", () => {
    expect(readTogglePlan("abc", true).action).toBe("unread");
  });

  it("no ofrece no-leído en cuentas vinculadas que ya están leídas", () => {
    expect(readTogglePlan("gmail:acc:1", true).action).toBe("none");
    expect(readTogglePlan("outlook:acc:1", false).action).toBe("read");
  });
});
