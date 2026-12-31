# Referencia del intérprete de Pine

vela-mcp ejecuta indicadores escritos en un **subconjunto de Pine Script v5** con un intérprete propio (`src/pine/`). No es el runtime de TradingView: cubre lo necesario para indicadores de una sola serie de velas y rechaza con un error claro todo lo demás.

## Cómo se ejecuta

1. `expr.ts` convierte el código en un AST (lexer y parser propios). Las líneas con paréntesis abiertos, o que terminan o empiezan con un operador, se unen en una sola sentencia; los bloques `if`/`else` se delimitan por sangría.
2. `interp.ts` traduce el AST a clausuras de TypeScript y valida cada identificador y cada función contra una lista blanca. No genera código fuente: no hay `eval`, `new Function` ni `vm`.
3. El programa se ejecuta **barra por barra**, como en Pine. Cada variable es una serie con historial completo (`x[1]` es el valor de `x` al cerrar la barra anterior), `var` conserva el valor entre barras y cada llamada a `ta.*` guarda su propio estado por sitio de llamada.
4. `visuals.ts` convierte las salidas (`plot`, `fill`, `plotshape`…) en series y elementos visuales para Lightweight Charts.

## Estructura mínima

```pine
//@version=5
indicator("Mi indicador", overlay=false)
len = input.int(14, "Longitud", minval=1)
plot(ta.rsi(close, len), "RSI", color=color.purple)
```

- `//@version=5` es obligatorio (se acepta `6`).
- `indicator()` es obligatorio, una sola vez, con título constante. `overlay=true` dibuja sobre las velas; si no, en un panel aparte. `shorttitle` se usa en la leyenda.
- Hace falta al menos una salida (`plot`, `plotshape`, `bgcolor` o `barcolor`).

## Gramática soportada

```
sentencia   := declaración | reasignación | tupla | if | expresión
declaración := ["var" | "varip"] [tipo] nombre "=" expresión
reasignación:= nombre (":=" | "+=" | "-=" | "*=" | "/=") expresión
tupla       := "[" nombre ("," nombre)* "]" "=" llamada
if          := "if" expresión NL bloque ["else if" expresión NL bloque]* ["else" NL bloque]
bloque      := sentencias con más sangría que el if (4 espacios recomendados)
expresión   := ternario
ternario    := or ["?" expresión ":" expresión]
or / and    := ... "or" ... / ... "and" ...
not         := "not" not | comparación        (== != < > <= >=)
aritmética  := + - * / %   (con la precedencia habitual), - unario
postfijo    := primario ("[" expresión "]")*  (historial)
primario    := número | "cadena" | true | false | #RRGGBB[AA] | nombre | llamada | "(" expresión ")"
llamada     := nombre "(" [posicionales] [nombre "=" expresión, ...] ")"
```

- `tipo` puede ser `int`, `float`, `bool`, `string`, `color` (y los calificadores `series`, `simple`, `const`); se acepta y se ignora.
- `var x = …` evalúa el inicializador solo la primera vez; `:=` reasigna una variable ya declarada. Redeclarar en el mismo ámbito es un error.
- Las variables declaradas dentro de un bloque `if` solo existen dentro de él.
- `and` y `or` evalúan siempre ambos lados (así el estado de las `ta.*` se actualiza en todas las barras); el ternario evalúa solo la rama elegida.
- El historial funciona sobre variables, series integradas y expresiones: `close[2]`, `x[1]`, `(close + open)[1]`, `ta.sma(close, 5)[1]`.
- No existe `if` como expresión (`x = if …`): usa el ternario.

## Valores

| Tipo | Representación |
|---|---|
| número | `float` de JavaScript. `na` es NaN; cualquier operación con `na` da `na` |
| booleano | `true` / `false`; en condiciones, un número distinto de 0 y de `na` cuenta como verdadero |
| cadena | solo para títulos, textos y fuentes (`+` concatena, máx. 1 000 caracteres) |
| color | `#rrggbb`, `#rrggbbaa`, `color.<nombre>`, `color.new(c, transp)`, `color.rgb(r, g, b, transp)`, `color.from_gradient(…)`; `na` como color oculta ese tramo |

