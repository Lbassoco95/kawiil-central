import { useState } from "react";
import { GlassPanel, KawiilitoGuide, LineagePanel, PageHead, SourceChip } from "../design/primitives";
import { INCOME_LINEAGE } from "../lib/sampleData";
import DemoModal from "../components/DemoModal";
import type { Source } from "../design/types";

const COPY: Record<Source, { title: string; body: string }> = {
  sat: {
    title: "CFDI · SAT",
    body: "Son las facturas (CFDI) de su cuenta. El equipo de Kawiil las obtiene del SAT y las deja listas aquí para que las consulte. Desde esta pantalla no se descarga ni se consulta el SAT.",
  },
  buzon: {
    title: "Buzón tributario",
    body: "Avisos del SAT relacionados con su cuenta, ya listos en el portal con un resumen claro.",
  },
  estados: {
    title: "Estados financieros",
    body: "Disponible desde enero 2027. Hasta entonces el chip aparece como pendiente, nunca como una cifra en cero.",
  },
  manual: {
    title: "Captura manual",
    body: "Datos que su equipo de Kawiil registró a mano y dejó disponibles en su cuenta.",
  },
  pendiente: {
    title: "Pendiente",
    body: "Aún no hay cifra lista para mostrar. Preferimos dejar el bloque vacío antes que mostrar una cifra dudosa.",
  },
  savio: {
    title: "Cobranza",
    body: "Cobranza interna de Kawiil. No se muestra en el portal del cliente.",
  },
};

export default function Origen() {
  const [open, setOpen] = useState<Source | null>(null);

  return (
    <>
      <PageHead title="Origen de datos" subtitle="De dónde sale cada cifra que ves" />
      <div className="kw-grid kw-main-cols">
        <div className="kw-grid">
          <GlassPanel>
            <h3 className="kw-title">De dónde salen sus cifras</h3>
            <p className="kw-small" style={{ marginTop: 8 }}>
              Aquí ves la información de su cuenta que el equipo de Kawiil ya tiene lista. En esta fase solo consultas; no hay cargas ni consultas al SAT desde el portal.
            </p>
            <ul style={{ listStyle: "none", margin: "16px 0 0", padding: 0, display: "grid", gap: 12 }}>
              {(["sat", "buzon", "estados", "manual", "pendiente"] as Source[]).map((source) => (
                <li key={source} className="flex flex-wrap items-center gap-3">
                  <SourceChip source={source} onClick={() => setOpen(source)} />
                  <span className="kw-small">{COPY[source].body}</span>
                </li>
              ))}
            </ul>
          </GlassPanel>
          <LineagePanel title="Ejemplo: ingresos de septiembre" subtitle="Datos de ejemplo (ejemplo)" steps={INCOME_LINEAGE} />
        </div>
        <KawiilitoGuide
          pose="duda"
          title="Cada número tiene un chip"
          actions={[{ label: "Ver ejemplo de rastro", primary: true, onClick: () => setOpen("sat") }]}
        >
          Toque «¿De dónde sale?» en cualquier cifra. Le muestro el rastro de esa factura o dato en su cuenta.
        </KawiilitoGuide>
      </div>

      <DemoModal
        open={!!open}
        title={open ? COPY[open].title : "Origen"}
        onClose={() => setOpen(null)}
      >
        <p className="kw-small">{open ? COPY[open].body : null}</p>
      </DemoModal>
    </>
  );
}
