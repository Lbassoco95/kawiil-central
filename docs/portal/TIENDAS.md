# Kawiil OS en App Store y Google Play (Capacitor)

**Estado:** los proyectos nativos existen en el repositorio (`ios/`, `android/`, `capacitor.config.ts`, id `mx.kawiil.portal`). **No se creó ninguna cuenta de tienda, no se firmó nada y no se envió nada.** Lo que sigue depende de Dirección (ver §5).

## 1. Qué es la app
La app es el mismo portal web (`npm run build:portal`) empaquetado con Capacitor, con funciones nativas: cámara para tickets, avisos, desbloqueo con Face ID/huella y archivos. Se llama **Kawiil OS**. No tiene versión «de demostración»: para presentaciones se usa una empresa de ejemplo cercada en el servidor.

## 2. Cómo se entra (Camino A)
- **No hay registro público dentro de la app.** Una empresa nueva solicita el alta por el enlace de la web (`/alta`); el equipo de Kawiil la revisa, la aprueba y la invita. La app solo sirve para **ingresar** con una cuenta ya invitada.
- **No hay compras ni «contratar» dentro de la app.** Nada se cobra en la app (Apple 3.1.1): los servicios se contratan fuera.
- Solicitar el alta se hace en la web, no en la app; la ficha de las tiendas lo dice así.

## 3. Compilar y probar
```bash
npm run app:sync     # compila el portal y copia a ios/ y android/
npx cap open android # requiere Android Studio
npx cap open ios     # requiere Mac con Xcode
```
Los esquemas `mx.kawiil.portal://` ya están declarados (enlaces de confirmación y recuperación). Para que Supabase Auth los acepte hay que agregarlos en *Auth → URL Configuration → Redirect URLs* de cada proyecto.

## 4. Funciones nativas y permisos (texto en español de México)
| Función | Plugin | Texto de permiso |
|---|---|---|
| Cámara | `@capacitor/camera` | «Kawiil usa la cámara para fotografiar sus tickets de gasto.» |
| Fotos | `@capacitor/camera` | «Kawiil necesita acceso a sus fotos para subir tickets que ya fotografió.» |
| Face ID | biometría (por elegir) | «Use Face ID para entrar a su portal sin escribir la contraseña.» |
| Avisos | `@capacitor/push-notifications` | Se pide al activarlos; hoy los avisos salen por correo. |
| Archivos | `@capacitor/filesystem`, `@capacitor/share` | Enlaces firmados que caducan. |
| Conexión | `@capacitor/network` | Pantalla «Sin conexión» propia (el service worker no corre en la app). |

Ya escritos: `NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription`, `NSFaceIDUsageDescription` e `ITSAppUsesNonExemptEncryption = false` (solo HTTPS estándar) en `ios/App/App/Info.plist`; permisos de cámara, red y avisos en `AndroidManifest.xml`.
Falta (necesita máquina o cuenta que aquí no hay): tabla de tokens y envío de push (APNs/FCM), biometría, pantalla «Sin conexión».

## 5. Requisitos de las tiendas
| Requisito | Estado |
|---|---|
| Política de privacidad en URL pública | **Depende de Cumplimiento:** el texto definitivo (LFPDPPP) y la URL. Hoy el texto en el portal es provisional. |
| Eliminación de cuenta desde la app | Hecho (Cuenta → «Eliminar mi cuenta»). |
| URL web para eliminar la cuenta (Google) | Hecha: `/eliminar-cuenta` en el portal. |
| Cuenta para el revisor | **Depende de Dirección:** crear usuario y contraseña de una empresa de ejemplo en el panel; ver `docs/portal/tiendas/NOTAS-REVISOR.md`. |
| Etiquetas de privacidad / Data safety | Respuestas preparadas en `docs/portal/tiendas/FICHA.md`. Falta capturarlas en las consolas. |
| Cuentas de desarrollador (Apple, Google), firmas, íconos finales, capturas en teléfono | **Depende de Dirección** (cuentas, llaves, equipos). |

## 6. Riesgos de rechazo
| Riesgo | Tienda | Mitigación |
|---|---|---|
| «Es solo un sitio web empaquetado» (4.2) | Apple | Cámara, Face ID, avisos y archivos nativos antes de enviar. |
| Texto de privacidad provisional | Ambas | No enviar hasta publicar el definitivo. |
| El revisor no puede entrar | Ambas | Cuenta de revisor ya vinculada a la empresa de ejemplo y nota que explica que el alta es por enlace en la web. |
| Compras dentro de la app | Apple 3.1.1 | No hay: no agregar pagos sin revisar reglas. |
| Falta URL de eliminación | Google | Resuelto (`/eliminar-cuenta`). |
| Permisos sin explicación | Ambas | Textos de §4 ya en `Info.plist` y manifiesto. |
| Datos sensibles sin declarar | Google | Usar `FICHA.md`. |
