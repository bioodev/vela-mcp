# Documentación de vela-mcp

| Documento | Contenido |
|---|---|
| [context.md](context.md) | Propósito, audiencia, alcance y glosario |
| [architecture.md](architecture.md) | Estado actual: componentes, flujo, dependencias e infraestructura |
| [referencia-herramientas.md](referencia-herramientas.md) | Referencia de las 4 herramientas MCP, problemas frecuentes y límites (en inglés) |
| [arquitectura.trama](arquitectura.trama) | Fuente del diagrama de arquitectura (imagen en `img/`) |
| [analisis/2026-12-31-auditoria-seguridad.md](analisis/2026-12-31-auditoria-seguridad.md) | Auditoría de seguridad, hallazgos y correcciones |
| [analisis/2026-12-31-osv-scanner.md](analisis/2026-12-31-osv-scanner.md) | Resultado de OSV-Scanner y `pnpm audit` |
| [analisis/2026-09-23-diseno-inicial.md](analisis/2026-09-23-diseno-inicial.md) | Diseño inicial, documento histórico |

El diagrama se regenera con [Trama](https://github.com/bioodev/trama):
`node trama-render.mjs --trama docs/arquitectura.trama --view arquitectura --aspect 16:9 --format svg --out <carpeta>`.