Variables integradas: `open`, `high`, `low`, `close`, `volume`, `hl2`, `hlc3`, `ohlc4`, `hlcc4`, `bar_index`, `last_bar_index`, `time` (ms), `na`, `ta.tr`, `ta.vwap` (VWAP diario de `hlc3`) y `ta.obv`.

Constantes: `color.{aqua, black, blue, fuchsia, gray, green, lime, maroon, navy, olive, orange, purple, red, silver, teal, white, yellow}`, `plot.style_*`, `shape.*`, `location.*`, `size.*`, `hline.style_*`, `line.style_*`, `display.*`, `format.*`, `scale.*`, `math.pi`, `math.e`, `math.phi`.

## Funciones

Los argumentos se pasan por posición o por nombre, con los nombres de Pine (`ta.sma(source=close, length=20)`). Un argumento desconocido, de más o que falte es un error.

### `ta.*`

| Función | Devuelve | Notas |
|---|---|---|
| `ta.sma(source, length)` | serie | media simple; `na` si hay `na` en la ventana |
| `ta.ema(source, length)` | serie | α = 2/(n+1), arranca en el primer valor |
| `ta.rma(source, length)` | serie | media de Wilder, α = 1/n, arranca con la SMA |
| `ta.wma(source, length)` | serie | pesos 1…n |
| `ta.vwma(source, length)` | serie | SMA de `source × volume` / SMA de `volume` |
| `ta.rsi(source, length)` | serie | RMA de subidas y bajadas |
| `ta.macd(source, fastlen, slowlen, siglen)` | `[macd, señal, histograma]` | EMAs |
| `ta.stdev(source, length, biased=true)` | serie | poblacional por defecto |
| `ta.bb(series, length, mult)` | `[media, superior, inferior]` | orden de Pine v5 |
| `ta.kc(series, length, mult, useTrueRange=true)` | `[media, superior, inferior]` | EMA del precio y del rango |
| `ta.atr(length)` | serie | RMA del True Range |
| `ta.tr(handle_na=false)` / `ta.tr` | serie | la variable `ta.tr` vale `high - low` en la primera barra |
| `ta.highest(source, length)` / `ta.highest(length)` | serie | la forma corta usa `high` |
| `ta.lowest(source, length)` / `ta.lowest(length)` | serie | la forma corta usa `low` |
| `ta.change(source, length=1)`, `ta.mom(source, length)` | serie | diferencia con `length` barras atrás |
| `ta.roc(source, length)` | serie | en % |
| `ta.linreg(source, length, offset=0)` | serie | regresión lineal por mínimos cuadrados |
| `ta.cci(source, length)` | serie | desviación media, constante 0,015 |
| `ta.stoch(source, high, low, length)` | serie | %K sin suavizar |
| `ta.dmi(diLength, adxSmoothing)` | `[+DI, −DI, ADX]` | |
| `ta.supertrend(factor, atrPeriod)` | `[línea, dirección]` | dirección −1 = alcista, 1 = bajista; `na` durante el calentamiento del ATR |
| `ta.sar(start, inc, max)` | serie | Parabolic SAR de Wilder |
| `ta.vwap(source)` | serie | se reinicia cada día UTC |
| `ta.vwap(source, anchor)` | serie | se reinicia cuando `anchor` es verdadero; `false` = acumulado |
| `ta.vwap(source, anchor, stdev_mult)` | `[vwap, superior, inferior]` | bandas de desviación típica ponderada por volumen |
| `ta.crossover(a, b)`, `ta.crossunder(a, b)`, `ta.cross(a, b)` | bool | |
| `ta.valuewhen(condition, source, occurrence)` | serie | |
| `ta.barssince(condition)` | serie | `na` hasta la primera vez |
| `ta.cum(source)` | serie | suma acumulada |

