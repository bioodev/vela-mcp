# Contexto

## Propósito

vela-mcp convierte datos numéricos en gráficos HTML autocontenidos mediante MCP. Un agente (o cualquier cliente MCP) envía datos y recibe un archivo HTML listo para abrir en el navegador, y opcionalmente una imagen PNG o JPG guardada en disco o en un bucket.

## Audiencia

- Agentes de IA que necesitan mostrar series numéricas sin construir un frontend.
- Personas que quieren graficar rápido velas, curvas o comparaciones desde un cliente MCP.

## Alcance

Incluye: velas OHLCV (JSON o CSV/TSV), series calculadas, varias series, curvas de rendimiento, cadenas de opciones, indicadores en Pine Script v5 (intérprete propio de un subconjunto, barra por barra, con 16 indicadores incluidos), temas, capturas opcionales y almacenamiento.

No incluye: datos de mercado (el cliente los aporta), trading, base de datos, usuarios o sesiones, ni un runtime completo de Pine.

## Origen

El generador de gráficos se separó del generador de gráficos de un simulador de trading privado del autor. El intérprete de Pine de vela-mcp es independiente. El proyecto se llamaba `chart-mcp-server`.

## Glosario

- **MCP**: Model Context Protocol, protocolo para que un agente use herramientas externas.
- **OHLCV**: apertura, máximo, mínimo, cierre y volumen de cada vela.
- **Pine Script v5**: lenguaje de indicadores de TradingView. Aquí se interpreta un subconjunto (ver `referencia-pine.md`).
- **Barra por barra**: el script se ejecuta una vez por vela, en orden; `x[1]` es el valor de `x` en la vela anterior.
- **Modo A, B, C**: series ya calculadas, Pine en línea, o indicador guardado por nombre.
- **Garage**: almacenamiento compatible con S3 que se levanta con Docker para desarrollo.
- **Lightweight Charts**: librería de gráficos de TradingView que usa el HTML generado.
