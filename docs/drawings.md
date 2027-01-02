# Dibujos y operaciones

`generate_chart` acepta, en gráficos de velas, dos listas que se dibujan sobre el panel de precio. Las coordenadas son tiempo (como las velas: UNIX en segundos o milisegundos, o fecha ISO) y precio. Los dibujos siguen el zoom, el desplazamiento y los colores del tema, y la escala de precio se amplía para incluirlos.

- `drawings` (hasta 200): `hline` (línea de precio con etiqueta en el eje), `trendline` (con `extend` `right` o `both`), `rect`/`zone` (zonas de oferta o demanda, rangos), `fib` (retroceso con niveles configurables), `label`/`note` (texto anclado) y `marker` (marcador nativo en una vela).
- `trades` (hasta 500): `{ side, entry:{time,price}, exit?, stopLoss?, takeProfit?, qty?, label? }`. Dibuja flechas de entrada y salida, una caja de posición con la zona de TP (verde) y la de SL (roja), el R:R (`R:R 1:2.5`) y la distancia en % de TP y SL, y, si hay salida, una línea entrada→salida coloreada por resultado con el P&L en %, absoluto (con `qty`) y en R. Se valida que el SL y el TP estén del lado correcto y que la salida sea posterior a la entrada.
- `options.locale` (`"es"` por defecto, o `"en"`) fija el idioma de los textos que genera el sistema (recuadro de resumen, «Salida», «Largo»/«Corto», botón de descarga) y el formato numérico: coma decimal en `es` y punto en `en`, tanto en las etiquetas como en el eje de precio, sin separador de miles. Los textos que pasas tú (`label`, títulos, nombres de series) no se traducen.
- `options.tradeSummary: true` añade un recuadro con nº de operaciones, ganadoras y perdedoras, % de acierto, P&L total y R promedio. La respuesta incluye además las estadísticas de cada operación (`trades`) y el resumen (`tradeSummary`).

```json
{
  "symbol": "BTC/USDT", "timeframe": "1d", "ohlcv": [...],
  "drawings": [
    { "type": "hline", "price": 87.89, "label": "Resistencia", "style": "dashed" },
    { "type": "fib", "from": { "time": "2024-01-26", "price": 53.12 }, "to": { "time": "2024-03-21", "price": 87.89 } }
  ],
  "trades": [
    { "side": "long", "entry": { "time": "2024-02-02", "price": 84.22 }, "exit": { "time": "2024-02-15", "price": 99.04 }, "stopLoss": 78.29, "takeProfit": 99.04, "qty": 100 }
  ],
  "options": { "tradeSummary": true }
}
```

`hline` y `marker` usan las líneas de precio y los marcadores nativos de Lightweight Charts; el resto se pinta con un *primitive* de serie (código fijo del HTML que recibe los datos como JSON escapado). Los textos se limitan a 80 caracteres y se pintan en el canvas como texto, nunca como HTML. Referencia completa en [referencia-herramientas.md](referencia-herramientas.md#drawings-and-trades) y decisión en [ADR 0002](adr/0002-dibujos-con-primitives.md).
