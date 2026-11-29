import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Building2, CheckCircle2, FolderKanban, ListTodo, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useConvertLeadToClient } from "@/hooks/usePipeline";
import { useLeadContractEngagements } from "@/hooks/useContractEngagements";
import { formatConvertLeadError } from "@/lib/convertLeadToClient";

interface Props {
  leadId: string;
  /** Cliente ya vinculado en el prospecto. */
  convertedClientId: string | null;
  isWon: boolean;
  /** Nombre visible de la etapa ganada, p. ej. «Cerrado». */
  wonLabel: string;
}

export function LeadSaveAsClientCard({
  leadId,
  convertedClientId,
  isWon,
  wonLabel,
}: Props) {
  const convert = useConvertLeadToClient();
  const { data: engagements = [] } = useLeadContractEngagements(leadId);
  const contractClientId =
    engagements.find((e) => e.client_id)?.client_id ?? null;
  const clientId = convertedClientId || contractClientId;

  async function onSave() {
    try {
      const res = await convert.mutateAsync(leadId);
      if (res.already) {
        toast.success("Este prospecto ya está guardado como cliente.");
      } else if (res.reused) {
        toast.success("El cliente del contrato quedó vinculado a este prospecto.");
      } else {
        toast.success("Cliente guardado. Ya puedes crear proyectos y tareas desde su ficha.");
      }
    } catch (e: unknown) {
      toast.error(formatConvertLeadError(e, wonLabel));
    }
  }

  return (
    <Card id="guardar-cliente">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <Building2 className="h-4 w-4" />
          Cliente de la cartera
        </CardTitle>
        <p className="text-xs text-muted-foreground font-normal">
          Al guardarlo, sus datos pasan a Clientes. Desde esa ficha se crean los proyectos y las
          tareas.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {clientId ? (
          <>
            <p className="flex items-start gap-2 text-sm text-foreground">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                Este prospecto ya es cliente. Abre su ficha para crear un proyecto del servicio o
                una tarea.
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" asChild>
                <Link to={`/clientes/${clientId}`}>Ver ficha</Link>
              </Button>
              <Button size="sm" variant="outline" asChild>
                <Link to={`/clientes/${clientId}?tab=proyectos`}>
                  <FolderKanban className="mr-1.5 h-3.5 w-3.5" />
                  Crear proyectos
                </Link>
              </Button>
              <Button size="sm" variant="outline" asChild>
                <Link to={`/clientes/${clientId}?tab=tareas`}>
                  <ListTodo className="mr-1.5 h-3.5 w-3.5" />
                  Crear tarea
                </Link>
              </Button>
            </div>
            {!convertedClientId && isWon ? (
              <Button
                size="sm"
                variant="ghost"
                className="h-8 px-2 text-xs"
                title="Marca la tarjeta del tablero con la etiqueta Cliente"
                disabled={convert.isPending}
                onClick={() => void onSave()}
              >
                {convert.isPending ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null}
                Mostrar en el tablero
              </Button>
            ) : null}
          </>
        ) : isWon ? (
          <>
            <p className="text-sm text-muted-foreground">
              El trato está en <strong className="font-medium text-foreground">{wonLabel}</strong>.
              Guárdalo como cliente para seguir el trabajo en proyectos y tareas, aunque el
              contrato siga en curso.
            </p>
            <Button size="sm" disabled={convert.isPending} onClick={() => void onSave()}>
              {convert.isPending ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Building2 className="mr-1.5 h-3.5 w-3.5" />
              )}
              Guardar como cliente
            </Button>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Cuando el trato llegue a <strong className="font-medium text-foreground">{wonLabel}</strong>,
            podrás guardarlo como cliente y, desde su ficha, crear los proyectos y las tareas.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
