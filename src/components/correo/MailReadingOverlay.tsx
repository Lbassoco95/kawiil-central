import { cn } from "@/lib/utils";
import { ArrowLeft, Reply, ReplyAll, Forward, Archive, Trash2, CheckSquare, Filter, Tag, FolderInput, ChevronRight, MessageSquare, CalendarPlus, Paperclip, Download, FileArchive, FileText, FileSpreadsheet, Image as ImageIcon, File, Eye, X, ExternalLink, Loader2, Lock, Bell, Check, type LucideIcon } from "lucide-react";
import { useEmailDetail, useArchiveEmail, useDeleteEmail, useMoveEmail, useMailFolders, useMicrosoftConnection } from "@/hooks/useMicrosoft";
import { useLinkedOutlookEmailDetail, useGmailEmailDetail, useRoutedEmailAttachments, fetchRoutedAttachmentBlob, useLinkedAccounts, type EmailAttachmentMeta } from "@/hooks/useLinkedAccounts";
import { useResolvedEmailHtml } from "@/hooks/useResolvedEmailHtml";
import { MailLabelPicker } from "./MailLabelPicker";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { useMemo, useState, useCallback, useEffect, useRef } from "react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { inferMimeFromFileName, type OutlookAttachment } from "@/lib/outlookEmailMedia";
import DOMPurify from "dompurify";
import { toast } from "sonner";

// Extensiones con vista previa in-app (además de PDF e imágenes).
const PREVIEWABLE_RE = /\.(pdf|png|jpe?g|gif|webp|svg|bmp|docx|xlsx|xls|csv|tsv|txt|md|json|log|xml|ya?ml|html?)$/i;

/** Estado de la vista previa in-app de un adjunto. */
type PreviewState =
  | { name: string; downloadUrl: string; kind: "pdf" | "image"; url: string }
  | { name: string; downloadUrl: string; kind: "html"; html: string }
  | { name: string; downloadUrl: string; kind: "text"; text: string };

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Decodifica un CSV/TSV a texto. Excel en Windows los exporta en Windows-1252 y
 * sin este respaldo los acentos salen como "Ã±" en vez de "ñ".
 */
async function decodeDelimitedText(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/**
 * Sanitiza el HTML que generan mammoth (Word) y SheetJS (Excel) antes de pintarlo.
 * Se permiten los atributos de tabla (colspan/rowspan) y las imágenes en data: URI
 * que mammoth incrusta, porque sin ellos el documento se ve roto.
 */
function sanitizeDocHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ["colspan", "rowspan", "align", "valign", "target"],
    FORBID_TAGS: ["style", "script", "iframe", "object", "embed", "form", "input"],
    FORBID_ATTR: ["srcset"],
  });
}

interface EmailShape {
  id?: string;
  subject?: string;
  bodyPreview?: string;
  body?: { content?: string; contentType?: string };
  from?: { emailAddress?: { name?: string; address?: string } };
  receivedDateTime?: string;
  importance?: string;
}

interface Props {
  emailId: string | null;
  open: boolean;
  onClose: () => void;
  onCompose: () => void;
  onReply?: () => void;
  onReplyAll?: () => void;
  onForward?: () => void;
  onCreateTask: (email: EmailShape) => void;
  onCreateRule?: () => void;
  onSendToSlack?: () => void;
  onCreateEvent?: () => void;
  onToggleRead?: () => void;
  readLabel?: string;
  onRemind?: () => void;
}

/** Envuelve un botón de ícono para mostrar su nombre al pasar el ratón (tooltip instantáneo). */
function Tip({ label, children }: { label: string; children: React.ReactElement }) {
  return (
    <Tooltip delayDuration={200}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="bottom" className="text-[11px]">{label}</TooltipContent>
    </Tooltip>
  );
}

