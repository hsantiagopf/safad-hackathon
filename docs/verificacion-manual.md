# Verificación manual del almacenamiento (v3.4.0)

Lo que las pruebas automáticas del repositorio **no** cubren. Haz esto con datos de prueba:
`npm run dev -- --port 3042` abre un origen vacío que no toca tus datos reales.

**Estado (2026-11-26):** los pasos 1 a 6 de abajo se ejecutaron una vez en **Chrome 158 sobre Windows**, con los
selectores nativos y un archivo real en disco, y pasaron. También se comprobó que elegir un archivo existente con
«Guardar» lo deja en 0 bytes en el momento de elegirlo. **Sin probar:** el selector nativo en Edge, Firefox, Safari
y un teléfono real.

Comportamiento del navegador que conviene conocer: el permiso sobre el archivo se pierde al recargar hasta que
pulsas «Reanudar» y aceptas «Permitir»; a partir de ahí se conserva.

## Chrome o Edge de escritorio: archivo vinculado (unos 5 min)

| # | Paso | Debe pasar |
| :-- | :-- | :-- |
| 1 | Menú ≡ → «Cargar parciales de ejemplo» → «Respaldo en disco» → «Crear un archivo nuevo», en Documentos | Aparece el selector con `safad-respaldo.safad.gz`; luego «Respaldo automático en …» |
| 2 | Marca un tema como estudiado y minimiza la ventana | La fecha de modificación del archivo cambia |
| 3 | Cierra el navegador del todo y vuelve a abrir | Sigue vinculado, o aparece «en pausa · Reanudar» y al pulsarlo se reanuda |
| 4 | «Eliminar todos los datos…» | Se borra, se desvincula y el archivo conserva su contenido (mismo tamaño) |
| 5 | «Respaldo en disco» → «Elegir un respaldo que ya tengo» → ese archivo | Pide elegir antes de escribir; «Restaurar desde este archivo y vincular» devuelve los parciales |
| 6 | Mueve o borra el archivo y cambia algo | Aparece «Volver a vincular» |

Opcional, para confirmar el aviso sobre «Crear un archivo nuevo»: copia el respaldo, elige la copia con ese botón y
cancela en la pregunta de Safad. La copia debería haber quedado vacía (lo hace el navegador al elegirla).

## Firefox y Safari de escritorio

| # | Paso | Debe pasar |
| :-- | :-- | :-- |
| 1 | Abre la app, carga los ejemplos y recarga | Los parciales siguen ahí |
| 2 | Menú ≡ → «Respaldo en disco» | Explica que no se puede vincular un archivo; no ofrece botones de vincular |
| 3 | «Exportar respaldo (.safad.gz)» | Se descarga el archivo |
| 4 | «Eliminar todos los datos…» → «Importar backup» → ese archivo | Vuelve todo tras confirmar |
| 5 | «Puntos de restauración» | Lista al menos «Antes de borrar todo» |

## Teléfono real

| # | Paso | Debe pasar |
| :-- | :-- | :-- |
| 1 | «Exportar respaldo» | Se abre «Compartir» (o se descarga) y se puede guardar en Archivos |
| 2 | «Importar backup» desde Archivos | El archivo se puede seleccionar y restaura los datos |
| 3 | Abre «Respaldo en disco» y «Puntos de restauración» | Caben en pantalla y se pueden cerrar |
