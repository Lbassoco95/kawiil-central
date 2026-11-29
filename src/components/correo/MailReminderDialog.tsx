import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Bell, Calendar, Loader2 } from "lucide-react";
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
import { useActivities } from "@/hooks/useActivities";
import { useCreateTask, useProfiles } from "@/hooks/useTasks";
import { supabase } from "@/integrations/supabase/client";
import { activityStatusLabel } from "@/lib/activityTypes";
import {
  buildEmailReminderTask,
  emailReminderNotice,
  type EmailReminderSource,
} from "@/lib/emailReminderTask";

type Props = {
  open: boolean;
  email: EmailReminderSource | null;
  onOpenChange: (open: boolean) => void;
};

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

const STATUS_ORDER = ["en_curso", "planeacion", "completada"];

export function MailReminderDialog({ open, email, onOpenChange }: Props) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const createTask = useCreateTask();
  const { data: activities = [] } = useActivities();
  const { data: profiles = [] } = useProfiles();

  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("09:00");
  const [activityId, setActivityId] = useState("");
  const [assigneeId, setAssigneeId] = useState("");

  useEffect(() => {
    if (!open) return;
    setDueDate(tomorrowMexicoCity());
    setDueTime("09:00");
    setActivityId("");
    setAssigneeId(user?.id ?? "");
  }, [open, email?.id, user?.id]);

  const activityOptions = useMemo(() => {
    return activities
      .filter((activity) => activity.status !== "cancelada")
      .slice()
      .sort((a, b) => {
        const ai = STATUS_ORDER.indexOf(a.status);
        const bi = STATUS_ORDER.indexOf(b.status);
        const order = (ai === -1 ? 9 : ai) - (bi === -1 ? 9 : bi);
        if (order !== 0) return order;
        return a.name.localeCompare(b.name, "es");
      })
      .map((activity) => ({
        value: activity.id,
        label: `${activity.name} · ${activityStatusLabel(activity.status)}`,
      }));
  }, [activities]);

  const assigneeOptions = useMemo(
    () =>
      profiles.map((profile) => ({
        value: profile.user_id,
        label: profile.full_name || profile.email || "Sin nombre",
      })),
    [profiles],
  );

  const selectedActivity = activities.find((activity) => activity.id === activityId) ?? null;
  const subject = email?.subject?.trim() || "(sin asunto)";

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!email || !dueDate) return;

    const payload = buildEmailReminderTask({
      email,
      dueDate,
      dueTime,
      activityId,
      activityName: selectedActivity?.name ?? null,
      assigneeId,
    });

    createTask.mutate(payload, {
      onSuccess: async (created) => {
        const notice = emailReminderNotice({
          taskTitle: payload.title,
          activityName: selectedActivity?.name ?? null,
        });
        try {
          if (user?.id) {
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
                source_user_id: user.id,
                is_read: false,
              });
              if (!error) {
                queryClient.invalidateQueries({ queryKey: ["user-notifications", user.id] });
                queryClient.invalidateQueries({ queryKey: ["unread-notifications-count", user.id] });
              }
            }
          }
        } catch (err) {
          console.error("[MailReminderDialog] No se pudo avisar del recordatorio", err);
        }
        toast.success(notice.title, {
          description: notice.body,
          action: {
            label: "Revisar tarea",
            onClick: () => navigate(`/tareas?taskId=${created.id}`),
          },
        });
        onOpenChange(false);
      },
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="zen-dialog zen-dash sm:max-w-md">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Bell className="h-4 w-4" />
              Recordatorio del correo
            </DialogTitle>
            <DialogDescription>
              Se guarda como tarea para que puedas asignarla a una actividad. La aplicación te avisa para que la revises.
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

          <div className="space-y-1.5">
            <Label>Actividad</Label>
            <SearchableSelect
              options={activityOptions}
              value={activityId}
              onValueChange={setActivityId}
              placeholder="Asignar a una actividad"
              searchPlaceholder="Buscar actividad…"
              emptyLabel="Sin actividad por ahora"
            />
            <p className="text-[11.5px] text-muted-foreground">
              Si eliges una actividad, el recordatorio queda como pendiente de esa actividad.
            </p>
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
            <Button type="submit" disabled={!dueDate || createTask.isPending} className="cursor-pointer">
              {createTask.isPending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
              Crear tarea
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
