# Auditoría de seguridad — 2026-12-31

Alcance: todo el código de `src/`, `docker-compose.yml`, `scripts/` y la configuración de ejemplo. Revisión manual del código y pruebas dirigidas contra el servidor en marcha. Estado: los hallazgos críticos y altos están corregidos.

## Resumen

| # | Hallazgo | Severidad | Estado |
|---|---|---|---|
| 1 | El servidor escuchaba en todas las interfaces (`serve()` sin `hostname`) | Alta | Corregido |
| 2 | Sin autenticación en `/mcp` | Alta si se expone | Corregido (token opcional; obligatorio fuera de loopback) |
| 3 | Sin validación de `Origin`; `Host` solo en loopback y tras parsear el cuerpo | Media | Corregido |
| 4 | XSS: `symbol`, `timeframe` y colores se insertaban crudos en HTML y en literales JS | Alta | Corregido |
| 5 | JSON embebido sin escapar `</script>`, `<!--` ni U+2028/2029 | Alta | Corregido |
| 6 | Puppeteer con `--no-sandbox` siempre y sin restricción de red (SSRF) | Alta | Corregido |
| 7 | Sin límites de tamaño en series, texto, código Pine ni cuerpo HTTP | Media (DoS) | Corregido |
| 8 | Prototype pollution y `constructor` en los almacenes (`custom[name]`, `name in BUILT_IN`) | Media | Corregido |
| 9 | Librería de gráficos desde CDN sin integridad (SRI) | Media | Corregido |
| 10 | Garage publicaba el puerto S3 en `0.0.0.0` | Media | Corregido |
| 11 | Dependencia `pinets` sin uso en el árbol de producción | Baja | Eliminada |
| 12 | Vulnerabilidades en dependencias (55 avisos OSV) | Alta | Corregido, 0 avisos |
| 13 | Claves de ejemplo del Garage en `.env.example` | Informativa | Documentado, falso positivo de gitleaks |

## Detalle

### Transporte HTTP

- Antes: `serve({ port })` enlaza en todas las interfaces. Ahora `HOST` vale `127.0.0.1` por defecto.
- Si `HOST` no es loopback y no hay `MCP_AUTH_TOKEN`, el proceso aborta al arrancar.
- Token: `Authorization: Bearer <token>` en `/mcp`. Se comparan los SHA-256 de ambos valores con `timingSafeEqual` (tiempo constante, sin filtrar la longitud). `/health` queda abierto y no expone datos sensibles.
- DNS rebinding: la validación de `Host` va antes que cualquier lectura del cuerpo (antes el parser JSON corría primero). En loopback acepta `localhost`, `127.0.0.1` y `[::1]`; fuera de él, `HOST` más `ALLOWED_HOSTS`.
- `Origin`: si el cliente lo envía, debe estar en `ALLOWED_ORIGINS` o, en loopback, ser un origen localhost. Los clientes MCP que no son navegadores no envían `Origin`.
- Cuerpo: límite de `MAX_BODY_BYTES` (10 MiB) con respuesta 413.
- Probado: `Origin: http://evil.example` da 403; `Host: evil.example` da 403; cuerpo de 11 MiB da 413; sin token 401, token erróneo 401, token correcto 200.
- Sigue sin haber TLS ni usuarios. Para exponerlo en red usa un proxy inverso con TLS.

### Indicadores y temas personalizados (CRUD)

- No hay RCE. El código de un indicador es Pine Script como texto: `src/pine` lo analiza con expresiones regulares y evalúa llamadas `ta.*` implementadas en TypeScript sobre arrays. No existe `eval`, `new Function`, `vm` ni `child_process` en `src/` (comprobado con grep).
- Inyección en el HTML: el código Pine no llega al HTML. Sí llegan nombres de plots y colores, que ahora se serializan con `safeJson` y los colores se validan.
- Los almacenes usaban objetos planos con `custom[name]` y `name in BUILT_IN`: un nombre como `__proto__` o `constructor` contaminaba el prototipo o devolvía funciones. Ahora usan objetos sin prototipo, `Object.hasOwn` y un patrón de nombre (`^[A-Za-z0-9][A-Za-z0-9 _.-]{0,63}$`, sin claves reservadas).
- Los colores de un tema se validan al crearlo (Zod) y otra vez al usarlo (por si el JSON en disco se editó a mano).
- Límites: código Pine 50 000 caracteres, descripción 500, nombre 64.
- Pruebas de carga: 50 000 velas con `squeeze` tardan alrededor de 1 s; un Pine patológico de 50 000 caracteres, 0,5 s. No se encontró ReDoS con esas entradas, pero los regex de `parser.ts` no se auditaron formalmente.

