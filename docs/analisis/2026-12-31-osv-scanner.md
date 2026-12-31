# OSV-Scanner y pnpm audit — 2026-12-31

Comando: `osv-scanner scan source -r .` (también `pnpm audit:osv`) y `pnpm audit --prod`.

## Antes

- OSV-Scanner: 13 paquetes afectados, 55 vulnerabilidades (1 crítica, 15 altas, 33 medias, 6 bajas). Todas con versión corregida disponible.
- `pnpm audit`: 50 vulnerabilidades (5 bajas, 30 moderadas, 14 altas, 1 crítica).
- Paquetes: `hono`, `@hono/node-server`, `ws`, `zod` (4.4.3 y 3.25.76 transitiva), `body-parser`, `cross-spawn`, `fast-uri`, `ip-address`, `qs`, `@modelcontextprotocol/sdk` (transitiva de `files-sdk`) y `esbuild` (desarrollo).

## Acción

`pnpm update` dentro de los rangos semver existentes (solo patch y minor), sin saltos mayores:

| Paquete | Antes | Después |
|---|---|---|
| hono | 4.12.23 | 4.13.28 |
| @hono/node-server | 2.0.4 | 2.2.0 |
| zod | 4.4.3 | 4.6.7 |
| puppeteer | 25.1.0 | 25.19.0 |
| files-sdk | 2.6.0 | 2.6.2 |
| @cfworker/json-schema | 4.1.1 | 4.2.0 |
| tsx, @types/node | 4.22.3, 25.9.1 | 4.23.16, 25.9.13 |

Además se eliminó `pinets`, que figuraba como dependencia pero no se importa en ningún archivo (el intérprete de Pine es propio).

## Después

- OSV-Scanner: `No issues found`.
- `pnpm audit --prod`: `No known vulnerabilities found`.
- Verificación: `pnpm typecheck`, `pnpm build` y `pnpm smoke` (21 de 21) siguen en verde.

## Sin aplicar (cambios mayores, no urgentes)

Disponibles pero no necesarios: `hono` 5, `puppeteer` 26, `files-sdk` 3, `typescript` 7, `@types/node` 26. Se dejan para una revisión aparte.

## Automatización

`.github/workflows/osv-scanner.yml`: en push y semanal reporta sin fallar; en PR falla solo si la propuesta introduce vulnerabilidades nuevas; sube SARIF solo si el repositorio es público.
