# Revisión Kawiil OS — app, módulos y alta por enlace

Fecha: 8-dic-2026. Estado de la corrida: bloques 0, A (código y ensayo parcial), B, C, D, E (parte de base y canal del sello), F y G (partes que no dependen de cuentas ni equipos) **hechos en ramas y PR en borrador**. Pendiente y con paso exacto: pruebas A1–A6 con sesiones reales, consultas de `satgo-facturas` en central, publicación en Vercel, cuentas de tiendas.

PR en borrador (apilados en este orden, todos «NO FUSIONAR hasta completar la lista»):
[#599](https://github.com/Lbassoco95/kawiil-central/pull/599) A/B1 → [#600](https://github.com/Lbassoco95/kawiil-central/pull/600) C → [#601](https://github.com/Lbassoco95/kawiil-central/pull/601) D/E → [#602](https://github.com/Lbassoco95/kawiil-central/pull/602) B → [#603](https://github.com/Lbassoco95/kawiil-central/pull/603) E2 y alta pública → [#604](https://github.com/Lbassoco95/kawiil-central/pull/604) F/G.

## Bloque 0 — Reconocimiento

| # | Pregunta | Hallazgo (evidencia) |
|---|---|---|
| 1 | Rama del portal vs `main`; commit publicado | `origin/cursor/os-demo-integrado` está **2838 commits delante y 50 atrás** de `main`. Vercel (`kawiil-os-demo-portal`) sirve `b2e3ee0` (rama `cursor/os-demo-integrado`, «merge: IVA bruto complementos PPD (#368)»), producción, estado READY. La rama tiene **1 commit más** que lo publicado (`ada4111e`). |
| 2 | Corrida del 24-nov | **No hay rastro**: no existe `docs/revisiones/` ni el archivo `REVISION-Accesos-Kawiil-OS-2026-11-24.md` en la rama del portal ni en `main`; no hay ramas con ese nombre. Los criterios de seguridad (Bloque A) se consideran **sin demostrar**. |
| 3 | Interruptores y niveles | Nivel `premier`/`basico` (`portal_tier`, baseline). Por cliente en `portal_client_settings`: `emission_enabled` (se evalúa en el servidor, `portal-api`, errores `emision_apagada`), tickets (`tickets_enabled`, en `session.tsx`). No encontré interruptores `fiscal`, `rh` ni `pac_sync` con esos nombres en el portal: **por confirmar** contra la base de ensayo (no consulté la base). |
| 4 | Tablas de RH | `portal_employees`, `portal_hr_attendance`, `portal_hr_attendance_changes`, `portal_hr_absences`, `portal_hr_documents` (y similares) en `kawiil-os/supabase/migrations/20260929000100_kawiil_os_baseline.sql`. **Ningún** código de `src/`, `supabase/functions/` ni `tools/` las referencia → candidatas a retiro con migración reversible (no se hizo). |
| 5 | `TIENDAS.md` | Vigente: lista de plugins, textos de permiso, riesgos y eliminación de cuenta. **Contradice §1 del prompt** en dos puntos: habla de «nivel básico contratar» (la app ya no vende) y de «registro público pendiente» (ahora el alta es por enlace web). Requiere reescritura. |
| 6 | Repositorio público | **Sí, es público** (`gh api`: `visibility: public`, `private: false`). Solo reporte; no se cambió. |

## Bloque B1 (detalle) — Jerga fuera de pantalla

Hecho en la rama `claude/os-demo-limpio` (desde `origin/cursor/os-demo-integrado`):
- Retirados del texto visible: «fixture demo», «wizard», «kawiil-central», «central», «Savio», «cero inventado», «nunca crear facturas desde Ingresos», «Facturapi» y el recuadro «Qué falta cablear» de Seguimientos. «Emite con Facturapi» → «Emita sus facturas».
- Prueba nueva `src/test/portal/copySinJerga.test.ts`: falla si esos términos (y «espejo», API, RPC) aparecen en cadenas o texto JSX de `src/portal`. Resultado: 65 de 65 en verde.

## Bloque B — sin «demo», empresa de ejemplo cercada

- Quitado del cliente: banner «Entorno de demostración · DEMO — sin validez fiscal», la marca DEMO del encabezado y de la pantalla de entrada, `lib/demo.ts` y la variable `VITE_PORTAL_DEMO_MODE`. Prueba `demoSeed.test.ts` verifica que no regresen.
- Cerco en el **servidor** (`_shared/portal/demoFence.ts`, aplicado en el despachador de `portal-api` antes del manejador): en una empresa con `portal_companies.is_demo = true`, emitir/complemento/nota de crédito/cancelar devuelven una **simulación** sin llamar al proveedor, y `csd.*` y facturar tickets responden 403 `empresa_demostracion`. La sesión indica `is_demo` y la pantalla solo muestra un aviso discreto «Esta empresa es de ejemplo…».
- Trato de usted en todo el texto visible (22 archivos + sampleData); `copySinJerga.test.ts` ahora también prohíbe «demo», «tú/tu/te» y verbos en imperativo de tú. Saludo «¡Hola!».
- Guion nuevo `docs/portal/DEMO-GUION.md` («Guion de demostración de Kawiil OS», 15 y 30 min) y tabla de entornos.
- Capturas antes/después (compilación local contra el proyecto de ensayo): `docs/revisiones/capturas/B-ingresar-*.png`, `B-resumen-*.png`, `B-facturas-*.png`, `B-alta-despues.png`.
- **Sin hacer / pendiente de Polo:** contraseñas de las cuentas de demostración (se crean en el panel), reinicio de la base `kawiil-os-demo`, cifras del tipo de cambio y fechas dinámicas (siguen siendo datos de ejemplo fijos).

## Bloque C — módulos

Catálogo de 11 módulos, activación por empresa y por persona, aviso «Qué cambió», regla en el servidor (`modulo_no_activo` 403). Migración aplicada en ensayo. **Pendiente:** pantalla de administración para activar/retirar módulos, retiro de tablas de RH con migración reversible (sin dependencias en código, ver Bloque 0 #4), enlace a Meya para Reloj checador.

## Bloques D/E — alta por enlace y onboarding

- Base (aplicada y probada con reversión en ensayo): solicitudes, ficha con 8 estados, bitácora, una empresa por RFC, respuesta idéntica si el RFC existe, operadores de demostración separados de los reales, `portal_invite_allowed` (el servidor rechaza invitar antes de «Lista para invitar»: 409 `onboarding_incompleto`).
- `validarAlta`: formato, fecha, dígito verificador (mod. 11), longitud 12/13, compatibilidad régimen–persona (tabla **provisional, sin confirmar** contra el catálogo oficial del SAT), código postal.
- Función pública `portal-alta` (captcha fail-closed, límites por IP y por correo, **cerrada mientras los textos legales sean provisionales**) y pantalla `/alta`. Pruebas: cerrada sin textos legales, sin captcha, sin aceptación, RFC inválido sin registrar, límite de intentos.
- **E2:** el sello solo se sube por `client-sat-certificates` con autorización firmada registrada **antes** de emitir un enlace de un solo uso (máx. 48 h, solo se guarda su resumen); el sello debe estar vigente y ser del RFC de la empresa (sin excepción de RFC). Migración con pruebas de uso único, caducidad, otra empresa y no reapertura (ejecutadas con reversión en ensayo). **No está desplegada en central** (no tengo acceso): aplicar migración `20261208150000` y desplegar la función.
- **Pendiente:** verificación del correo por código, bandeja y ficha para el equipo (pantallas), enlaces general/personal de 7 días, carga inicial con progreso por módulo (E3), explicaciones de pantallas vacías (E4), primer ingreso (E5), clientes existentes (E6), `docs/portal/ONBOARDING.md`, borrado de solicitudes rechazadas (plazo por definir por Cumplimiento).

## Bloques F/G (lo que no depende de cuentas ni equipos)

Proyectos `ios/` y `android/` (`mx.kawiil.portal`), plugins instalados, textos de permiso, esquema de enlaces, página pública `/eliminar-cuenta`, `TIENDAS.md` reescrito (sin «contratar» ni «registro público pendiente»), ficha ES/EN, respuestas de privacidad y notas del revisor. **Fuera de esta corrida:** cuentas Apple/Google, firma, compilar en Xcode/Android Studio, capturas en teléfono, push, biometría, pantalla sin conexión.

## Pruebas A1–A6 en ensayo

Estado: **NO VERIFICABLE todavía.** El 8-dic, en tres consultas separadas, `auth.users` de `kawiil-os-ensayo` (`tglhceuszxcgkxmskdkl`) solo contenía `admin-a@ensayo.invalid` y `admin-b@ensayo.invalid`; **ningún** `prueba.*@example.com`. Sin esas cuentas no hay sesiones reales y no registro respuestas inventadas. Empresa A (PRUEBA) `c0000000-0000-4000-8000-0000000000a1` y Empresa B (PRUEBA) `…b1` ya existen. Cuando las cuentas existan: vincular (`portal_accounts.status='activa'`, `portal_memberships` con rol `administrador` / `consulta`), iniciar sesión por la API y registrar aquí, por cada tabla, función y archivo, la petición cruzada y la respuesta.

## Veredictos

| Criterio | Veredicto | Evidencia |
|---|---|---|
| B1 sin jerga ni «demo» ni tuteo en texto visible | CONFIRMADO | `copySinJerga.test.ts` (65 pruebas) en verde; capturas antes/después. |
| B · la empresa de ejemplo no emite ni toca certificados | CONFIRMADO (por código y prueba) | `demoFence` + `demoFence.test.ts`. No probado con sesión real. |
| B · sin banner/marca DEMO en el producto | CONFIRMADO | Capturas; `demoSeed.test.ts`. |
| C · módulo no activo no responde | CONFIRMADO (por código) | Regla en el despachador + `modulos.test.ts`; sin prueba con sesión real. |
| D · RFC inválido/genérico/longitud/régimen rechazados | CONFIRMADO | `altaValidacion.test.ts`, `altaSolicitud.test.ts`. |
| D · alta cerrada sin textos legales definitivos y sin captcha | CONFIRMADO (por código y prueba) | `altaSolicitud.test.ts`. |
| D · respuesta idéntica si el RFC existe | CONFIRMADO (base de ensayo, con reversión) | `portal_signup_submit`. |
| E · no se invita antes de «Lista para invitar» | CONFIRMADO (servidor) | `invitar` + prueba de orden; base probada. |
| E2 · el sello solo por canal central con enlace de un solo uso | CONFIRMADO (base de ensayo, con reversión; función por prueba de código) | Migración `20261208150000`, `e2CargaSello.test.ts`. **No desplegado en central.** |
| A5 · solo funciones con fin legítimo leen credenciales | CONFIRMADO (por código) | Lista permitida justificada; `csdCrypto` pasa sin editarse. |
| A5 · cada lectura se registra antes de descifrar | CONFIRMADO (por código) | `sat_certificate_access_log`; no ejecutado contra central. |
| A5 · ninguna sesión del portal alcanza una credencial | CONFIRMADO (código) | `canal_seguro` 403 en `csd.cargar`/`requisitos`. |
| DEFECTO · `satgo-facturas` aceptaba cualquier JWT válido | DEFECTO corregido en rama, **no publicado** | Uso indebido pasado: NO VERIFICABLE hasta que Polo corra las consultas en central. |
| A1–A4, A6 (aislamiento, permisos, archivos, MFA, baja) | NO VERIFICABLE | Faltan las cuentas de prueba en ensayo. |
| A · MFA obligatoria incl. Safari iPhone | NO VERIFICABLE | Requiere teléfono físico. |
| Publicación en Vercel | NO PUBLICADO | Las compilaciones de rama de `dist-portal` salen CANCELED por *Ignored Build Step*. |
| F/G tiendas | PARCIAL | Proyectos y documentos hechos; cuentas, firmas y equipos pendientes. |

## Defectos preexistentes hallados

- `b5Plaintext.test.ts` y `csdCrypto.test.ts` fallaban en la rama original por `satgo-facturas` y 8 lectores; resueltos por cumplimiento de código y lista permitida justificada, sin editar los criterios.
- `tsc` en `tsconfig.app.json` reporta errores preexistentes fuera del portal (p. ej. `FloatingAIChat`, `MailItem`) y avisos `@ts-expect-error` sin uso en tres pruebas del portal; no se tocaron.

## Lo que se necesita de Dirección y de Cumplimiento

1. Crear en el panel de ensayo las cuentas `prueba.*@example.com` (Authentication → Users → Add user, Auto Confirm) — esto falta todavía.
2. Correr en central las consultas de `satgo-facturas` (docs/revisiones/A5-hueco-satgo-facturas-consultas.md) y devolver resultados.
3. Aplicar en central las migraciones `20261208120000`, `…120100`, `…150000` y desplegar `satgo-facturas`, `satgo-monthly`, `satgo-query`, `moffin-query`, `client-sat-certificates`.
4. Vercel → proyecto `dist-portal` → Settings → Git → *Ignored Build Step*: permitir ramas `claude/os-*` (o ejecutar `vercel deploy` de la rama `claude/os-F-capacitor`) y definir `VITE_PORTAL_SUPABASE_URL` y `VITE_PORTAL_SUPABASE_PUBLISHABLE_KEY` del proyecto de ensayo para Preview.
5. Cuentas de organización Apple y Google; textos legales definitivos (aviso de privacidad y términos) y su URL pública; dominio del enlace de alta; documento que acredita a quien registra una persona moral; antigüedad máxima de la constancia; plazo de borrado de solicitudes rechazadas; confirmar la tabla régimen–persona contra el catálogo del SAT; qué ve cada rol; primeros clientes con acceso; si el repositorio pasa a privado; cuenta del revisor y su verificación de prueba.
