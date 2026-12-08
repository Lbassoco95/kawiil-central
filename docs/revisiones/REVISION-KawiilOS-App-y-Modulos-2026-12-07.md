# Revisión Kawiil OS — app, módulos y alta por enlace (corrida parcial)

Fecha: 8-dic-2026. Alcance real de esta corrida: **Bloque 0 completo** y **Bloque B, punto 1** (jerga fuera de pantalla + prueba automática). Todo lo demás queda sin hacer; ver la última sección.

## Bloque 0 — Reconocimiento

| # | Pregunta | Hallazgo (evidencia) |
|---|---|---|
| 1 | Rama del portal vs `main`; commit publicado | `origin/cursor/os-demo-integrado` está **2838 commits delante y 50 atrás** de `main`. Vercel (`kawiil-os-demo-portal`) sirve `b2e3ee0` (rama `cursor/os-demo-integrado`, «merge: IVA bruto complementos PPD (#368)»), producción, estado READY. La rama tiene **1 commit más** que lo publicado (`ada4111e`). |
| 2 | Corrida del 24-nov | **No hay rastro**: no existe `docs/revisiones/` ni el archivo `REVISION-Accesos-Kawiil-OS-2026-11-24.md` en la rama del portal ni en `main`; no hay ramas con ese nombre. Los criterios de seguridad (Bloque A) se consideran **sin demostrar**. |
| 3 | Interruptores y niveles | Nivel `premier`/`basico` (`portal_tier`, baseline). Por cliente en `portal_client_settings`: `emission_enabled` (se evalúa en el servidor, `portal-api`, errores `emision_apagada`), tickets (`tickets_enabled`, en `session.tsx`). No encontré interruptores `fiscal`, `rh` ni `pac_sync` con esos nombres en el portal: **por confirmar** contra la base de ensayo (no consulté la base). |
| 4 | Tablas de RH | `portal_employees`, `portal_hr_attendance`, `portal_hr_attendance_changes`, `portal_hr_absences`, `portal_hr_documents` (y similares) en `kawiil-os/supabase/migrations/20260929000100_kawiil_os_baseline.sql`. **Ningún** código de `src/`, `supabase/functions/` ni `tools/` las referencia → candidatas a retiro con migración reversible (no se hizo). |
| 5 | `TIENDAS.md` | Vigente: lista de plugins, textos de permiso, riesgos y eliminación de cuenta. **Contradice §1 del prompt** en dos puntos: habla de «nivel básico contratar» (la app ya no vende) y de «registro público pendiente» (ahora el alta es por enlace web). Requiere reescritura. |
| 6 | Repositorio público | **Sí, es público** (`gh api`: `visibility: public`, `private: false`). Solo reporte; no se cambió. |

## Bloque B1 — Jerga fuera de pantalla

Hecho en la rama `claude/os-demo-limpio` (desde `origin/cursor/os-demo-integrado`):
- Retirados del texto visible: «fixture demo», «wizard», «kawiil-central», «central», «Savio», «cero inventado», «nunca crear facturas desde Ingresos», «Facturapi» y el recuadro «Qué falta cablear» de Seguimientos. «Emite con Facturapi» → «Emita sus facturas».
- Prueba nueva `src/test/portal/copySinJerga.test.ts`: falla si esos términos (y «espejo», API, RPC) aparecen en cadenas o texto JSX de `src/portal`. Resultado: 65 de 65 en verde.

## Veredictos

| Criterio | Veredicto | Evidencia |
|---|---|---|
| B1 sin jerga en texto visible | CONFIRMADO (por código) | Prueba automática en verde; **sin captura antes/después** (no se levantó el navegador). |
| B1 prueba que falla ante jerga | CONFIRMADO | Falló 8 de 65 antes de corregir, 0 después. |
| A5 · solo funciones con fin legítimo leen credenciales del SAT | CONFIRMADO (por código) | Lista permitida de `b5Plaintext` con justificación por función; `csdCrypto` pasa sin editarla (las descargas leen la vista `satgo_client_fiel`, solo e.firma). Falta desplegar y probar en base. |
| A5 · cada lectura deja registro antes de descifrar | CONFIRMADO (por código) | `sat_certificate_access_log` (solo agregar, sin credencial) + `satCertAccessLog.test.ts`; no se descifra si el registro falla. No ejecutado contra una base. |
| A5 · ninguna sesión de Kawiil OS alcanza una credencial | CONFIRMADO parcial | `portal-api` rechaza `csd.cargar`/`csd.requisitos` a sesiones del portal. La ruta del personal de central sigue usando `portal-api`: pendiente moverla a `client-sat-certificates`. |
| DEFECTO · `satgo-facturas` aceptaba cualquier JWT válido | DEFECTO corregido en rama (no publicado) | Exige perfil de organización y limita a clientes de su organización. **Uso indebido en el pasado: NO VERIFICABLE** (sin acceso a los registros de central desde esta sesión). |
| Resto de A (A1–A4, A6) | NO VERIFICABLE | Pendiente de pruebas con sesiones reales en el proyecto de ensayo. |
| Resto de B, C, D, E, F | NO VERIFICABLE / sin hacer | No iniciado. |

## Defectos preexistentes hallados (importantes)

- `src/test/portal/b5Plaintext.test.ts` y `csdCrypto.test.ts` **fallan en la rama tal como está** (sin mis cambios): `supabase/functions/satgo-facturas/index.ts` lee `client_sat_certificates` directamente y hay 8 lectores de certificados donde se esperaban 5. Toca el criterio A5 (certificados del SAT). **Revisar antes de cualquier acceso real.**
- Aún quedan ~41 usos de «tu/tus/Escribe» (trato de tú) en `pages/` y `components/` del portal: pendiente del punto B5.

## Lo que quedó sin hacer y por qué

Falta todo lo siguiente; no cabe en una corrida y varias piezas dependen de terceros:
- **A (seguridad)**: requiere base de ensayo con dos empresas y pruebas de petición cruzada.
- **B2–B9**: empresa/equipo ficticios, tipo de cambio, fechas, trato de usted completo, guion, cuentas demo (la contraseña la crea Polo en el panel), reinicio, nueva publicación.
- **C**: catálogo de módulos, activación por empresa/usuario, administración, retiro de tablas de RH.
- **D**: enlace de alta (física y moral), validación de RFC, bandeja, bitácora; requiere Turnstile y textos legales.
- **E/F**: Capacitor, builds, TestFlight/prueba interna, fichas de tienda; requieren cuentas de Apple y Google, equipos físicos y llaves de firma.
- Ramas/PR separados por bloque; no se creó ningún PR ni se tocó `main`.

## Lo que se necesita de Dirección y de Cumplimiento (parcial)

Cuentas de organización Apple y Google · textos legales definitivos · dominio del enlace de alta · documento que acredita a quien registra una persona moral · antigüedad máxima de la constancia · plazo de borrado de solicitudes rechazadas · qué ve cada rol · primeros clientes con acceso · si el repositorio pasa a privado.
