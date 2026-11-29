import { useState, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  PenLine,
  Inbox,
  Star,
  Users,
  AlertCircle,
  FileText,
  Building,
  Send,
  FileEdit,
  Folder,
  Plus,
  X,
  Loader2,
  Search,
  ChevronRight,
  ChevronDown,
  RefreshCw,
  Mail,
  Bell,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { type MailTabId } from "./MailTabs";
import {
  useOutlookEmails,
  useMailFolders,
  useChildFolders,
  useEmailUserLabels,
  useCreateEmailLabel,
  useMicrosoftConnection,
} from "@/hooks/useMicrosoft";
import { getLabelStyle, LABEL_COLORS } from "./MailLabelPicker";
import {
  useLinkedAccounts,
  useLinkedOutlookInboxMeta,
  useLinkedOutlookMailFolders,
  useGmailInboxMeta,
  useGmailLabels,
  useGoogleConnection,
  useOutlookConnection,
  type LinkedAccount,
} from "@/hooks/useLinkedAccounts";
import { useAccountColor } from "@/lib/accountColors";
import { MailAccountBadge } from "./MailAccountBadge";

// Nombre de la cuenta principal de Kawiil (Microsoft 365), compartido con el calendario:
// se lee del MISMO valor de localStorage que usa el calendario. El color se resuelve con
// useAccountColor() (BD + localStorage), consistente con todas las demás cuentas.
function readPrimaryName(): string {
  try {
    return (typeof window !== "undefined" && window.localStorage.getItem("kawiil-cal-primary-name")) || "";
  } catch { return ""; }
}

function MailboxInfoRow({
  email,
  name,
  detail,
  unread,
  color,
  active,
  onClick,
}: {
  email: string;
  name: string;
  detail: string;
  unread: number;
  color?: string;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={email || name}
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-2 py-1 text-left transition-colors cursor-pointer",
        active ? "bg-accent" : "hover:bg-accent/60",
      )}
    >
      <MailAccountBadge email={email || name || "?"} color={color || "hsl(217 91% 55%)"} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1">
          <span className="truncate text-[12px] font-semibold text-foreground">{name}</span>
          {unread > 0 && (
            <span className="ml-auto shrink-0 text-[10.5px] font-medium tabular-nums text-muted-foreground">{unread}</span>
          )}
        </span>
        <span className="block truncate text-[10.5px] text-muted-foreground" title={email || detail}>
          {[email, detail].filter(Boolean).join(" · ")}
        </span>
      </span>
    </button>
  );
}

interface MailSidebarProps {
  activeTab: MailTabId;
  onSelectTab: (tab: MailTabId) => void;
  onCompose: () => void;
  onSelectFolder: (id: string, name: string) => void;
  activeCustomFolderId?: string;
  activeLabelId?: string | null;
  onSelectLabel: (id: string | null) => void;
  /**
   * "desktop": columna fija de 200px, visible solo desde `lg`.
   * "sheet": ancho completo y siempre visible; se usa dentro de la hoja de buzones en móvil.
   */
  variant?: "desktop" | "sheet";
}

interface NavItem {
  id: MailTabId;
  label: string;
  icon: React.ReactNode;
  dot?: string;
}

const NAV_ITEMS: NavItem[] = [
  { id: "inbox", label: "Bandeja", icon: <Inbox className="w-[15px] h-[15px]" /> },
  { id: "starred", label: "Destacados", icon: <Star className="w-[15px] h-[15px]" /> },
  { id: "clientes", label: "Clientes", icon: <Users className="w-[15px] h-[15px]" />, dot: "hsl(210 100% 47%)" },
  { id: "sat", label: "SAT", icon: <AlertCircle className="w-[15px] h-[15px]" />, dot: "hsl(0 72% 51%)" },
  { id: "facturas", label: "Facturas", icon: <FileText className="w-[15px] h-[15px]" />, dot: "hsl(32 90% 48%)" },
  { id: "interno", label: "Interno", icon: <Building className="w-[15px] h-[15px]" />, dot: "hsl(157 72% 36%)" },
  { id: "notificaciones", label: "Notificaciones", icon: <Bell className="w-[15px] h-[15px]" /> },
  { id: "sentItems", label: "Enviados", icon: <Send className="w-[15px] h-[15px]" /> },
  { id: "drafts", label: "Borradores", icon: <FileEdit className="w-[15px] h-[15px]" /> },
];

