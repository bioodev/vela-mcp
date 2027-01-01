# Plan (pendiente): vela-core, backtest para agentes y migración de la plataforma privada

- **Fecha:** 2026-12-31
- **Estado:** pendiente — solo planificado, sin implementar.
- **Decisión de arquitectura:** [ADR 0004](../adr/0004-desacople-vela-core-y-la plataforma privada.md) (Proposed).
- **Investigación de referencia:** [análisis de backtest para agentes](../analisis/2026-12-31-backtest-para-agentes.md).

## Objetivo

Que vela-mcp sea el motor único (intérprete Pine, backtest determinista, métricas y gráficos) y que
la plataforma privada lo consuma como librería, sin duplicar código ni funcionalidades.

## Fases

| Fase | Repo | Entrega | Criterio de terminado |
|---|---|---|---|
| F0 | vela-mcp | Monorepo pnpm: `packages/core` (`@bioodev/vela-core`, sin E/S) y `packages/server` (MCP, PNG, almacenamiento). Publicar core en el registro npm de Gitea | Mismas pruebas, smoke y galería en verde; paquete instalable |
| F1 | vela-mcp | `strategy.*` (entry, close, exit con stop/límite), runner incremental `onBar`, `SimBroker` (fills en apertura de la barra siguiente, comisión, slippage), `computeMetrics` (Sharpe, Sortino, Calmar, drawdown, PF, acierto, expectancy, exposición), `backtest()`; herramienta `run_backtest` con resumen JSON compacto; paneles de curva de capital y drawdown | Pruebas de anti look-ahead e idempotencia; métricas contra valores de referencia; captura de galería |
| F2 | la plataforma privada | Sustituir `pine-engine`, `pine`, `visualization`, `universal-charts`, `screenshots` y el generador HTML del MCP por vela-core; `backtesting` queda como orquestación (cola → velas → `vela-core.backtest` → persistir); migrar estrategias guardadas al subconjunto Pine v5 | ~7 600 líneas eliminadas; sin bucle de backtest ni métricas propias |
| F3 | la plataforma privada | Paper trading sobre el mismo runner + SimBroker con velas en vivo; `execution` implementa la interfaz `Broker` | Mismas métricas en backtest y en sesiones de paper |
| F4 | vela-mcp | Walk-forward (entrenamiento / validación / prueba), barrido de parámetros con Sharpe deflactado, opción `anonymize` (sin símbolo ni fechas, precios normalizados), resultados versionados con hash de datos | Reporte por tramo y advertencia de sobreajuste |
| F5 | vela-mcp | Binario de `packages/server` con `bun build --compile` (Linux, macOS y Windows, amd64 y arm64), releases por tag con `SHA256SUMS` e instalador con `curl` que también instale la skill. Requiere F0; no depende de F1–F4 | El binario arranca sin Node, pasa el smoke y genera gráficos; capturas PNG opcionales |

## Estimación de impacto en vela-mcp (medida sobre el código, 2026-12-31)

- **F0 no reescribe**: ~4 100 de las ~5 700 líneas de `src/` pasan a `packages/core` sin cambios
  (intérprete Pine, dibujos y operaciones, render HTML, i18n, sanitize, parser de OHLCV, tipos);
  ~1 300 quedan en `packages/server` (HTTP y seguridad, herramientas MCP, capturas, almacenamiento,
  almacenes de temas e indicadores).
- **Puntos a tocar (~150–250 líneas)**: el render recibe el `Theme` resuelto en vez de importar el
  almacén de temas; la parte pura de `generate-chart.ts` pasa a core como `buildChart()` y la
  herramienta queda como envoltorio; `interp.ts` usa `node:crypto` para su caché (aceptable en Node);
  configuración de workspace, rutas, CI, galería y smoke.
- **F1 es aditiva**: ~1 500–2 500 líneas nuevas (`strategy.*`, SimBroker, métricas, `run_backtest`,
  paneles, pruebas) sin reescribir lo existente.
- Las pruebas actuales (84 unitarias, 38 de smoke) sirven de red para comprobar que F0 no cambia el
  comportamiento.

## F5: binario con Bun (detalle)

Medido sobre el código el 2026-12-31. Va después de F0 porque F0 mueve justo los datos y el punto de
entrada.

- **Datos**: `json-store.ts` resuelve `data/defaults` en una ruta relativa al código, que no existe
  dentro de un binario de Bun. Incrustar los valores por defecto y guardar los del usuario en una
  carpeta con permisos de escritura (`~/.local/share/vela-mcp` o una variable de entorno).
- **Capturas PNG**: Puppeteer descarga su propio Chromium (~150 MB), que no cabe en el binario. Usar
  el Chrome del sistema (`puppeteer-core` con la ruta por variable de entorno) o desactivarlas; los
  gráficos HTML no dependen de eso.
- **Runtime**: hoy corre con Node y `tsx` sobre `@hono/node-server`. Comprobar que todo funciona con
  Bun y usar el adaptador de Hono para Bun.
- **Modo stdio**: hoy es un servidor HTTP (puerto 3100). Agregar `vela-mcp --stdio` para clientes
  MCP locales.
- **Costos**: ~60–100 MB por binario (incluye el runtime de Bun). Unas horas de trabajo.
- **Licencia**: cada archivo de release incluye `LICENSE` y `NOTICE` (AGPL-3.0 con licencia
  comercial).
- **npm**: el nombre `vela-mcp` ya está tomado en npm por otro autor; si se publica como paquete,
  usar `@bioodev/vela-mcp`.

## Fuera de alcance de vela-mcp

Descarga y validación de datos de mercado, paper trading en tiempo real, brokers reales, sistema
multiagente. Eso vive en la plataforma privada o en el cliente.

## Antes de empezar

1. Marcar el ADR 0004 como *Accepted*.
2. Confirmar el nombre del paquete (`@bioodev/vela-core`) y habilitar el registro npm de Gitea.
3. Inventariar las estrategias guardadas en la plataforma privada para estimar la migración (F2).
