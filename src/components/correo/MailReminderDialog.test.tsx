import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MailReminderDialog } from "./MailReminderDialog";

const mutate = vi.fn();
const inserts = vi.hoisted(() => ({ calls: [] as Array<{ table: string; row: Record<string, unknown> }> }));

vi.mock("@/hooks/useTasks", () => ({
  useCreateTask: () => ({ mutate, isPending: false }),
  useProfiles: () => ({
    data: [{ user_id: "user-1", full_name: "Polo", email: "polo@kawiil.mx" }],
  }),
  useTasks: () => ({
    data: [
      {
        id: "task-9",
        title: "Declaración de marzo",
        status: "pendiente",
        project_id: "proj-9",
        client_id: "cli-1",
        projects: { name: "Fiscal" },
      },
      {
        id: "task-done",
        title: "Ya cerrada",
        status: "completada",
        project_id: null,
        client_id: null,
        projects: null,
      },
    ],
  }),
}));

vi.mock("@/hooks/useProjects", () => ({
  useProjects: () => ({
    data: [
      {
        id: "proj-2",
        name: "Cierre anual",
        status: "activo",
        client_id: "cli-2",
        clients: { name: "Fondeadora" },
      },
      {
        id: "proj-old",
        name: "Archivado",
        status: "completado",
        client_id: null,
        clients: null,
      },
    ],
  }),
}));

vi.mock("@/hooks/useClientSelectOptions", () => ({
  useClientSelectOptions: () => [{ value: "cli-2", label: "Fondeadora" }],
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: { organization_id: "org-1" }, error: null }),
        }),
      }),
      insert: (row: Record<string, unknown>) => {
        inserts.calls.push({ table, row });
        return {
          select: () => ({
            single: async () => ({
              data: { id: "proj-new", name: String(row.name ?? "Oficios de solicitud"), organization_id: "org-1" },
              error: null,
            }),
          }),
        };
      },
    }),
  },
}));

function renderDialog() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MailReminderDialog
        open
        email={{
          id: "msg-1",
          subject: "Oficios de solicitud",
          bodyPreview: "Hola Polo",
          from: { emailAddress: { name: "Joan Colome", address: "joan@example.com" } },
        }}
        onOpenChange={() => {}}
      />
    </QueryClientProvider>,
  );
}

describe("MailReminderDialog", () => {
  beforeEach(() => {
    mutate.mockReset();
    inserts.calls = [];
  });

  it("explica que el recordatorio se cuelga de una tarea, un proyecto o un proyecto sencillo", () => {
    renderDialog();
    expect(screen.getByText(/proyecto sencillo/i)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Tarea" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Proyecto" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Proyecto nuevo" })).toBeInTheDocument();
    expect(screen.getByText(/tarea de ese proyecto/i)).toBeInTheDocument();
    expect(screen.queryByText(/actividad/i)).not.toBeInTheDocument();
  });

  it("guarda el recordatorio como tarea del proyecto elegido", async () => {
    renderDialog();
    fireEvent.click(screen.getByText("Elegir proyecto"));
    fireEvent.click(await screen.findByText(/Cierre anual/));
    fireEvent.click(screen.getByRole("button", { name: "Crear tarea" }));
    expect(mutate).toHaveBeenCalledTimes(1);
    const payload = mutate.mock.calls[0][0];
    expect(payload.project_id).toBe("proj-2");
    expect(payload.client_id).toBe("cli-2");
    expect(payload.parent_task_id).toBeUndefined();
    expect(payload.source_email_id).toBe("msg-1");
    expect(payload.quiet).toBe(true);
  });

  it("guarda el recordatorio como pendiente de una tarea abierta", async () => {
    renderDialog();
    fireEvent.click(screen.getByRole("radio", { name: "Tarea" }));
    fireEvent.click(screen.getByText("Elegir tarea"));
    fireEvent.click(await screen.findByText(/Declaración de marzo/));
    expect(screen.queryByText("Ya cerrada")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Crear tarea" }));
    const payload = mutate.mock.calls[0][0];
    expect(payload.parent_task_id).toBe("task-9");
    expect(payload.is_subtask).toBe(true);
    expect(payload.project_id).toBe("proj-9");
    expect(payload.description).toContain("Tarea: Declaración de marzo");
  });

  it("crea un proyecto sencillo y deja el recordatorio como su primera tarea", async () => {
    renderDialog();
    fireEvent.click(screen.getByRole("radio", { name: "Proyecto nuevo" }));
    expect(screen.getByLabelText("Nombre del proyecto")).toHaveValue("Oficios de solicitud");
    expect(screen.getByText(/sin fases ni plantilla/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Crear proyecto y tarea" }));
    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    expect(inserts.calls.some((call) => call.table === "projects")).toBe(true);
    const draft = inserts.calls.find((call) => call.table === "projects")?.row;
    expect(draft?.name).toBe("Oficios de solicitud");
    expect(draft?.phases).toEqual([]);
    expect(draft?.status).toBe("activo");
    const payload = mutate.mock.calls[0][0];
    expect(payload.project_id).toBe("proj-new");
    expect(payload.title).toBe("Revisar: Oficios de solicitud");
  });
});