Las longitudes deben estar entre 1 y 5 000.

### `math.*` y otras

| Función | Notas |
|---|---|
| `math.abs`, `math.sqrt`, `math.log`, `math.log10`, `math.exp`, `math.floor`, `math.ceil`, `math.sign` | un argumento |
| `math.pow(base, exponent)`, `math.round(number, precision?)` | |
| `math.max(…)`, `math.min(…)`, `math.avg(…)` | de 1 a 10 argumentos |
| `math.sum(source, length)` | suma móvil |
| `na(x)`, `nz(x, replacement=0)`, `fixnan(x)` | |
| `int(x)`, `float(x)`, `str.tostring(x)` | |
| `timeframe.change("D" \| "W" \| "M" \| "Y")` | verdadero en la primera barra de cada periodo (UTC) |
| `color.new`, `color.rgb`, `color.from_gradient` | |

### Inputs

`input(defval, title)`, `input.int`, `input.float`, `input.bool`, `input.string`, `input.source` y `input.color`, con `minval`/`maxval` opcionales. El valor por defecto debe ser constante. Desde el cliente MCP se sobrescriben con `inputs`, por **nombre de variable** o por **título**:

```json
{ "indicatorName": "supertrend", "inputs": { "atrPeriod": 7, "Factor": 2.5 } }
```

Las claves desconocidas, los tipos incorrectos y los valores fuera de `minval`/`maxval` se rechazan. `input.source` acepta `open`, `high`, `low`, `close`, `volume`, `hl2`, `hlc3`, `ohlc4` o `hlcc4`. `options=[…]` no está soportado.

## Salidas

Solo en el ámbito global (no dentro de un `if`), hasta 64 de cada tipo.

| Función | Soporte |
|---|---|
| `plot(series, title, color, linewidth, style, trackprice, histbase, offset, join, editable, show_last, display, format, precision, force_overlay, linestyle)` | estilos `line`/`linebr` (los `na` cortan la línea), `stepline`, `histogram`/`columns`, `circles`/`cross` (puntos), `area`/`areabr`; color por barra; `offset` positivo añade barras futuras (nube de Ichimoku) y negativo desplaza hacia atrás; `display=display.none` oculta la serie pero permite usarla en `fill()`; `linestyle` (extensión) dibuja la línea discontinua o punteada |
| `hline(price, title, color, linestyle, linewidth)` | línea de precio con etiqueta en el eje |
| `fill(plot1, plot2, color, title)` o `fill(hline1, hline2, color)` | relleno entre dos curvas con color por barra; `na` como color deja el tramo vacío |
| `plotshape(series, title, style, location, color, offset, text, textcolor, size, force_overlay)` | marcador cuando `series` es verdadero (o un número no `na`); `location.abovebar`/`belowbar`/`top`/`bottom` respecto a la vela, `absolute` en el precio de `series`; triángulos, flechas y etiquetas se dibujan como flechas; `circle`, `cross`, `xcross` como círculos; `square`, `diamond`, `flag` como cuadrados; `force_overlay=true` lo lleva al gráfico de precio |
| `bgcolor(color, offset, force_overlay)` | fondo por barra del panel |
| `barcolor(color, offset)` | color de las velas |
| `alertcondition(…)` | se acepta y se ignora |

`textcolor` se ignora (el texto toma el color del marcador).

### Señales

La respuesta de `generate_chart` incluye `signals`. Cada `plotshape` con forma hacia arriba (`triangleup`, `arrowup`, `labelup`) produce señales `BUY` y con forma hacia abajo, `SELL`. Si el script no tiene `plotshape`, se mantienen las señales heredadas: RSI que cruza 30/70 (si hay una variable global `x = ta.rsi(…)`) y cruce MACD/señal (si hay `[a, b, c] = ta.macd(…)`).

