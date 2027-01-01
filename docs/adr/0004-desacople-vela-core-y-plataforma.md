# 0004. Desacople: vela-core como motor único y una plataforma privada como cliente

- **Estado:** Proposed (2026-12-31)
- **Relacionado:** ADR 0001 (intérprete Pine por AST), ADR 0002 (dibujos), ADR 0003 (licencia).

## Contexto

Hay dos proyectos con funciones solapadas:

- **vela-mcp** (público, AGPL + licencia comercial): intérprete Pine v5 por AST, librería `ta.*`,
  render de gráficos (indicadores, dibujos, operaciones), capturas PNG y servidor MCP.
- **La plataforma privada** del autor (simulador de trading; privado, NestJS + SQLite): datos de mercado (CCXT), estrategias, backtesting,
  portafolio, ejecución simulada, paper trading, API REST, WebSocket y su propio servidor MCP.

La plataforma privada duplica o reemplazaría ~7 600 líneas de lo que vela-mcp ya hace mejor:

| Módulo de la plataforma privada | Líneas | Situación |
|---|---|---|
| `pine-engine` (parser por regex → JavaScript) | ~1 700 | Duplica, peor, el intérprete de vela |
| `pine` (API REST de indicadores PineTS) | ~1 350 | Depende de `pine-engine` |
| `visualization`, `universal-charts`, `screenshots`, `mcp/html-chart-generator` | ~3 100 + | Módulo de gráficos heredado que ya se había decidido delegar |
| núcleo de `backtesting` (bucle, fills, métricas) | parte de ~1 900 | Se solaparía con el backtest de vela |

## Decisión

### Principio: una sola fuente de verdad por capacidad

- **vela-core** es el **motor puro y determinista**: sin red, sin disco, sin reloj, sin base de datos.
  Entra datos, sale resultado.
- **vela-mcp** es una **capa delgada** sobre vela-core: herramientas MCP, seguridad HTTP, capturas
  PNG, almacenamiento de imágenes y biblioteca de temas/indicadores.
- **la plataforma privada** es la **plataforma con estado**: tiempo real, dinero simulado, persistencia y
  orquestación. No reimplementa nada que exista en vela-core: lo importa.

### Empaquetado

vela-mcp pasa a ser un monorepo pnpm:

```
packages/core     → @bioodev/vela-core   (librería pura, publicada en el registro npm de Gitea)
packages/server   → vela-mcp             (servidor MCP; depende de vela-core)
```

la plataforma privada instala `@bioodev/vela-core` desde el registro npm privado de Gitea con versión
semántica fija. Llamada en proceso (sin HTTP), tipos compartidos y sin duplicar código.

### Reparto de responsabilidades

| Capacidad | Dueño | Notas |
|---|---|---|
| Parser e intérprete Pine, `ta.*`, `math.*` | **vela-core** | Única implementación |
| Ejecución de indicadores (`runIndicator`) | **vela-core** | Devuelve series, plots y señales |
| Estrategias Pine (`strategy.*`) — **runner incremental** | **vela-core** | `createStrategyRunner(code, inputs)` con `onBar(candle)` → órdenes. Mismo código para backtest y paper trading |
| Modelo de ejecución simulado (`SimBroker`: fills en apertura de la barra siguiente, límite/stop, comisión, slippage) | **vela-core** | Interfaz `Broker`; lo usan el backtest y el paper trading |
| Backtest (`backtest(code, candles, config)` = runner + SimBroker sobre histórico) | **vela-core** | Determinista e idempotente; anti look-ahead por diseño |
| Métricas (`computeMetrics`: Sharpe, Sortino, Calmar, drawdown, PF, acierto, expectancy, exposición) | **vela-core** | Las mismas para backtest y sesiones de paper |
| Walk-forward, barrido de parámetros, Sharpe deflactado, anonimización | **vela-core** | Fase posterior |
| Render de gráficos a HTML (`renderChart(spec)`: indicadores, dibujos, operaciones, curva de capital, drawdown) | **vela-core** | Única implementación de gráficos |
| Esquemas compartidos (Candle, Trade, Order, Drawing, BacktestConfig, Metrics, Result con `schemaVersion`) | **vela-core** | Zod + tipos TS exportados |
| Herramientas MCP de gráficos y backtest puro (`generate_chart`, `analyze_pine_code`, `run_backtest`) | **vela-mcp** | Sobre datos que entrega el cliente |
| Capturas PNG (Puppeteer), almacenamiento S3/R2/local, temas/indicadores guardados | **vela-mcp** | E/S; no va en core |
| Datos de mercado (CCXT, SQLite, huecos, limpieza) | **la plataforma privada** | vela no descarga datos |
| Persistencia de estrategias, corridas y resultados (versionados) | **la plataforma privada** | Guarda el código Pine, parámetros, hash de datos y el resultado de vela-core |
| Cola de backtests y orquestación (cargar velas → `vela-core.backtest` → guardar) | **la plataforma privada** | Sin bucle ni métricas propias |
| Paper trading en tiempo real (alimentar velas vivas al runner + SimBroker) | **la plataforma privada** | Sesiones, portafolio, P&L persistido |
| Órdenes manuales y de agentes, libro de órdenes, futuros brokers reales | **la plataforma privada** | Implementan la interfaz `Broker` de vela-core |
| Auth, REST, WebSocket, cron | **la plataforma privada** | |
| MCP de dominio (datos, corridas, sesiones) | **la plataforma privada** | Para gráficos usa `vela-core.renderChart` en proceso; PNG opcional vía vela-mcp |

