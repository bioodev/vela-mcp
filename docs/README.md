# Documentación de vela-mcp

| Documento | Contenido |
|---|---|
| [context.md](context.md) | Propósito, audiencia, alcance y glosario |
| [architecture.md](architecture.md) | Estado actual: componentes, flujo, dependencias e infraestructura |
| [referencia-herramientas.md](referencia-herramientas.md) | Referencia de las 4 herramientas MCP (incluidos `drawings`, `trades` y `tradeSummary`), problemas frecuentes y límites (en inglés) |
| [referencia-pine.md](referencia-pine.md) | Subconjunto de Pine Script v5 soportado: gramática, funciones `ta.*`/`math.*`, salidas, límites y diferencias con Pine |
| [adr/0001-interprete-pine-por-ast.md](adr/0001-interprete-pine-por-ast.md) | Decisión: intérprete de Pine por AST, barra por barra |
| [adr/0002-dibujos-con-primitives.md](adr/0002-dibujos-con-primitives.md) | Decisión: dibujos y operaciones con la API de primitives de Lightweight Charts |
| [adr/0003-licencia-agpl-con-licencia-comercial.md](adr/0003-licencia-agpl-con-licencia-comercial.md) | Decisión: AGPL-3.0-or-later con licencia comercial alternativa |
| [adr/0004-desacople-vela-core-y-la plataforma privada.md](adr/0004-desacople-vela-core-y-la plataforma privada.md) | Propuesta: vela-core como motor único y la plataforma privada como plataforma |
| [arquitectura.trama](arquitectura.trama) | Fuente del diagrama de arquitectura (imagen en `img/`) |
| [analisis/2026-12-31-auditoria-seguridad.md](analisis/2026-12-31-auditoria-seguridad.md) | Auditoría de seguridad, hallazgos y correcciones |
| [analisis/2026-12-31-osv-scanner.md](analisis/2026-12-31-osv-scanner.md) | Resultado de OSV-Scanner y `pnpm audit` |
| [analisis/2026-09-23-diseno-inicial.md](analisis/2026-09-23-diseno-inicial.md) | Diseño inicial, documento histórico |

El diagrama se regenera con [Trama](https://github.com/bioodev/trama):
`node trama-render.mjs --trama docs/arquitectura.trama --view arquitectura --aspect 16:9 --format svg --out <carpeta>`.

## Planes y análisis pendientes

- [plans/2026-12-31-plan-desacople-y-backtest.md](plans/2026-12-31-plan-desacople-y-backtest.md): **pendiente** — vela-core, backtest para agentes y migración de la plataforma privada.
- [analisis/2026-12-31-backtest-para-agentes.md](analisis/2026-12-31-backtest-para-agentes.md): requisitos de un backtest para agentes y cómo aplican a vela-mcp.