// Well-known folder names from Graph API (wellKnownFolderName field).
const WELL_KNOWN_IDS = new Set([
  "inbox", "drafts", "sentitems", "deleteditems", "junkemail",
  "outbox", "archive", "msgfolderroot", "recoverableitemsdeletions",
  "conversationhistory", "scheduled",
]);

// Display name fallback: Graph API sometimes omits wellKnownFolderName for system folders
// when they are returned as children of another folder. We filter these by known
// Spanish and English display names to avoid duplicating nav items.
const SYSTEM_DISPLAY_NAMES = new Set([
  // Spanish (Microsoft 365 es-MX / es-ES)
  "bandeja de entrada", "borradores", "elementos enviados", "enviados",
  "elementos eliminados", "correo eliminado", "correo no deseado",
  "archivo", "bandeja de salida", "historial de conversaciones",
  // English
  "inbox", "drafts", "sent items", "deleted items", "junk email",
  "archive", "outbox", "conversation history", "scheduled",
]);

function isSystemFolder(f: { wellKnownFolderName?: string; displayName: string }): boolean {
  if (f.wellKnownFolderName && WELL_KNOWN_IDS.has(f.wellKnownFolderName.toLowerCase())) return true;
  if (SYSTEM_DISPLAY_NAMES.has(f.displayName.toLowerCase().trim())) return true;
  return false;
}

function buildFolderTree(folders: FolderItem[]): {
  roots: FolderItem[];
  childrenMap: Map<string, FolderItem[]>;
} {
  const byId = new Map<string, FolderItem>();
  for (const f of folders) byId.set(f.id, f);
  const childrenMap = new Map<string, FolderItem[]>();
  const roots: FolderItem[] = [];
  for (const f of folders) {
    const pid = f.parentFolderId;
    if (pid && byId.has(pid)) {
      const arr = childrenMap.get(pid) ?? [];
      arr.push(f);
      childrenMap.set(pid, arr);
    } else {
      roots.push(f);
    }
  }
  if (roots.length === 0 && folders.length > 0) {
    return { roots: folders, childrenMap: new Map() };
  }
  return { roots, childrenMap };
}

type FolderItem = {
  id: string;
  displayName: string;
  wellKnownFolderName?: string;
  unreadItemCount?: number;
  childFolderCount?: number;
  parentFolderId?: string;
};

function FolderRow({
  folder,
  depth,
  activeCustomFolderId,
  onSelectLabel,
  onSelectFolder,
  expandedFolderIds,
  toggleExpanded,
  searchActive,
}: {
  folder: FolderItem;
  depth: number;
  activeCustomFolderId?: string;
  onSelectLabel: (id: string | null) => void;
  onSelectFolder: (id: string, name: string) => void;
  expandedFolderIds: Set<string>;
  toggleExpanded: (id: string) => void;
  searchActive: boolean;
}) {
  const isExpanded = expandedFolderIds.has(folder.id);
  const hasChildren = (folder.childFolderCount ?? 0) > 0;
  const { data: children = [], isLoading: childrenLoading } = useChildFolders(
    isExpanded && !searchActive ? folder.id : null,
  );
  const active = activeCustomFolderId === folder.id;
  const MAX_DEPTH = 5;

  return (
    <>
      <div
        className={cn(
          "flex items-center gap-0 w-full rounded-md transition-colors",
          active
            ? "bg-accent text-foreground font-semibold border-l-2 border-primary"
            : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
        )}
        style={{ paddingLeft: depth * 12 }}
      >
        {/* Expand/collapse chevron — only visible when not searching and folder has children */}
        {hasChildren && !searchActive ? (
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggleExpanded(folder.id);
            }}
            title={isExpanded ? "Contraer" : "Expandir"}
            className="flex items-center justify-center w-5 h-8 shrink-0 text-muted-foreground/60 hover:text-foreground"
          >
            {isExpanded ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
          </button>
        ) : (
          <span className="w-5 shrink-0" />
        )}

        {/* Folder name button */}
        <button
          onClick={() => { onSelectLabel(null); onSelectFolder(folder.id, folder.displayName); }}
          className={cn(
            "flex items-center gap-2 flex-1 h-8 text-[12px] text-left min-w-0",
            active ? "pr-2.5" : "pr-2.5",
          )}
        >
          <Folder className={cn("w-[13px] h-[13px] shrink-0", active ? "text-primary" : "text-muted-foreground/70")} />
          <span className="flex-1 truncate">{folder.displayName}</span>
          {(folder.unreadItemCount ?? 0) > 0 && (
            <span className="text-[10px] font-medium text-muted-foreground/70 shrink-0">
              {folder.unreadItemCount}
            </span>
          )}
        </button>
      </div>

      {/* Loading indicator for children */}
      {childrenLoading && isExpanded && !searchActive && (
        <div style={{ paddingLeft: (depth + 1) * 12 + 20 }} className="py-1">
          <Loader2 className="w-3 h-3 animate-spin text-muted-foreground/50" />
        </div>
      )}

      {/* Children */}
      {isExpanded && !searchActive && children.length > 0 && depth < MAX_DEPTH && (
        <div className="flex flex-col gap-0.5">
          {children.map((child) => (
            <FolderRow
              key={child.id}
              folder={child}
              depth={depth + 1}
              activeCustomFolderId={activeCustomFolderId}
              onSelectLabel={onSelectLabel}
              onSelectFolder={onSelectFolder}
              expandedFolderIds={expandedFolderIds}
              toggleExpanded={toggleExpanded}
              searchActive={searchActive}
            />
          ))}
        </div>
      )}
    </>
  );
}

