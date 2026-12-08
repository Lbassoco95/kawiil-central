# A5 — Lectores de certificados del SAT (propuesta para Dirección)

Criterio de Dirección: (1) solo leen las funciones que usan la credencial para su fin (descargar del SAT y firmar facturas); (2) cada lectura deja registro; (3) ninguna se alcanza desde una sesión de Kawiil OS.
Las pruebas `b5Plaintext` y `csdCrypto` **no se tocaron**. Las 8 son los archivos que hoy leen columnas cifradas (`b5Plaintext` esperaba 5). Además hay una novena, solo de metadatos (`cert-expiry-notifier`).

| # | Función / archivo | Para qué lee | ¿Descifra? | Quién puede invocarla | ¿Deja registro de la lectura? | Veredicto |
|---|---|---|---|---|---|---|
| 1 | `client-sat-certificates` (`supabase/functions/client-sat-certificates/index.ts`) | Listar metadatos; **guardar** e.firma y CSD (cifra y escribe; el listado trae solo metadatos y JWE) | Cifra; no descifra | Sesión con JWT y perfil de organización; el cliente debe ser de su organización | No (solo `console.error`) | Ya estaba en la lista. Falta registro. |
| 2 | `moffin-fiel` | Guardar la e.firma en la vista `moffin_client_fiel` | Cifra al guardar | Sesión con JWT; perfil y cliente de su organización | No | Ya estaba en la lista. Falta registro. |
| 3 | `moffin-query` | Consultas al SAT con e.firma (lee `moffin_client_fiel`, también CIEC) | Sí (`decryptFielSecret`) | `verify_jwt=false`; JWT con perfil de organización o `x-cron-secret` | Parcial: guarda la consulta en `moffin_consults`, no la lectura de la credencial | Ya estaba en la lista. Fin legítimo (descarga del SAT). Falta registro. |
| 4 | `portal-api` | **Carga del CSD desde el portal** (`cargarCsd`): valida, cifra y guarda vía `portal_csd_store`; firma facturas con el CSD | Cifra al cargar; para emitir usa el registro | Sesión del portal (rol administrador del cliente) o de central | **Sí**: bitácora `csd_uso`, carga y revocación | **Excepción: no la apruebo ni la toco. Decisión de Dirección: ¿la carga del sello va por canal seguro de central o se mantiene en el portal?** |
| 5 | `satgo-facturas` | Descarga automática de facturas del SAT con e.firma | Sí | `verify_jwt=false`; `x-cron-secret` **o cualquier JWT válido** | Solo guarda las consultas (`moffin_consults`), no la lectura | **Defecto corregido en esta rama**: antes aceptaba cualquier sesión válida y podía pedir cualquier `clientId`. Ahora exige perfil de organización y limita a clientes de esa organización. Falta registro. |
| 6 | `satgo-monthly` | Descarga mensual con e.firma | Sí | Solo `x-cron-secret` | Guarda `moffin_consults`, no la lectura | Cumple (1) y (3). Falta (2). |
| 7 | `satgo-query` | Constancia, opinión de cumplimiento, buzón, lista 69-B | Sí | JWT con perfil de organización (y el proyecto debe ser de su organización) o cron | Guarda `moffin_consults`, no la lectura | Cumple (1) y (3). Falta (2). |
| 8 | `tools/portal/rotate-csd-secrets.mjs` | Rotación de secretos del CSD (descifra con el secreto viejo y vuelve a cifrar) | Sí | Persona operadora con llave de servicio, a mano, simula por defecto | Nombres e ids en consola; sin tabla | Herramienta de operación, no función desplegada. Falta registro. |
| (9) | `cert-expiry-notifier` | Avisos de vencimiento | **No**: solo metadatos | Cron | n/a | Fuera de la prueba; sin cambios. |

## Lo que encontré
1. **`satgo-facturas` tenía un hueco real** (ya corregido en el código): su comentario decía «JWT de staff», pero solo comprobaba que el JWT fuera válido. Cualquier sesión del proyecto central, incluida una externa, podía disparar la descarga de cualquier cliente.
2. **Ninguna de las ocho registra la lectura de la credencial.** El criterio (2) no se cumple en ninguna.
3. **Alcance desde Kawiil OS:** Kawiil OS usa otro proyecto de Supabase y su cliente se niega a usar el de central (`supabase.ts`), así que sus sesiones no son válidas en estas funciones. Aun así, `portal-api` (#4) sirve a ambos mundos, por eso es la excepción.
4. `csdCrypto` falla por `satgo-facturas` (#5, #6 y #7 leen `client_sat_certificates` directamente en vez de la vista `moffin_client_fiel`). Las filas que leen son siempre `cert_type = 'fiel'`, nunca `csd_sello`.

## Propuesta (no aplicada; espero su respuesta)
- **A.** Migración reversible: tabla `sat_certificate_access_log` (quién, función, cliente, tipo de certificado, motivo, fecha; sin contenido) y escritura obligatoria en #3, #5, #6, #7 y #8, **antes** de descifrar. Si el registro falla, no se descifra.
- **B.** Para #5, #6 y #7: leer por la vista `moffin_client_fiel` (que ya filtra `fiel`), no por la tabla. Eso satisface a `csdCrypto` sin editar la prueba.
- **C.** Lista permitida de `b5Plaintext` con una línea de justificación cada una: `satgo-facturas` («descarga del SAT con e.firma; solo personal de la organización o cron»), `satgo-monthly` («descarga mensual; solo cron»), `satgo-query` («constancia, opinión y buzón; solo personal de la organización o cron»). Solo después de A y B.
- **D.** #4 queda fuera hasta que Dirección decida el canal.

**Decisiones que necesito:** (i) ¿aprueba A–C? (ii) canal del CSD: central o portal.