// Lenguaje visual por tipo de archivo: ícono + color (PDF rojo, Word azul, Excel verde, etc.).
function fileKind(name: string): { label: string; Icon: LucideIcon; color: string; bg: string } {
  const n = (name || "").toLowerCase();
  if (/\.pdf$/.test(n)) return { label: "PDF", Icon: FileText, color: "text-red-600 dark:text-red-400", bg: "bg-red-500/12" };
  if (/\.docx?$/.test(n)) return { label: "Word", Icon: FileText, color: "text-blue-600 dark:text-blue-400", bg: "bg-blue-500/12" };
  if (/\.(xlsx?|xlsm|csv)$/.test(n)) return { label: "Excel", Icon: FileSpreadsheet, color: "text-emerald-600 dark:text-emerald-400", bg: "bg-emerald-500/12" };
  if (/\.(pptx?)$/.test(n)) return { label: "PowerPoint", Icon: FileText, color: "text-orange-600 dark:text-orange-400", bg: "bg-orange-500/12" };
  if (/\.(zip|rar|7z|tar|gz)$/.test(n)) return { label: "Comprimido", Icon: FileArchive, color: "text-amber-600 dark:text-amber-400", bg: "bg-amber-500/12" };
  if (/\.(png|jpe?g|gif|webp|svg|bmp|tiff?)$/.test(n)) return { label: "Imagen", Icon: ImageIcon, color: "text-purple-600 dark:text-purple-400", bg: "bg-purple-500/12" };
  if (/\.txt$/.test(n)) return { label: "Texto", Icon: FileText, color: "text-slate-500 dark:text-slate-400", bg: "bg-slate-500/12" };
  return { label: "Archivo", Icon: File, color: "text-muted-foreground", bg: "bg-muted" };
}

/** Documento válido pero sin contenido legible (Word vacío, hoja en blanco): ofrecer la descarga. */
function EmptyPreview({ name, downloadUrl }: { name: string; downloadUrl: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 text-center px-6">
      <File className="w-8 h-8 text-white/70" />
      <p className="text-[13px] text-white/85">No hay contenido que mostrar de este archivo.</p>
      <a
        href={downloadUrl}
        download={name}
        className="h-8 px-4 inline-flex items-center gap-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[12px] font-semibold transition-colors"
      >
        <Download className="w-3.5 h-3.5" /> Descargar el original
      </a>
    </div>
  );
}

function AttachmentChip({ messageId, att, onPreview }: { messageId: string; att: OutlookAttachment; onPreview?: (att: OutlookAttachment) => void }) {
  const [loading, setLoading] = useState(false);

  const kind = fileKind(att.name || "");
  const Icon = kind.Icon;
  // Tipos con vista previa in-app (PDF, imágenes, Word, Excel/CSV, texto) → botón "Ver".
  const isViewable = PREVIEWABLE_RE.test(att.name || "");

  const resolveBlobUrl = useCallback(async () => {
    // fetchRoutedAttachmentBlob rutea por prefijo del ID (principal / outlook / gmail).
    const r = await fetchRoutedAttachmentBlob(messageId, att as unknown as EmailAttachmentMeta);
    const fromApi = (r.contentType || "").toLowerCase();
    const inferred = inferMimeFromFileName(att.name || r.name || "");
    const mime = fromApi && fromApi !== "application/octet-stream" ? r.contentType : inferred || "application/octet-stream";
    const blob = new Blob([r.blob], { type: mime });
    return { url: URL.createObjectURL(blob), name: att.name || r.name || "adjunto" };
  }, [messageId, att]);

  const download = useCallback(async () => {
    setLoading(true);
    try {
      const { url, name } = await resolveBlobUrl();
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      toast.error("No se pudo descargar el adjunto: " + (e instanceof Error ? e.message : "Error desconocido"));
    } finally {
      setLoading(false);
    }
  }, [resolveBlobUrl]);

  const sizeLabel = att.size > 1024 * 1024
    ? `${(att.size / 1024 / 1024).toFixed(1)} MB`
    : `${Math.round(att.size / 1024)} KB`;

  return (
    <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg border border-border/60 bg-card hover:border-border hover:shadow-sm transition-all min-w-0 max-w-[280px]">
      <span className={cn("w-8 h-8 rounded-md grid place-items-center shrink-0", kind.bg)}>
        <Icon className={cn("w-4 h-4", kind.color)} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-[12px] font-medium truncate" title={att.name || "adjunto"}>{att.name || "adjunto"}</span>
        <span className="block text-[10.5px] text-muted-foreground">{kind.label} · {sizeLabel}</span>
      </span>
      {isViewable && onPreview && (
        <button
          type="button"
          onClick={() => onPreview(att)}
          disabled={loading}
          title="Ver aquí"
          className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-accent text-muted-foreground hover:text-foreground disabled:opacity-60 shrink-0"
        >
          <Eye className="w-3.5 h-3.5" />
        </button>
      )}
      <button
        type="button"
        onClick={download}
        disabled={loading}
        title="Descargar"
        className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-accent text-muted-foreground hover:text-foreground disabled:opacity-60 shrink-0"
      >
        <Download className={cn("w-3.5 h-3.5", loading && "animate-bounce")} />
      </button>
    </div>
  );
}

