# AGENTS.md — vela-mcp

Servidor MCP (TypeScript, Node 22.9+, pnpm) que genera gráficos HTML con TradingView Lightweight Charts v5. Puerto 3100, solo HTTP.

## Comandos

```bash
pnpm install --frozen-lockfile
pnpm typecheck && pnpm build
pnpm start                # servidor (carga .env si existe)
pnpm smoke                # prueba de humo; requiere el servidor en marcha
pnpm examples             # regenera examples/*.html; requiere el servidor en marcha
pnpm audit:osv            # OSV-Scanner
```

Liberar el puerto: `fuser -k 3100/tcp` (nunca `pkill -f`). Sin Chrome ni S3: `ENABLE_SCREENSHOTS=false`.

## Estructura

`src/server.ts` (HTTP y seguridad), `src/tools/` (4 herramientas), `src/renderer/` (HTML), `src/pine/` (intérprete Pine propio), `src/themes.ts` y `src/indicators.ts` (almacenes; defaults en `data/defaults/`, datos del usuario en `VELA_DATA_DIR`, ignorado), `src/screenshot/`, `src/storage/`. Detalle en `docs/architecture.md`.

## Reglas

- Todo dato de usuario que llegue al HTML pasa por `src/utils/sanitize.ts` (`escapeHtml`, `jsString`, `safeJson`, `safeColor`). No interpolar valores crudos en plantillas.
- No introducir `eval`, `new Function` ni `vm`: los indicadores son Pine interpretado, no JavaScript.
- Los límites de entrada están en `src/tools/generate-chart.ts` y en los esquemas de temas e indicadores.
- No commitear `.env` ni `data/user/`. Las claves de `.env.example` son de ejemplo del Garage local.
- Escucha en `127.0.0.1` por defecto; fuera de loopback exige `MCP_AUTH_TOKEN`.
- Cambios de comportamiento o interfaces: actualizar `docs/architecture.md` y `docs/context.md`. Decisiones de arquitectura: ADR en `docs/adr/`.

## Documentación

Índice en `docs/README.md`.
