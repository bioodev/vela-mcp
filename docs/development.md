# Desarrollo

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
- `docs/`: documentación (ver [README.md](README.md)).
- `examples/`: HTML de muestra, generados con `pnpm examples` y `pnpm gallery` (`examples/galeria/`) con el servidor en marcha. No los edites a mano.

## Pruebas

```bash
pnpm typecheck
pnpm build
pnpm test               # 84 pruebas unitarias (intérprete de Pine, dibujos y operaciones)
pnpm start &            # en otra terminal
pnpm smoke              # 38 comprobaciones contra el servidor en marcha
pnpm gallery            # regenera la galería y sus capturas (necesita Chrome)
```

`pnpm test` usa `node --test` con tsx: lenguaje (aritmética, historial, `var`/`:=`, `if`/`else`, ternarios), inputs, cada función `ta.*` contra su fórmula, Supertrend, SAR y DMI contra su versión en Pine ejecutada por el propio intérprete, salidas, errores con número de línea y límites. `tests/drawings.test.ts` cubre los esquemas de `drawings` y `trades` (casos válidos, errores y límites), el cálculo de R:R, P&L y resumen, y el escape de textos maliciosos.

`pnpm smoke` recorre las herramientas por MCP: modos A, B y C, CSV, varias series, curva, opciones, los 17 indicadores, `inputs`, errores de Pine, dibujos y operaciones (con sus errores de validación) y el CRUD de temas e indicadores. Variables: `MCP_URL`, `SMOKE_OUT=./out` (guarda los HTML) y `SMOKE_SCREENSHOT=true`.

Seguridad: `pnpm audit:osv` ejecuta OSV-Scanner (hay un workflow en `.github/workflows/osv-scanner.yml`). Resultados en [analisis/](analisis/).
