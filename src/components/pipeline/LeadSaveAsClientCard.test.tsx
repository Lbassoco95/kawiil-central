import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { LeadSaveAsClientCard } from "./LeadSaveAsClientCard";

const mutateAsync = vi.hoisted(() => vi.fn());
const engagements = vi.hoisted(() => ({ rows: [] as { client_id: string | null }[] }));

vi.mock("@/hooks/usePipeline", () => ({
  useConvertLeadToClient: () => ({ mutateAsync, isPending: false }),
}));

vi.mock("@/hooks/useContractEngagements", () => ({
  useLeadContractEngagements: () => ({ data: engagements.rows }),
}));

function renderCard(props: Partial<ComponentProps<typeof LeadSaveAsClientCard>> = {}) {
  return render(
    <MemoryRouter>
      <LeadSaveAsClientCard
        leadId="lead-1"
        convertedClientId={null}
        isWon={false}
        wonLabel="Cerrado"
        {...props}
      />
    </MemoryRouter>,
  );
}

describe("LeadSaveAsClientCard", () => {
  beforeEach(() => {
    mutateAsync.mockReset();
    engagements.rows = [];
  });

  it("explica el paso mientras el trato no está ganado", () => {
    renderCard();
    expect(screen.getByText(/Cuando el trato llegue a/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar como cliente" })).not.toBeInTheDocument();
  });

  it("guarda el prospecto ganado como cliente", () => {
    mutateAsync.mockResolvedValue({ ok: true, client_id: "cli-1", already: false, reused: false });
    renderCard({ isWon: true });
    fireEvent.click(screen.getByRole("button", { name: "Guardar como cliente" }));
    expect(mutateAsync).toHaveBeenCalledWith("lead-1");
  });

  it("ofrece proyectos y tareas cuando ya hay cliente", () => {
    renderCard({ isWon: true, convertedClientId: "cli-9" });
    expect(screen.getByRole("link", { name: "Ver ficha" })).toHaveAttribute("href", "/clientes/cli-9");
    expect(screen.getByRole("link", { name: "Crear proyectos" })).toHaveAttribute(
      "href",
      "/clientes/cli-9?tab=proyectos",
    );
    expect(screen.getByRole("link", { name: "Crear tarea" })).toHaveAttribute(
      "href",
      "/clientes/cli-9?tab=tareas",
    );
  });

  it("reutiliza el cliente que ya creó el contrato", () => {
    engagements.rows = [{ client_id: "cli-contrato" }];
    renderCard({ isWon: true });
    expect(screen.getByRole("link", { name: "Crear proyectos" })).toHaveAttribute(
      "href",
      "/clientes/cli-contrato?tab=proyectos",
    );
    expect(screen.getByRole("button", { name: "Mostrar en el tablero" })).toBeInTheDocument();
  });
});
