# AGENTS.md — vela-mcp

Servidor MCP (TypeScript, Node 22.9+, pnpm) que genera gráficos HTML con TradingView Lightweight Charts v5. Puerto 3100, solo HTTP.

## Comandos

```bash
pnpm install --frozen-lockfile
pnpm typecheck && pnpm build
pnpm test                 # pruebas unitarias: intérprete de Pine, dibujos y operaciones (node --test + tsx)
pnpm start                # servidor (carga .env si existe)
pnpm smoke                # prueba de humo; requiere el servidor en marcha
pnpm examples             # regenera examples/*.html; requiere el servidor en marcha
pnpm gallery              # regenera examples/galeria/*.html y docs/img/galeria/*.png; servidor en marcha y Chrome
node scripts/capture.mjs <in.html> <out.png>   # captura 1280×720 (docs/img/*.png)
pnpm audit:osv            # OSV-Scanner
```

Liberar el puerto: `fuser -k 3100/tcp` (nunca `pkill -f`). Sin Chrome ni S3: `ENABLE_SCREENSHOTS=false`.

## Estructura

`src/server.ts` (HTTP y seguridad), `src/tools/` (4 herramientas), `src/renderer/` (HTML; `drawings-script.ts` pinta dibujos y operaciones), `src/drawings/` (esquemas y cálculo de `drawings`/`trades`), `src/pine/` (intérprete Pine por AST: `expr`, `interp`, `ta`, `visuals`; ver `docs/referencia-pine.md`), `src/themes.ts` y `src/indicators.ts` (almacenes; defaults en `data/defaults/`, datos del usuario en `VELA_DATA_DIR`, ignorado), `src/screenshot/`, `src/storage/`. Detalle en `docs/architecture.md`.

## Reglas

- Todo dato de usuario que llegue al HTML pasa por `src/utils/sanitize.ts` (`escapeHtml`, `jsString`, `safeJson`, `safeColor`). No interpolar valores crudos en plantillas.
- Dibujos y operaciones: el HTML solo pinta; validación, cálculos y textos se hacen en `src/drawings/` (con pruebas en `tests/drawings.test.ts`). Los textos pasan por `cleanText` y viajan en `safeJson`; en el canvas se pintan con `fillText`, nunca como HTML.
- No introducir `eval`, `new Function` ni `vm`: los indicadores son Pine interpretado, no JavaScript. Funciones nuevas de Pine: clase en `src/pine/ta.ts`, entrada en `FUNCS` de `interp.ts` y prueba en `tests/pine.test.ts`.
- Tras cambiar el renderer o los indicadores, mira las capturas de `pnpm gallery`.
- Los límites de entrada están en `src/tools/generate-chart.ts`, `src/drawings/schema.ts` y en los esquemas de temas e indicadores.
- No commitear `.env` ni `data/user/`. Las claves de `.env.example` son de ejemplo del Garage local.
- Escucha en `127.0.0.1` por defecto; fuera de loopback exige `MCP_AUTH_TOKEN`.
- Cambios de comportamiento o interfaces: actualizar `docs/architecture.md` y `docs/context.md`. Decisiones de arquitectura: ADR en `docs/adr/`.

## Documentación

Índice en `docs/README.md`.
