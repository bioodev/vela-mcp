<div align="center">

<h1>
  <img src="docs/assets/logo-card.svg" alt="vela-mcp" width="340">
</h1>

<p><b>Tu agente pone los datos; vela dibuja el gráfico.</b></p>

<p>Servidor MCP que genera gráficos HTML autocontenidos con
<a href="https://github.com/tradingview/lightweight-charts">TradingView Lightweight Charts</a> v5,<br>
para agentes de IA y para quien necesite un gráfico sin montar un frontend.</p>

<sub>Proyecto personal sin versiones publicadas. Antes se llamaba <code>chart-mcp-server</code>.</sub>

<p>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licencia-AGPL--3.0-3F3F46" alt="Licencia AGPL-3.0"></a>
  <img src="https://img.shields.io/badge/TypeScript-6-101114" alt="TypeScript 6">
  <img src="https://img.shields.io/badge/node-%3E%3D%2022.9-101114" alt="Node 22.9 o superior">
  <img src="https://img.shields.io/badge/MCP-HTTP-52525B" alt="MCP por HTTP">
</p>

<p>
  <a href="#galería">Galería</a> ·
  <a href="#instalación">Instalación</a> ·
  <a href="docs/README.md">Documentación</a> ·
  <a href="#límites">Límites</a>
</p>

<p><a href="examples/galeria/ichimoku.html"><img src="docs/img/galeria/ichimoku.png" alt="Ichimoku Kinko Hyo con la nube proyectada 26 barras, generado por vela-mcp" width="880"></a></p>

</div>

## Destacados

<table>
<tr>
<td width="50%"><b>📈 Cualquier serie</b><br>Velas en JSON o CSV/TSV, series calculadas, varias series, curvas de rendimiento y cadenas de opciones.</td>
<td width="50%"><b>📜 Pine sin <code>eval</code></b><br>Intérprete propio de un <a href="docs/referencia-pine.md">subconjunto de Pine Script v5</a>, barra por barra; los errores indican la línea.</td>
</tr>
<tr>
<td width="50%"><b>🧰 17 indicadores</b><br>16 incluidos y <code>rsi_macd_combo</code> por defecto; puedes guardar los tuyos y cambiar sus <code>input.*()</code>.</td>
<td width="50%"><b>🎯 Dibujos y operaciones</b><br>Zonas, Fibonacci y cajas de posición con R:R y P&amp;L (<a href="docs/drawings.md">detalle</a>).</td>
</tr>
<tr>
<td width="50%"><b>🎨 8 temas</b><br>7 integrados más <code>crypto-neon</code>; puedes crear y borrar los propios.</td>
<td width="50%"><b>📷 HTML y captura</b><br>Un solo archivo con botón de PNG; captura opcional a disco, S3, Garage, R2 o GCS.</td>
</tr>
</table>

Expone 4 herramientas MCP: `generate_chart`, `analyze_pine_code`, `manage_themes` y `manage_indicators`.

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

Análisis y operaciones dibujados de forma declarativa con los parámetros `drawings` y `trades` de `generate_chart` (ver [Dibujos y operaciones](docs/drawings.md)).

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

Hay más en [otras capturas](docs/screenshots.md).

## Instalación

- Node.js 22.9 o superior y pnpm.
- Chrome o Chromium, solo si activas las capturas PNG/JPG.
- Docker, solo para el almacenamiento S3 local (Garage).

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

Las variables de entorno están en [docs/configuration.md](docs/configuration.md).

<details>
<summary><b>Docker</b></summary>

El `Dockerfile` (multi-stage, usuario no root, sin Chrome) construye solo el servidor:

```bash
docker build -t vela-mcp .
docker run -d -p 127.0.0.1:3100:3100 -e MCP_AUTH_TOKEN="$(openssl rand -hex 32)" -v vela-data:/data vela-mcp
```

Dentro del contenedor escucha en `0.0.0.0`, así que `MCP_AUTH_TOKEN` es obligatorio; publica el puerto solo en `127.0.0.1` salvo que pongas un proxy con TLS delante. Temas e indicadores propios y las imágenes en modo `local` van al volumen `/data`. Para capturas PNG/JPG: `--build-arg INSTALL_CHROME=true` (instala Chromium y activa `ENABLE_SCREENSHOTS`); si Chromium no arranca por falta de sandbox, añade `-e PUPPETEER_NO_SANDBOX=true`, que debilita el aislamiento.

</details>

## Arquitectura

![Arquitectura de vela-mcp](docs/img/arquitectura.svg)

El diagrama se genera con [Trama](https://github.com/bioodev/trama) desde [docs/arquitectura.trama](docs/arquitectura.trama).

Detalle en [docs/architecture.md](docs/architecture.md); estructura del código y pruebas en [docs/development.md](docs/development.md).

## Seguridad

Escucha solo en `127.0.0.1` por defecto, valida `Host` y `Origin`, limita el tamaño de las entradas, escapa todo dato que llega al HTML y bloquea la red en Chrome salvo la librería de gráficos. Si lo expones, usa `MCP_AUTH_TOKEN` y un proxy con TLS. El detalle está en [docs/analisis/2026-12-31-auditoria-seguridad.md](docs/analisis/2026-12-31-auditoria-seguridad.md).

## Límites

- El intérprete de Pine cubre un subconjunto de Pine v5: sin funciones de usuario, bucles, arrays, `request.*`, estrategias ni objetos de dibujo.
- Solo transporte HTTP, sin sesiones ni autenticación por usuario.
- Los HTML cargan la librería de gráficos desde unpkg (con integridad SRI): hace falta red al abrirlos.
- Los dibujos son estáticos: no se pueden mover ni editar en el navegador.

El resto, y lo pendiente, en [docs/limitations.md](docs/limitations.md).

## Origen

El generador de gráficos se separó del generador de gráficos de un simulador de trading privado del autor. El intérprete de Pine de vela-mcp es independiente: es más reducido y no comparte código con ese proyecto.

## Autoría y licencia

Enrique Fernández Mora ([@bioodev](https://github.com/bioodev)). Construido con agentes de IA.

**AGPL-3.0-or-later** ([LICENSE](LICENSE)): puedes usarlo, modificarlo y redistribuirlo libremente;
si lo ofreces a terceros por red (MCP alojado, API, SaaS) debes publicar el código de tu versión.
Para usarlo en productos o servicios cerrados existe una licencia comercial: ver
[COMMERCIAL.md](COMMERCIAL.md). Contribuciones: [CONTRIBUTING.md](CONTRIBUTING.md).

Los gráficos usan [TradingView Lightweight Charts™](https://www.tradingview.com/lightweight-charts/)
(Apache-2.0), Copyright (с) 2025 TradingView, Inc. Atribución en [NOTICE](NOTICE).
