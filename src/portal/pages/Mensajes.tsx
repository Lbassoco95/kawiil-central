import { useNavigate } from "react-router-dom";
import { GlassPanel, KawiilitoGuide, PageHead, TeamChat, TeamRoster } from "../design/primitives";
import { CHAT, TEAM } from "../lib/sampleData";
import { portalPath } from "../lib/basePath";
import { isDesignPreview } from "../lib/designPreview";

export default function Mensajes() {
  const navigate = useNavigate();
  const facturacionTo = isDesignPreview() ? "/facturacion" : "/facturas";
  return (
    <>
      <PageHead title="Mensajes" subtitle="Su equipo contable y legal" />
      <div className="kw-grid kw-main-cols">
        <TeamChat members={TEAM} messages={CHAT} status="Equipo en línea" />
        <div className="kw-grid">
          <KawiilitoGuide
            pose="saluda"
            title="Su equipo le atiende aquí"
            actions={[
              {
                label: "Ir a Facturación",
                primary: true,
                onClick: () => navigate(portalPath(facturacionTo)),
              },
            ]}
          >
            Escriba cuando tenga una duda contable o legal. Para emitir una factura o subir un ticket, vaya a Facturación. Sus facturas del SAT están en Ingresos y Egresos.
          </KawiilitoGuide>
          <GlassPanel>
            <h3 className="kw-title">Quién le atiende</h3>
            <div style={{ marginTop: 12 }}>
              <TeamRoster members={TEAM} />
            </div>
            <p className="kw-small" style={{ margin: "12px 0 0" }}>
              Son las personas asignadas a su proyecto contable y legal.
            </p>
          </GlassPanel>
        </div>
      </div>
    </>
  );
}
