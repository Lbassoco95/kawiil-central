import { describe, expect, it } from "vitest";
import { buildEmailReminderTask, emailReminderNotice, readTogglePlan } from "./emailReminderTask";

const email = {
  id: "msg-1",
  subject: "Oficios de solicitud",
  bodyPreview: "Hola Polo, gracias por el paquete.",
  from: { emailAddress: { name: "Joan Colome", address: "joan@example.com" } },
};

describe("buildEmailReminderTask", () => {
  it("crea una tarea pendiente ligada al correo y a la actividad", () => {
    const task = buildEmailReminderTask({
      email,
      dueDate: "2026-12-01",
      dueTime: "09:30",
      activityId: "act-1",
      activityName: "Cierre mensual",
      assigneeId: "user-1",
    });

    expect(task.title).toBe("Revisar: Oficios de solicitud");
    expect(task.status).toBe("pendiente");
    expect(task.priority).toBe("media");
    expect(task.due_date).toBe("2026-12-01");
    expect(task.activity_id).toBe("act-1");
    expect(task.assigned_to).toBe("user-1");
    expect(task.source_email_id).toBe("msg-1");
    expect(task.source_email_from).toBe("joan@example.com");
    expect(task.tags).toEqual(["recordatorio", "correo"]);
    expect(task.description).toContain("Joan Colome");
    expect(task.description).toContain("Actividad: Cierre mensual");
    expect(task.description).toContain("Avisar a las 09:30");
    expect(task.quiet).toBe(true);
  });

  it("permite crear la tarea sin actividad para asignarla después", () => {
    const task = buildEmailReminderTask({
      email: { subject: "" },
      dueDate: "2026-12-02",
      dueTime: "",
      activityId: "",
      activityName: null,
      assigneeId: "",
    });
    expect(task.title).toBe("Revisar correo");
    expect(task.activity_id).toBeUndefined();
    expect(task.assigned_to).toBeUndefined();
  });
});

describe("emailReminderNotice", () => {
  it("avisa que el recordatorio quedó como tarea de la actividad", () => {
    const notice = emailReminderNotice({ taskTitle: "Revisar: SAT", activityName: "Declaración" });
    expect(notice.type).toBe("email_reminder");
    expect(notice.entity_type).toBe("task");
    expect(notice.title).toMatch(/revisar/i);
    expect(notice.body).toContain("Declaración");
    expect(notice.body).toContain("tarea");
  });

  it("pide asignar la tarea a una actividad cuando aún no hay una", () => {
    const notice = emailReminderNotice({ taskTitle: "Revisar correo", activityName: null });
    expect(notice.body).toMatch(/actividad/i);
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
