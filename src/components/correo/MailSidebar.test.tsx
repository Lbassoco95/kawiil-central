import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MailSidebar } from "./MailSidebar";

vi.mock("@/hooks/useMicrosoft", () => ({
  useOutlookEmails: () => ({ data: { pages: [{ emails: [] }] } }),
  useMailFolders: () => ({ data: { folders: [{ id: "inbox", displayName: "Bandeja de entrada", wellKnownFolderName: "inbox", unreadItemCount: 67 }] }, isFetching: false, refetch: vi.fn() }),
  useChildFolders: () => ({ data: [], isLoading: false }),
  useEmailUserLabels: () => ({ data: [] }),
  useCreateEmailLabel: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useMicrosoftConnection: () => ({
    profile: { mail: "polo@kawiil.mx", displayName: "Polo" },
    isConnected: true,
    connectionError: null,
    isLoading: false,
  }),
}));

vi.mock("@/hooks/useLinkedAccounts", () => ({
  useLinkedAccounts: () => ({
    data: [{
      id: "g1",
      provider: "google",
      email: "fondos@gmail.com",
      display_name: "Fondeadora",
      status: "connected",
      calendar_enabled: false,
      mail_enabled: true,
      last_error: null,
      created_at: "2026-01-01",
    }],
  }),
  useLinkedOutlookInboxMeta: () => ({ data: { accounts: [] } }),
  useLinkedOutlookMailFolders: () => ({ data: { folders: [] }, isLoading: false, error: null }),
  useGmailInboxMeta: () => ({ data: { accounts: [{ accountId: "g1", unreadItemCount: 4 }] } }),
  useGmailLabels: () => ({ data: [] }),
  useGoogleConnection: () => ({ connect: vi.fn(), isConnecting: false }),
  useOutlookConnection: () => ({ connect: vi.fn(), isConnecting: false }),
}));

vi.mock("@/lib/accountColors", () => ({
  useAccountColor: () => () => "hsl(217 91% 55%)",
}));

function renderSidebar() {
  localStorage.setItem("kawiil-cal-primary-name", "KAWiiL");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MailSidebar
        activeTab="inbox"
        onSelectTab={() => {}}
        onCompose={() => {}}
        onSelectFolder={() => {}}
        onSelectLabel={() => {}}
      />
    </QueryClientProvider>,
  );
}

describe("MailSidebar buzones", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("muestra la navegación y el correo de cada buzón conectado", () => {
    renderSidebar();
    expect(screen.getByRole("button", { name: "Redactar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Bandeja/ })).toBeInTheDocument();
    expect(screen.getByText("Buzones conectados")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /KAWiiL/ })).toHaveTextContent("polo@kawiil.mx");
    expect(screen.getByRole("button", { name: /KAWiiL/ })).toHaveTextContent("Conectado");
    expect(screen.getByRole("button", { name: /Fondeadora/ })).toHaveTextContent("fondos@gmail.com");
    expect(screen.getByRole("button", { name: /Fondeadora/ })).toHaveTextContent("Gmail · conectado");
  });
});
