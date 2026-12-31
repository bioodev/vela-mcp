# 0001 — Intérprete de Pine por AST, barra por barra

## Estado

Accepted (2026-12-31).

## Contexto

El primer «intérprete» de Pine (`src/pine/parser.ts`, `runtime.ts`, `compiler.ts`) era un comparador de patrones con expresiones regulares: solo reconocía formas exactas como `x = ta.rsi(close, len)` y calculaba las series con funciones vectoriales. No evaluaba expresiones generales, historial `x[n]`, `var`/`:=`, ternarios ni estado recursivo, y lo que no reconocía lo ignoraba en silencio. Al compararlo con el nuevo intérprete aparecieron fallos en los propios indicadores incluidos: las bandas superior e inferior de `bollinger`, `ROC %` y `MACD scaled` salían vacías, y `ATR SMA` y `ROC SMA` usaban `close` en lugar de la serie indicada.

Queríamos ejecutar indicadores conocidos (Supertrend, Ichimoku, SAR…) escritos como en Pine, con colores por barra, rellenos y marcadores, sin abrir la puerta a ejecutar código arbitrario.

## Decisión

- Lexer y parser propios (`src/pine/expr.ts`) a un AST de datos, con bloques `if`/`else` por sangría.
- Evaluador (`src/pine/interp.ts`) que traduce el AST a clausuras de TypeScript y ejecuta el programa barra por barra. Cada variable guarda su historial completo; `var` conserva el valor entre barras; cada llamada a una función `ta.*` tiene estado propio por sitio de llamada, como en Pine.
- Librería `ta.*` nativa e incremental (`src/pine/ta.ts`), traducida de las fórmulas de referencia públicas de Pine v5.
- Lista blanca de identificadores, constantes y funciones con nombres de parámetros; cualquier otra cosa es un error con número de línea.
- Límites: tamaño de código, sentencias, nodos, anidamiento, historial, longitudes, presupuesto de operaciones (barras × coste) y tiempo máximo.
- Salidas (`plot`, `hline`, `fill`, `plotshape`, `bgcolor`, `barcolor`) convertidas en series y elementos visuales (`src/pine/visuals.ts`); el renderer dibuja `fill` y `bgcolor` como series personalizadas de Lightweight Charts.
- Se retira el runtime de regex. No queda como respaldo: el nuevo cubre todos los indicadores incluidos.

## Consecuencias

- Los indicadores incluidos dan los mismos números que antes donde el runtime viejo era correcto (diferencia 0 en `rsi`, `macd`, `sma`, `ema_cross`, `squeeze` y en las series correctas de `bollinger` y `rsi_macd_combo`, sobre 300 velas sintéticas).
- Cambios intencionados: `ta.atr` pasa a ser RMA del True Range, como en Pine (antes era SMA), y `ta.bb` devuelve `[media, superior, inferior]`, el orden de Pine v5 (antes `[superior, media, inferior]`; ningún indicador incluido lo usaba).
- Los scripts con funciones o identificadores no soportados fallan con un mensaje claro en vez de producir series vacías.
- Ejecutar barra por barra es más lento que el cálculo vectorial, pero 50 000 velas con un indicador típico tardan decenas de milisegundos y el presupuesto de operaciones acota el peor caso.
- Hay pruebas (`pnpm test`) para el lenguaje, cada función `ta.*`, las salidas, los errores y los límites. Supertrend, SAR y DMI nativos se comparan con su implementación en Pine ejecutada por el propio intérprete.

## Alternativas

- **Ampliar las expresiones regulares**: no escala a expresiones anidadas ni a estado entre barras.
- **Traducir Pine a JavaScript y ejecutarlo** (`new Function`, `vm`, aislados de V8): más rápido de escribir y de ejecutar, pero ejecuta código derivado de la entrada del usuario; descartado por seguridad.
- **Usar una librería externa de Pine**: las que existen ejecutan JavaScript generado o cubren menos; añadiría una dependencia grande a un servidor que hoy tiene pocas.
- **Evaluación vectorial sobre arrays completos**: sencilla para `ta.*`, pero no permite `var`, `:=` con historial propio ni `if` con estado.
