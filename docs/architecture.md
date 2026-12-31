# Arquitectura (estado actual)

![Arquitectura de vela-mcp](img/arquitectura.svg)

Fuente del diagrama: [arquitectura.trama](arquitectura.trama).

## Componentes

| Componente | Ubicación | Función |
|---|---|---|
| Servidor HTTP | `src/server.ts` | Hono sobre `@hono/node-server`. Ruta `/mcp` (transporte MCP Streamable HTTP, sin estado) y `/health`. Aplica Host, Origin, token Bearer y límite de cuerpo |
| Herramientas | `src/tools/` | `generate_chart`, `analyze_pine_code`, `manage_themes`, `manage_indicators` (esquemas Zod con límites) |
| Renderer | `src/renderer/html-renderer.ts` | Construye el HTML de gráficos estándar, multiserie, curva de rendimiento y opciones. Carga Lightweight Charts 5.2.0 desde unpkg con SRI. En el estándar dibuja estilos de plot, `fill` y `bgcolor` como series personalizadas, marcadores, barras futuras para desplazamientos y una leyenda por panel. `drawings-script.ts` es el código fijo que pinta `drawings` y `trades` con un `ISeriesPrimitive` sobre la serie de precio ([ADR 0002](adr/0002-dibujos-con-primitives.md)) |
| Dibujos | `src/drawings/` | `schema` (Zod de `drawings` y `trades`: tipos, límites, SL/TP del lado correcto, salida posterior), `trades` (R:R, distancias de TP/SL, P&L, múltiplo de R, resumen y formato de textos), `overlay` (tiempos a índices lógicos de barra, marcadores nativos, barras futuras necesarias, textos limpios y colores validados) |
| Pine | `src/pine/` | Intérprete de un subconjunto de Pine v5 ([ADR 0001](adr/0001-interprete-pine-por-ast.md), [referencia](referencia-pine.md)): `expr` (lexer y parser a AST), `interp` (AST a clausuras, ejecución barra por barra, lista blanca, inputs, salidas, límites y caché del parseo por hash), `ta` (funciones `ta.*` incrementales), `visuals` (salidas → series, rellenos, marcadores, fondos), `analyzer` (metadatos sin ejecutar), `colors` |
| Almacenes | `src/themes.ts`, `src/indicators.ts` | 7 temas y 16 indicadores en el código, más los por defecto de `data/defaults/*.json` (versionados) y los propios del usuario en `VELA_DATA_DIR` (por defecto `data/user/`, ignorado por git). Se combinan al arrancar (usuario > defaults > incluidos); escritura atómica (temporal + rename). Si existen `./themes.json` o `./indicators.json` antiguos y aún no hay datos de usuario, se migran una vez y se avisa en el log. Utilidad: `src/utils/json-store.ts` |
| Captura | `src/screenshot/puppeteer.ts` | Chrome headless singleton con apagado por inactividad, interceptación de red y tope de concurrencia |
| Almacenamiento | `src/storage/files-sdk.ts` | `local`, `s3`, `r2` o `gcs` mediante files-sdk v2 |
| Sanitización | `src/utils/sanitize.ts` | Escape de HTML, literales JS, JSON en `<script>`, validación de colores y `cleanText` (texto plano de canvas sin controles ni overrides bidi, recortado) |

## Flujo de `generate_chart`

1. El cliente llama a `/mcp` (tras las validaciones de Host, Origin y token).
2. Zod valida y limita la entrada. `ohlcvText` se parsea a velas.
3. Si hay `pinetsCode` o `indicatorName`, el intérprete de Pine ejecuta el script barra por barra (con los `inputs` sobrescritos) y produce series, rellenos, marcadores, fondos y señales. Un error de Pine devuelve `isError` con el número de línea.
4. Si hay `drawings` o `trades` (solo gráficos de velas), `buildOverlay` valida que las operaciones y los marcadores caigan dentro de las velas, calcula R:R, P&L y el resumen, y prepara la carga útil: `hline` → líneas de precio nativas, `marker` y flechas de operaciones → marcadores nativos (junto a los de Pine), el resto → datos del primitive.
5. `renderHtml` produce el HTML con todos los datos escapados. Los textos generados por el sistema y el formato numérico salen de `src/i18n.ts` (`options.locale`, `es` por defecto; sin dependencias, con `Intl`); el eje de precio usa el mismo formato que las etiquetas (`localization.priceFormatter`) y el de tiempo `localization.locale`.
6. Si `ENABLE_SCREENSHOTS=true` y se pidió png/jpg, Chrome abre el HTML, se toma la captura y se guarda con una clave `charts/<uuid>.<ext>`.
7. La respuesta incluye `html`, `plots`, `signals`, `imageUrl` si procede, `trades` y `tradeSummary` si hubo operaciones, y `renderTime`.

## Dependencias principales

`@modelcontextprotocol/server` y `@modelcontextprotocol/hono` (SDK v2 alfa), `hono`, `@hono/node-server`, `zod`, `files-sdk`, `puppeteer`. Desarrollo: `typescript`, `tsx` (también para `pnpm test` con `node --test`). No hay base de datos.

## Infraestructura

- Local: `pnpm start` en `127.0.0.1:3100`.
- Garage opcional con `docker-compose.yml` (API S3 en `127.0.0.1:3900`, claves de ejemplo de desarrollo).
- CI en GitHub Actions: typecheck, build, pruebas unitarias y prueba de humo sin Chrome ni S3 (`.github/workflows/ci.yml`), y OSV-Scanner.
- `Dockerfile` multi-stage sin root (sin Chrome salvo `INSTALL_CHROME=true`). No hay despliegue publicado.
- Galería: `scripts/build-gallery.mjs` (`pnpm gallery`, servidor en marcha) genera `examples/galeria/` y captura `docs/img/galeria/` con `scripts/capture.mjs`; los datos sintéticos deterministas están en `scripts/gallery-data.mjs`.

## Decisiones relevantes

- Transporte sin estado: cada petición es independiente.
- Los indicadores son Pine interpretado (AST evaluado con clausuras y una lista blanca de funciones TypeScript). No se ejecuta código del usuario: ver [ADR 0001](adr/0001-interprete-pine-por-ast.md).
- Los dibujos y operaciones se pintan con la API de primitives de Lightweight Charts: datos como JSON escapado y código fijo, sin HTML generado a partir de los textos. Ver [ADR 0002](adr/0002-dibujos-con-primitives.md).
- Seguridad por defecto: solo loopback; exponer en red exige token. Ver la [auditoría](analisis/2026-12-31-auditoria-seguridad.md).
