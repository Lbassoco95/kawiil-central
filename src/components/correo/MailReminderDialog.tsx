import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Bell, Calendar, FolderPlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/shared/SearchableSelect";
import { useAuth } from "@/contexts/AuthContext";
import { useClientSelectOptions } from "@/hooks/useClientSelectOptions";
import { useProjects } from "@/hooks/useProjects";
import { useCreateTask, useProfiles, useTasks } from "@/hooks/useTasks";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import {
  buildEmailReminderTask,
  buildSimpleProjectDraft,
  emailReminderNotice,
  emailReminderReviewPath,
  suggestedSimpleProjectName,
  type EmailReminderPlacement,
  type EmailReminderSource,
} from "@/lib/emailReminderTask";

type Props = {
  open: boolean;
  email: EmailReminderSource | null;
  onOpenChange: (open: boolean) => void;
};

type DestinationKind = "task" | "project" | "new_project";

const DESTINATIONS: { id: DestinationKind; label: string }[] = [
  { id: "task", label: "Tarea" },
  { id: "project", label: "Proyecto" },
  { id: "new_project", label: "Proyecto nuevo" },
];

const OPEN_TASK = new Set(["pendiente", "en_progreso", "en_revision"]);
const OPEN_PROJECT = new Set(["activo", "pausado"]);

function tomorrowMexicoCity(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [year, month, day] = parts.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return next.toISOString().slice(0, 10);
}

