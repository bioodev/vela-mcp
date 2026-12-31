# Arquitectura (estado actual)

![Arquitectura de vela-mcp](img/arquitectura.svg)

Fuente del diagrama: [arquitectura.trama](arquitectura.trama).

## Componentes

| Componente | Ubicación | Función |
|---|---|---|
| Servidor HTTP | `src/server.ts` | Hono sobre `@hono/node-server`. Ruta `/mcp` (transporte MCP Streamable HTTP, sin estado) y `/health`. Aplica Host, Origin, token Bearer y límite de cuerpo |
| Herramientas | `src/tools/` | `generate_chart`, `analyze_pine_code`, `manage_themes`, `manage_indicators` (esquemas Zod con límites) |
| Renderer | `src/renderer/html-renderer.ts` | Construye el HTML de gráficos estándar, multiserie, curva de rendimiento y opciones. Carga Lightweight Charts 5.2.0 desde unpkg con SRI |
| Pine | `src/pine/` | `parser` (extrae plots, inputs, hlines), `analyzer` (metadatos), `compiler` (funciones `ta.*` sobre arrays y caché por hash), `runtime`, `colors` |
| Almacenes | `src/themes.ts`, `src/indicators.ts` | 6 temas y 8 indicadores en el código, más los por defecto de `data/defaults/*.json` (versionados) y los propios del usuario en `VELA_DATA_DIR` (por defecto `data/user/`, ignorado por git). Se combinan al arrancar (usuario > defaults > incluidos); escritura atómica (temporal + rename). Si existen `./themes.json` o `./indicators.json` antiguos y aún no hay datos de usuario, se migran una vez y se avisa en el log. Utilidad: `src/utils/json-store.ts` |
| Captura | `src/screenshot/puppeteer.ts` | Chrome headless singleton con apagado por inactividad, interceptación de red y tope de concurrencia |
| Almacenamiento | `src/storage/files-sdk.ts` | `local`, `s3`, `r2` o `gcs` mediante files-sdk v2 |
| Sanitización | `src/utils/sanitize.ts` | Escape de HTML, literales JS, JSON en `<script>` y validación de colores |

## Flujo de `generate_chart`

1. El cliente llama a `/mcp` (tras las validaciones de Host, Origin y token).
2. Zod valida y limita la entrada. `ohlcvText` se parsea a velas.
3. Si hay `pinetsCode` o `indicatorName`, el intérprete de Pine calcula las series y las señales.
4. `renderHtml` produce el HTML con todos los datos escapados.
5. Si `ENABLE_SCREENSHOTS=true` y se pidió png/jpg, Chrome abre el HTML, se toma la captura y se guarda con una clave `charts/<uuid>.<ext>`.
6. La respuesta incluye `html`, `plots`, `signals`, `imageUrl` si procede y `renderTime`.

## Dependencias principales

`@modelcontextprotocol/server` y `@modelcontextprotocol/hono` (SDK v2 alfa), `hono`, `@hono/node-server`, `zod`, `files-sdk`, `puppeteer`. Desarrollo: `typescript`, `tsx`. No hay base de datos.

## Infraestructura

- Local: `pnpm start` en `127.0.0.1:3100`.
- Garage opcional con `docker-compose.yml` (API S3 en `127.0.0.1:3900`, claves de ejemplo de desarrollo).
- CI en GitHub Actions: typecheck, build y prueba de humo sin Chrome ni S3 (`.github/workflows/ci.yml`), y OSV-Scanner.
- No hay Dockerfile del servidor ni despliegue publicado.

## Decisiones relevantes

- Transporte sin estado: cada petición es independiente.
- Los indicadores son Pine interpretado sobre funciones TypeScript fijas. No se ejecuta código del usuario.
- Seguridad por defecto: solo loopback; exponer en red exige token. Ver la [auditoría](analisis/2026-12-31-auditoria-seguridad.md).
