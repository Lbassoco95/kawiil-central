import {
  Bell,
  FileStack,
  Home,
  Inbox,
  Lightbulb,
  MessageSquare,
  MoreHorizontal,
  Receipt,
  TrendingDown,
  TrendingUp,
  Waypoints,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  to: string;
  label: string;
  short?: string;
  Icon: LucideIcon;
  primary?: boolean;
  more?: boolean;
  /** Módulo que lo habilita; sin módulo = siempre visible. */
  modules?: string[];
};

/** Navegación del producto cliente (sin Savio, sin IA). */
export const PRIMARY_NAV: NavItem[] = [
  { to: "/", label: "Resumen", short: "Resumen", Icon: Home, primary: true, modules: ["resumen"] },
  { to: "/ingresos", label: "Ingresos", short: "Ingresos", Icon: TrendingUp, primary: true, modules: ["facturas"] },
  { to: "/egresos", label: "Egresos", short: "Egresos", Icon: TrendingDown, primary: true, modules: ["facturas"] },
  { to: "/buzon", label: "Buzón", short: "Buzón", Icon: Inbox, primary: true, modules: ["buzon"] },
  { to: "/mensajes", label: "Mensajes", short: "Msgs", Icon: MessageSquare, primary: true, modules: ["mensajes"] },
];

/**
 * Facturación = emitir (wizard) / subir ticket para que Kawiil emita (no archivo SatGo).
 * CFDI emitidas/recibidas + cobranza viven en Ingresos / Egresos.
 * En `/diseno` Layout remapea `/facturas` → `/facturacion`.
 */
export const MORE_NAV: NavItem[] = [
  { to: "/facturas", label: "Facturación", Icon: Receipt, more: true, modules: ["emision","tickets"] },
  { to: "/origen", label: "Origen de datos", Icon: Waypoints, more: true, modules: ["resumen"] },
  { to: "/hallazgos", label: "Seguimientos", Icon: Lightbulb, more: true, modules: ["seguimientos"] },
  { to: "/documentos", label: "Documentos", Icon: FileStack, more: true, modules: ["documentos"] },
  { to: "/alertas", label: "Alertas", Icon: Bell, more: true, modules: ["resumen"] },
  { to: "/cuenta", label: "Cuenta", Icon: MoreHorizontal, more: true },
];

export const ALL_NAV = [...PRIMARY_NAV, ...MORE_NAV];

/** Un elemento del menú se muestra solo si la persona tiene alguno de sus módulos activos. */
export function navVisible(n: NavItem, activeModules: readonly string[] | undefined): boolean {
  if (!n.modules) return true;
  if (!activeModules) return false;
  return n.modules.some((m) => activeModules.includes(m));
}