// ─── Linked Outlook account section ──────────────────────────────────────────
function LinkedOutlookSection({
  account,
  unreadCount,
  activeCustomFolderId,
  onSelectFolder,
}: {
  account: LinkedAccount;
  unreadCount: number;
  activeCustomFolderId?: string;
  onSelectFolder: (id: string, name: string) => void;
}) {
  const colorForAccount = useAccountColor();
  const color = colorForAccount(account.id);
  // Identificamos la cuenta por su CORREO (igual que en Calendario), para que sea consistente entre
  // módulos y se distingan cuentas con el mismo nombre configurado. El nombre amistoso va de subtítulo.
  const label = account.email || account.display_name || "Outlook";
  const subLabel = account.display_name && account.display_name.trim().toLowerCase() !== (account.email || "").trim().toLowerCase()
    ? account.display_name
    : "";
  const inboxId = `outlook:${account.id}:inbox`;
  const sentId = `outlook:${account.id}:sentItems`;

  const queryClient = useQueryClient();
  const {
    data: foldersData,
    isLoading: foldersLoading,
    error: foldersError,
  } = useLinkedOutlookMailFolders(account.id);
  const accountFolders = useMemo(() => (foldersData?.folders ?? []) as FolderItem[], [foldersData]);
  const { roots } = useMemo(() => buildFolderTree(accountFolders), [accountFolders]);

  // Show all remaining folders (drafts, deleted, junk, archive, custom folders, etc.)
  // but avoid duplicating the fixed Bandeja/Enviados entries.
  const extraRoots = useMemo(() => roots.filter((f) => {
    const wk = String(f.wellKnownFolderName || "").toLowerCase();
    const name = f.displayName.toLowerCase().trim();
    const isInbox = wk === "inbox" || name === "inbox" || name.includes("bandeja de entrada");
    const isSent = wk === "sentitems" ||
      name.includes("sent item") || name.includes("elementos enviados") || name.includes("enviados");
    return !isInbox && !isSent;
  }), [roots]);

  const [expandedFolderIds, setExpandedFolderIds] = useState<Set<string>>(new Set());
  const toggleExpanded = (id: string) => {
    setExpandedFolderIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="mt-2">
      <div className="flex items-center gap-1.5 px-4 mb-1">
        <MailAccountBadge email={account.email || account.id} color={color} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="text-[9.5px] font-bold uppercase tracking-widest text-muted-foreground/60 truncate" title={account.email || undefined}>
            {label}
          </p>
          {subLabel && (
            <p className="text-[9px] font-normal tracking-normal normal-case text-muted-foreground/45 truncate">{subLabel}</p>
          )}
        </div>
        <button
          onClick={() => queryClient.invalidateQueries({ queryKey: ["linked-outlook-mail-folders", account.id] })}
          disabled={foldersLoading}
          title="Actualizar carpetas"
          className="text-muted-foreground/50 hover:text-foreground transition-colors disabled:opacity-50"
        >
          {foldersLoading ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <RefreshCw className="w-3 h-3" />
          )}
        </button>
        {unreadCount > 0 && (
          <span className="text-[10px] font-medium text-muted-foreground/60 shrink-0">{unreadCount}</span>
        )}
      </div>
      {foldersError && (
        <div className="px-4 py-1 text-[10px] text-red-500">
          Error al cargar carpetas: {foldersError.message || String(foldersError)}
        </div>
      )}
      <div className="flex flex-col gap-0.5 px-2">
        {[
          { id: inboxId, label: "Bandeja", icon: <Inbox className="w-[13px] h-[13px]" /> },
          { id: sentId, label: "Enviados", icon: <Send className="w-[13px] h-[13px]" /> },
        ].map(item => {
          const active = activeCustomFolderId === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectFolder(item.id, `${label} · ${item.label}`)}
              className={cn(
                "flex items-center gap-2 w-full h-7 px-2 rounded-md text-[12px] transition-colors text-left",
                active
                  ? "bg-accent text-foreground font-semibold border-l-2 border-primary pl-[7px]"
                  : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
              )}
            >
              <span className={cn("shrink-0", active ? "text-primary" : "text-muted-foreground/70")}>{item.icon}</span>
              <span className="flex-1 truncate">{item.label}</span>
            </button>
          );
        })}

        {extraRoots.length > 0 && (
          <div className="flex flex-col gap-0.5 mt-1">
            {extraRoots.map((folder) => (
              <FolderRow
                key={folder.id}
                folder={folder}
                depth={0}
                activeCustomFolderId={activeCustomFolderId ?? ""}
                onSelectLabel={() => {}}
                onSelectFolder={(id, name) => onSelectFolder(id, `${label} · ${name}`)}
                expandedFolderIds={expandedFolderIds}
                toggleExpanded={toggleExpanded}
                searchActive={false}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Linked Gmail account section ─────────────────────────────────────────────
function LinkedGmailSection({
  account,
  unreadCount,
  activeCustomFolderId,
  onSelectFolder,
}: {
  account: LinkedAccount;
  unreadCount: number;
  activeCustomFolderId?: string;
  onSelectFolder: (id: string, name: string) => void;
}) {
  const colorForAccount = useAccountColor();
  const color = colorForAccount(account.id);
  const label = account.email || account.display_name || "Gmail";
  const subLabel = account.display_name && account.display_name.trim().toLowerCase() !== (account.email || "").trim().toLowerCase()
    ? account.display_name
    : "";
  const inboxId = `gmail:${account.id}:INBOX`;
  const sentId = `gmail:${account.id}:SENT`;

  return (
    <div className="mt-2">
      <div className="flex items-center gap-1.5 px-4 mb-1">
        <MailAccountBadge email={account.email || account.id} color={color} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="text-[9.5px] font-bold uppercase tracking-widest text-muted-foreground/60 truncate" title={account.email || undefined}>
            {label}
          </p>
          {subLabel && (
            <p className="text-[9px] font-normal tracking-normal normal-case text-muted-foreground/45 truncate">{subLabel}</p>
          )}
        </div>
        {unreadCount > 0 && (
          <span className="text-[10px] font-medium text-muted-foreground/60 shrink-0">{unreadCount}</span>
        )}
      </div>
      <div className="flex flex-col gap-0.5 px-2">
        {[
          { id: inboxId, label: "Recibidos", icon: <Inbox className="w-[13px] h-[13px]" /> },
          { id: sentId, label: "Enviados", icon: <Send className="w-[13px] h-[13px]" /> },
        ].map(item => {
          const active = activeCustomFolderId === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectFolder(item.id, `${label} · ${item.label}`)}
              className={cn(
                "flex items-center gap-2 w-full h-7 px-2 rounded-md text-[12px] transition-colors text-left",
                active
                  ? "bg-accent text-foreground font-semibold border-l-2 border-primary pl-[7px]"
                  : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
              )}
            >
              <span className={cn("shrink-0", active ? "text-primary" : "text-muted-foreground/70")}>{item.icon}</span>
              <span className="flex-1 truncate">{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function MailSidebar({
  activeTab,
  onSelectTab,
  onCompose,
  onSelectFolder,
  activeCustomFolderId,
  activeLabelId,
  onSelectLabel,
  variant = "desktop",
}: MailSidebarProps) {
  const isSheet = variant === "sheet";
  const colorForAccount = useAccountColor();
  // Fallback: no leídos entre los correos ya cargados (por si aún no llega la lista de carpetas).
  const { data: inboxData } = useOutlookEmails("inbox");
  const loadedUnread = useMemo(() => {
    return (inboxData?.pages ?? [])
      .flatMap((p) => p.emails as any[])
      .filter((e) => !e.isRead)
      .length;
  }, [inboxData]);

  const { data: foldersData, isFetching: foldersFetching, refetch: refetchFolders } = useMailFolders();
  const { data: userLabels = [] } = useEmailUserLabels();
  const createLabel = useCreateEmailLabel();

  const [folderSearch, setFolderSearch] = useState("");
  const [expandedFolderIds, setExpandedFolderIds] = useState<Set<string>>(new Set());
  const [newLabelOpen, setNewLabelOpen] = useState(false);
  const [newLabelName, setNewLabelName] = useState("");
  const [newLabelColor, setNewLabelColor] = useState("blue");

  const toggleExpanded = (id: string) => {
    setExpandedFolderIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allFolders = (foldersData?.folders ?? []) as {
    id: string;
    displayName: string;
    wellKnownFolderName?: string;
    unreadItemCount?: number;
    childFolderCount?: number;
    parentFolderId?: string;
  }[];

  const customFolders = useMemo(
    () => allFolders.filter((f) => !isSystemFolder(f)),
    [allFolders],
  );

  // No leídos REALES de la Bandeja principal: el unreadItemCount que Graph reporta para la
  // carpeta inbox (mismo número que la pestaña "Bandeja NN"), no solo los correos ya cargados.
  const unreadCount = useMemo(() => {
    const inbox = allFolders.find(
      (f) => (f.wellKnownFolderName || "").toLowerCase() === "inbox" ||
             f.displayName.toLowerCase().trim() === "bandeja de entrada" ||
             f.displayName.toLowerCase().trim() === "inbox",
    );
    return inbox?.unreadItemCount ?? loadedUnread;
  }, [allFolders, loadedUnread]);

  const filteredFolders = useMemo(() => {
    const q = folderSearch.trim().toLowerCase();
    if (!q) return customFolders;
    return customFolders.filter((f) => f.displayName.toLowerCase().includes(q));
  }, [customFolders, folderSearch]);

  const handleCreateLabel = async () => {
    if (!newLabelName.trim()) return;
    await createLabel.mutateAsync({ name: newLabelName.trim(), color: newLabelColor });
    setNewLabelName("");
    setNewLabelColor("blue");
    setNewLabelOpen(false);
  };

  const { data: linkedAccounts = [] } = useLinkedAccounts();
  const { data: outlookInboxMeta } = useLinkedOutlookInboxMeta();
  const { data: gmailInboxMeta } = useGmailInboxMeta();
  const { connect: connectGoogle, isConnecting: googleConnecting } = useGoogleConnection();
  const { connect: connectOutlook, isConnecting: outlookConnecting } = useOutlookConnection();

  const outlookUnreadMap = Object.fromEntries(
    (outlookInboxMeta?.accounts ?? []).map(a => [a.accountId, a.unreadItemCount])
  );
  const gmailUnreadMap = Object.fromEntries(
    (gmailInboxMeta?.accounts ?? []).map(a => [a.accountId, a.unreadItemCount])
  );
  const outlookLinked = linkedAccounts.filter(a => a.provider === "microsoft" && a.mail_enabled);
  const gmailLinked = linkedAccounts.filter(a => a.provider === "google" && a.mail_enabled);
  const hasLinkedAccounts = outlookLinked.length > 0 || gmailLinked.length > 0;

  // Cuenta principal de Kawiil (buzón que se dio de alta primero, vive en microsoft_tokens).
  // Nombre y color se toman del calendario (renombre + color personalizados) para
  // que sea la misma identidad en ambos módulos; default "Microsoft 365 (Kawiil)".
  const {
    profile: primaryProfile,
    isConnected: primaryConnected,
    connectionError: primaryConnectionError,
    isLoading: primaryConnectionLoading,
  } = useMicrosoftConnection();
  const primaryEmail = (primaryProfile?.mail || primaryProfile?.userPrincipalName || "") as string;
  const primaryName = readPrimaryName() || primaryProfile?.displayName || "Microsoft 365 (Kawiil)";
  const primaryStatus = primaryConnectionLoading
    ? "Conectando…"
    : primaryConnectionError
      ? "No disponible"
      : primaryConnected
        ? "Conectado"
        : "Sin conectar";

  const isTabActive = (id: MailTabId) => activeTab === id && !activeCustomFolderId && activeLabelId == null;

  return (
    <div
      className={cn(
        "flex flex-col bg-card",
        isSheet
          ? "w-full"
          : "hidden lg:flex w-[200px] shrink-0 border-r border-border/40 h-full min-h-0",
      )}
    >
      {/* Compose button (en la hoja móvil ya existe "Redactar" en la barra de la lista) */}
      {!isSheet && (
        <div className="px-3 pt-4 pb-2 shrink-0">
          <button
            onClick={onCompose}
            className="w-full flex items-center justify-center gap-2 h-9 rounded-full bg-primary text-primary-foreground text-[12.5px] font-semibold hover:bg-primary/90 transition-colors"
          >
            <PenLine className="w-3.5 h-3.5" />
            Redactar
          </button>
        </div>
      )}

      {/* Navigation items — fixed, never scroll away */}
      <nav className="flex flex-col gap-0.5 px-2 pb-2 shrink-0">
        {/* Bandeja general: todas las cuentas mezcladas (solo con cuentas vinculadas) */}
        {hasLinkedAccounts && (() => {
          const active = activeCustomFolderId === "unified:all";
          const totalUnread =
            unreadCount +
            Object.values(outlookUnreadMap).reduce((n, c) => n + (c ?? 0), 0) +
            Object.values(gmailUnreadMap).reduce((n, c) => n + (c ?? 0), 0);
          return (
            <button
              onClick={() => { onSelectLabel(null); onSelectFolder("unified:all", "Todas las cuentas"); }}
              className={cn(
                "flex items-center gap-2.5 w-full h-8 px-2.5 rounded-md text-[12.5px] transition-colors text-left",
                active
                  ? "bg-accent text-foreground font-semibold border-l-2 border-primary pl-[9px]"
                  : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
              )}
            >
              <span className={cn("shrink-0", active ? "text-primary" : "text-muted-foreground")}>
                <Mail className="w-[15px] h-[15px]" />
              </span>
              <span className="flex-1 truncate">Todas las cuentas</span>
              {totalUnread > 0 && (
                <span className="text-[10.5px] font-medium text-muted-foreground shrink-0">{totalUnread}</span>
              )}
            </button>
          );
        })()}
        <div className="px-1.5 pt-1 pb-1">
          <p className="px-2 pb-1 text-[9.5px] font-bold uppercase tracking-widest text-muted-foreground/60">
            Buzones conectados
          </p>
          <MailboxInfoRow
            email={primaryEmail}
            name={primaryName}
            detail={primaryStatus}
            unread={unreadCount}
            color={colorForAccount(undefined)}
            active={isTabActive("inbox")}
            onClick={() => { onSelectLabel(null); onSelectTab("inbox"); }}
          />
          {outlookLinked.map((account) => (
            <MailboxInfoRow
              key={account.id}
              email={account.email || ""}
              name={account.display_name || account.email || "Outlook"}
              detail={account.status === "connected" ? "Outlook · conectado" : account.status === "error" ? "Outlook · requiere atención" : "Outlook · desconectado"}
              unread={outlookUnreadMap[account.id] ?? 0}
              color={colorForAccount(account.id)}
              active={activeCustomFolderId?.startsWith(`outlook:${account.id}:`) ?? false}
              onClick={() => onSelectFolder(`outlook:${account.id}:inbox`, `${account.email || "Outlook"} · Bandeja`)}
            />
          ))}
          {gmailLinked.map((account) => (
            <MailboxInfoRow
              key={account.id}
              email={account.email || ""}
              name={account.display_name || account.email || "Gmail"}
              detail={account.status === "connected" ? "Gmail · conectado" : account.status === "error" ? "Gmail · requiere atención" : "Gmail · desconectado"}
              unread={gmailUnreadMap[account.id] ?? 0}
              color={colorForAccount(account.id)}
              active={activeCustomFolderId?.startsWith(`gmail:${account.id}:`) ?? false}
              onClick={() => onSelectFolder(`gmail:${account.id}:INBOX`, `${account.email || "Gmail"} · Recibidos`)}
            />
          ))}
        </div>
        {NAV_ITEMS.map((item) => {
          const active = isTabActive(item.id);
          const badge = item.id === "inbox" && unreadCount > 0 ? unreadCount : null;
          return (
            <button
              key={item.id}
              onClick={() => { onSelectLabel(null); onSelectTab(item.id); }}
              className={cn(
                "flex items-center gap-2.5 w-full h-8 px-2.5 rounded-md text-[12.5px] transition-colors text-left",
                active
                  ? "bg-accent text-foreground font-semibold border-l-2 border-primary pl-[9px]"
                  : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
              )}
            >
              {item.dot && !active && (
                <span className="w-[7px] h-[7px] rounded-full shrink-0" style={{ background: item.dot }} />
              )}
              {(!item.dot || active) && (
                <span className={cn("shrink-0", active ? "text-primary" : "text-muted-foreground")}>
                  {item.icon}
                </span>
              )}
              <span className="flex-1 truncate">{item.label}</span>
              {badge != null && (
                <span className="text-[10.5px] font-medium text-muted-foreground shrink-0">{badge}</span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="mx-3 border-t border-border/40 shrink-0" />

      {/* Todo lo de abajo comparte un solo scroll — evita que las secciones se encimen en pantallas bajas */}
      <div className={cn(!isSheet && "flex-1 min-h-0 overflow-y-auto")}>

      {/* Carpetas section */}
      <div className="shrink-0">
        {/* Header with search */}
        <div className="px-2 pt-2.5 pb-1">
          <div className="flex items-center justify-between px-2 mb-1.5">
            <p className="text-[9.5px] font-bold uppercase tracking-widest text-muted-foreground/60">
              Carpetas
            </p>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-muted-foreground/50">{customFolders.length}</span>
              <button
                onClick={() => { void refetchFolders(); }}
                title="Actualizar carpetas"
                className="text-muted-foreground/50 hover:text-foreground transition-colors"
              >
                <Loader2 className={cn("w-3 h-3", foldersFetching ? "animate-spin" : "hidden")} />
                {!foldersFetching && <RefreshCw className="w-3 h-3" />}
              </button>
            </div>
          </div>
          {customFolders.length > 6 && (
            <div className="relative mb-1">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-muted-foreground/50 pointer-events-none" />
              <input
                type="text"
                value={folderSearch}
                onChange={(e) => setFolderSearch(e.target.value)}
                placeholder="Buscar carpeta…"
                className="w-full h-6 pl-6 pr-2 text-[11px] bg-muted/40 border border-border/30 rounded outline-none focus:border-primary/40 focus:bg-background placeholder:text-muted-foreground/50"
              />
              {folderSearch && (
                <button
                  onClick={() => setFolderSearch("")}
                  title="Limpiar búsqueda"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Folder list */}
        <div className="px-2 pb-2">
          {customFolders.length === 0 && (
            <p className="text-[11.5px] text-muted-foreground/50 px-2.5 py-1 italic">Sin carpetas</p>
          )}
          {filteredFolders.length === 0 && folderSearch && (
            <p className="text-[11px] text-muted-foreground/50 px-2.5 py-1 italic">Sin resultados</p>
          )}
          <div className="flex flex-col gap-0.5">
            {filteredFolders.map((folder) => (
              <FolderRow
                key={folder.id}
                folder={folder}
                depth={0}
                activeCustomFolderId={activeCustomFolderId}
                onSelectLabel={onSelectLabel}
                onSelectFolder={onSelectFolder}
                expandedFolderIds={expandedFolderIds}
                toggleExpanded={toggleExpanded}
                searchActive={!!folderSearch.trim()}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="mx-3 border-t border-border/40" />

      {/* Etiquetas section */}
      <div className="shrink-0">
        <div className="flex items-center justify-between px-4 pt-2.5 pb-1">
          <p className="text-[9.5px] font-bold uppercase tracking-widest text-muted-foreground/60">
            Etiquetas
          </p>
          <button
            onClick={() => setNewLabelOpen((v) => !v)}
            className="w-5 h-5 flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
            title="Nueva etiqueta"
          >
            {newLabelOpen ? <X className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
          </button>
        </div>

        <div className="px-2 pb-4">
          {newLabelOpen && (
            <div className="mx-1 mb-2 p-2 rounded-md bg-muted/40 border border-border/40 space-y-2">
              <input
                autoFocus
                value={newLabelName}
                onChange={(e) => setNewLabelName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") { void handleCreateLabel(); }
                  if (e.key === "Escape") { setNewLabelOpen(false); setNewLabelName(""); }
                }}
                placeholder="Nombre…"
                className="w-full h-6 px-2 text-[11.5px] bg-background border border-border/50 rounded outline-none focus:border-primary/40"
              />
              <div className="grid grid-cols-6 gap-1.5">
                {LABEL_COLORS.map((c) => (
                  <button
                    key={c.key}
                    onClick={() => setNewLabelColor(c.key)}
                    title={c.key}
                    className={cn(
                      "w-4 h-4 rounded-full transition-transform",
                      newLabelColor === c.key && "scale-125 ring-2 ring-offset-1 ring-primary",
                    )}
                    style={{ background: c.dot }}
                  />
                ))}
              </div>
              <button
                onClick={() => { void handleCreateLabel(); }}
                disabled={!newLabelName.trim() || createLabel.isPending}
                className="w-full h-6 text-[11px] font-medium bg-primary text-primary-foreground rounded hover:bg-primary/90 disabled:opacity-50 flex items-center justify-center gap-1"
              >
                {createLabel.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : "Crear"}
              </button>
            </div>
          )}

          {userLabels.length === 0 && !newLabelOpen && (
            <p className="text-[11.5px] text-muted-foreground/50 px-2.5 py-1 italic">Sin etiquetas</p>
          )}

          <div className="flex flex-col gap-0.5">
            {userLabels.map((label) => {
              const style = getLabelStyle(label.color);
              const active = activeLabelId === label.id;
              return (
                <button
                  key={label.id}
                  onClick={() => onSelectLabel(active ? null : label.id)}
                  className={cn(
                    "flex items-center gap-2.5 w-full h-8 px-2.5 rounded-md text-[12.5px] transition-colors text-left",
                    active
                      ? "bg-accent text-foreground font-semibold border-l-2 border-primary pl-[9px]"
                      : "text-muted-foreground hover:bg-accent/50 hover:text-foreground",
                  )}
                >
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ background: style.dot }} />
                  <span className="flex-1 truncate">{label.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Linked accounts — Outlook + Gmail */}
      {hasLinkedAccounts && (
        <>
          <div className="mx-3 border-t border-border/40" />
          <div className="pb-2">
            {outlookLinked.map(account => (
              <LinkedOutlookSection
                key={account.id}
                account={account}
                unreadCount={outlookUnreadMap[account.id] ?? 0}
                activeCustomFolderId={activeCustomFolderId}
                onSelectFolder={onSelectFolder}
              />
            ))}
            {gmailLinked.map(account => (
              <LinkedGmailSection
                key={account.id}
                account={account}
                unreadCount={gmailUnreadMap[account.id] ?? 0}
                activeCustomFolderId={activeCustomFolderId}
                onSelectFolder={onSelectFolder}
              />
            ))}
          </div>
        </>
      )}

      </div>{/* fin scroll compartido */}

      {/* Add account buttons — fijos al fondo, siempre visibles */}
      <div className="mx-3 border-t border-border/40 shrink-0" />
      <div className="px-3 py-2 shrink-0 flex flex-col gap-1">
        <button
          onClick={() => connectGoogle()}
          disabled={googleConnecting}
          className="flex items-center gap-1.5 w-full h-7 px-2 rounded-md text-[11px] text-muted-foreground hover:bg-accent/50 hover:text-foreground transition-colors text-left"
        >
          {googleConnecting
            ? <Loader2 className="w-3 h-3 animate-spin shrink-0" />
            : <Plus className="w-3 h-3 shrink-0" />}
          Agregar cuenta de Gmail
        </button>
        <button
          onClick={() => connectOutlook()}
          disabled={outlookConnecting}
          className="flex items-center gap-1.5 w-full h-7 px-2 rounded-md text-[11px] text-muted-foreground hover:bg-accent/50 hover:text-foreground transition-colors text-left"
        >
          {outlookConnecting
            ? <Loader2 className="w-3 h-3 animate-spin shrink-0" />
            : <Plus className="w-3 h-3 shrink-0" />}
          Agregar cuenta de Outlook
        </button>
      </div>
    </div>
  );
}
