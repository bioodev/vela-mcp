# Límites

- Proyecto personal sin versiones publicadas. La interfaz MCP puede cambiar.
- El intérprete de Pine cubre un subconjunto de Pine v5, no el runtime de TradingView. No admite funciones de usuario (`=>`), bucles, `switch`, arrays, `request.*` (otros símbolos o marcos temporales), estrategias ni dibujos (`line`, `label`, `box`, `table`). Lo que no está en la lista blanca da error con su línea, no se ignora. Hay diferencias menores de cálculo, por ejemplo `ta.vwap` reinicia por día UTC y no por sesión de mercado. Lista completa en [referencia-pine.md](referencia-pine.md#diferencias-con-pine-real).
- Los dibujos son estáticos: salen de la llamada y no se pueden mover ni editar en el navegador. Pendiente: dibujos interactivos y los objetos de dibujo de Pine (`line.new`, `box.new`, `label.new`), que hoy se sustituyen por `drawings`.
- Solo transporte HTTP, sin sesiones, autenticación por usuario ni notificaciones del servidor.
- Los HTML cargan la librería de gráficos desde unpkg (con integridad SRI): hace falta red al abrirlos.
- GCS no se probó contra un bucket real. S3 y R2 se probaron con Garage local.
- Los temas e indicadores por defecto de `data/defaults/` son de solo lectura (se pueden sobrescribir con `upsert`, no borrar). Los propios se guardan en un archivo JSON local, sin bloqueo entre procesos: una sola instancia del servidor por carpeta de datos.
- **Pendiente (planificado):** backtest determinista para agentes y separación en `vela-core` + servidor; ver [plan](plans/2026-12-31-plan-desacople-y-backtest.md) y [ADR 0004](adr/0004-desacople-vela-core-y-plataforma.md).
