# Backtest automatizado para agentes de IA: requisitos y aplicación a vela-mcp

- **Fecha:** 2026-12-31
- **Uso:** insumo del [plan pendiente](../plans/2026-12-31-plan-desacople-y-backtest.md) y del [ADR 0004](../adr/0004-desacople-vela-core-y-la plataforma privada.md).
- **Nota:** resumen de fuentes aportadas por el autor más prácticas habituales; las fuentes no se
  verificaron una por una.

## Requisitos del motor

- **Datos verificados** antes de usarlos (p. ej. AutoBacktest valida datos con un agente recuperador).
- **Simulación evento a evento**: inicio y luego barra por barra; el bot decide, el motor ejecuta,
  sigue posiciones y calcula el P&L.
- **Costos realistas**: comisión y slippage (ejemplo: 0,1 % y 0,05 %).
- **Ejecución tipo broker**: margen, posiciones de varias patas y ejecución en la sesión siguiente a
  la señal.
- **Métricas estándar**: Sharpe, Sortino, Calmar, drawdown, rotación y volatilidad realizada.

## Controles contra sesgos

- **Walk-forward**: entrenamiento, validación (hiperparámetros y estabilidad) y prueba usada una vez.
- **Aislamiento de la ventana de evaluación**: solo el evaluador accede a esos retornos.
- **Anti look-ahead**: nada posterior a t influye en la decisión; repetición idempotente; sin cruces
  con información futura.
- **Múltiples pruebas**: controlar falsos descubrimientos al probar muchas estrategias (pruebas
  «anytime-valid», Sharpe deflactado).
- **Memoria del LLM**: reglas fijas escritas una vez y ejecutadas por un programa, u ocultar activo,
  fechas y nivel de precios (solo retornos).

## Requisitos para agentes

- Herramientas **deterministas** detrás de la orquestación; salidas filtradas antes de volver al LLM.
- **Interfaz estructurada** JSON y resultados versionados (`results_v{N}.json`).
- **Resúmenes compactos**: métricas escalares y validación, no todas las operaciones en el contexto.
- **Trazabilidad**: señales, órdenes, decisiones y memoria de experimentos.
- **Monitoreo** del contexto entregado, acciones y valor de la cuenta paso a paso.
- Flujo **investigación → backtest → paper → real**, con controles de riesgo antes de ejecutar.

## Aplicación

| Requisito | Dónde | Fase |
|---|---|---|
| Evento a evento, anti look-ahead (fill en la barra siguiente), idempotencia | vela-core | F1 |
| Comisión y slippage, métricas estándar, resumen JSON compacto | vela-core / vela-mcp | F1 |
| Walk-forward, múltiples pruebas, anonimización, resultados versionados | vela-core | F4 |
| Datos verificados, paper trading, broker real, monitoreo en vivo, multiagente | la plataforma privada / cliente | F2–F3 o fuera de alcance |

## Fuentes citadas

- arXiv: 2605.17937, 2609.33470, 2611.24845, 2512.02227, 2612.17914
- ACM: doi 10.1145/3858063.3858759
- github.com/ZulferDev/backtest-go — docs/AI_AGENT_GUIDE.md
