# Diseño inicial (septiembre 2026) — documento histórico

> **Nota (2026-12-31):** diseño previo al renombrado a vela-mcp. Algunos datos están desactualizados (p. ej. se menciona Lightweight Charts v4.1.1; hoy se usa v5.2.0, y el intérprete de Pine es propio). El estado vigente está en [architecture.md](../architecture.md).

> **Tipo:** Explicación de arquitectura y diseño
> **Audiencia:** Desarrolladores que van a construir, extender o integrar el sistema
> **Objetivo:** Entender qué hace el Universal Chart Generator, cómo funciona internamente, y cómo encapsularlo como un servidor MCP autónomo, eficiente, y reutilizable por múltiples agentes

---

## Tabla de contenidos

1. [Visión general](#1-visión-general)
2. [Stack tecnológico](#2-stack-tecnológico)
3. [Pipeline de generación de gráficos](#3-pipeline-de-generación-de-gráficos)
4. [Sistema de gráficos con TradingView](#4-sistema-de-gráficos-con-tradingview)
5. [Indicadores con Pine Script v5 (opcional)](#5-indicadores-con-pine-script-v5-opcional)
6. [Output y almacenamiento](#6-output-y-almacenamiento)
7. [Herramientas MCP expuestas](#7-herramientas-mcp-expuestas)
8. [Integración MCP + Hono](#8-integración-mcp--hono)
9. [Estructura del proyecto](#9-estructura-del-proyecto)
10. [Consideraciones de performance](#10-consideraciones-de-performance)

---

## 1. Visión general

El **vela-mcp** es un servidor MCP autónomo de propósito único: convierte datos de mercado en gráficos financieros interactivos. Es una extracción del subsistema de visualización de `agent-paper-trade-simulator`, sin base de datos, sin autenticación, sin módulos de trading.

### Lo que hace

- Recibe datos **OHLCV** y series de indicadores pre-calculadas, **o** código **Pine Script v5** para calcularlas
- Genera un **HTML self-contained** con TradingView Lightweight Charts v4.1.1 vía CDN — siempre
- Captura el HTML como imagen **PNG o JPG** usando Puppeteer — opcional
- Almacena el resultado vía **files-sdk** (local, R2, S3, GCS) — opcional
- Extrae señales de trading automáticas (BUY/SELL/crossovers) — cuando se usa Pine Script

### Dos modos de entrada

El servidor acepta dos formas de recibir datos para graficar:

**Modo A — Series directas** (sin Pine Script)

El agente calcula los indicadores por su cuenta y pasa las series ya listas. El servidor solo se encarga de renderizar el gráfico. Es el modo más simple y sin dependencias de compilación.

```
OHLCV[] + { "RSI": number[], "SMA20": number[] }  →  HTML (+ PNG opcional)
```

**Modo B — Pine Script v5 inline**

El agente pasa código Pine Script v5 y el servidor lo compila, ejecuta sobre los datos, y genera el gráfico. Permite usar cualquier indicador de TradingView directamente.

```
OHLCV[] + `//@version=5 indicator(...)`  →  compilar → ejecutar → HTML (+ PNG opcional)
```

**Modo C — Indicador por nombre**

El agente referencia un indicador guardado (built-in o custom) por su nombre en vez de repetir el código. El servidor resuelve el código desde el store y lo ejecuta igual que el Modo B.

```
OHLCV[] + indicatorName: "rsi"  →  resolve → compilar → ejecutar → HTML (+ PNG opcional)
```

Los tres modos usan la misma herramienta MCP (`generate_chart`), diferenciados por los campos presentes en el input.

### Lo que NO hace

El servidor autónomo es exclusivamente una herramienta de **visualización**. Los agentes que lo usen le pasan datos, y reciben gráficos. Sin portfolios, sin órdenes, sin sesiones, sin historial persistente de charts.

### Por qué encapsularlo como MCP autónomo

Permite que **múltiples agentes independientes** (de distintos proyectos, distintos LLMs, distintas sesiones) puedan generar gráficos profesionales sin depender del monolito de paper trading. Es un servicio de propósito único, sin estado persistente, fácil de desplegar y de bajo consumo cuando está idle.

---

## 2. Stack tecnológico

| Componente | Tecnología | Notas |
|---|---|---|
| Runtime | Node.js LTS | |
| Lenguaje | TypeScript 5.2+ | |
| Package manager | pnpm | |
| Ejecución TS | tsx | dev + prod (sin build step) |
| HTTP Framework | Hono | Ligero, TypeScript-first |
| MCP SDK | @modelcontextprotocol/server v2 | Pre-release, Web Standard API |
| Integración MCP+Hono | @modelcontextprotocol/hono | Adapter oficial |
| Validación | Zod 3 | Schemas de herramientas MCP |
| Charts | TradingView Lightweight Charts v4.1.1 | Vía CDN, embebido en HTML |
| Pine Script | pinets ^0.1.34 | Solo Modo B, opcional |
| Screenshots | Puppeteer 24 | Solo si ENABLE_SCREENSHOTS=true |
| Storage | files-sdk | Solo si STORAGE_BACKEND != local |

### Nota sobre el SDK v2 (pre-release)

El proyecto usa los paquetes `@modelcontextprotocol/server` + `@modelcontextprotocol/hono` (SDK v2), **no** el `@modelcontextprotocol/sdk` del monolito (SDK v1). La diferencia clave es el transporte:

- **SDK v1**: `StreamableHTTPServerTransport` — espera `IncomingMessage`/`ServerResponse` de Node.js nativo
- **SDK v2**: `WebStandardStreamableHTTPServerTransport` — usa Web Standard `Request`/`Response`, compatible nativamente con Hono

Esto elimina la necesidad de adaptadores o acceso a los objetos raw de Node.js.

```
⚠️  SDK v2 es pre-release. Pueden haber breaking changes antes del release estable.
    Fijar versiones exactas en package.json para evitar regresiones.
```

### Módulos internos

```
src/
├── server.ts                  ← Entry point: Hono app + MCP setup
├── types.ts                   ← CandlestickData, SeriesInput, Signal, ChartConfig
├── themes.ts                  ← 6 built-in themes + custom persistence (themes.json)
├── indicators.ts              ← 8 built-in indicators + custom persistence (indicators.json)
│
├── tools/
│   ├── generate-chart.ts      ← Tool: generate_chart (Modos A, B y C)
│   ├── analyze-pine.ts        ← Tool: analyze_pine_code
│   ├── manage-themes.ts       ← Tool: manage_themes (list/get/upsert/delete)
│   └── manage-indicators.ts   ← Tool: manage_indicators (list/get/upsert/delete)
│
├── renderer/
│   └── html-renderer.ts       ← OHLCV + series → HTML (Lightweight Charts)
│
├── pine/                      ← Modos B y C
│   ├── parser.ts              ← Pine Script → AST
│   ├── analyzer.ts            ← AST → IndicatorMetadata
│   ├── compiler.ts            ← TA functions + cache en memoria por hash
│   └── runtime.ts             ← Ejecuta indicador sobre OHLCV
│
├── screenshot/                ← Solo si ENABLE_SCREENSHOTS=true
│   └── puppeteer.ts           ← Browser singleton lazy, HTML → PNG/JPG
│
└── storage/                   ← Solo si STORAGE_BACKEND != local
    └── files-sdk.ts           ← Wrapper files-sdk (put, getUrl)
```

### Dependencias entre módulos

```
MCP Tool (generate_chart)
    │
    ├── [Modo A] Series directas
    │       └── HtmlRenderer → HTML
    │
    ├── [Modo B] Pine Script inline
    │       ├── PineParser
    │       ├── ASTAnalyzer
    │       ├── PineCompiler (cache en memoria)
    │       ├── RuntimeEngine
    │       └── HtmlRenderer → HTML
    │
    └── [Modo C] Indicador por nombre
            ├── IndicatorStore (indicators.ts) → código Pine
            └── [igual que Modo B a partir de aquí]
    │
    └── [Opcional] PuppeteerService
            ├── Browser singleton (lazy)
            └── StorageAdapter (files-sdk)

MCP Tool (manage_themes)    → ThemeStore (themes.ts)
MCP Tool (manage_indicators) → IndicatorStore (indicators.ts)
```

---

## 3. Pipeline de generación de gráficos

### Modo A — Series directas

```
ENTRADA
  ohlcv: CandlestickData[]
  series: { [name: string]: number[] }
  config: { symbol, timeframe, candleType, theme, layout, ... }
       │
       ▼
[1] RENDERIZADO HTML (HtmlRenderer)
       │  OHLCV + series → HTML self-contained
       │  TradingView Lightweight Charts v4.1.1 vía CDN
       │  Layout: single / dual / triple (auto o explícito)
       │  Tipo de vela: candlestick, bar, line, area, baseline
       │  Tema: dark / light
       ▼
[2] SCREENSHOT (opcional, si outputFormat incluye 'png' o 'jpg')
       │  Puppeteer abre HTML en viewport configurado
       │  Espera: window.LightweightCharts definido → canvas renderizado
       │  Captura: PNG (lossless) o JPG (quality 0-100)
       ▼
[3] ALMACENAMIENTO (opcional, si storage está configurado)
       │  files-sdk sube imagen al backend configurado
       │  Retorna URL pública
       ▼
SALIDA
  { chartId, html, imageUrl?, plots[], renderTime }
```

### Modo B — Pine Script v5

```
ENTRADA
  ohlcv: CandlestickData[]
  pinetsCode: string          ← //@version=5 indicator(...)
  config: { symbol, timeframe, ... }
       │
       ▼
[1] PARSE (PineParser)
       │  Pine Script → AST interno
       │  Extrae: plots, inputs, variables, funciones ta.*
       ▼
[2] ANÁLISIS (ASTAnalyzer)
       │  AST → IndicatorMetadata
       │  Detecta: categoría, complejidad, plots, dependencias
       │  Valida: sintaxis, versión, función indicator()
       ▼
[3] COMPILACIÓN (PineCompiler)
       │  AST → TypeScript → JavaScript (Function())
       │  Cache por hash del código fuente (Map en memoria)
       │  Resultado: función calculate(data[], params?) → series
       ▼
[4] EJECUCIÓN (RuntimeEngine)
       │  Ejecuta calculate() sobre el array OHLCV
       │  Produce: { [plotName]: number[] } + signals[]
       ▼
[5] RENDERIZADO HTML  →  [6] SCREENSHOT (opc.)  →  [7] ALMACENAMIENTO (opc.)
       (igual que Modo A a partir de este punto)
       ▼
SALIDA
  { chartId, html, imageUrl?, indicatorName, plots[], signals[], renderTime }
```

### Tiempos de referencia

| Paso | Tiempo típico |
|---|---|
| Renderizado HTML | ~2ms |
| Parse + análisis Pine Script | ~5ms |
| Compilación (cache miss) | ~80ms |
| Compilación (cache hit) | <1ms |
| Ejecución del indicador (100 candles) | ~10ms |
| Screenshot Puppeteer (browser ya activo) | ~2–5s |
| Screenshot Puppeteer (primer request) | ~15–20s |
| Upload a bucket (files-sdk) | ~200–500ms |

El HTML se genera siempre en < 100ms. El bottleneck es Puppeteer, que es opcional.

---

## 4. Sistema de gráficos con TradingView

### Biblioteca

Los gráficos usan **TradingView Lightweight Charts v4.1.1** cargada desde CDN:

```html
<script src="https://unpkg.com/lightweight-charts@4.1.1/dist/lightweight-charts.standalone.production.js"></script>
```

El HTML generado es completamente **self-contained e inline**: no requiere servidor web, no tiene dependencias locales, se puede abrir directo en un browser o servir como archivo estático.

### Tipos de series soportados

| Tipo | Uso típico |
|---|---|
| `CandlestickSeries` | Precio principal OHLCV |
| `BarSeries` | Precio principal, estilo OHLC |
| `LineSeries` | Indicadores de línea (RSI, SMA, EMA) |
| `AreaSeries` | Indicadores con área rellena |
| `BaselineSeries` | Indicadores con referencia a cero |
| `HistogramSeries` | MACD histogram, volumen |

### Layouts

```
single  → Un panel: precio + series en overlay (ej: MA Crossover)
dual    → Dos paneles: precio arriba, indicador abajo (ej: RSI)
triple  → Tres paneles: precio + dos indicadores (ej: MACD + RSI)
```

El layout se auto-detecta basado en `position` de cada serie (`'overlay'` vs `'panel'`). También se puede forzar explícitamente.

### Configuración de apariencia

```typescript
interface ChartConfig {
  symbol: string;
  timeframe: string;
  width?: number;           // default: 1920
  height?: number;          // default: 1080
  theme?: 'dark' | 'light'; // default: 'dark'
  backgroundColor?: string;
  textColor?: string;
  gridColor?: string;
  showVolume?: boolean;     // default: true
  candleType?: 'candlestick' | 'bar' | 'line' | 'area' | 'baseline';
  layout?: 'auto' | 'single' | 'dual' | 'triple';
}
```

### Formato de series en Modo A

```typescript
interface SeriesInput {
  name: string;
  data: number[];                                        // mismo length que ohlcv
  type?: 'line' | 'histogram' | 'area' | 'baseline';   // default: 'line'
  color?: string;
  position?: 'overlay' | 'panel';                       // default: 'panel'
  priceFormat?: { type: 'price' | 'percent'; precision?: number };
}
```

### Formato de datos OHLCV

```typescript
interface CandlestickData {
  time: number;    // Unix timestamp en segundos
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}
```

---

## 5. Indicadores con Pine Script v5 (opcional)

Esta sección aplica solo al **Modo B**. Si el agente pasa series directas (Modo A), todo el subsistema Pine Script no se usa.

### Funciones `ta.*` implementadas

| Función Pine | Descripción |
|---|---|
| `ta.sma(src, len)` | Simple Moving Average |
| `ta.ema(src, len)` | Exponential Moving Average |
| `ta.rsi(src, len)` | Relative Strength Index |
| `ta.macd(src, f, s, sig)` | MACD → `[macdLine, signalLine, histogram]` |
| `ta.atr(len)` | Average True Range (SMA of true range) |
| `ta.tr` | True range series (raw, sin suavizar) |
| `ta.bb(src, len, mult)` | Bollinger Bands → `[upper, basis, lower]` |
| `ta.stdev(src, len)` | Desviación estándar |
| `ta.linreg(src, len, off)` | Linear Regression — soporta variables pre-computadas y expresiones `a - ta.sma(b, len)` inline |
| `ta.highest(src, len)` | Máximo en ventana |
| `ta.lowest(src, len)` | Mínimo en ventana |
| `ta.crossover(a, b)` | `a` cruza `b` de abajo a arriba |
| `ta.crossunder(a, b)` | `a` cruza `b` de arriba a abajo |
| `ta.mom(src, len)` | Momentum |
| `ta.roc(src, len)` | Rate of Change |

Además, el runtime soporta **resta de arrays** como operación intermedia: `x = a - b` donde `a` y `b` son variables tipo `number[]` previamente computadas (necesario para indicadores como Squeeze Momentum).

### Estructura mínima válida

```pinescript
//@version=5
indicator("RSI con niveles", overlay=false)

len = input.int(14, "Longitud RSI")
rsi = ta.rsi(close, len)

hline(70, "Sobrecompra", color.red)
hline(30, "Sobreventa", color.green)
plot(rsi, "RSI", color=color.purple, linewidth=2)
```

Requisitos del parser: `//@version=5`, llamada a `indicator()`, al menos un `plot()`.

### Detección automática de señales

Solo disponible en Modo B. El runtime analiza los valores y extrae señales:

```typescript
interface Signal {
  time: number;
  type: 'BUY' | 'SELL' | 'NEUTRAL';
  indicator: string;
  reason: string;      // "RSI crossed below 30 (oversold)"
  price: number;
  strength: number;    // 0.0 – 1.0
}
```

| Indicador | Señal BUY | Señal SELL |
|---|---|---|
| RSI | Cruza 30 de abajo | Cruza 70 de arriba |
| MACD | MACD cruza signal de abajo | MACD cruza signal de arriba |
| Momentum | Cruza cero de abajo | Cruza cero de arriba |
| Custom | `ta.crossover()` | `ta.crossunder()` |

### Cache de compilación

El compilador mantiene un `Map` en memoria keyed por hash del código fuente. El mismo Pine Script enviado dos veces no recompila. El cache es en proceso — se limpia al reiniciar.

```
Cache hit  → <1ms
Cache miss → ~80ms
```

---

## 6. Output y almacenamiento

### Formatos de salida

| Formato | Obligatorio | Descripción |
|---|---|---|
| `html` | Sí | HTML self-contained, interactivo |
| `png` | No | Lossless. Requiere `ENABLE_SCREENSHOTS=true` |
| `jpg` | No | Quality configurable (0–100). Requiere `ENABLE_SCREENSHOTS=true` |

Cuando las imágenes están deshabilitadas, el servidor devuelve el HTML en el response. El agente decide qué hacer con él.

### Screenshots con Puppeteer

Cuando `ENABLE_SCREENSHOTS=true`, el servicio:

1. Lanza un browser Chromium headless (lazy, singleton)
2. Crea una nueva page por request
3. Carga el HTML generado via `page.setContent()`
4. Espera a que `window.LightweightCharts` esté definido
5. Espera a que el canvas esté renderizado
6. Captura la screenshot en el formato solicitado
7. Cierra la page (el browser permanece activo)

```env
ENABLE_SCREENSHOTS=false
PUPPETEER_EXECUTABLE_PATH=   # Opcional
PUPPETEER_TIMEOUT=30000      # ms para esperar render
```

### Almacenamiento con files-sdk

> **Estado actual (2026-09):** implementado en `src/storage/files-sdk.ts` con la API real de `files-sdk` v2 (`new Files({ adapter })`): `local`, `s3` (`files-sdk/s3-fetch`), `r2` (`files-sdk/r2`, motor `fetch`) y `gcs` (`files-sdk/gcs`, requiere `@google-cloud/storage`). El snippet de abajo con `createStorage` es el diseño original y está obsoleto; las variables vigentes están en el README y `.env.example`. Para pruebas locales hay un Garage en `docker-compose.yml`.

```env
STORAGE_BACKEND=local   # local | r2 | s3 | gcs
```

```typescript
import { createStorage } from 'files-sdk';

const storage = createStorage({ backend: process.env.STORAGE_BACKEND });

const url = await storage.put(`charts/${chartId}.png`, buffer, {
  contentType: 'image/png',
  metadata: { symbol, timeframe, indicatorName },
});
```

**Configuración por backend:**

```env
# Filesystem local (default)
STORAGE_BACKEND=local
STORAGE_PATH=./charts

# Cloudflare R2
STORAGE_BACKEND=r2
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=charts
R2_PUBLIC_URL=https://charts.yourdomain.com

# AWS S3 / compatible (MinIO, Tigris, etc.)
STORAGE_BACKEND=s3
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
S3_BUCKET=charts
S3_PUBLIC_URL=

# Google Cloud Storage
STORAGE_BACKEND=gcs
GCS_PROJECT_ID=
GCS_KEY_FILE=./gcs-key.json
GCS_BUCKET=charts
GCS_PUBLIC_URL=
```

---

## 7. Herramientas MCP expuestas

El servidor expone **4 herramientas MCP**. Todas validan sus inputs con Zod.

### `generate_chart`

Herramienta principal para generar gráficos. Soporta los dos modos de entrada.

**Input:**
```typescript
{
  // Datos de precio — siempre requerido
  ohlcv: Array<{
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume?: number;
  }>;

  // Modo A: series pre-calculadas (mutuamente excluyente con pinetsCode)
  series?: Array<{
    name: string;
    data: number[];
    type?: 'line' | 'histogram' | 'area' | 'baseline';
    color?: string;
    position?: 'overlay' | 'panel';
  }>;

  // Modo B: Pine Script v5 (mutuamente excluyente con series)
  pinetsCode?: string;

  // Metadata — siempre requerido, solo para labels
  symbol: string;
  timeframe: string;

  // Opciones de apariencia — todas opcionales
  options?: {
    width?: number;                                           // default: 1920
    height?: number;                                          // default: 1080
    theme?: 'dark' | 'light';                               // default: 'dark'
    candleType?: 'candlestick' | 'bar' | 'line' | 'area' | 'baseline';
    layout?: 'auto' | 'single' | 'dual' | 'triple';
    outputFormat?: ('html' | 'png' | 'jpg')[];              // default: ['html']
    jpgQuality?: number;                                     // 0-100, default: 90
  };
}
```

> Si se proveen tanto `series` como `pinetsCode`, `pinetsCode` tiene precedencia.
> Si no se provee ninguno, se grafica solo el precio (OHLCV puro).

**Output:**
```typescript
{
  chartId: string;
  html: string;             // HTML completo embebible (siempre presente)
  imageUrl?: string;        // URL pública PNG/JPG (solo si se solicitó + storage activo)
  indicatorName?: string;   // Solo Modo B
  plots: string[];
  signals?: Signal[];       // Solo Modo B
  renderTime: number;       // ms totales
}
```

**Ejemplos:**

```typescript
// Solo precio
await generate_chart({ ohlcv: [...], symbol: 'BTC/USDT', timeframe: '4h' });

// Precio + RSI pre-calculado
await generate_chart({
  ohlcv: [...],
  series: [{ name: 'RSI', data: [...], position: 'panel' }],
  symbol: 'BTC/USDT',
  timeframe: '4h',
  options: { theme: 'dark', outputFormat: ['html', 'png'] },
});

// Pine Script
await generate_chart({
  ohlcv: [...],
  pinetsCode: `//@version=5
  indicator("RSI", overlay=false)
  plot(ta.rsi(close, 14), "RSI", color=color.purple)`,
  symbol: 'ETH/USDT',
  timeframe: '1d',
  options: { layout: 'dual' },
});
```

---

### `analyze_pine_code`

Analiza Pine Script v5 y retorna metadata sin ejecutar ni generar gráfico. Útil para validar código antes de enviarlo a `generate_chart`.

**Input:**
```typescript
{ pinetsCode: string }
```

**Output:**
```typescript
{
  indicatorName: string;
  category: 'momentum' | 'trend' | 'volatility' | 'volume' | 'custom';
  complexity: 'simple' | 'medium' | 'complex';
  plots: Array<{
    name: string;
    type: string;
    color: string;
    position: 'main' | 'secondary' | 'overlay';
  }>;
  inputs: Array<{ name: string; type: string; defaultValue: any }>;
  dependencies: string[];   // ["ta.rsi", "ta.macd", ...]
  isValid: boolean;
  errors: string[];
  warnings: string[];
}
```

---

### `manage_themes`

Gestiona el store de temas de color. Los 6 temas built-in son read-only; los custom persisten en `themes.json`.

Acciones: `list` · `get` · `upsert` · `delete`

Built-ins: `dark`, `light`, `nord`, `monokai`, `solarized`, `midnight`.

Los temas custom se referencian desde `generate_chart` mediante `options.theme: "nombre"`. Los overrides individuales (`backgroundColor`, `upColor`, etc.) siguen funcionando y tienen precedencia sobre el tema base.

---

### `manage_indicators`

Gestiona el store de indicadores Pine Script v5. Los 8 indicadores built-in son read-only; los custom persisten en `indicators.json`.

Acciones: `list` · `get` · `upsert` · `delete`

Built-ins: `rsi`, `macd`, `bollinger`, `ema_cross`, `sma`, `atr`, `roc`, `squeeze`.

Los indicadores guardados se referencian desde `generate_chart` mediante `indicatorName: "nombre"` (Modo C). Esto evita repetir el código Pine Script en cada llamada y permite que los agentes construyan y reutilicen su propia librería de indicadores.

---

## 8. Integración MCP + Hono

### Paquetes

```bash
pnpm add @modelcontextprotocol/server @modelcontextprotocol/hono hono
```

La integración usa tres paquetes del ecosistema MCP v2:

- **`@modelcontextprotocol/server`** — `McpServer` y `WebStandardStreamableHTTPServerTransport`
- **`@modelcontextprotocol/hono`** — `createMcpHonoApp`, `localhostHostValidation`
- **`hono`** — framework HTTP

### Por qué esta combinación

`WebStandardStreamableHTTPServerTransport` usa Web Standard `Request`/`Response` — la misma API que Hono. Esto elimina cualquier necesidad de adaptadores o acceso a objetos raw de Node.js. El handler MCP queda:

```typescript
app.all('/mcp', c =>
  transport.handleRequest(c.req.raw, { parsedBody: c.get('parsedBody') })
);
```

`createMcpHonoApp()` configura automáticamente:
- Parsing del body JSON y exposición como `c.get('parsedBody')`
- Middleware base para requests MCP

`localhostHostValidation()` agrega protección contra DNS rebinding — recomendado para servidores que corren en localhost.

### Setup completo del servidor

```typescript
// src/server.ts
import { McpServer } from '@modelcontextprotocol/server';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/server';
import { createMcpHonoApp, localhostHostValidation } from '@modelcontextprotocol/hono';
import { serve } from '@hono/node-server';
import { registerGenerateChart } from './tools/generate-chart.js';
import { registerAnalyzePine } from './tools/analyze-pine.js';

const server = new McpServer({
  name: 'vela-mcp',
  version: '1.0.0',
});

// Registrar herramientas
registerGenerateChart(server);
registerAnalyzePine(server);

// Transporte stateless (sin sesiones persistentes)
const transport = new WebStandardStreamableHTTPServerTransport({
  sessionIdGenerator: undefined,
});

await server.connect(transport);

// Hono app con defaults MCP
const app = createMcpHonoApp();

// Protección DNS rebinding (recomendado en localhost)
app.use('*', localhostHostValidation());

// Endpoint MCP principal
app.all('/mcp', c =>
  transport.handleRequest(c.req.raw, { parsedBody: c.get('parsedBody') })
);

// Health check
app.get('/health', c => c.json({ status: 'ok', version: '1.0.0' }));

serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 3100) });
```

### Configuración del cliente MCP

```json
{
  "mcpServers": {
    "chart-server": {
      "type": "http",
      "url": "http://localhost:3100/mcp"
    }
  }
}
```

### `sessionIdGenerator: undefined`

El transporte se configura en modo **stateless** — sin sesiones persistentes entre requests. Es el modo correcto para este servidor porque:

- No hay estado que preservar entre llamadas (cada request es independiente)
- Múltiples agentes pueden conectarse sin conflictos
- No requiere cleanup de sesiones ni manejo de timeouts

---

## 9. Estructura del proyecto

```
vela-mcp/
│
├── src/
│   ├── server.ts                  ← Entry point: Hono app + MCP setup
│   ├── types.ts                   ← CandlestickData, SeriesInput, Signal, ChartConfig
│   ├── themes.ts                  ← ThemeStore: 6 built-ins + persistence (themes.json)
│   ├── indicators.ts              ← IndicatorStore: 8 built-ins + persistence (indicators.json)
│   │
│   ├── tools/
│   │   ├── generate-chart.ts      ← Tool: generate_chart (Modos A, B y C)
│   │   ├── analyze-pine.ts        ← Tool: analyze_pine_code
│   │   ├── manage-themes.ts       ← Tool: manage_themes
│   │   └── manage-indicators.ts   ← Tool: manage_indicators
│   │
│   ├── renderer/
│   │   └── html-renderer.ts       ← OHLCV + series → HTML (Lightweight Charts)
│   │
│   ├── pine/                      ← Modos B y C
│   │   ├── parser.ts              ← Pine Script → AST
│   │   ├── analyzer.ts            ← AST → IndicatorMetadata
│   │   ├── compiler.ts            ← TA functions + cache en memoria por hash
│   │   └── runtime.ts             ← Ejecuta indicador sobre OHLCV
│   │
│   ├── screenshot/                ← Solo si ENABLE_SCREENSHOTS=true
│   │   └── puppeteer.ts           ← Browser singleton lazy, HTML → PNG/JPG
│   │
│   └── storage/                   ← Solo si STORAGE_BACKEND != local
│       └── files-sdk.ts           ← Wrapper files-sdk (put, getUrl)
│
├── themes.json                    ← Persisted custom themes (auto-creado)
├── indicators.json                ← Persisted custom indicators (auto-creado)
├── docs/
│   └── architecture.md            ← Este documento
│
├── package.json
├── tsconfig.json
├── .env.example
└── README.md
```

### Variables de entorno

> La referencia vigente es `.env.example` (y la tabla del README). Algunas variables cloud de esta sección cambiaron de nombre o se sumaron (p. ej. `S3_ENDPOINT`, `R2_ENDPOINT`, `STORAGE_URL_EXPIRES_IN`).

```env
# Servidor
PORT=3100

# Stores persistentes
THEMES_PATH=./themes.json         # Ruta al JSON de temas custom
INDICATORS_PATH=./indicators.json # Ruta al JSON de indicadores custom

# Screenshots (deshabilitado por defecto)
ENABLE_SCREENSHOTS=false
PUPPETEER_EXECUTABLE_PATH=    # Opcional: Chrome/Chromium custom
PUPPETEER_TIMEOUT=30000       # ms para esperar render

# Storage
STORAGE_BACKEND=local         # local | r2 | s3 | gcs
STORAGE_PATH=./charts         # Solo para backend=local

# Cloudflare R2
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=
R2_PUBLIC_URL=

# AWS S3 / compatible
AWS_REGION=
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
S3_BUCKET=
S3_PUBLIC_URL=

# Google Cloud Storage
GCS_PROJECT_ID=
GCS_KEY_FILE=./gcs-key.json
GCS_BUCKET=
GCS_PUBLIC_URL=
```

### Scripts de pnpm

```json
{
  "scripts": {
    "dev":   "tsx watch src/server.ts",
    "start": "tsx src/server.ts",
    "build": "tsc --outDir dist",
    "prod":  "node dist/server.js"
  }
}
```

### Dependencias mínimas

```json
{
  "dependencies": {
    "@modelcontextprotocol/server": "^2.0.0",
    "@modelcontextprotocol/hono": "^2.0.0",
    "hono": "^4.0.0",
    "@hono/node-server": "^1.0.0",
    "zod": "^3.25.0",
    "pinets": "^0.1.34",
    "puppeteer": "^24.0.0",
    "files-sdk": "*"
  },
  "devDependencies": {
    "typescript": "^5.2.0",
    "tsx": "^4.0.0",
    "@types/node": "^20.0.0"
  }
}
```

> `pinets`, `puppeteer` y `files-sdk` pueden omitirse si sus features no se usan. El servidor funciona con solo las primeras 5 dependencias.

---

## 10. Consideraciones de performance

### Core del servidor (sin Puppeteer)

| Operación | Tiempo |
|---|---|
| `generate_chart` Modo A (solo HTML) | < 10ms |
| `generate_chart` Modo B, cache hit | < 15ms |
| `generate_chart` Modo B, cache miss | ~100ms |
| `analyze_pine_code` | < 10ms |
| **RAM idle (sin Puppeteer)** | **~40MB** |

### Con screenshots activos (Puppeteer)

| Operación | Tiempo |
|---|---|
| Primer request (init browser) | ~15–20s |
| Requests posteriores | ~3–6s |
| **RAM adicional (browser activo)** | **~100MB** |

### Patrón browser singleton

```typescript
let browser: Browser | null = null;

async function getBrowser(): Promise<Browser> {
  if (!browser) {
    browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
  }
  return browser;
}

process.on('SIGTERM', async () => {
  await browser?.close();
  process.exit(0);
});
```

### Concurrencia

- **Requests HTML:** completamente concurrentes, sin bloqueos
- **Requests con imagen:** el mismo browser singleton sirve múltiples pages en paralelo; para alta concurrencia usar `p-queue` con `concurrency: 2–4` para limitar renders simultáneos de canvas

### Idle timer (opcional)

Cerrar el browser tras inactividad para reducir RAM en idle:

```typescript
let idleTimer: NodeJS.Timeout;

function resetIdleTimer() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(async () => {
    await browser?.close();
    browser = null;
  }, 5 * 60 * 1000); // 5 minutos
}
```

---

*Documento actualizado · Stack: MCP SDK v2 + @modelcontextprotocol/hono + Hono*
