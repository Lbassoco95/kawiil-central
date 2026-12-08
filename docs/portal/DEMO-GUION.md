# Guion de demostración de Kawiil OS

Dos versiones: **15 minutos** (primera visita) y **30 minutos** (con preguntas y flujo de alta). En esta presentación el producto se llama **Kawiil OS**; no existe una «versión demo»: lo que se muestra es la misma aplicación, con una **empresa de ejemplo** cercada en el servidor.

## Antes de empezar

- Entorno: el que Dirección indique (ver «Entornos» abajo). Nunca se demuestra sobre una empresa real.
- Cuenta: una cuenta de demostración creada por Dirección en el panel (la contraseña no se guarda en el repositorio).
- Reinicio de la empresa de ejemplo: `docs/portal/DEMO.md` (solo actúa sobre empresas marcadas como de ejemplo).
- Qué se ve: un aviso discreto «Esta empresa es de ejemplo: los datos no son reales y no se emite ningún comprobante». No hay marca en el nombre del producto.
- Qué **no** hace la empresa de ejemplo (lo garantiza el servidor): no emite comprobantes reales, no usa certificados, no consulta al SAT, no cuenta en métricas.
- Trato: siempre de usted.

## Versión de 15 minutos

1. **Marco (1 min).** «Kawiil OS le muestra, en lenguaje claro, lo que su equipo de Kawiil ya trabaja por usted.»
2. **Entrada (1 min).** Iniciar sesión; mostrar la verificación en dos pasos.
3. **Resumen (3 min).** Cifras del periodo; abrir «¿De dónde sale?» en una cifra.
4. **Facturas (4 min).** Emitidas y recibidas; abrir una con detalle y una con «Detalle pendiente».
5. **Documentos y alertas (3 min).** Constancia, opinión de cumplimiento, declaraciones; una alerta y su explicación.
6. **Mensajes (2 min).** Escribir al equipo y ver cómo responde.
7. **Cierre (1 min).** Qué sigue: alta de su empresa por enlace.

## Versión de 30 minutos

Todo lo anterior, ampliando:

- **Emisión (5 min).** Crear una factura: la empresa de ejemplo responde con una simulación («no se emitió ningún comprobante»).
- **Módulos (3 min).** Mostrar que cada persona ve solo los módulos activados para ella y cómo se activan.
- **Alta por enlace (5 min).** Recorrido del formulario (persona física y moral), la revisión y los estados «Recibida» → «Activa».
- **Seguridad (2 min).** Un enlace de archivo que caduca, la verificación en dos pasos, el cierre inmediato de sesión al desactivar a una persona.

## Preguntas frecuentes

- *¿Se emite de verdad?* No en la empresa de ejemplo; en empresas reales solo con el sello cargado por el canal seguro de Kawiil.
- *¿Dónde viven mis certificados?* Solo en el canal seguro de Kawiil; el portal no los recibe.
- *¿Quién ve mi información?* Solo personas de su empresa con módulo activo y el equipo de Kawiil con acceso registrado.

## Entornos

| Entorno | Para qué | Datos |
|---|---|---|
| Producción (central) | Clientes reales | Reales |
| Ensayo (`kawiil-os-ensayo`) | Pruebas de seguridad y de flujo | Empresas «(PRUEBA)» |
| Demostración (`kawiil-os-demo`) | Presentaciones | Empresa de ejemplo cercada |