### HTML generado

- `symbol` y `timeframe` van a `<title>` y a la cabecera con `escapeHtml`, y a los literales JS con `jsString` (JSON con `<`, `>`, `&` y separadores de línea Unicode escapados).
- Todo el JSON embebido pasa por `safeJson`, que impide `</script>` y `<!--`.
- Colores (tema, overrides, series): validados con una lista restringida (hex, nombre CSS, `rgb()`/`hsl()` simples); si no cumplen se usa el valor por defecto.
- Probado: `</script><script>alert(1)</script>'"` en `symbol`, `timeframe` y el nombre de una serie no produce ninguna etiqueta `script` adicional.
- Persisten, por diseño, dos limitaciones: los HTML dependen de unpkg (ahora fijado con SRI) y los ejemplos de `examples/` eran archivos estáticos antiguos sin SRI (corregido: se regeneran con `pnpm examples`).

### Puppeteer

- Solo recibe HTML generado por el propio servidor con `setContent`; no navega a URLs del usuario.
- Antes lanzaba Chrome con `--no-sandbox` siempre. Ahora el sandbox queda activo; `PUPPETEER_NO_SANDBOX=true` lo desactiva solo si se pide (necesario como root o en algunos contenedores).
- Se interceptan las peticiones de la página: solo se permite la URL exacta de la librería de gráficos y `data:`, `blob:`, `about:blank`. Se aborta cualquier otra (`file://`, red interna, `169.254.169.254`). Con los datos escapados no hay forma de inyectar recursos; esto es defensa en profundidad.
- Límite de capturas simultáneas (`PUPPETEER_MAX_CONCURRENT`, 2) y tiempo máximo total de `2 × PUPPETEER_TIMEOUT`. El navegador se cierra tras 5 minutos de inactividad.
- Probado con Chrome 157 y sandbox activo: la captura funciona con las restricciones de red.

### Rutas de archivo

- `themes.json` e `indicators.json` (ahora en `VELA_DATA_DIR`, antes en la raíz) salen solo de variables de entorno del operador. Los nombres elegidos por el cliente son claves JSON y nunca forman parte de una ruta: no hay path traversal.
- Las imágenes usan `charts/<uuid v4>.<png|jpg>`, con UUID generado en el servidor; el cliente no controla el nombre.
- Las escrituras de los almacenes son síncronas y no atómicas. Si el proceso muere a mitad de una escritura el archivo puede quedar corrupto (se recarga como vacío). Riesgo de integridad bajo, no corregido.

### Almacenamiento S3, R2 y GCS

- Los objetos se suben sin ACL pública. `imageUrl` es una URL firmada con caducidad (`STORAGE_URL_EXPIRES_IN`) salvo que se configure `*_PUBLIC_URL`; en ese caso el bucket debe ser público a propósito.
- Los nombres son UUID v4 (122 bits aleatorios): no se pueden adivinar.
- Las credenciales se leen solo del entorno.
- `.env.example` contiene las claves de ejemplo del Garage local (`GK0123…` y `0123…`), idénticas a las de `scripts/garage-init.sh`. No son secretos. Gitleaks las marca como `generic-api-key`; los fingerprints están en `.gitleaksignore` con su explicación. Se dejaron porque cambiarlas rompería el flujo `pnpm storage:up`, y el `.env.example` lo advierte con un comentario.
- `docker-compose.yml`: el puerto S3 se publica solo en `127.0.0.1`; el `GARAGE_RPC_SECRET` por defecto es solo para desarrollo y se puede sobrescribir con variable de entorno.

### Límites de entrada (DoS)

Velas o puntos por serie: 50 000. Series por gráfico: 50. `ohlcvText`: 5 000 000 caracteres. Código Pine: 50 000 caracteres. Etiquetas: 200 caracteres. Cuerpo HTTP: 10 MiB. Ancho y alto de captura: 8192.

Una respuesta con 50 000 velas pesa unos 10 MB de HTML. Es el límite deliberado; para bajarlo, reduce `MAX_POINTS` en `src/tools/generate-chart.ts`.

### Dependencias

Ver [2026-12-31-osv-scanner.md](2026-12-31-osv-scanner.md): de 55 avisos a 0 con actualizaciones patch y minor.

## Pendientes y riesgos aceptados

- Sin TLS ni autenticación por usuario: usar proxy inverso si se expone.
- Un token único compartido; sin limitación de tasa. Una petición válida puede ocupar CPU hasta 1 s con series grandes.
- Escrituras no atómicas de los almacenes.
- Auditoría formal de los regex del parser Pine.
- El SDK MCP v2 está en alfa (`2.0.0-alpha.2`): vigilar sus avisos de seguridad.