## Límites

| Límite | Valor |
|---|---|
| Tamaño del código | 50 000 caracteres |
| Sentencias (incluidas las de bloques) | 500 |
| Nodos del AST | 20 000 |
| Anidamiento de expresiones / de bloques `if` | 64 / 16 |
| Tokens por sentencia | 2 000 |
| Índice de historial y longitudes de `ta.*` | 0–5 000 / 1–5 000 |
| Presupuesto de ejecución | 300 millones de operaciones (nodos × barras + trabajo de ventanas) |
| Tiempo máximo | 8 s |
| Salidas por tipo | 64 |

Todos los errores de sintaxis y de ejecución llevan el número de línea: `Línea 7: identificador desconocido "foo"`.

## Diferencias con Pine real

- **No soportado**: funciones de usuario (`f(x) => …`), `for`/`while`, `switch`, `if` como expresión, arrays, matrices y mapas, `type`/`method`/`import`, `request.security` y otros `request.*`, `strategy.*`, dibujos (`line.*`, `label.*`, `box.*`, `table.*`, `polyline.*`; pendiente: mapearlos a la capa de `drawings` de `generate_chart`, que ya los cubre desde la llamada, ver [ADR 0002](adr/0002-dibujos-con-primitives.md)), `plotchar`, `plotcandle`, `plotbar`, rellenos con degradado de `fill()`, `options=[…]` en los inputs y variables de sesión o calendario (`dayofweek`, `session.*`…).
- **Una sola serie de velas**: no hay otros símbolos ni marcos temporales.
- **Tipos laxos**: no hay comprobación de tipos `simple`/`series`; un booleano en aritmética vale 0 o 1.
- **`and`/`or` no son perezosos** (en Pine v6 sí).
- **`ta.ema`** arranca en el primer valor (como el código de referencia de la documentación de Pine) y **`ta.tr`** usado como variable vale `high - low` en la primera barra.
- **Sesiones**: `ta.vwap` y `timeframe.change` usan días UTC, no la sesión del mercado.
- **Colores**: el texto de `plotshape` usa el color del marcador; `size` es aproximado.
- Los `plot` de un indicador sin `overlay` comparten un único panel.

## Ejemplos de llamada MCP

Indicador incluido con un input cambiado:

```json
{
  "name": "generate_chart",
  "arguments": {
    "symbol": "BTC/USDT", "timeframe": "1d",
    "ohlcv": [{ "time": 1704067200, "open": 42000, "high": 42800, "low": 41500, "close": 42500, "volume": 1200 }],
    "indicatorName": "ichimoku",
    "inputs": { "Desplazamiento": 30 },
    "options": { "theme": "vela-dark" }
  }
}
```

Código propio con estado entre barras, bloque `if`, relleno y marcadores:

```json
{
  "name": "generate_chart",
  "arguments": {
    "symbol": "ETH/USDT", "timeframe": "4h",
    "ohlcv": [],
    "pinetsCode": "//@version=5\nindicator(\"Racha alcista\", overlay=true)\nvar int streak = 0\nif close > open\n    streak := streak + 1\nelse\n    streak := 0\nfast = plot(ta.ema(close, 9), \"EMA 9\", color=streak >= 3 ? color.lime : color.gray, linewidth=2)\nslow = plot(ta.ema(close, 21), \"EMA 21\", color=color.orange)\nfill(fast, slow, color=color.new(color.blue, 85))\nplotshape(streak == 3, \"Racha de 3\", shape.triangleup, location.belowbar, color.lime, text=\"3\")"
  }
}
```

(`ohlcv` vacío solo por brevedad: hacen falta velas reales.) Para validar el código sin datos, usa `analyze_pine_code` con el mismo `pinetsCode`: devuelve los plots, los inputs, las funciones usadas y los errores con su línea.
