// Código fijo del HTML que pinta `drawings` y `trades` con la API de primitives de Lightweight
// Charts v5 (ISeriesPrimitive). Los datos llegan como JSON escapado (`safeJson`) con índices
// lógicos de barra; aquí solo se convierten a píxeles en cada repintado (sigue zoom y scroll) y se
// leen los colores del tema de `chart.options()` en cada dibujo. Los textos se pintan con
// `fillText` (nunca como HTML). Ver docs/adr/0002-dibujos-con-primitives.md.
export const DRAWINGS_JS = String.raw`
  var VELA_FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  function vDash(ctx, style, w) {
    if (style === 'dashed') ctx.setLineDash([5 * Math.max(1, w * 0.8), 4 * Math.max(1, w * 0.8)]);
    else if (style === 'dotted') ctx.setLineDash([Math.max(1, w), 2.5 * Math.max(1, w)]);
    else ctx.setLineDash([]);
  }
  // Texto oscuro o claro según la luminancia del fondo (el canvas normaliza cualquier color CSS).
  function vTextOn(ctx, color) {
    ctx.fillStyle = '#000000'; ctx.fillStyle = color;
    var c = String(ctx.fillStyle), r, g, b, m;
    if ((m = /^#([0-9a-f]{6})/i.exec(c))) { var n = parseInt(m[1], 16); r = n >> 16; g = (n >> 8) & 255; b = n & 255; }
    else if ((m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c))) { r = +m[1]; g = +m[2]; b = +m[3]; }
    else return '#ffffff';
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#131722' : '#ffffff';
  }
  function vRound(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r); ctx.closePath();
  }
  // Etiqueta con fondo. align: left|center|right respecto a x; y es el centro vertical.
  // outline: borde de ese color (fondo del tema y texto normal, para etiquetas secundarias).
  function vPill(ctx, text, x, y, align, bg, fg, bold, outline) {
    if (!text) return null;
    ctx.font = (bold ? '600 ' : '') + '11px ' + VELA_FONT;
    var w = Math.ceil(ctx.measureText(text).width) + 12, h = 18;
    var left = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.92; ctx.fillStyle = bg; vRound(ctx, left, y - h / 2, w, h, 3); ctx.fill(); ctx.globalAlpha = 1;
    if (outline) { ctx.strokeStyle = outline; ctx.lineWidth = 1; vRound(ctx, left + 0.5, y - h / 2 + 0.5, w - 1, h - 1, 3); ctx.stroke(); }
    ctx.fillStyle = fg || vTextOn(ctx, bg); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(text, left + 6, y + 0.5);
    return { x: left, y: y - h / 2, w: w, h: h };
  }
  // Velas visibles en píxeles (para que las etiquetas eviten taparlas).
  function vCandles(e, bars) {
    var out = [], vr = e.ts.getVisibleLogicalRange();
    if (!vr) return out;
    var hw = Math.max(1, e.ts.options().barSpacing * 0.45);
    for (var i = Math.max(0, Math.floor(vr.from)); i <= Math.min(bars.length - 1, Math.ceil(vr.to)); i++) {
      var x = e.X(i), yh = e.Y(bars[i].high), yl = e.Y(bars[i].low);
      if (x != null && yh != null && yl != null) out.push({ x0: x - hw, x1: x + hw, y0: yh, y1: yl });
    }
    return out;
  }
  function vCandleHits(e, r) {
    var n = 0;
    (e.candles || []).forEach(function(c) { if (c.x0 < r.x + r.w && r.x < c.x1 && c.y0 < r.y + r.h && r.y < c.y1) n++; });
    return n;
  }
  // Busca la mejor posición candidata para una etiqueta: la primera que no pisa otra etiqueta ni velas;
  // si todas pisan velas, la que menos. Devuelve { y, rect, hits } o null si choca con otra etiqueta.
  function vFind(ctx, e, text, x, ys, align) {
    ctx.font = '600 11px ' + VELA_FONT;
    var w = Math.ceil(ctx.measureText(text).width) + 12, h = 18;
    var left = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x, best = null;
    for (var i = 0; i < ys.length; i++) {
      var r = { x: left - 2, y: ys[i] - h / 2 - 1, w: w + 4, h: h + 2 };
      var hit = e.placed.some(function(p) { return r.x < p.x + p.w && p.x < r.x + r.w && r.y < p.y + p.h && p.y < r.y + r.h; });
      if (hit) continue;
      var n = vCandleHits(e, r);
      if (!best || n < best.hits) best = { y: ys[i], rect: r, hits: n };
      if (n === 0) break;
    }
    return best;
  }
  // Coloca una etiqueta en la mejor posición candidata (ver vFind).
  // optional: si no cabe en ninguna, se omite; si no, se dibuja en la primera candidata.
  function vPlace(ctx, e, text, x, ys, align, bg, fg, optional, outline) {
    if (!text) return null;
    var f = vFind(ctx, e, text, x, ys, align);
    if (f) { e.placed.push(f.rect); return vPill(ctx, text, x, f.y, align, bg, fg, true, outline); }
    if (optional) return null;
    var w = Math.ceil(ctx.measureText(text).width) + 12, h = 18;
    var left = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    e.placed.push({ x: left - 2, y: ys[0] - h / 2 - 1, w: w + 4, h: h + 2 });
    return vPill(ctx, text, x, ys[0], align, bg, fg, true, outline);
  }
  // Texto con halo del color de fondo (legible sobre velas y rejilla).
  function vHalo(ctx, text, x, y, color, bg, align, baseline, bold) {
    if (!text) return;
    ctx.font = (bold ? '600 ' : '') + '11px ' + VELA_FONT;
    ctx.textAlign = align || 'left'; ctx.textBaseline = baseline || 'bottom';
    ctx.setLineDash([]); ctx.lineJoin = 'round';
    ctx.lineWidth = 3; ctx.strokeStyle = bg; ctx.strokeText(text, x, y);
    ctx.fillStyle = color; ctx.fillText(text, x, y);
  }

  function VelaOverlay(data, bars) {
    var self = this;
    this._d = data; this._bars = bars; this._chart = null; this._series = null;
    // Rellenos (zonas, cajas, bandas de Fibonacci) bajo las velas; líneas y textos por encima.
    this._back = { zOrder: function() { return 'bottom'; }, renderer: function() { return {
      draw: function(target) { self._paint(target, true); },
    }; } };
    this._front = { zOrder: function() { return 'top'; }, renderer: function() { return {
      draw: function(target) { self._paint(target, false); if (self._d.summary) self._paintSummary(target); },
    }; } };
  }
  VelaOverlay.prototype.attached = function(p) { this._chart = p.chart; this._series = p.series; };
  VelaOverlay.prototype.detached = function() { this._chart = null; this._series = null; };
  VelaOverlay.prototype.updateAllViews = function() {};
  VelaOverlay.prototype.paneViews = function() { return [this._back, this._front]; };

  // Los dibujos con extensión temporal amplían la escala de precio si caen en el rango visible.
  VelaOverlay.prototype.autoscaleInfo = function(from, to) {
    var lo = Infinity, hi = -Infinity;
    function see(a, b, prices) {
      if (Math.max(a, b) < from || Math.min(a, b) > to) return;
      prices.forEach(function(p) { if (p != null && isFinite(p)) { if (p < lo) lo = p; if (p > hi) hi = p; } });
    }
    this._d.items.forEach(function(it) {
      if (it.k === 'trend') see(it.x1, it.x2, [it.p1, it.p2]);
      else if (it.k === 'rect') see(it.x1, it.extend === 'right' ? Infinity : it.x2, [it.p1, it.p2]);
      else if (it.k === 'fib') see(it.x1, it.extend === 'right' ? Infinity : it.x2, it.levels.map(function(l) { return l.price; }));
      else if (it.k === 'label') see(it.x, it.x, [it.price]);
    });
    this._d.trades.forEach(function(t) { see(t.x1, t.x2, [t.entry, t.sl, t.tp, t.exitPrice]); });
    return lo <= hi ? { priceRange: { minValue: lo, maxValue: hi } } : null;
  };

  VelaOverlay.prototype._env = function(target, fn) {
    var chart = this._chart, series = this._series;
    if (!chart || !series) return;
    var lo = chart.options().layout;
    var env = {
      ts: chart.timeScale(), series: series,
      text: lo.textColor, bg: (lo.background && lo.background.color) || '#131722',
      up: this._d.colors.up, down: this._d.colors.down,
    };
    env.X = function(l) { return env.ts.logicalToCoordinate(l); };
    env.Y = function(p) { return series.priceToCoordinate(p); };
    target.useMediaCoordinateSpace(function(scope) {
      env.w = scope.mediaSize.width; env.h = scope.mediaSize.height;
      var ctx = scope.context; ctx.save(); fn(ctx, env); ctx.restore();
    });
  };

  VelaOverlay.prototype._paint = function(target, background) {
    var self = this;
    this._env(target, function(ctx, e) {
      e.placed = [];
      e.candles = vCandles(e, self._bars);
      e.entries = self._d.trades.map(function(t) { return t.x1; }).sort(function(a, b) { return a - b; });
      self._d.items.forEach(function(it) { ctx.save(); self['_' + it.k](ctx, e, it, background); ctx.restore(); });
      self._d.trades.forEach(function(t) { ctx.save(); self._trade(ctx, e, t, background); ctx.restore(); });
    });
  };

  VelaOverlay.prototype._hline = function() {}; // línea de precio nativa (createPriceLine)

  VelaOverlay.prototype._trend = function(ctx, e, it, background) {
    if (background) return;
    var x1 = e.X(it.x1), x2 = e.X(it.x2), y1 = e.Y(it.p1), y2 = e.Y(it.p2);
    if (x1 == null || x2 == null || y1 == null || y2 == null) return;
    var dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
    if (len < 0.5) return;
    var k = 4 * (e.w + e.h) / len;
    var ax = x1, ay = y1, bx = x2, by = y2;
    if (it.extend === 'right' || it.extend === 'both') { bx = x2 + dx * k; by = y2 + dy * k; }
    if (it.extend === 'both') { ax = x1 - dx * k; ay = y1 - dy * k; }
    ctx.strokeStyle = it.color; ctx.lineWidth = it.width; ctx.lineCap = 'round'; vDash(ctx, it.style, it.width);
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    ctx.setLineDash([]); ctx.fillStyle = it.color;
    [[x1, y1], [x2, y2]].forEach(function(p) { ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(2, it.width + 0.5), 0, Math.PI * 2); ctx.fill(); });
    if (it.label) {
      var ang = Math.atan2(dy, dx); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
      ctx.translate((x1 + x2) / 2, (y1 + y2) / 2); ctx.rotate(ang);
      vHalo(ctx, it.label, 0, -5, it.color, e.bg, 'center', 'bottom', true);
    }
  };

  VelaOverlay.prototype._rect = function(ctx, e, it, background) {
    var x1 = e.X(it.x1), x2 = it.extend === 'right' ? e.w + 2 : e.X(it.x2), y1 = e.Y(it.p1), y2 = e.Y(it.p2);
    if (x1 == null || x2 == null || y1 == null || y2 == null) return;
    var l = Math.min(x1, x2), r = Math.max(x1, x2), t = Math.min(y1, y2), b = Math.max(y1, y2);
    if (background) {
      ctx.globalAlpha = it.opacity; ctx.fillStyle = it.color; ctx.fillRect(l, t, r - l, b - t);
      return;
    }
    ctx.globalAlpha = 0.75; ctx.strokeStyle = it.color; ctx.lineWidth = 1; ctx.setLineDash([]);
    ctx.strokeRect(Math.round(l) + 0.5, Math.round(t) + 0.5, Math.round(r - l), Math.round(b - t));
    ctx.globalAlpha = 1;
    if (it.label) {
      // Zonas extendidas: etiqueta a la derecha, junto al precio actual.
      var lx = it.extend === 'right' ? Math.min(r, e.w) - 8 : l + 6, la = it.extend === 'right' ? 'right' : 'left';
      if (b - t >= 18) vHalo(ctx, it.label, lx, t + 4, it.color, e.bg, la, 'top', true);
      else vHalo(ctx, it.label, lx, t - 3, it.color, e.bg, la, 'bottom', true);
    }
  };

  VelaOverlay.prototype._fib = function(ctx, e, it, background) {
    var x1 = e.X(it.x1), x2 = e.X(it.x2);
    if (x1 == null || x2 == null) return;
    var l = Math.min(x1, x2), r = it.extend === 'right' ? e.w + 2 : Math.max(x1, x2);
    var ys = it.levels.map(function(lv) { return e.Y(lv.price); });
    if (ys.some(function(y) { return y == null; })) return;
    if (background) {
      for (var i = 0; i + 1 < ys.length; i++) {
        ctx.globalAlpha = 0.07; ctx.fillStyle = it.levels[i + 1].color;
        ctx.fillRect(l, Math.min(ys[i], ys[i + 1]), r - l, Math.abs(ys[i + 1] - ys[i]));
      }
      return;
    }
    // Diagonal del impulso (de "from" a "to").
    ctx.globalAlpha = 0.45; ctx.strokeStyle = e.text; ctx.lineWidth = 1; vDash(ctx, 'dashed', 1);
    var yFrom = e.Y(it.fromPrice), yTo = e.Y(it.toPrice);
    if (yFrom != null && yTo != null) { ctx.beginPath(); ctx.moveTo(x1, yFrom); ctx.lineTo(x2, yTo); ctx.stroke(); }
    ctx.globalAlpha = 1; ctx.setLineDash([]);
    it.levels.forEach(function(lv, i) {
      var y = Math.round(ys[i]) + 0.5;
      ctx.strokeStyle = lv.color; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(l, y); ctx.lineTo(r, y); ctx.stroke();
      vHalo(ctx, lv.text, l + 4, y - 2, lv.color, e.bg, 'left', 'bottom', false);
    });
  };

  VelaOverlay.prototype._label = function(ctx, e, it, background) {
    if (background) return;
    var x = e.X(it.x), y = e.Y(it.price);
    if (x == null || y == null) return;
    ctx.font = '600 11px ' + VELA_FONT;
    var gap = 9, cy = it.position === 'above' ? y - gap - 9 : it.position === 'below' ? y + gap + 9 : y;
    if (it.position !== 'at') {
      var dir = it.position === 'above' ? -1 : 1;
      ctx.fillStyle = it.color; ctx.globalAlpha = 0.92;
      ctx.beginPath(); ctx.moveTo(x, y + dir * 2); ctx.lineTo(x - 5, y + dir * (gap + 0.5)); ctx.lineTo(x + 5, y + dir * (gap + 0.5)); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
    }
    vPill(ctx, it.text, x, cy, 'center', it.color, null, true);
  };

  VelaOverlay.prototype._trade = function(ctx, e, t, background) {
    var x1 = e.X(t.x1), x2 = e.X(t.x2), yE = e.Y(t.entry);
    if (x1 == null || x2 == null || yE == null) return;
    var long = t.side === 'long';
    var yT = t.tp != null ? e.Y(t.tp) : null, yS = t.sl != null ? e.Y(t.sl) : null;
    var l = Math.min(x1, x2), w = Math.max(2, Math.abs(x2 - x1));
    if (background) {
      if (yT != null) { ctx.globalAlpha = 0.2; ctx.fillStyle = e.up; ctx.fillRect(l, Math.min(yE, yT), w, Math.abs(yT - yE)); }
      if (yS != null) { ctx.globalAlpha = 0.2; ctx.fillStyle = e.down; ctx.fillRect(l, Math.min(yE, yS), w, Math.abs(yS - yE)); }
      return;
    }
    ctx.lineWidth = 1; ctx.setLineDash([]);
    if (yT != null) { ctx.globalAlpha = 0.55; ctx.strokeStyle = e.up; ctx.strokeRect(Math.round(l) + 0.5, Math.round(Math.min(yE, yT)) + 0.5, Math.round(w), Math.round(Math.abs(yT - yE))); }
    if (yS != null) { ctx.globalAlpha = 0.55; ctx.strokeStyle = e.down; ctx.strokeRect(Math.round(l) + 0.5, Math.round(Math.min(yE, yS)) + 0.5, Math.round(w), Math.round(Math.abs(yS - yE))); }
    ctx.globalAlpha = 0.85; ctx.strokeStyle = e.text;
    ctx.beginPath(); ctx.moveTo(l, Math.round(yE) + 0.5); ctx.lineTo(l + w, Math.round(yE) + 0.5); ctx.stroke();
    ctx.globalAlpha = 1;
    var cx = l + w / 2;
    // Línea entrada → salida coloreada por resultado.
    var xx = null, yx = null, c = e.text;
    if (t.exitX != null && t.exitPrice != null) {
      xx = e.X(t.exitX); yx = e.Y(t.exitPrice);
      c = t.outcome === 'win' ? e.up : t.outcome === 'loss' ? e.down : e.text;
      if (xx != null && yx != null) {
        ctx.strokeStyle = c; ctx.lineWidth = 2; vDash(ctx, 'dashed', 1.2);
        ctx.beginPath(); ctx.moveTo(x1, yE); ctx.lineTo(xx, yx); ctx.stroke();
        ctx.setLineDash([]); ctx.fillStyle = c;
        ctx.beginPath(); ctx.arc(x1, yE, 3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(xx, yx, 3.5, 0, Math.PI * 2); ctx.fill();
      }
    }
    // TP por fuera de su borde lejano, SL por fuera del suyo, R:R centrado sobre la línea de entrada.
    // Si la caja es más estrecha que la etiqueta, se omite (reaparece al hacer zoom).
    function fits(text, slack) { ctx.font = '600 11px ' + VELA_FONT; return text && ctx.measureText(text).width + 12 <= w + slack; }
    if (yT != null && fits(t.tpText, 40)) vPlace(ctx, e, t.tpText, cx, [yT + (yT < yE ? -12 : 12)], 'center', e.up, null, true);
    if (yS != null && fits(t.slText, 40)) vPlace(ctx, e, t.slText, cx, [yS + (yS < yE ? -12 : 12)], 'center', e.down, null, true);
    if (fits(t.rrText, -8)) vPlace(ctx, e, t.rrText, cx, [yE], 'center', e.text, e.bg, true);
    // Etiqueta de entrada junto a la flecha nativa: bajo la vela en largos, encima en cortos.
    var b = this._bars[t.x1];
    if (t.entryText && b) {
      // La flecha nativa crece con el espaciado de barras: la etiqueta se aparta en proporción.
      var yb = long ? e.Y(b.low) : e.Y(b.high), sg = long ? 1 : -1;
      var off = 25 + Math.max(4, Math.min(30, e.ts.options().barSpacing));
      if (yb != null) vPlace(ctx, e, t.entryText, x1, [yb + sg * off, yb + sg * (off + 22), yb + sg * (off + 44), yb + sg * (off + 66), yb + sg * (off + 88)], 'center', e.bg, e.text, false, long ? e.up : e.down);
    }
    // P&L junto a la salida: completo si cabe hasta la siguiente entrada; si no, solo el %.
    if (t.pnlText && xx != null && yx != null) {
      var dir = yx < yE ? -1 : 1; // primero hacia fuera de la operación
      var next = e.entries.filter(function(v) { return v > t.exitX; })[0];
      var room = (next != null ? e.X(next) : e.w) - xx - 12;
      ctx.font = '600 11px ' + VELA_FONT;
      var ysP = [yx, yx + dir * 22, yx - dir * 22, yx + dir * 44, yx - dir * 44, yx + dir * 66, yx - dir * 66];
      var label = ctx.measureText(t.pnlText).width + 12 <= room ? t.pnlText : t.pnlShort;
      // Si el texto completo tapa velas y el % solo no, se prefiere el % solo.
      if (label !== t.pnlShort) {
        var fFull = vFind(ctx, e, label, xx + 8, ysP, 'left'), fShort = vFind(ctx, e, t.pnlShort, xx + 8, ysP, 'left');
        if (fShort && (!fFull || fShort.hits < fFull.hits)) label = t.pnlShort;
      }
      vPlace(ctx, e, label, xx + 8, ysP, 'left', c, null, false);
    }
  };

  // Resumen de operaciones: tarjeta en la esquina con menos velas debajo.
  VelaOverlay.prototype._paintSummary = function(target) {
    var self = this, s = this._d.summary, bars = this._bars;
    this._env(target, function(ctx, e) {
      ctx.font = '600 12px ' + VELA_FONT;
      var titleW = ctx.measureText(s.title).width, kw = 0, vw = 0;
      ctx.font = '12px ' + VELA_FONT;
      s.rows.forEach(function(r) { kw = Math.max(kw, ctx.measureText(r.k).width); });
      ctx.font = '600 12px ' + VELA_FONT;
      s.rows.forEach(function(r) { vw = Math.max(vw, ctx.measureText(r.v).width); });
      var pad = 10, lh = 18, bw = Math.ceil(Math.max(titleW, kw + 18 + vw)) + pad * 2, bh = pad * 2 + lh * (s.rows.length + 1) + 2;
      var spots = [[12, 34], [e.w - bw - 12, 12], [12, e.h - bh - 12], [e.w - bw - 12, e.h - bh - 12]];
      var vr = e.ts.getVisibleLogicalRange(), best = spots[0], bestHits = Infinity;
      spots.forEach(function(sp, si) {
        var hits = si * 0.5; // a igualdad, preferir el orden de la lista
        if (vr) for (var i = Math.max(0, Math.floor(vr.from)); i <= Math.min(bars.length - 1, Math.ceil(vr.to)); i++) {
          var x = e.X(i), yh = e.Y(bars[i].high), yl = e.Y(bars[i].low);
          if (x == null || yh == null || yl == null) continue;
          if (x >= sp[0] - 6 && x <= sp[0] + bw + 6 && yl >= sp[1] - 6 && yh <= sp[1] + bh + 6) hits++;
        }
        if (hits < bestHits) { bestHits = hits; best = sp; }
      });
      var x0 = Math.round(best[0]), y0 = Math.round(best[1]);
      ctx.globalAlpha = 0.9; ctx.fillStyle = e.bg; vRound(ctx, x0, y0, bw, bh, 6); ctx.fill();
      ctx.globalAlpha = 0.35; ctx.strokeStyle = e.text; ctx.lineWidth = 1; ctx.stroke(); ctx.globalAlpha = 1;
      ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      ctx.font = '600 12px ' + VELA_FONT; ctx.fillStyle = e.text;
      ctx.fillText(s.title, x0 + pad, y0 + pad + lh / 2);
      s.rows.forEach(function(r, i) {
        var y = y0 + pad + lh * (i + 1) + lh / 2 + 2;
        ctx.font = '12px ' + VELA_FONT; ctx.globalAlpha = 0.7; ctx.fillStyle = e.text; ctx.textAlign = 'left';
        ctx.fillText(r.k, x0 + pad, y);
        ctx.globalAlpha = 1; ctx.font = '600 12px ' + VELA_FONT; ctx.textAlign = 'right';
        ctx.fillStyle = r.tone === 'up' ? e.up : r.tone === 'down' ? e.down : e.text;
        ctx.fillText(r.v, x0 + bw - pad, y);
      });
    });
  };

  var LINE_STYLE_PL = { solid: 0, dotted: 1, dashed: 2 };
  function attachDrawings(series, data, bars) {
    data.items.forEach(function(it) {
      if (it.k !== 'hline') return;
      series.createPriceLine({ price: it.price, color: it.color, lineWidth: it.width, lineStyle: LINE_STYLE_PL[it.style] || 0, axisLabelVisible: true, title: it.label || '' });
    });
    var hasPrimitive = data.trades.length || data.summary || data.items.some(function(it) { return it.k !== 'hline'; });
    if (hasPrimitive) series.attachPrimitive(new VelaOverlay(data, bars));
  }
`;
