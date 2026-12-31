# Contexto

## Propósito

vela-mcp convierte datos numéricos en gráficos HTML autocontenidos mediante MCP. Un agente (o cualquier cliente MCP) envía datos y recibe un archivo HTML listo para abrir en el navegador, y opcionalmente una imagen PNG o JPG guardada en disco o en un bucket.

## Audiencia

- Agentes de IA que necesitan mostrar series numéricas sin construir un frontend.
- Personas que quieren graficar rápido velas, curvas o comparaciones desde un cliente MCP.

## Alcance

Incluye: velas OHLCV (JSON o CSV/TSV), series calculadas, varias series, curvas de rendimiento, cadenas de opciones, indicadores en Pine Script v5 (intérprete propio de un subconjunto, barra por barra, con 16 indicadores incluidos), dibujos de análisis (líneas, zonas, Fibonacci, etiquetas, marcadores) y operaciones dibujadas (cajas de posición con R:R, P&L y resumen), temas, idioma de los textos generados (`options.locale`: `es` por defecto, `en`), capturas opcionales y almacenamiento.

No incluye: datos de mercado (el cliente los aporta), trading ni backtesting (las operaciones las calcula el cliente; el servidor solo las dibuja y resume), dibujos interactivos, base de datos, usuarios o sesiones, ni un runtime completo de Pine.

## Origen

El generador de gráficos se separó del generador de gráficos de un simulador de trading privado del autor. El intérprete de Pine de vela-mcp es independiente. El proyecto se llamaba `chart-mcp-server`.

## Glosario

- **MCP**: Model Context Protocol, protocolo para que un agente use herramientas externas.
- **OHLCV**: apertura, máximo, mínimo, cierre y volumen de cada vela.
- **Pine Script v5**: lenguaje de indicadores de TradingView. Aquí se interpreta un subconjunto (ver `referencia-pine.md`).
- **Barra por barra**: el script se ejecuta una vez por vela, en orden; `x[1]` es el valor de `x` en la vela anterior.
- **Modo A, B, C**: series ya calculadas, Pine en línea, o indicador guardado por nombre.
- **Garage**: almacenamiento compatible con S3 que se levanta con Docker para desarrollo.
- **Dibujo (drawing)**: elemento de análisis sobre el precio (`hline`, `trendline`, `rect`/`zone`, `fib`, `label`/`note`, `marker`) con coordenadas tiempo/precio.
- **Caja de posición**: rectángulo de una operación desde la entrada hasta la salida, con la zona de TP (verde) y la de SL (roja), como la herramienta «Long/Short Position» de TradingView.
- **R:R**: relación recompensa/riesgo, distancia al TP dividida por la distancia al SL (`R:R 1:2.5`). **Múltiplo de R**: P&L de la operación dividido por el riesgo inicial.
- **Primitive**: extensión de Lightweight Charts v5 (`ISeriesPrimitive`) que pinta en el canvas de un panel con las coordenadas de la serie.
- **Lightweight Charts**: librería de gráficos de TradingView que usa el HTML generado.