export function MailReminderDialog({ open, email, onOpenChange }: Props) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const createTask = useCreateTask();
  const { data: tasks = [] } = useTasks();
  const { data: projects = [] } = useProjects();
  const { data: profiles = [] } = useProfiles();
  const clientOptions = useClientSelectOptions();

  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("09:00");
  const [kind, setKind] = useState<DestinationKind>("project");
  const [taskId, setTaskId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [projectName, setProjectName] = useState("");
  const [clientId, setClientId] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDueDate(tomorrowMexicoCity());
    setDueTime("09:00");
    setKind("project");
    setTaskId("");
    setProjectId("");
    setProjectName(suggestedSimpleProjectName(email?.subject));
    setClientId("");
    setAssigneeId(user?.id ?? "");
    setSaving(false);
  }, [open, email?.id, email?.subject, user?.id]);

  const taskOptions = useMemo(
    () =>
      tasks
        .filter((task) => OPEN_TASK.has(task.status))
        .map((task) => ({
          value: task.id,
          label: task.projects?.name ? `${task.title} · ${task.projects.name}` : task.title,
        })),
    [tasks],
  );

  const projectOptions = useMemo(
    () =>
      projects
        .filter((project) => OPEN_PROJECT.has(project.status))
        .map((project) => {
          const clientName = (project as { clients?: { name?: string } | null }).clients?.name;
          return {
            value: project.id,
            label: clientName ? `${project.name} · ${clientName}` : project.name,
          };
        }),
    [projects],
  );

  const assigneeOptions = useMemo(
    () =>
      profiles.map((profile) => ({
        value: profile.user_id,
        label: profile.full_name || profile.email || "Sin nombre",
      })),
    [profiles],
  );

  const selectedTask = tasks.find((task) => task.id === taskId) ?? null;
  const selectedProject = projects.find((project) => project.id === projectId) ?? null;
  const subject = email?.subject?.trim() || "(sin asunto)";
  const busy = saving || createTask.isPending;
  const destinationReady =
    (kind === "task" && !!selectedTask) ||
    (kind === "project" && !!selectedProject) ||
    (kind === "new_project" && projectName.trim().length > 0);

  const helper =
    kind === "task"
      ? "Queda como pendiente de esa tarea, con la fecha que elijas."
      : kind === "project"
        ? "Queda como tarea de ese proyecto."
        : "Solo el nombre y, si quieres, el cliente. Sin fases ni plantilla.";

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!email || !dueDate || !user?.id || !destinationReady || busy) return;

    setSaving(true);
    let placement: EmailReminderPlacement;
    try {
      if (kind === "task" && selectedTask) {
        placement = {
          kind: "task",
          taskId: selectedTask.id,
          taskTitle: selectedTask.title,
          projectId: selectedTask.project_id,
          clientId: selectedTask.client_id,
        };
      } else if (kind === "project" && selectedProject) {
        placement = {
          kind: "project",
          projectId: selectedProject.id,
          projectName: selectedProject.name,
          clientId: selectedProject.client_id,
        };
      } else if (kind === "new_project") {
        const draft = buildSimpleProjectDraft({
          name: projectName,
          email,
          clientId,
          assigneeId,
        });
        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("organization_id")
          .eq("user_id", user.id)
          .single();
        if (profileError || !profile?.organization_id) {
          toast.error("No pudimos abrir el proyecto", {
            description: "No encontramos tu organización. Inténtalo de nuevo en un momento.",
          });
          setSaving(false);
          return;
        }
        const { data: createdProject, error: projectError } = await supabase
          .from("projects")
          .insert({
            ...draft,
            organization_id: profile.organization_id,
            created_by: user.id,
          })
          .select("id, name")
          .single();
        if (projectError || !createdProject) {
          toast.error("No pudimos abrir el proyecto", {
            description: projectError?.message
              ? `${projectError.message}. Inténtalo de nuevo en un momento.`
              : "Inténtalo de nuevo en un momento.",
          });
          setSaving(false);
          return;
        }
        queryClient.invalidateQueries({ queryKey: ["projects"] });
        placement = {
          kind: "new_project",
          projectId: createdProject.id,
          projectName: createdProject.name,
          clientId: draft.client_id,
        };
      } else {
        setSaving(false);
        return;
      }
    } catch (err) {
      console.error("[MailReminderDialog] No se pudo preparar el destino", err);
      toast.error("No pudimos guardar el recordatorio", {
        description: "Inténtalo de nuevo en un momento.",
      });
      setSaving(false);
      return;
    }

    const payload = buildEmailReminderTask({
      email,
      dueDate,
      dueTime,
      assigneeId,
      placement,
    });

    createTask.mutate(payload, {
      onSuccess: async (created) => {
        const notice = emailReminderNotice({ taskTitle: payload.title, placement });
        const reviewPath = emailReminderReviewPath({
          taskId: created.id,
          projectId: placement.projectId,
        });
        try {
          const { data: profile } = await supabase
            .from("profiles")
            .select("organization_id")
            .eq("user_id", user.id)
            .single();
          if (profile?.organization_id) {
            const { error } = await supabase.from("notifications").insert({
              user_id: user.id,
              organization_id: profile.organization_id,
              type: notice.type,
              title: notice.title,
              body: notice.body,
              entity_type: notice.entity_type,
              entity_id: created.id,
              entity_ref: notice.entity_ref,
              source_user_id: user.id,
              is_read: false,
            });
            if (!error) {
              queryClient.invalidateQueries({ queryKey: ["user-notifications", user.id] });
              queryClient.invalidateQueries({ queryKey: ["unread-notifications-count", user.id] });
            }
          }
        } catch (err) {
          console.error("[MailReminderDialog] No se pudo avisar del recordatorio", err);
        }
        toast.success(notice.title, {
          description: notice.body,
          action: {
            label: notice.reviewLabel,
            onClick: () => navigate(reviewPath),
          },
        });
        setSaving(false);
        onOpenChange(false);
      },
      onError: () => setSaving(false),
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="zen-dialog zen-dash sm:max-w-lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Bell className="h-4 w-4" />
              Recordatorio del correo
            </DialogTitle>
            <DialogDescription>
              Elige una tarea que ya existe, un proyecto, o abre un proyecto sencillo desde este correo. Te avisamos para que lo revises.
            </DialogDescription>
          </DialogHeader>

          <p className="rounded-lg border border-border/60 bg-muted/40 px-3 py-2 text-[13px] text-foreground">
            <span className="block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Correo</span>
            {subject}
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="reminder-date" className="flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" />
                Fecha
              </Label>
              <Input
                id="reminder-date"
                type="date"
                required
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reminder-time">Hora</Label>
              <Input
                id="reminder-time"
                type="time"
                value={dueTime}
                onChange={(event) => setDueTime(event.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label id="reminder-destination-label">Dónde queda</Label>
            <div
              role="radiogroup"
              aria-labelledby="reminder-destination-label"
              className="grid grid-cols-3 gap-1 rounded-lg bg-muted/50 p-1"
            >
              {DESTINATIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={kind === option.id}
                  onClick={() => setKind(option.id)}
                  className={cn(
                    "cursor-pointer rounded-md px-2 py-1.5 text-center text-[12.5px] leading-tight transition-colors",
                    kind === option.id
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>

            {kind === "task" && (
              <SearchableSelect
                options={taskOptions}
                value={taskId}
                onValueChange={setTaskId}
                placeholder="Elegir tarea"
                searchPlaceholder="Buscar tarea…"
                emptyLabel="Sin tarea por ahora"
              />
            )}
            {kind === "project" && (
              <SearchableSelect
                options={projectOptions}
                value={projectId}
                onValueChange={setProjectId}
                placeholder="Elegir proyecto"
                searchPlaceholder="Buscar proyecto…"
                emptyLabel="Sin proyecto por ahora"
              />
            )}
            {kind === "new_project" && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="reminder-project-name" className="flex items-center gap-1.5">
                    <FolderPlus className="h-3.5 w-3.5" />
                    Nombre del proyecto
                  </Label>
                  <Input
                    id="reminder-project-name"
                    value={projectName}
                    required
                    onChange={(event) => setProjectName(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Cliente</Label>
                  <SearchableSelect
                    options={clientOptions}
                    value={clientId}
                    onValueChange={setClientId}
                    placeholder="Cliente, si aplica"
                    searchPlaceholder="Buscar cliente…"
                    emptyLabel="Sin cliente"
                  />
                </div>
              </div>
            )}
            <p className="text-[11.5px] text-muted-foreground">{helper}</p>
          </div>

          <div className="space-y-1.5">
            <Label>Responsable</Label>
            <SearchableSelect
              options={assigneeOptions}
              value={assigneeId}
              onValueChange={setAssigneeId}
              placeholder="Quién la revisa"
              searchPlaceholder="Buscar persona…"
              emptyLabel="Sin responsable"
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="cursor-pointer">
              Cancelar
            </Button>
            <Button type="submit" disabled={!dueDate || !destinationReady || busy} className="cursor-pointer">
              {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
              {kind === "new_project" ? "Crear proyecto y tarea" : "Crear tarea"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