### Contratos

- Velas: `{ time: UNIX s, open, high, low, close, volume? }`, ordenadas y sin duplicados.
- Resultados con `schemaVersion`; cambios incompatibles suben la versión mayor de vela-core.
- vela-core no conoce símbolos reales, cuentas ni dinero real: solo números y tiempos.

## Consecuencias

- Una sola implementación de Pine, del modelo de fills, de las métricas y de los gráficos.
- la plataforma privada elimina ~7 600 líneas y gana el intérprete real; vela-mcp gana valor propio (backtest
  determinista) sin cargar con base de datos, cuentas ni tiempo real.
- Las estrategias guardadas en la plataforma privada con sintaxis PineTS/regex deben migrarse al subconjunto
  Pine v5 soportado (script de migración y lista de las que no se puedan convertir).
- la plataforma privada depende de una versión publicada de vela-core: hace falta publicar en el registro npm
  de Gitea y fijar versiones.
- Licencia: vela-core es AGPL; la plataforma privada es privado y del mismo autor, así que puede usarlo sin
  restricción. Si algún día la plataforma privada se ofreciera a terceros por red, aplica AGPL o la licencia
  comercial (el autor es el titular).

## Plan por fases

| Fase | Repo | Entrega |
|---|---|---|
| **F0** | vela-mcp | Monorepo `packages/core` + `packages/server` sin cambios de comportamiento; pruebas y galería en verde; publicar `@bioodev/vela-core` en Gitea |
| **F1** | vela-mcp | `strategy.*` + runner incremental + `SimBroker` + `computeMetrics` + `backtest()` en core; herramienta `run_backtest`; paneles de curva de capital y drawdown; pruebas anti look-ahead e idempotencia; captura de galería |
| **F2** | la plataforma privada | Sustituir `pine-engine`, `pine`, `visualization`, `universal-charts`, `screenshots` y el generador HTML del MCP por vela-core; `backtesting` pasa a orquestación; migrar estrategias; borrar código duplicado |
| **F3** | la plataforma privada | Paper trading sobre runner + SimBroker; `execution` implementa la interfaz `Broker` |
| **F4** | vela-mcp | Walk-forward, barrido de parámetros con Sharpe deflactado, `anonymize`, resultados versionados |
| **F5** | vela-mcp | Binario de `packages/server` con `bun build --compile`, releases e instalador; requiere F0 (detalle en el plan) |

## Alternativas consideradas

1. **Backtest solo en la plataforma privada** y vela solo dibuja: menos trabajo hoy, pero obliga a mantener dos
   intérpretes Pine o a migrar igual; vela pierde valor propio.
2. **la plataforma privada llama a vela-mcp por HTTP/MCP**: evita publicar un paquete, pero añade latencia,
   serialización y un servicio más que levantar para cada backtest; los tipos no se comparten.
3. **Copiar el intérprete a la plataforma privada**: duplicación directa; descartada.
