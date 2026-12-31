# 0002 — Dibujos y operaciones con la API de primitives de Lightweight Charts

## Estado

Accepted (2026-12-31).

## Contexto

Queríamos que un agente pudiera dibujar análisis (soportes y resistencias, líneas de tendencia, zonas, Fibonacci, etiquetas) y operaciones (entradas, salidas, cajas de posición con TP/SL, R:R y P&L) sobre el gráfico, de forma declarativa desde `generate_chart`. Lightweight Charts v5 solo trae de serie las líneas de precio (`createPriceLine`) y los marcadores de serie (`createSeriesMarkers`). El resto hay que pintarlo.

Requisitos: los dibujos deben seguir el zoom, el desplazamiento y el tema; quedarse en el panel de precio; entrar en la escala de precio; salir en la captura PNG; y no abrir la puerta a inyectar HTML o JavaScript desde los textos de la entrada.

## Decisión

- `hline` usa `createPriceLine` (etiqueta en el eje y en la línea) y `marker`, junto con las flechas de entrada y salida de las operaciones, usa los marcadores nativos, fusionados con los de Pine en una sola llamada por serie.
- El resto (`trendline`, `rect`/`zone`, `fib`, `label`/`note`, cajas de posición, líneas entrada→salida, etiquetas de R:R, TP, SL y P&L, y el recuadro de resumen) se pinta con un único `ISeriesPrimitive` adjunto a la serie de precio (`src/renderer/drawings-script.ts`):
  - dos vistas de panel: `zOrder: 'bottom'` para los rellenos (bajo las velas) y `zOrder: 'top'` para líneas y textos;
  - las coordenadas se calculan en cada repintado con `timeScale().logicalToCoordinate` y `series.priceToCoordinate`, y los colores de texto y fondo se leen de `chart.options().layout`, así que sigue zoom, scroll y cambios de tema;
  - `autoscaleInfo` amplía la escala con los dibujos y operaciones que caen en el rango visible (no con `hline`, para que un nivel lejano no aplaste el gráfico);
  - las etiquetas evitan pisarse entre sí y las opcionales (TP, SL, R:R) se ocultan si la caja es más estrecha que el texto.
- El servidor hace todo lo que se puede probar: validación con Zod (`src/drawings/schema.ts`), tiempos a índices lógicos de barra fraccionarios y extrapolados (`src/drawings/overlay.ts`), cálculo de R:R, P&L, múltiplo de R y resumen, y los textos ya formateados (`src/drawings/trades.ts`). El HTML recibe un JSON escapado con `safeJson` y solo dibuja.
- Los textos pasan por `cleanText` (sin controles ni overrides bidi, máximo 80 caracteres) y se pintan con `fillText`: nunca se insertan como HTML. Colores por `safeColor`. Sin `eval`, `new Function` ni `vm`.
- Si un dibujo queda a la derecha de la última vela, se añaden barras futuras vacías (como los desplazamientos de Ichimoku) para que quepa.

## Consecuencias

- Los dibujos salen en las capturas de Puppeteer y en el botón de exportar PNG (todo es canvas).
- Un solo primitive y un solo recorrido por repintado; con los límites (200 dibujos, 500 operaciones) el coste es despreciable.
- Los cálculos y la validación tienen pruebas unitarias (`tests/drawings.test.ts`); la parte visual se revisa con las capturas de `pnpm gallery`.
- Los dibujos son estáticos: no se pueden seleccionar, mover ni editar en el navegador.
- Las etiquetas de texto se colocan con reglas sencillas (posiciones candidatas sin solape entre etiquetas); pueden tapar velas en gráficos muy densos.

## Alternativas

- **Series auxiliares** (una `LineSeries` por línea, `BaselineSeries` para zonas): funcionan para líneas simples, pero ensucian la leyenda y el autoscale, no permiten rayos ni rellenos rectangulares limpios y multiplican las series.
- **Capa HTML/SVG encima del canvas**: más fácil para textos, pero hay que resincronizarla con cada evento de zoom y desplazamiento, no sale en `takeScreenshot()` y obliga a cuidar el escape de cada texto en el DOM.
- **Plugin externo de dibujo** (p. ej. `lightweight-charts-drawing`): orientado a herramientas interactivas, mucho más grande y otra dependencia que cargar desde el CDN con SRI.
- **Calcular píxeles en el servidor**: imposible sin conocer el tamaño de la ventana y rompería el zoom y el desplazamiento.

## Pendiente

- Objetos de dibujo de Pine (`line.new`, `box.new`, `label.new`) mapeados a esta misma capa.
- Dibujos interactivos (selección, arrastre y edición en el navegador).
