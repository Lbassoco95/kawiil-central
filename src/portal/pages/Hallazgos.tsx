import { GlassPanel, InsightList, KawiilitoGuide, PageHead } from "../design/primitives";
import { INSIGHTS } from "../lib/sampleData";

export default function Hallazgos() {
  return (
    <>
      <PageHead
        title="Seguimientos de Kawiil"
        subtitle="Su información y los seguimientos que anota el equipo de Kawiil"
      />
      <div className="kw-grid kw-main-cols">
        <InsightList
          items={INSIGHTS}
          title="Seguimientos de Kawiil"
          subtitle="No es un feed genérico: cada hallazgo está ligado a una acción del equipo."
          footer="Solo lectura. Se actualiza cuando el equipo de Kawiil publica o avanza un seguimiento."
        />
        <div className="kw-grid">
          <KawiilitoGuide pose="datos" title="Esto viene del seguimiento de su equipo">
            El equipo de Kawiil anota hallazgos y próximos pasos. Aquí ve el resultado para su empresa.
          </KawiilitoGuide>
          <GlassPanel>
            <h3 className="kw-title">Estados financieros</h3>
            <p className="kw-small" style={{ margin: "6px 0 0" }}>
              Disponible desde enero 2027. Hasta entonces, los seguimientos se apoyan en CFDI del SAT, buzón y notas del equipo.
            </p>
          </GlassPanel>
        </div>
      </div>
    </>
  );
}
