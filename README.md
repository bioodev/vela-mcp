# vela-mcp

[![Ichimoku Kinko Hyo con la nube proyectada 26 barras, generado por vela-mcp](docs/img/galeria/ichimoku.png)](examples/galeria/ichimoku.html)

Servidor MCP que genera gráficos HTML autocontenidos con [TradingView Lightweight Charts](https://github.com/tradingview/lightweight-charts) v5 desde cualquier serie numérica: velas OHLCV, varias series, curvas de rendimiento o cadenas de opciones. Está pensado para agentes de IA y para quien necesite gráficos rápidos sin montar un frontend. Antes se llamaba `chart-mcp-server`.

![Licencia AGPL-3.0](https://img.shields.io/badge/licencia-AGPL--3.0-blue)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178c6)
![Node 22.9 o superior](https://img.shields.io/badge/node-%3E%3D%2022.9-339933)
![MCP](https://img.shields.io/badge/MCP-HTTP-informational)

## Galería

Indicadores incluidos, calculados por el intérprete de Pine del servidor sobre datos sintéticos y dibujados con el tema `vela-dark`. Cada imagen enlaza a su HTML interactivo (ábrelo en el navegador tras clonar el repositorio). Se regeneran con `pnpm gallery`.

<table>
<tr>
<td width="50%"><a href="examples/galeria/supertrend.html"><img src="docs/img/galeria/supertrend.png" alt="Supertrend"></a><br><b>Supertrend (10, 3)</b> · <code>supertrend</code><br>Línea verde o roja según la tendencia, relleno hacia el precio y etiquetas de compra/venta en cada giro.</td>
<td width="50%"><a href="examples/galeria/ichimoku.html"><img src="docs/img/galeria/ichimoku.png" alt="Ichimoku Kinko Hyo"></a><br><b>Ichimoku Kinko Hyo (9, 26, 52)</b> · <code>ichimoku</code><br>Tenkan, Kijun, Chikou y la nube verde/roja proyectada 26 barras hacia el futuro.</td>
</tr>
<tr>
<td><a href="examples/galeria/macd.html"><img src="docs/img/galeria/macd.png" alt="MACD con histograma de 4 colores"></a><br><b>MACD (12, 26, 9)</b> · <code>macd_color</code><br>Histograma de 4 colores (crece o decrece, sobre o bajo cero) y cruces marcados en el panel y en el precio.</td>
<td><a href="examples/galeria/rsi.html"><img src="docs/img/galeria/rsi.png" alt="RSI con zonas"></a><br><b>RSI (14)</b> · <code>rsi_zonas</code><br>Banda 30–70 sombreada, zonas extremas rellenas y línea coloreada según la zona.</td>
</tr>
<tr>
<td><a href="examples/galeria/squeeze.html"><img src="docs/img/galeria/squeeze.png" alt="Squeeze Momentum"></a><br><b>Squeeze Momentum</b> · <code>squeeze_momentum</code><br>Bollinger dentro de Keltner: puntos ámbar durante la compresión e histograma de momento de 4 colores.</td>
<td><a href="examples/galeria/vwap.html"><img src="docs/img/galeria/vwap.png" alt="VWAP con bandas"></a><br><b>VWAP con bandas ±1σ / ±2σ</b> · <code>vwap_bandas</code><br>VWAP que se reinicia cada sesión sobre velas de 5 minutos, con bandas de desviación ponderada por volumen.</td>
</tr>
<tr>
<td><a href="examples/galeria/emas.html"><img src="docs/img/galeria/emas.png" alt="EMAs 9/21/50/200"></a><br><b>EMAs 9 / 21 / 50 / 200</b> · <code>emas_cruces</code><br>Cuatro medias exponenciales con el cruce dorado y el cruce de la muerte marcados en el punto del cruce.</td>
<td><a href="examples/galeria/parabolic-sar.html"><img src="docs/img/galeria/parabolic-sar.png" alt="Parabolic SAR"></a><br><b>Parabolic SAR</b> · <code>parabolic_sar</code><br>Puntos bajo o sobre las velas según la tendencia, con marcas en cada giro.</td>
</tr>
</table>

### Dibujos y operaciones

Análisis y operaciones dibujados de forma declarativa con los parámetros `drawings` y `trades` de `generate_chart` (ver [Dibujos y operaciones](#dibujos-y-operaciones-1)).

<table>
<tr>
<td width="50%"><a href="examples/galeria/operaciones.html"><img src="docs/img/galeria/operaciones.png" alt="Operación long ganadora y short perdedora con cajas de posición"></a><br><b>Operaciones</b> · <code>trades</code><br>Long ganadora y short perdedora: flechas de entrada y salida, caja de posición con TP y SL, R:R y P&amp;L.</td>
<td width="50%"><a href="examples/galeria/analisis-tecnico.html"><img src="docs/img/galeria/analisis-tecnico.png" alt="Análisis técnico con soportes, tendencia, zona de demanda y Fibonacci"></a><br><b>Análisis técnico</b> · <code>drawings</code><br>Soporte y resistencia, directriz alcista, zona de demanda, retroceso de Fibonacci y etiquetas.</td>
</tr>
<tr>
<td><a href="examples/galeria/backtest.html"><img src="docs/img/galeria/backtest.png" alt="Backtest de un cruce de EMAs con resumen de operaciones"></a><br><b>Backtest</b> · <code>trades</code> + <code>tradeSummary</code><br>Cruce de EMAs 9/21 en Pine con SL a 1,5 ATR y TP a 2R; resultado de cada operación y resumen.</td>
<td></td>
</tr>
</table>

## Otras capturas

Gráficos generados por el propio servidor con datos sintéticos.

![Velas con bandas de Bollinger calculadas con el intérprete de Pine](docs/img/velas-indicadores.png)

![Velas con panel de RSI y tema nord](docs/img/velas-rsi.png)

![Comparación de dos series con tema midnight](docs/img/multiserie.png)

![Curva de rendimiento con tema light](docs/img/curva.png)

## Qué hace

- Genera un HTML completo y responsivo (un solo archivo, con botón de exportar PNG) a partir de datos que le pasa el cliente.
- Acepta velas en JSON o en CSV/TSV, series ya calculadas, varias series independientes, curvas de rendimiento y cadenas de opciones.
- Calcula indicadores con un intérprete propio de un subconjunto de Pine Script v5 (`src/pine`): parsea el código a un AST y lo ejecuta barra por barra, sin `eval`. Admite expresiones, historial `x[n]`, `var`/`:=`, ternarios, bloques `if`/`else`, tuplas, unas 30 funciones `ta.*` (incluidas `supertrend`, `sar`, `vwap`, `dmi` y `kc`) y las salidas `plot`, `hline`, `fill`, `plotshape`, `bgcolor` y `barcolor`. Los errores indican la línea. Detalle en [docs/referencia-pine.md](docs/referencia-pine.md).
- Trae 16 indicadores (`rsi`, `macd`, `bollinger`, `ema_cross`, `sma`, `atr`, `roc`, `squeeze` y los 8 de la galería), más `rsi_macd_combo` por defecto. Puedes guardar los tuyos y cambiar sus `input.*()` en cada llamada con `inputs`.
- Dibuja análisis y operaciones de forma declarativa (`drawings` y `trades`): líneas de precio, líneas de tendencia, zonas, Fibonacci, etiquetas, marcadores y cajas de posición con R:R y P&L. Ver [Dibujos y operaciones](#dibujos-y-operaciones-1).
- Incluye 7 temas (entre ellos `vela-dark`, el de la galería) y permite crear, listar y borrar temas propios.
- Opcionalmente captura PNG o JPG con Chrome headless y las guarda en disco, S3, Garage, R2 o GCS.
- Expone 4 herramientas MCP: `generate_chart`, `analyze_pine_code`, `manage_themes` y `manage_indicators`.

## Dibujos y operaciones

`generate_chart` acepta, en gráficos de velas, dos listas que se dibujan sobre el panel de precio. Las coordenadas son tiempo (como las velas: UNIX en segundos o milisegundos, o fecha ISO) y precio. Los dibujos siguen el zoom, el desplazamiento y los colores del tema, y la escala de precio se amplía para incluirlos.

- `drawings` (hasta 200): `hline` (línea de precio con etiqueta en el eje), `trendline` (con `extend` `right` o `both`), `rect`/`zone` (zonas de oferta o demanda, rangos), `fib` (retroceso con niveles configurables), `label`/`note` (texto anclado) y `marker` (marcador nativo en una vela).
- `trades` (hasta 500): `{ side, entry:{time,price}, exit?, stopLoss?, takeProfit?, qty?, label? }`. Dibuja flechas de entrada y salida, una caja de posición con la zona de TP (verde) y la de SL (roja), el R:R (`R:R 1:2.5`) y la distancia en % de TP y SL, y, si hay salida, una línea entrada→salida coloreada por resultado con el P&L en %, absoluto (con `qty`) y en R. Se valida que el SL y el TP estén del lado correcto y que la salida sea posterior a la entrada.
- `options.locale` (`"es"` por defecto, o `"en"`) fija el idioma de los textos que genera el sistema (recuadro de resumen, «Salida», «Largo»/«Corto», botón de descarga) y el formato numérico: coma decimal en `es` y punto en `en`, tanto en las etiquetas como en el eje de precio, sin separador de miles. Los textos que pasas tú (`label`, títulos, nombres de series) no se traducen.
- `options.tradeSummary: true` añade un recuadro con nº de operaciones, ganadoras y perdedoras, % de acierto, P&L total y R promedio. La respuesta incluye además las estadísticas de cada operación (`trades`) y el resumen (`tradeSummary`).

```json
{
  "symbol": "BTC/USDT", "timeframe": "1d", "ohlcv": [...],
  "drawings": [
    { "type": "hline", "price": 87.89, "label": "Resistencia", "style": "dashed" },
    { "type": "fib", "from": { "time": "2024-01-26", "price": 53.12 }, "to": { "time": "2024-03-21", "price": 87.89 } }
  ],
  "trades": [
    { "side": "long", "entry": { "time": "2024-02-02", "price": 84.22 }, "exit": { "time": "2024-02-15", "price": 99.04 }, "stopLoss": 78.29, "takeProfit": 99.04, "qty": 100 }
  ],
  "options": { "tradeSummary": true }
}
```

`hline` y `marker` usan las líneas de precio y los marcadores nativos de Lightweight Charts; el resto se pinta con un *primitive* de serie (código fijo del HTML que recibe los datos como JSON escapado). Los textos se limitan a 80 caracteres y se pintan en el canvas como texto, nunca como HTML. Referencia completa en [docs/referencia-herramientas.md](docs/referencia-herramientas.md#drawings-and-trades) y decisión en [ADR 0002](docs/adr/0002-dibujos-con-primitives.md).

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

Un ejemplo de llamada: `generate_chart` con `symbol`, `timeframe` y `ohlcv`, más `indicatorName: "supertrend"` y, opcionalmente, `inputs: { "Factor": 2.5 }`. La guía de uso completa está disponible en el prompt MCP `how-to-generate-chart` y en [docs/referencia-herramientas.md](docs/referencia-herramientas.md).

## Configuración

Variables de entorno (ver [.env.example](.env.example)). Los scripts cargan `.env` si existe.

| Variable | Por defecto | Para qué sirve |
|---|---|---|
| `PORT` | `3100` | Puerto HTTP |
| `HOST` | `127.0.0.1` | Interfaz de escucha. Fuera de loopback exige `MCP_AUTH_TOKEN` |
| `MCP_AUTH_TOKEN` | vacío | Token Bearer para `/mcp` (comparación en tiempo constante) |
| `ALLOWED_HOSTS`, `ALLOWED_ORIGINS` | vacío | Host y Origin extra permitidos, separados por comas |
| `MAX_BODY_BYTES` | `10485760` | Tamaño máximo de cada petición |
| `VELA_DATA_DIR` | `./data/user` | Carpeta (ignorada por git) donde se guardan los temas e indicadores propios, con escritura atómica. Se combinan con `data/defaults/` al arrancar |
| `THEMES_PATH`, `INDICATORS_PATH` | vacío | Opcional (heredado): ruta explícita de cada archivo del usuario; tiene prioridad sobre `VELA_DATA_DIR` |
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

## Docker

El `Dockerfile` (multi-stage, usuario no root, sin Chrome) construye solo el servidor:

```bash
docker build -t vela-mcp .
docker run -d -p 127.0.0.1:3100:3100 -e MCP_AUTH_TOKEN="$(openssl rand -hex 32)" -v vela-data:/data vela-mcp
```

Dentro del contenedor escucha en `0.0.0.0`, así que `MCP_AUTH_TOKEN` es obligatorio; publica el puerto solo en `127.0.0.1` salvo que pongas un proxy con TLS delante. Temas e indicadores propios y las imágenes en modo `local` van al volumen `/data`. Para capturas PNG/JPG: `--build-arg INSTALL_CHROME=true` (instala Chromium y activa `ENABLE_SCREENSHOTS`); si Chromium no arranca por falta de sandbox, añade `-e PUPPETEER_NO_SANDBOX=true`, que debilita el aislamiento.

## Estructura

- `src/server.ts`: transporte HTTP (Hono), seguridad de red y registro de herramientas.
- `src/tools/`: las 4 herramientas MCP.
- `src/renderer/`: genera el HTML de cada tipo de gráfico; `drawings-script.ts` es el código fijo que pinta dibujos y operaciones.
- `src/drawings/`: esquemas de `drawings` y `trades`, cálculo de R:R, P&L y resumen, y preparación de los datos para el HTML.
- `src/pine/`: intérprete de Pine Script v5: parser a AST (`expr.ts`), evaluador barra por barra (`interp.ts`), funciones `ta.*` (`ta.ts`), conversión de salidas (`visuals.ts`) y análisis estático (`analyzer.ts`).
- `src/themes.ts`, `src/indicators.ts`: temas e indicadores (incluidos, por defecto y propios).
- `data/defaults/`: temas e indicadores por defecto, versionados. `data/user/` (ignorado) guarda los propios.
- `src/screenshot/`, `src/storage/`: captura con Puppeteer y almacenamiento con files-sdk.
- `scripts/`: prueba de humo, ejemplos, galería (`build-gallery.mjs`, datos en `gallery-data.mjs`), capturas (`capture.mjs`) y alta del Garage local.
- `tests/`: pruebas unitarias del intérprete y de dibujos y operaciones (`pnpm test`).
- `docs/`: documentación (ver [docs/README.md](docs/README.md)).
- `examples/`: HTML de muestra, generados con `pnpm examples` y `pnpm gallery` (`examples/galeria/`) con el servidor en marcha. No los edites a mano.

## Pruebas

```bash
pnpm typecheck
pnpm build
pnpm test               # 80 pruebas unitarias (intérprete de Pine, dibujos y operaciones)
pnpm start &            # en otra terminal
pnpm smoke              # 37 comprobaciones contra el servidor en marcha
pnpm gallery            # regenera la galería y sus capturas (necesita Chrome)
```

`pnpm test` usa `node --test` con tsx: lenguaje (aritmética, historial, `var`/`:=`, `if`/`else`, ternarios), inputs, cada función `ta.*` contra su fórmula, Supertrend, SAR y DMI contra su versión en Pine ejecutada por el propio intérprete, salidas, errores con número de línea y límites. `tests/drawings.test.ts` cubre los esquemas de `drawings` y `trades` (casos válidos, errores y límites), el cálculo de R:R, P&L y resumen, y el escape de textos maliciosos.

`pnpm smoke` recorre las herramientas por MCP: modos A, B y C, CSV, varias series, curva, opciones, los 17 indicadores, `inputs`, errores de Pine, dibujos y operaciones (con sus errores de validación) y el CRUD de temas e indicadores. Variables: `MCP_URL`, `SMOKE_OUT=./out` (guarda los HTML) y `SMOKE_SCREENSHOT=true`.

Seguridad: `pnpm audit:osv` ejecuta OSV-Scanner (hay un workflow en `.github/workflows/osv-scanner.yml`). Resultados en [docs/analisis/](docs/analisis/).

## Seguridad

Escucha solo en `127.0.0.1` por defecto, valida `Host` y `Origin`, limita el tamaño de las entradas, escapa todo dato que llega al HTML y bloquea la red en Chrome salvo la librería de gráficos. Si lo expones, usa `MCP_AUTH_TOKEN` y un proxy con TLS. El detalle está en [docs/analisis/2026-12-31-auditoria-seguridad.md](docs/analisis/2026-12-31-auditoria-seguridad.md).

## Origen

El generador de gráficos se separó del generador de gráficos de un simulador de trading privado del autor. El intérprete de Pine de vela-mcp es independiente: es más reducido y no comparte código con ese proyecto.

## Límites

- Proyecto personal sin versiones publicadas. La interfaz MCP puede cambiar.
- El intérprete de Pine cubre un subconjunto de Pine v5, no el runtime de TradingView. No admite funciones de usuario (`=>`), bucles, `switch`, arrays, `request.*` (otros símbolos o marcos temporales), estrategias ni dibujos (`line`, `label`, `box`, `table`). Lo que no está en la lista blanca da error con su línea, no se ignora. Hay diferencias menores de cálculo, por ejemplo `ta.vwap` reinicia por día UTC y no por sesión de mercado. Lista completa en [docs/referencia-pine.md](docs/referencia-pine.md#diferencias-con-pine-real).
- Los dibujos son estáticos: salen de la llamada y no se pueden mover ni editar en el navegador. Pendiente: dibujos interactivos y los objetos de dibujo de Pine (`line.new`, `box.new`, `label.new`), que hoy se sustituyen por `drawings`.
- Solo transporte HTTP, sin sesiones, autenticación por usuario ni notificaciones del servidor.
- Los HTML cargan la librería de gráficos desde unpkg (con integridad SRI): hace falta red al abrirlos.
- GCS no se probó contra un bucket real. S3 y R2 se probaron con Garage local.
- Los temas e indicadores por defecto de `data/defaults/` son de solo lectura (se pueden sobrescribir con `upsert`, no borrar). Los propios se guardan en un archivo JSON local, sin bloqueo entre procesos: una sola instancia del servidor por carpeta de datos.

- **Pendiente (planificado):** backtest determinista para agentes y separación en `vela-core` + servidor; ver [plan](docs/plans/2026-12-31-plan-desacople-y-backtest.md) y [ADR 0004](docs/adr/0004-desacople-vela-core-y-plataforma.md).
## Autoría

Enrique Fernández Mora ([@bioodev](https://github.com/bioodev)). Construido con agentes de IA.

## Licencia

**AGPL-3.0-or-later** ([LICENSE](LICENSE)): puedes usarlo, modificarlo y redistribuirlo libremente;
si lo ofreces a terceros por red (MCP alojado, API, SaaS) debes publicar el código de tu versión.
Para usarlo en productos o servicios cerrados existe una licencia comercial: ver
[COMMERCIAL.md](COMMERCIAL.md). Contribuciones: [CONTRIBUTING.md](CONTRIBUTING.md).

Los gráficos usan [TradingView Lightweight Charts™](https://www.tradingview.com/lightweight-charts/)
(Apache-2.0), Copyright (с) 2025 TradingView, Inc. Atribución en [NOTICE](NOTICE).