export function MailReadingOverlay({ emailId, open, onClose, onCompose, onReply, onReplyAll, onForward, onCreateTask, onCreateRule, onSendToSlack, onCreateEvent, onToggleRead, readLabel, onRemind }: Props) {
  // Route detail fetch by ID prefix: "outlook:{accountId}:{id}" or "gmail:{accountId}:{id}"
  const emailParts = (emailId ?? "").split(":");
  const emailPfx = emailParts[0];
  const emailAccId = emailParts.length >= 3 ? emailParts[1] : "";
  const isLinkedOutlookEmail = emailPfx === "outlook" && !!emailAccId && !!emailId;
  const isLinkedGmailEmail = emailPfx === "gmail" && !!emailAccId && !!emailId;
  const isPrimaryEmail = !isLinkedOutlookEmail && !isLinkedGmailEmail;

  const { data: primaryDetail, isLoading: primaryLoading } = useEmailDetail(isPrimaryEmail ? emailId : null);
  const { data: linkedOutlookDetail, isLoading: linkedOutlookLoading } = useLinkedOutlookEmailDetail(
    isLinkedOutlookEmail ? emailAccId : null,
    isLinkedOutlookEmail ? emailId : null,
  );
  const { data: linkedGmailDetail, isLoading: linkedGmailLoading } = useGmailEmailDetail(
    isLinkedGmailEmail ? emailAccId : null,
    isLinkedGmailEmail ? emailId : null,
  );

  const emailDetail = isLinkedOutlookEmail ? linkedOutlookDetail :
    isLinkedGmailEmail ? linkedGmailDetail :
    primaryDetail;
  const isLoading = isLinkedOutlookEmail ? linkedOutlookLoading :
    isLinkedGmailEmail ? linkedGmailLoading :
    primaryLoading;

  const { data: attachments = [] } = useRoutedEmailAttachments(emailId ?? null);
  // Adjuntos reales (no inline ni item/reference) — se muestran ARRIBA del correo.
  const downloadableAttachments = useMemo(
    () =>
      (attachments as OutlookAttachment[]).filter(
        (a) =>
          !a["@odata.type"]?.includes("itemAttachment") &&
          !a["@odata.type"]?.includes("referenceAttachment") &&
          !a.isInline,
      ),
    [attachments],
  );
  // Vista previa in-app de adjuntos (PDF, imágenes, Word, Excel/CSV, texto) sin salir de la pantalla.
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  // Token para ignorar cargas que quedaron atrás (el usuario cerró o abrió otro adjunto).
  const previewToken = useRef(0);
  // URL de objeto vigente: se libera al cerrar, al abrir otro adjunto y al desmontar.
  const previewUrl = useRef<string | null>(null);
  const releasePreviewUrl = useCallback(() => {
    if (previewUrl.current) {
      URL.revokeObjectURL(previewUrl.current);
      previewUrl.current = null;
    }
  }, []);
  const closePreview = useCallback(() => {
    previewToken.current += 1;
    releasePreviewUrl();
    setPreview(null);
    setPreviewLoading(false);
  }, [releasePreviewUrl]);
  const openPreview = useCallback(async (att: OutlookAttachment) => {
    if (!emailId) return;
    const name = att.name || "adjunto";
    if (!PREVIEWABLE_RE.test(name)) return;
    const ext = (name.split(".").pop() || "").toLowerCase();
    // Abrir otro adjunto invalida la carga anterior y libera su URL.
    const token = ++previewToken.current;
    releasePreviewUrl();
    setPreview(null);
    setPreviewLoading(true);
    try {
      const r = await fetchRoutedAttachmentBlob(emailId, att as unknown as EmailAttachmentMeta);
      if (previewToken.current !== token) return;
      // URL de descarga (por si el usuario quiere el archivo original desde la vista previa).
      const fromApi = (r.contentType || "").toLowerCase();
      const inferred = inferMimeFromFileName(name);
      const mime = fromApi && fromApi !== "application/octet-stream" ? r.contentType : inferred || "application/octet-stream";
      const blob = r.blob.type === mime ? r.blob : new Blob([r.blob], { type: mime });

      let next: PreviewState;
      if (ext === "pdf") {
        next = { name, downloadUrl: "", kind: "pdf", url: "" };
      } else if (/^(png|jpe?g|gif|webp|svg|bmp)$/i.test(ext)) {
        next = { name, downloadUrl: "", kind: "image", url: "" };
      } else if (ext === "docx") {
        const mammoth = await import("mammoth");
        const arrayBuffer = await blob.arrayBuffer();
        const { value } = await mammoth.convertToHtml({ arrayBuffer });
        next = { name, downloadUrl: "", kind: "html", html: sanitizeDocHtml(value) };
      } else if (ext === "xlsx" || ext === "xls" || ext === "csv" || ext === "tsv") {
        const XLSX = await import("xlsx");
        // cellDates + dateNF: las fechas se ven como fechas en formato local,
        // no como números de serie ni en formato m/d/yy.
        const readOpts = { cellDates: true, dateNF: "dd/mm/yyyy" } as const;
        const wb = ext === "csv" || ext === "tsv"
          ? XLSX.read(await decodeDelimitedText(blob), {
              ...readOpts,
              type: "string",
              ...(ext === "tsv" ? { FS: "\t" } : {}),
            })
          : XLSX.read(await blob.arrayBuffer(), { ...readOpts, type: "array" });
        const html = wb.SheetNames
          .map((sheetName) => {
            const table = XLSX.utils.sheet_to_html(wb.Sheets[sheetName], { header: "", footer: "" });
            const title = wb.SheetNames.length > 1
              ? `<h3 class="sheet-title">${escapeHtml(sheetName)}</h3>`
              : "";
            return `${title}<div class="sheet-scroll">${table}</div>`;
          })
          .join("");
        next = { name, downloadUrl: "", kind: "html", html: sanitizeDocHtml(html) };
      } else {
        // Texto plano / código / datos.
        next = { name, downloadUrl: "", kind: "text", text: await blob.text() };
      }

      if (previewToken.current !== token) return;
      const downloadUrl = URL.createObjectURL(blob);
      previewUrl.current = downloadUrl;
      setPreview(
        next.kind === "pdf" || next.kind === "image"
          ? { ...next, downloadUrl, url: downloadUrl }
          : { ...next, downloadUrl },
      );
    } catch (e) {
      if (previewToken.current === token) {
        setPreview(null);
        toast.error("No se pudo abrir la vista previa: " + (e instanceof Error ? e.message : "Error desconocido"));
      }
    } finally {
      if (previewToken.current === token) setPreviewLoading(false);
    }
  }, [emailId, releasePreviewUrl]);
  // Cerrar la vista previa con Escape, y liberar la URL al desmontar.
  useEffect(() => {
    if (!preview && !previewLoading) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closePreview();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [preview, previewLoading, closePreview]);
  useEffect(() => releasePreviewUrl, [releasePreviewUrl]);
  // Al cambiar de correo, la vista previa del anterior ya no aplica.
  useEffect(() => { closePreview(); }, [emailId, closePreview]);

  const { html: resolvedHtml } = useResolvedEmailHtml(
    emailId ?? undefined,
    (emailDetail as any)?.body?.contentType === "html" ? (emailDetail as any)?.body?.content : undefined,
    attachments as any[],
  );
  const archiveEmail = useArchiveEmail();
  const deleteEmail = useDeleteEmail();
  const moveEmail = useMoveEmail();
  const { profile: primaryProfile } = useMicrosoftConnection();
  const { data: linkedAccountsList = [] } = useLinkedAccounts();
  const { data: foldersData } = useMailFolders();
  const [moveFolderOpen, setMoveFolderOpen] = useState(false);

  const folders = useMemo(() => {
    const all = (foldersData?.folders ?? []) as { id: string; displayName: string; wellKnownFolderName?: string }[];
    return all;
  }, [foldersData]);

  const iframeSrc = useMemo(() => {
    if (!resolvedHtml && !(emailDetail as any)?.body?.content) return "";
    return resolvedHtml || (emailDetail as any)?.body?.content || "";
  }, [resolvedHtml, emailDetail]);

  const senderName = (emailDetail as any)?.from?.emailAddress?.name || (emailDetail as any)?.from?.emailAddress?.address || "";
  const senderEmail = (emailDetail as any)?.from?.emailAddress?.address || "";
  const receivedAt = (emailDetail as any)?.receivedDateTime
    ? format(new Date((emailDetail as any).receivedDateTime), "d 'de' MMMM, yyyy HH:mm", { locale: es })
    : "";
  const sensitivity = (emailDetail as any)?.sensitivity as string | undefined;
  const isConfidential = sensitivity === "confidential" || sensitivity === "private";
  const toArr = (((emailDetail as any)?.toRecipients ?? []) as any[]);
  const ccArr = (((emailDetail as any)?.ccRecipients ?? []) as any[]);
  // Cada destinatario como span con su correo en el title (hover) para poder verlo.
  const renderPeople = (arr: any[]) =>
    arr.map((r, i) => {
      const name = r?.emailAddress?.name || r?.emailAddress?.address || "";
      const addr = r?.emailAddress?.address || "";
      return (
        <span key={`${addr}-${i}`}>
          <span
            className="cursor-help decoration-dotted underline-offset-2 hover:text-foreground hover:underline"
            title={addr || name}
          >
            {name}
          </span>
          {i < arr.length - 1 ? ", " : ""}
        </span>
      );
    });
  // "Responder a todos" solo tiene sentido si hay más de un destinatario/copiado.
  const totalRecipients = toArr.length + ccArr.length;
  const showReplyAll = !!onReplyAll && totalRecipients > 1;
  // A qué cuenta NUESTRA llegó este correo (para confirmar el destino).
  const receivedAtEmail = useMemo(() => {
    if (isLinkedOutlookEmail || isLinkedGmailEmail) {
      return linkedAccountsList.find((a) => a.id === emailAccId)?.email || "";
    }
    return ((primaryProfile?.mail || primaryProfile?.userPrincipalName || "") as string) || "";
  }, [isLinkedOutlookEmail, isLinkedGmailEmail, emailAccId, linkedAccountsList, primaryProfile]);

  return (
    <div
      className={cn(
        "absolute inset-0 z-10 flex flex-col bg-card border-l border-border/30 transition-transform duration-200 ease-out overflow-hidden",
        open ? "translate-x-0" : "translate-x-full"
      )}
    >
      {/* Nav bar */}
      <div className="shrink-0 flex items-center gap-2 px-4 py-2.5 border-b border-border/40 overflow-x-auto scrollbar-hide">
        <button
          onClick={onClose}
          className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground hover:text-foreground px-2 py-1.5 rounded-md hover:bg-accent transition-colors shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Lista
        </button>

        <div className="ml-auto flex items-center gap-0.5 shrink-0">
          <button
            className="h-[30px] flex items-center gap-1.5 px-2.5 rounded-md bg-primary text-primary-foreground text-[12px] font-semibold hover:bg-primary/90 transition-colors"
            onClick={onReply ?? onCompose}
            title="Responder"
          >
            <Reply className="w-3.5 h-3.5" />
            Responder
          </button>
          {showReplyAll && (
            <button
              className="h-[30px] flex items-center gap-1.5 px-2.5 rounded-md border border-border text-[12px] font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors ml-1"
              onClick={onReplyAll}
              title="Responder a todos (remitente, destinatarios y copias)"
            >
              <ReplyAll className="w-3.5 h-3.5" />
              Responder a todos
            </button>
          )}
          {onForward && (
            <button
              className="h-[30px] flex items-center gap-1.5 px-2.5 rounded-md border border-border text-[12px] font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors ml-1"
              onClick={onForward}
              title="Reenviar"
            >
              <Forward className="w-3.5 h-3.5" />
              Reenviar
            </button>
          )}
          <div className="w-px h-4 bg-border mx-1" />

          {/* Move to folder */}
          <Popover open={moveFolderOpen} onOpenChange={setMoveFolderOpen}>
            <Tip label="Mover a carpeta">
              <PopoverTrigger asChild>
                <button
                  className="h-[30px] w-[30px] flex items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                >
                  <FolderInput className="w-3.5 h-3.5" />
                </button>
              </PopoverTrigger>
            </Tip>
            <PopoverContent side="bottom" align="end" className="w-[220px] p-1.5">
              <p className="text-[10.5px] font-bold uppercase tracking-widest text-muted-foreground px-2 pb-1.5">
                Mover a carpeta
              </p>
              <div className="max-h-[260px] overflow-y-auto space-y-0.5">
                {folders.length === 0 && (
                  <p className="text-[12px] text-muted-foreground/60 px-2 py-1.5">Sin carpetas</p>
                )}
                {folders.map((folder) => (
                  <button
                    key={folder.id}
                    onClick={() => {
                      if (!emailId) return;
                      moveEmail.mutate({ messageId: emailId, destinationId: folder.id });
                      setMoveFolderOpen(false);
                      onClose();
                    }}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-accent text-[12.5px] text-left transition-colors"
                  >
                    <ChevronRight className="w-3 h-3 text-muted-foreground shrink-0" />
                    <span className="truncate">{folder.displayName}</span>
                  </button>
                ))}
              </div>
            </PopoverContent>
          </Popover>

          <Tip label="Crear regla">
            <button
              className="h-[30px] w-[30px] flex items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
              onClick={onCreateRule}
            >
              <Filter className="w-3.5 h-3.5" />
            </button>
          </Tip>
          <MailLabelPicker emailMessageId={emailId || ""}>
            <button
              className="h-[30px] flex items-center gap-1.5 px-2.5 rounded-md border border-border text-[12px] font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
              title="Etiquetas"
            >
              <Tag className="w-3.5 h-3.5" />
              Etiqueta
            </button>
          </MailLabelPicker>
          <Tip label="Archivar">
            <button
              className="h-[30px] w-[30px] flex items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
              onClick={() => { if (emailId) { archiveEmail.mutate(emailId); onClose(); } }}
            >
              <Archive className="w-3.5 h-3.5" />
            </button>
          </Tip>
          <Tip label="Eliminar">
            <button
              className="h-[30px] w-[30px] flex items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
              onClick={() => { if (emailId) { deleteEmail.mutate(emailId); onClose(); } }}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </Tip>
          {onToggleRead && (
            <Tip label={readLabel || "Marcar como leído"}>
              <button
                type="button"
                className="h-[30px] w-[30px] flex items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
                onClick={onToggleRead}
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </Tip>
          )}
          {onRemind && (
            <Tip label="Recordatorio (se crea como tarea)">
              <button
                type="button"
                className="h-[30px] w-[30px] flex items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
                onClick={onRemind}
              >
                <Bell className="w-3.5 h-3.5" />
              </button>
            </Tip>
          )}
          <Tip label="Crear tarea">
            <button
              type="button"
              className="h-[30px] w-[30px] flex items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
              onClick={() => emailDetail && onCreateTask(emailDetail as EmailShape)}
            >
              <CheckSquare className="w-3.5 h-3.5" />
            </button>
          </Tip>
          <Tip label="Crear evento en calendario">
            <button
              className="h-[30px] w-[30px] flex items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
              onClick={onCreateEvent}
            >
              <CalendarPlus className="w-3.5 h-3.5" />
            </button>
          </Tip>
          <Tip label={isConfidential ? "Confidencial — no se puede enviar a Slack" : "Enviar a Slack"}>
            <button
              className={cn(
                "h-[30px] w-[30px] flex items-center justify-center rounded-md transition-colors",
                isConfidential
                  ? "text-muted-foreground/30 cursor-not-allowed"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              )}
              onClick={isConfidential ? undefined : onSendToSlack}
              disabled={isConfidential}
            >
              <MessageSquare className="w-3.5 h-3.5" />
            </button>
          </Tip>
        </div>
      </div>

      {/* Email body */}
      <div className="flex-1 overflow-y-auto min-h-0 px-8 py-7 max-w-3xl w-full">
        {isLoading ? (
          <div className="space-y-3 animate-pulse">
            <div className="h-8 bg-muted/50 rounded w-3/4" />
            <div className="h-4 bg-muted/30 rounded w-1/2" />
          </div>
        ) : emailDetail ? (
          <>
            <div className="flex items-start gap-2 mb-4">
              <h1 className="text-[22px] font-bold tracking-tight text-foreground leading-tight flex-1">
                {(emailDetail as any).subject || "(sin asunto)"}
              </h1>
              {isConfidential && (
                <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-[10.5px] font-semibold shrink-0 mt-1.5 dark:bg-amber-900/30 dark:text-amber-400">
                  <Lock className="w-3 h-3" />
                  Confidencial
                </span>
              )}
            </div>
            <div className="flex items-start gap-3 mb-2">
              <div
                className="w-9 h-9 rounded-full flex items-center justify-center text-white text-[12px] font-bold shrink-0"
                style={{ background: "hsl(217 91% 55%)" }}
              >
                {senderName.slice(0, 2).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-semibold text-foreground">{senderName}</p>
                <p className="text-[11.5px] text-muted-foreground">{senderEmail}</p>
              </div>
              <p className="text-[11.5px] text-muted-foreground shrink-0">{receivedAt}</p>
            </div>
            {(toArr.length > 0 || ccArr.length > 0 || receivedAtEmail) && (
              <div className="mb-6 pl-12 space-y-0.5 text-[11.5px] text-muted-foreground">
                {toArr.length > 0 && (
                  <p className="break-words">
                    <span className="font-medium text-muted-foreground/70">Para: </span>
                    {renderPeople(toArr)}
                  </p>
                )}
                {ccArr.length > 0 && (
                  <p className="break-words">
                    <span className="font-medium text-muted-foreground/70">CC: </span>
                    {renderPeople(ccArr)}
                  </p>
                )}
                {receivedAtEmail && (
                  <p className="break-words pt-0.5 text-muted-foreground/70">
                    <span className="font-medium">Recibido en: </span>
                    <span className="text-foreground/80">{receivedAtEmail}</span>
                  </p>
                )}
              </div>
            )}
            {/* Adjuntos ARRIBA del correo: clip + nombre + tipo con color por tipo de archivo. */}
            {downloadableAttachments.length > 0 && emailId && (
              <div className="mb-5 rounded-xl border border-border/50 bg-muted/20 p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-2.5">
                  <Paperclip className="w-3.5 h-3.5" />
                  {downloadableAttachments.length} adjunto{downloadableAttachments.length > 1 ? "s" : ""}
                </p>
                <div className="flex flex-wrap gap-2">
                  {downloadableAttachments.map((att) => (
                    <AttachmentChip key={att.id} messageId={emailId} att={att} onPreview={openPreview} />
                  ))}
                </div>
              </div>
            )}
            {iframeSrc ? (
              <iframe
                srcDoc={`<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="upgrade-insecure-requests"><base target="_blank"><style>body{font-family:system-ui,sans-serif;font-size:14px;line-height:1.7;color:#374151;margin:0;padding:0}a{color:#2563eb;cursor:pointer}img{max-width:100%;height:auto}</style></head><body>${iframeSrc}</body></html>`}
                className="w-full border-0 min-h-[400px]"
                style={{ height: "auto" }}
                onLoad={(e) => {
                  const iframe = e.currentTarget;
                  try {
                    const doc = iframe.contentDocument;
                    if (doc) {
                      doc.querySelectorAll("a").forEach((a) => {
                        a.setAttribute("target", "_blank");
                        a.setAttribute("rel", "noopener noreferrer");
                      });
                      iframe.style.height = doc.body.scrollHeight + "px";
                    }
                  } catch {}
                }}
              />
            ) : (
              <p className="text-[14px] text-muted-foreground whitespace-pre-wrap">
                {(emailDetail as any).bodyPreview}
              </p>
            )}

          </>
        ) : (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-center px-6">
            <span className="text-3xl">⚠️</span>
            <p className="text-[14px] font-semibold text-foreground">No se pudo abrir este correo</p>
            <p className="text-[12.5px] text-muted-foreground max-w-sm">
              El contenido no se pudo cargar. Vuelve a la lista e inténtalo de nuevo, o abre otro correo.
            </p>
            <button
              onClick={onClose}
              className="mt-1 h-8 px-4 rounded-full bg-primary text-primary-foreground text-[12px] font-semibold hover:bg-primary/90 transition-colors"
            >
              ← Volver a la lista
            </button>
          </div>
        )}
      </div>

      {/* Vista previa in-app del adjunto (PDF, imagen, Word, Excel/CSV, texto) — sin salir de la pantalla */}
      {(preview || previewLoading) && (
        <div
          className="fixed inset-0 z-[130] flex flex-col bg-black/80 animate-in fade-in-0 duration-150"
          role="dialog"
          aria-modal="true"
          aria-label={`Vista previa de ${preview?.name ?? "adjunto"}`}
          onClick={closePreview}
        >
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 text-white shrink-0" onClick={(e) => e.stopPropagation()}>
            <span className="text-[13px] font-medium truncate">{preview?.name ?? "Cargando…"}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              {preview && (preview.kind === "pdf" || preview.kind === "image") && (
                <a
                  href={preview.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white/15 hover:bg-white/25 text-[12px] font-medium transition-colors"
                  title="Abrir en una pestaña nueva"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Abrir aparte
                </a>
              )}
              {preview && (
                <a
                  href={preview.downloadUrl}
                  download={preview.name}
                  className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white/15 hover:bg-white/25 text-[12px] font-medium transition-colors"
                >
                  <Download className="w-3.5 h-3.5" /> Descargar
                </a>
              )}
              <button
                type="button"
                onClick={closePreview}
                className="w-8 h-8 flex items-center justify-center rounded-lg bg-white/15 hover:bg-white/25 transition-colors"
                title="Cerrar (Esc)"
                aria-label="Cerrar vista previa"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="flex-1 min-h-0 p-3 sm:p-6 flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
            {previewLoading && !preview ? (
              <div className="flex items-center gap-2 text-white/85 text-[13px]">
                <Loader2 className="w-4 h-4 animate-spin" /> Cargando vista previa…
              </div>
            ) : preview?.kind === "pdf" ? (
              <object data={preview.url} type="application/pdf" aria-label={preview.name} className="w-full h-full rounded-lg bg-white">
                {/* Safari/iOS no siempre pinta un PDF de blob: incrustado — ahí queda el respaldo. */}
                <div className="w-full h-full flex flex-col items-center justify-center gap-3 rounded-lg bg-white text-center px-6">
                  <FileText className="w-8 h-8 text-red-500" />
                  <p className="text-[13px] text-gray-700">Este navegador no puede mostrar el PDF aquí.</p>
                  <a
                    href={preview.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-8 px-4 inline-flex items-center gap-1.5 rounded-full bg-primary text-primary-foreground text-[12px] font-semibold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Abrir en una pestaña nueva
                  </a>
                </div>
              </object>
            ) : preview?.kind === "image" ? (
              <img src={preview.url} alt={preview.name} className="max-w-full max-h-full object-contain rounded-lg" />
            ) : preview?.kind === "html" ? (
              preview.html.trim() ? (
                <div className="w-full h-full overflow-auto rounded-lg bg-white text-black">
                  <div
                    className="mail-attach-doc mx-auto w-fit min-w-full max-w-[1400px] p-6 text-[13px] leading-relaxed"
                    dangerouslySetInnerHTML={{ __html: preview.html }}
                  />
                </div>
              ) : (
                <EmptyPreview name={preview.name} downloadUrl={preview.downloadUrl} />
              )
            ) : preview?.kind === "text" ? (
              preview.text.trim() ? (
                <pre className="w-full h-full overflow-auto rounded-lg bg-white text-black p-4 text-[12px] leading-relaxed whitespace-pre-wrap break-words">{preview.text}</pre>
              ) : (
                <EmptyPreview name={preview.name} downloadUrl={preview.downloadUrl} />
              )
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
