import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MailReminderDialog } from "./MailReminderDialog";

const mutate = vi.fn();

vi.mock("@/hooks/useTasks", () => ({
  useCreateTask: () => ({ mutate, isPending: false }),
  useProfiles: () => ({
    data: [{ user_id: "user-1", full_name: "Polo", email: "polo@kawiil.mx" }],
  }),
}));

vi.mock("@/hooks/useActivities", () => ({
  useActivities: () => ({
    data: [{ id: "act-1", name: "Cierre mensual", status: "en_curso" }],
  }),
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
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: null, error: null }),
        }),
      }),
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
  });

  it("explica que el recordatorio se guarda como tarea de una actividad", () => {
    renderDialog();
    expect(screen.getByText(/se guarda como tarea/i)).toBeInTheDocument();
    expect(screen.getByText("Actividad")).toBeInTheDocument();
    expect(screen.getByText(/pendiente de esa actividad/i)).toBeInTheDocument();
    expect(screen.getByText("Oficios de solicitud")).toBeInTheDocument();
  });

  it("al guardar arma una tarea ligada al correo", () => {
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Crear tarea" }));
    expect(mutate).toHaveBeenCalledTimes(1);
    const payload = mutate.mock.calls[0][0];
    expect(payload.title).toBe("Revisar: Oficios de solicitud");
    expect(payload.status).toBe("pendiente");
    expect(payload.source_email_id).toBe("msg-1");
    expect(payload.assigned_to).toBe("user-1");
    expect(payload.tags).toEqual(["recordatorio", "correo"]);
    expect(payload.quiet).toBe(true);
    expect(payload.due_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("permite asignar la tarea a una actividad antes de crearla", async () => {
    renderDialog();
    fireEvent.click(screen.getAllByRole("combobox")[0]);
    fireEvent.click(await screen.findByText(/Cierre mensual/));
    fireEvent.click(screen.getByRole("button", { name: "Crear tarea" }));
    const payload = mutate.mock.calls[0][0];
    expect(payload.activity_id).toBe("act-1");
    expect(payload.description).toContain("Actividad: Cierre mensual");
  });
});
