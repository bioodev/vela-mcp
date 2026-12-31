# vela-mcp

Servidor MCP que genera gráficos HTML autocontenidos con [TradingView Lightweight Charts](https://github.com/tradingview/lightweight-charts) v5 desde cualquier serie numérica: velas OHLCV, varias series, curvas de rendimiento o cadenas de opciones. Está pensado para agentes de IA y para quien necesite gráficos rápidos sin montar un frontend. Antes se llamaba `chart-mcp-server`.

![Licencia MIT](https://img.shields.io/badge/licencia-MIT-blue)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178c6)
![Node 22.9 o superior](https://img.shields.io/badge/node-%3E%3D%2022.9-339933)
![MCP](https://img.shields.io/badge/MCP-HTTP-informational)

## Capturas

Gráficos generados por el propio servidor con datos sintéticos.

![Velas con bandas de Bollinger calculadas con el intérprete de Pine](docs/img/velas-indicadores.png)

![Velas con panel de RSI y tema nord](docs/img/velas-rsi.png)

![Comparación de dos series con tema midnight](docs/img/multiserie.png)

![Curva de rendimiento con tema light](docs/img/curva.png)

## Qué hace

- Genera un HTML completo y responsivo (un solo archivo, con botón de exportar PNG) a partir de datos que le pasa el cliente.
- Acepta velas en JSON o en CSV/TSV, series ya calculadas, varias series independientes, curvas de rendimiento y cadenas de opciones.
- Calcula indicadores con un intérprete de Pine Script v5 propio (`src/pine`), sin `eval`. Trae 8 indicadores (`rsi`, `macd`, `bollinger`, `ema_cross`, `sma`, `atr`, `roc`, `squeeze`) y permite guardar los tuyos.
- Incluye 6 temas y permite crear, listar y borrar temas propios.
- Opcionalmente captura PNG o JPG con Chrome headless y las guarda en disco, S3, Garage, R2 o GCS.
- Expone 4 herramientas MCP: `generate_chart`, `analyze_pine_code`, `manage_themes` y `manage_indicators`.

## Arquitectura

![Arquitectura de vela-mcp](docs/img/arquitectura.svg)

El diagrama se genera con [Trama](https://github.com/bioodev/trama) desde [docs/arquitectura.trama](docs/arquitectura.trama).

Detalle en [docs/architecture.md](docs/architecture.md).

## Requisitos

- Node.js 22.9 o superior y pnpm.
- Chrome o Chromium, solo si activas las capturas PNG/JPG.
- Docker, solo para el almacenamiento S3 local (Garage).

## Instalación y uso

```bash
cp .env.example .env     # ajusta si hace falta
pnpm install
pnpm start               # http://127.0.0.1:3100/mcp
```

Para trabajar sin Chrome ni Docker, deja `ENABLE_SCREENSHOTS=false` en `.env`. El servidor devuelve el HTML en la respuesta de `generate_chart`.

Otros scripts: `pnpm dev` (con recarga), `pnpm build` y `pnpm prod` (compilado), `pnpm storage:up` y `pnpm storage:down` (Garage local).

### Uso con clientes MCP

El servidor solo habla MCP por HTTP (transporte Streamable HTTP, sin sesiones). No tiene modo stdio.

Claude Code:

```bash
claude mcp add --transport http vela-mcp http://127.0.0.1:3100/mcp
```

Claude Desktop (`claude_desktop_config.json`, usando `mcp-remote` como puente):

```json
{
  "mcpServers": {
    "vela-mcp": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "http://127.0.0.1:3100/mcp"]
    }
  }
}
```

Otros clientes con soporte HTTP nativo:

```json
{
  "mcpServers": {
    "vela-mcp": { "url": "http://127.0.0.1:3100/mcp" }
  }
}
```

Con `MCP_AUTH_TOKEN` definido, el cliente debe enviar `Authorization: Bearer <token>`. En Claude Code: `claude mcp add --transport http vela-mcp http://127.0.0.1:3100/mcp --header "Authorization: Bearer $MCP_AUTH_TOKEN"`.

Si antes usabas el nombre `chart-mcp-server` en la configuración de un cliente, cámbialo a `vela-mcp`: es el nombre que el servidor anuncia ahora. El endpoint y las herramientas no cambiaron.

Un ejemplo de llamada: `generate_chart` con `symbol`, `timeframe` y `ohlcv`, más `indicatorName: "rsi"`. La guía de uso completa está disponible en el prompt MCP `how-to-generate-chart` y en [docs/referencia-herramientas.md](docs/referencia-herramientas.md).

## Configuración

Variables de entorno (ver [.env.example](.env.example)). Los scripts cargan `.env` si existe.

| Variable | Por defecto | Para qué sirve |
|---|---|---|
| `PORT` | `3100` | Puerto HTTP |
| `HOST` | `127.0.0.1` | Interfaz de escucha. Fuera de loopback exige `MCP_AUTH_TOKEN` |
| `MCP_AUTH_TOKEN` | vacío | Token Bearer para `/mcp` (comparación en tiempo constante) |
| `ALLOWED_HOSTS`, `ALLOWED_ORIGINS` | vacío | Host y Origin extra permitidos, separados por comas |
| `MAX_BODY_BYTES` | `10485760` | Tamaño máximo de cada petición |
| `THEMES_PATH`, `INDICATORS_PATH` | `./themes.json`, `./indicators.json` | Dónde se guardan temas e indicadores propios |
| `ENABLE_SCREENSHOTS` | `false` | Activa PNG/JPG con Chrome |
| `PUPPETEER_EXECUTABLE_PATH` | vacío | Ruta a Chrome o Chromium |
| `PUPPETEER_TIMEOUT` | `30000` | Tiempo máximo de captura, en ms |
| `PUPPETEER_NO_SANDBOX` | `false` | Desactiva el sandbox de Chrome (solo si falla al arrancar, p. ej. como root) |
| `PUPPETEER_MAX_CONCURRENT` | `2` | Capturas simultáneas |
| `STORAGE_BACKEND` | `local` | `local`, `s3`, `r2` o `gcs` |
| `STORAGE_PATH` | `./charts` | Carpeta de imágenes en modo `local` |
| `STORAGE_URL_EXPIRES_IN` | `3600` | Vigencia (s) de las URL firmadas |
| `S3_*`, `AWS_*`, `R2_*`, `GCS_*` | vacío | Credenciales y destino de cada backend |

Las claves `AWS_*` de `.env.example` son claves de ejemplo del Garage local (las mismas que importa `scripts/garage-init.sh`). No son secretos. Para S3 o R2 reales usa las tuyas en `.env`, que no se versiona.

Las imágenes se guardan como `charts/<uuid>.png|jpg`. Si hay `*_PUBLIC_URL`, `imageUrl` apunta a esa URL (el bucket debe permitir lectura anónima); si no, es una URL firmada que caduca.

## Estructura

- `src/server.ts`: transporte HTTP (Hono), seguridad de red y registro de herramientas.
- `src/tools/`: las 4 herramientas MCP.
- `src/renderer/`: genera el HTML de cada tipo de gráfico.
- `src/pine/`: parser, analizador y runtime de Pine Script v5.
- `src/themes.ts`, `src/indicators.ts`: temas e indicadores (incluidos y propios).
- `src/screenshot/`, `src/storage/`: captura con Puppeteer y almacenamiento con files-sdk.
- `scripts/`: prueba de humo y alta del Garage local.
- `docs/`: documentación (ver [docs/README.md](docs/README.md)).
- `examples/`: HTML de muestra.

## Pruebas

```bash
pnpm typecheck
pnpm build
pnpm start &            # en otra terminal
pnpm smoke              # 21 comprobaciones contra el servidor en marcha
```

`pnpm smoke` recorre las herramientas por MCP: modos A, B y C, CSV, varias series, curva, opciones, los 8 indicadores y el CRUD de temas e indicadores. Variables: `MCP_URL`, `SMOKE_OUT=./out` (guarda los HTML) y `SMOKE_SCREENSHOT=true`.

Seguridad: `pnpm audit:osv` ejecuta OSV-Scanner (hay un workflow en `.github/workflows/osv-scanner.yml`). Resultados en [docs/analisis/](docs/analisis/).

## Seguridad

Escucha solo en `127.0.0.1` por defecto, valida `Host` y `Origin`, limita el tamaño de las entradas, escapa todo dato que llega al HTML y bloquea la red en Chrome salvo la librería de gráficos. Si lo expones, usa `MCP_AUTH_TOKEN` y un proxy con TLS. El detalle está en [docs/analisis/2026-12-31-auditoria-seguridad.md](docs/analisis/2026-12-31-auditoria-seguridad.md).

## Relación con pine-sandbox

El generador de gráficos nació dentro de `pine-sandbox`, un proyecto privado del autor, y se separó aquí. El intérprete de Pine de vela-mcp es independiente: es más reducido y no comparte código con ese proyecto.

## Límites

- Proyecto personal sin versiones publicadas. La interfaz MCP puede cambiar.
- El intérprete de Pine es heurístico, no un runtime completo: solo evalúa las funciones `ta.*` documentadas. Lo demás se ignora o produce series vacías.
- Solo transporte HTTP, sin sesiones, autenticación por usuario ni notificaciones del servidor.
- Los HTML cargan la librería de gráficos desde unpkg (con integridad SRI): hace falta red al abrirlos.
- En las curvas de rendimiento el eje de precio no muestra etiquetas en las capturas; está pendiente de revisar.
- GCS no se probó contra un bucket real. S3 y R2 se probaron con Garage local.
- Los archivos `themes.json` e `indicators.json` de la raíz son datos de ejemplo y el servidor los modifica al usar el CRUD.

## Autoría

Enrique Fernández Mora ([@bioodev](https://github.com/bioodev)). Construido con agentes de IA.

## Licencia

MIT. Ver [LICENSE](LICENSE).
