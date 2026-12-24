/* MiniChart — small canvas chart engine (line, area, min–max band, bars,
 * dots, "Hi-Low" bars) with crosshair and tooltip (#tip), shared by all pages;
 * temperature colour scales (window.TempScale). No dependency.
 *
 * Series (common: label, color = CSS variable e.g. "--temp"):
 *   { type: "line", data: [[t, v], …], fill, width, endDot, tempScale, dash }  // dash: line pattern ([7, 4]…)
 *     fill: true: coloured area under the curve, only if chart_fill = true in skin.conf
 *     (window.WX_CHART_FILL, wxtime.js)
 *   { type: "band", data: [[t, lo, hi], …], alpha, tempScale }   // area between two curves
 *   { type: "bar",  data: [[t, v] | [t, v, tEnd], …], bucket, month } // tEnd optional
 *     rec: true: one bar per archive record (MiniChart.recordBars), end of the slot included
 *   { type: "dots", data: [[t, v], …], r, alpha }           // scatter plot (wind direction)
 *   { type: "range", data: [[t, lo, hi, mean], …], bucket, pointColor(p), midTick, valueLabels }
 *                                                            // floating "Hi-Low" bars
 *   axis: "right": series on a second scale, graduated on the right (e.g. rain total next to
 *   the hourly bars); options y2 { floor, minRange, unit, decimals }; its gridlines
 *   fall on the grid lines of the left scale
 *   maxGap (line, band): maximum gap between two points of the same segment (s), specific to
 *   the series (e.g. total: never broken); otherwise maxGap option of the chart
 *   noTip: true: decorative series, ignored by the crosshair and the tooltip
 *   ghost: true: series not drawn, present only in the tooltip
 *   alpha (line): opacity of the curve; tipRank: order in the tooltip (ascending)
 *   tempScale: true colours the curve according to the value, in 3 °C steps (TempScale,
 *   TEMP_STEPS) — vertical gradient on the Y axis. A null value breaks the curve.
 *   tipEnd: true (line next to bars, e.g. running total): the tooltip takes the point at the
 *   end of the hovered time slot instead of the closest one (limit: maxGap of the series);
 *   tipEnd: "incl": a point exactly at the hovered time is that end (bars with rec: true)
 * Units: the data are in metric units; if "unit" (or y2.unit) is a convertible unit
 * (°C, km/h, mm, mm/h, hPa, m, cm: WXU.groupOf, nav.js), the chart shows the unit chosen by
 * the visitor (converted copy of the series, data untouched); floor, ceil and minRange
 * remain expressed in metric units. ugroup: forced quantity (null: none).
 * Options: unit, decimals, floor, ceil, minRange, maxGap, padLeft, yTicks,
 *   span (sliding window, s) or range [t0, t1] (fixed window),
 *   xTicks: "h1" | "h2" | "h6" (hours) | "day" | "week" | "month" | "list" (+ xTickList [{t, label}]),
 *   zoom: true (with range): time zoom — drag with the mouse on the chart to choose a
 *   period, double click or "⟲" button to go back to the full view;
 *   "− +" buttons (zoom out / in) and "◀ ▶" (previous / next period),
 *   usable with a finger and the keyboard; X gridlines adapted to the displayed duration,
 *   onZoom(zoom): callback after each zoom ([t0, t1] or null); chart.syncZoom(zoom):
 *   same zoom on another chart (e.g. wind speed and direction),
 *   tipHead(t, series, point) -> tooltip heading,
 *   sync: name of a group of charts (e.g. "dash"): hovering one shows the crosshair of
 *   the other visible charts of the group, at the same date, and a single tooltip that
 *   groups their values (one section per chart, in page order),
 *   title: title of the chart's section in that tooltip (e.g. panel title),
 *   syncHead: true: if the times differ between these charts (e.g. one-hour slot of a bar),
 *   each section is headed by its own time instead of a common heading,
 *   yFixed [lo, hi, step] (fixed Y axis), yFormat(v) (Y labels), valueFormat(v) (tooltip value)
 * Curves hidden (temporarily, until the page is reloaded) by a click on their
 * legend: MiniChart.linkLegend(ul, chart or [charts]); each <li data-s="0,2">
 * hides / shows again the series with indices 0 and 2 (data-sc="1": of the 2nd chart in the list).
 * Without data-s, if the legend has as many items as the chart has series, item i
 * matches series i. Hidden series are excluded from the scale and the tooltip.
 */
(function () {
  "use strict";

  // computed styles of the root ("live" object: follows the light / dark theme)
  let rootStyle = null;
  const css = (name) => (rootStyle || (rootStyle = getComputedStyle(document.documentElement))).getPropertyValue(name).trim();
  // colour usable by the canvas: "var(--x)" or "--x" -> value of the CSS variable
  const canvasColor = (c) => {
    const m = /^(?:var\()?(--[\w-]+)\)?$/.exec(c || "");
    return m ? css(m[1]) : c;
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const isNum = (v) => v !== null && v !== undefined && !isNaN(v);
  const DARK_MQ = matchMedia("(prefers-color-scheme: dark)");

  function rgba(color, a) {
    const m = /^#?([0-9a-f]{6})$/i.exec(color);
    if (!m) return color;
    const n = parseInt(m[1], 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  function niceStep(range, target) {
    const raw = range / Math.max(1, target);
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    const f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  }

  const fmtNum = (v, d) => (isNum(v) ? Number(v).toLocaleString(WXL.locale, { minimumFractionDigits: d, maximumFractionDigits: d }) : "--");
  // dates and times: station time zone (WXT, nav.js)
  const fr = (t, o) => WXT.fmt(t, o);

  // X gridlines: [{t, label, align}]
  function xTicks(mode, t0, t1, list) {
    const out = [];
    if (mode === "list") return (list || []).filter((k) => k.t >= t0 && k.t <= t1).map((k) => Object.assign({ align: "center" }, k));
    const hm = /^h(\d+)$/.exec(mode);        // gridlines every N hours (h1, h2, h6)
    if (hm) {
      const n = +hm[1];
      for (let t = Math.ceil(t0 / 3600) * 3600; t <= t1; t += 3600) {
        const h = WXT.parts(t).h;
        if (h % n) continue;
        // midnight: day name (view zoomed on a few hours)
        const label = h === 0 && n < 6 ? fr(t, { weekday: "short", day: "numeric" }) : WXL.hour(String(h).padStart(2, "0"));
        out.push({ t, label, align: "center" });
      }
      return out;
    }
    let t = mode === "month" ? WXT.monthStart(t0) : WXT.midnight(t0);
    while (t <= t1) {
      if (t >= t0) {
        const p = WXT.parts(t);
        if (mode === "day") out.push({ t, label: fr(t, { weekday: "short", day: "numeric" }), align: "left" });
        else if (mode === "week") { if (p.wd === 1) out.push({ t, label: fr(t, { day: "numeric", month: "short" }), align: "left" }); }
        else if (mode === "month") {
          // January: the year is shown (useful over 2 years)
          const label = p.m === 1 ? String(p.y) : fr(t, { month: "short" }).replace(".", "");
          out.push({ t, label, align: "left", strong: p.m === 1 });
        }
      }
      t = mode === "month" ? WXT.addMonths(t, 1) : WXT.addDays(t, 1);
    }
    return out;
  }

  const tip = () => document.getElementById("tip");
  const hideTip = () => { const el = tip(); if (el) el.hidden = true; };
  // groups of synchronised charts (sync option): name -> charts
  const GROUPS = new Map();

  class MiniChart {
    constructor(el, o) {
      this.el = el;
      this.o = Object.assign({ span: 86400, decimals: 1, maxGap: 1200, minRange: 1, xTicks: "h6" }, o);
      this.series = o.series;
      this.off = new Set();      // indices of the series hidden by the visitor (legend)
      this.now = Date.now() / 1000;
      this.hover = null;
      this.canvas = document.createElement("canvas");
      el.appendChild(this.canvas);
      this.ctx = this.canvas.getContext("2d");

      this._ro = new ResizeObserver(() => this.draw());
      this._ro.observe(el);
      this._onTheme = () => this.draw();
      DARK_MQ.addEventListener("change", this._onTheme);

      // hover: a single drawing per frame (requestAnimationFrame)
      const move = (e) => {
        const r = this.canvas.getBoundingClientRect();
        const pt = e.touches ? e.touches[0] : e;
        this.hover = pt.clientX - r.left;
        this._pt = { clientX: pt.clientX, clientY: pt.clientY };
        if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; this.draw(); this._syncHover(); this.showTip(this._pt); });
      };
      const leave = () => {
        if (this.hover === null) return;
        this.hover = null; hideTip(); this.draw();
        this._peers().forEach((c) => c._unsync());
      };
      this._leave = leave;
      addEventListener("scroll", leave, { passive: true, capture: true });
      this.canvas.addEventListener("mousemove", move);
      this.canvas.addEventListener("mouseleave", leave);
      this.canvas.addEventListener("touchstart", move, { passive: true });
      this.canvas.addEventListener("touchmove", move, { passive: true });
      this.canvas.addEventListener("touchend", leave);
      if (this.o.zoom) this._initZoom();
      if (this.o.sync) {
        if (!GROUPS.has(this.o.sync)) GROUPS.set(this.o.sync, new Set());
        GROUPS.get(this.o.sync).add(this);
      }
    }

    // ------------------------------------------------------------------
    // Synchronised hover (sync option): this._syncT = date shown by another chart
    // ------------------------------------------------------------------
    _peers() {
      const g = this.o.sync && GROUPS.get(this.o.sync);
      return g ? [...g].filter((c) => c !== this) : [];
    }
    // chart displayed (expanded panel) and at least partly on screen
    _visible() {
      if (!this.el.isConnected || !this.el.clientWidth || !this.el.clientHeight) return null;
      const r = this.canvas.getBoundingClientRect();
      return r.bottom > 0 && r.top < innerHeight && r.width ? r : null;
    }
    // date under the cursor, passed to the other charts of the group
    _syncHover() {
      const peers = this._peers();
      if (!peers.length) return;
      const ref = this._hits && this._hits[0];
      const t = ref ? center(ref.s, ref.p) : null;
      for (const c of peers) {
        if (t === null || !c._visible()) { c._unsync(); continue; }
        c._syncT = t; c.draw();
      }
    }
    _unsync() {
      if (this._syncT === undefined || this._syncT === null) return;
      this._syncT = null;
      this.draw();
    }
    // charts of the shared tooltip: this one and the synchronised charts that have a
    // value at that date, in page order
    _tipCharts() {
      const cs = [this, ...this._peers().filter((c) => c._syncT !== null && c._syncT !== undefined && c._hits && c._hits.length)];
      return cs.sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    }

    // ------------------------------------------------------------------
    // Time zoom (zoom option, with range): this._zoom = [t0, t1] or null
    // ------------------------------------------------------------------
    _initZoom() {
      const tz = (k) => (window.WXL ? WXL.t("Charts", k) : k);
      this.el.classList.add("mc-zoomable");
      const bar = document.createElement("div");
      bar.className = "mc-zoom";
      bar.setAttribute("role", "group");
      bar.setAttribute("aria-label", tz("Zoom"));
      const btn = (act, txt, title) => `<button type="button" data-z="${act}" title="${title}" aria-label="${title}">${txt}</button>`;
      bar.innerHTML = btn("prev", "◀", tz("Earlier")) + btn("out", "−", tz("Zoom out")) + btn("in", "+", tz("Zoom in")) +
        btn("next", "▶", tz("Later")) + btn("reset", "⟲", tz("Whole period"));
      this.canvas.title = tz("Drag on the chart to zoom on a period; double-click to see the whole period");
      this.el.appendChild(bar);
      this._zbar = bar;
      bar.addEventListener("click", (e) => {
        const b = e.target.closest("[data-z]");
        if (!b) return;
        const z = b.dataset.z, { t0, t1 } = this.window();
        if (z === "in") this.zoomTo((t0 + t1) / 2, (t1 - t0) / 2);
        else if (z === "out") this.zoomTo((t0 + t1) / 2, (t1 - t0) * 2);
        else if (z === "prev") this.zoomTo((t0 + t1) / 2 - (t1 - t0) / 2, t1 - t0);
        else if (z === "next") this.zoomTo((t0 + t1) / 2 + (t1 - t0) / 2, t1 - t0);
        else this.resetZoom();
      });
      // mouse: drag to select a period
      const xOf = (e) => e.clientX - this.canvas.getBoundingClientRect().left;
      this.canvas.addEventListener("mousedown", (e) => {
        if (e.button !== 0 || !this._g) return;
        const x = xOf(e), g = this._g;
        if (x < g.g.l || x > g.g.l + g.pw) return;
        this._sel = { x0: x, x1: x };
        e.preventDefault();
        const mv = (ev) => { this._sel.x1 = Math.max(g.g.l, Math.min(g.g.l + g.pw, xOf(ev))); this.draw(); };
        const up = () => {
          removeEventListener("mousemove", mv); removeEventListener("mouseup", up);
          const sel = this._sel; this._sel = null;
          if (sel && Math.abs(sel.x1 - sel.x0) > 6) {
            const T = (x) => g.t0 + ((x - g.g.l) / g.pw) * (g.t1 - g.t0);
            const a = T(Math.min(sel.x0, sel.x1)), b = T(Math.max(sel.x0, sel.x1));
            this.zoomTo((a + b) / 2, b - a);
          } else this.draw();
        };
        addEventListener("mousemove", mv); addEventListener("mouseup", up);
      });
      this.canvas.addEventListener("dblclick", () => this.resetZoom());
      this._zoomUi();
    }
    // full window (range option)
    _full() { return this.o.range ? { t0: this.o.range[0], t1: this.o.range[1] } : null; }
    // centre c and duration d (s): bounded to the full window, at least 30 min
    zoomTo(c, d) {
      const f = this._full();
      if (!f) return;
      const full = f.t1 - f.t0;
      d = Math.max(Math.min(1800, full), Math.min(d, full));
      if (d >= full) { this.resetZoom(); return; }
      const a = Math.max(f.t0, Math.min(c - d / 2, f.t1 - d));
      this._zoom = [a, a + d];
      if (this.hover !== null) { this.hover = null; hideTip(); }
      this._zoomUi(); this.draw(); this._zoomed();
    }
    resetZoom() {
      this._zoom = null;
      if (this.hover !== null) { this.hover = null; hideTip(); }
      this._zoomUi(); this.draw(); this._zoomed();
    }
    // option onZoom(zoom): called after each zoom change ([t0, t1] or null);
    // syncZoom(zoom) applies the zoom of another chart without calling onZoom
    _zoomed() { if (this.o.onZoom && !this._syncing) this.o.onZoom(this._zoom ? this._zoom.slice() : null); }
    syncZoom(z) {
      this._syncing = true;
      try { if (z) this.zoomTo((z[0] + z[1]) / 2, z[1] - z[0]); else if (this._zoom) this.resetZoom(); }
      finally { this._syncing = false; }
    }
    _zoomUi() {
      if (!this._zbar) return;
      const f = this._full(), z = this._zoom ? this.window() : null;
      const q = (k) => this._zbar.querySelector(`[data-z="${k}"]`);
      q("reset").hidden = !z;
      q("out").disabled = !z;
      q("prev").disabled = !z || !f || z.t0 <= f.t0 + 1;
      q("next").disabled = !z || !f || z.t1 >= f.t1 - 1;
      q("in").disabled = !!z && z.t1 - z.t0 <= 1801;
      this.el.classList.toggle("mc-zoomed", !!z);
    }

    setNow(t) { this.now = t; }
    setRange(t0, t1) { this.o.range = [t0, t1]; if (this._zbar) this._zoomUi(); }
    setSeries(series, opts) {
      // different composition (number of series): hidden curves shown again
      if (!series || !this.series || series.length !== this.series.length) this.off.clear();
      this.series = series; if (opts) Object.assign(this.o, opts);
      if (this._zbar) this._zoomUi();
      if (this.hover !== null) { this.hover = null; hideTip(); }
    }
    // releases the observers (chart recreated or removed from the page)
    destroy() {
      this._ro.disconnect();
      DARK_MQ.removeEventListener("change", this._onTheme);
      removeEventListener("scroll", this._leave, { capture: true });
      if (this.o.sync && GROUPS.has(this.o.sync)) GROUPS.get(this.o.sync).delete(this);
      this.canvas.remove();
    }

    geom() {
      const w = this.el.clientWidth, h = this.el.clientHeight;
      const right = this.series.some((s) => s.axis === "right");
      return { w, h, l: this.o.padLeft || 36, r: right ? (this.o.padRight || 34) : 10, t: 8, b: 20 };
    }

    window() {
      if (this.o.range && this._zoom) {
        // zoom bounded to the full window (which can move forward at each refresh)
        const [f0, f1] = this.o.range, d = Math.min(this._zoom[1] - this._zoom[0], f1 - f0);
        const a = Math.max(f0, Math.min(this._zoom[0], f1 - d));
        return { t0: a, t1: a + d };
      }
      if (this.o.range) return { t0: this.o.range[0], t1: this.o.range[1] };
      const t1 = this.now;
      return { t0: t1 - this.o.span, t1 };
    }

    // Bars [start, value, end] of a total, one per archive record [[t, v], …] (t: end of the
    // interval); live: real-time measurements after the last record, grouped by interval
    static recordBars(recs, live = []) {
      const gaps = recs.slice(1).map((p, i) => p[0] - recs[i][0]).filter((x) => x > 0).sort((a, b) => a - b);
      const step = gaps.length ? gaps[gaps.length >> 1] : 300;     // archive interval (median)
      const bars = recs.map(([t, v]) => [t - step, v, t]);
      const last = recs.length ? recs[recs.length - 1][0] : 0, slots = new Map();
      for (const [t, v] of live) {
        if (t <= last) continue;
        const end = Math.ceil(t / step) * step;
        slots.set(end, (slots.get(end) || 0) + v);
      }
      for (const [end, v] of [...slots.entries()].sort((a, b) => a[0] - b[0])) bars.push([end - step, Math.round(v * 100) / 100, end]);
      return bars;
    }

    static barEnd(s, p) { return p.length > 2 ? p[2] : p[0] + (s.bucket || 3600); }

    // scale of a set of series (default: those of the left scale), options o
    yRange(list = this.series.filter((s) => s.axis !== "right"), o = this.o) {
      if (o.yFixed) { const [lo, hi, step] = o.yFixed; return { lo, hi, step }; }
      const { t0, t1 } = this.window();
      let lo = Infinity, hi = -Infinity;
      for (const s of list) {
        for (const p of s.data) {
          const tEnd = s.type === "bar" ? MiniChart.barEnd(s, p) : p[0];
          if (tEnd < t0 || p[0] > t1) continue;
          const vals = s.type === "band" || s.type === "range" ? [p[1], p[2]] : [p[1]];
          for (const v of vals) {
            if (v === null || v === undefined) continue;
            if (v < lo) lo = v;
            if (v > hi) hi = v;
          }
        }
      }
      if (!isFinite(lo)) { lo = 0; hi = 1; }
      // room for the value labels (Hi-Low bars)
      if (list.some((s) => s.valueLabels)) { const pad = (hi - lo) * 0.1; lo -= pad; hi += pad; }
      if (o.floor !== undefined) lo = o.floor;   // e.g. 0 for rain, wind, radiation
      const minRange = o.minRange || 0;
      if (hi - lo < minRange) {
        const mid = (hi + lo) / 2;
        lo = mid - minRange / 2; hi = mid + minRange / 2;
        if (o.floor !== undefined && lo < o.floor) { hi += o.floor - lo; lo = o.floor; }
      }
      const step = niceStep(hi - lo, o.yTicks || this.o.yTicks || 3);
      lo = o.floor !== undefined && lo <= o.floor ? o.floor : Math.floor(lo / step) * step;
      hi = Math.ceil(hi / step) * step;
      if (o.ceil !== undefined) hi = Math.min(hi, o.ceil);
      return { lo, hi, step };
    }

    // second scale (series axis: "right"): as many intervals as the left scale,
    // "round" step (1, 1.5, 2, 2.5, 3, 4, 5, 6, 8 × 10^n) just enough for the maximum
    yRange2(left) {
      const list = this.series.filter((s) => s.axis === "right");
      if (!list.length) return null;
      const o = this._o2 || Object.assign({ floor: 0, minRange: 1 }, this.o.y2);
      const r = this.yRange(list, Object.assign({}, o, { ceil: undefined }));
      const n = Math.max(1, Math.round((left.hi - left.lo) / left.step));
      const raw = Math.max(r.hi - r.lo, o.minRange) / n;
      const p = Math.pow(10, Math.floor(Math.log10(raw)));
      const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * p).find((v) => v >= raw - 1e-9) || 10 * p;
      const lo = r.lo;
      return { lo, hi: lo + step * n, step, o };
    }

    // View of the series in the displayed units (WXU): converted copies, cached as long
    // as the original data do not change; each converted point keeps the original
    // (q._src: colours computed in metric, e.g. pointColor); s._g: quantity of the series.
    // Also prepares the converted scale options (this._oL, this._o2) and the labels.
    _view() {
      const W = window.WXU, o = this.o;
      const grp = (unit, forced) => (forced !== undefined ? forced : W ? W.groupOf(unit) : null);
      const gL = W ? grp(o.unit, o.ugroup) : null;
      const y2 = o.y2 || {};
      const gR = W ? grp(y2.unit ?? o.unit, y2.ugroup !== undefined ? y2.ugroup : o.ugroup) : null;
      const scaleOpts = (src, g) => {
        if (!g) return src;
        const out = Object.assign({}, src);
        for (const k of ["floor", "ceil"]) if (isNum(src[k])) out[k] = W.conv(g, src[k]);
        if (isNum(src.minRange)) out.minRange = W.delta(g, src.minRange);
        if (src.yFixed) out.yFixed = src.yFixed;
        return out;
      };
      this._oL = scaleOpts(o, gL);
      this._o2 = scaleOpts(Object.assign({ floor: 0, minRange: 1 }, y2), gR);
      this._u = {
        L: { d: gL ? W.dec(gL, o.decimals) : o.decimals, u: gL ? W.label(gL) : (o.unit || "") },
        R: { d: gR ? W.dec(gR, y2.decimals ?? o.decimals) : (y2.decimals ?? o.decimals), u: gR ? W.label(gR) : (y2.unit ?? o.unit ?? "") },
      };
      if (!gL && !gR) return this.series;
      this._vc = this._vc || new WeakMap();
      return this.series.map((s) => {
        const g = s.axis === "right" ? gR : gL;
        if (!g) return s;
        const u = W.get(g), src = s.data, n = src.length, last = n ? src[n - 1] : null;
        let c = this._vc.get(s);
        const lv = last ? String(last.slice(1)) : "";
        if (!c || c.src !== src || c.n !== n || c.last !== last || c.lv !== lv || c.u !== u) {
          const two = s.type === "band" || s.type === "range";
          const data = src.map((p) => {
            const q = p.slice(); q._src = p;
            if (isNum(q[1])) q[1] = W.conv(g, q[1]);
            if (two && isNum(q[2])) q[2] = W.conv(g, q[2]);
            if (s.type === "range" && isNum(q[3])) q[3] = W.conv(g, q[3]);
            return q;
          });
          c = { src, n, last, lv, u, view: Object.assign(Object.create(s), { data, _g: g }) };
          this._vc.set(s, c);
        }
        return c.view;
      });
    }

    // continuous segments of a curve; maximum gap: maxGap of the series, otherwise of the chart
    segments(pts, maxGap = this.o.maxGap) {
      const segs = []; let cur = [];
      for (let i = 0; i < pts.length; i++) {
        // missing value: the curve is broken
        if (!isNum(pts[i][1]) || (pts[i].length > 2 && !isNum(pts[i][2]))) { if (cur.length) segs.push(cur); cur = []; continue; }
        if (cur.length && pts[i][0] - cur[cur.length - 1][0] > maxGap) { segs.push(cur); cur = []; }
        cur.push(pts[i]);
      }
      if (cur.length) segs.push(cur);
      return segs;
    }

    // hides series (indices), or shows them again if they are all hidden
    toggleSeries(idx) {
      const hide = !idx.every((i) => this.off.has(i));
      idx.forEach((i) => (hide ? this.off.add(i) : this.off.delete(i)));
      if (this.hover !== null) { this.hover = null; hideTip(); }
      this.draw();
    }

    // drawing in the displayed units: series converted for the time of the drawing (without
    // the hidden series)
    draw() {
      const src = this.series;
      if (this.off.size) this.series = src.filter((_s, i) => !this.off.has(i));
      this.series = this._view();
      try { this._draw(); } finally { this.series = src; }
      // zoom: period being selected (drag with the mouse)
      if (this._sel && this._g) {
        const g = this._g, ctx = this.ctx, a = Math.min(this._sel.x0, this._sel.x1), w = Math.abs(this._sel.x1 - this._sel.x0);
        const h = g.g.h - g.g.t - g.g.b;
        ctx.save();
        ctx.fillStyle = css("--wind"); ctx.globalAlpha = 0.15;
        ctx.fillRect(a, g.g.t, w, h);
        ctx.globalAlpha = 0.6; ctx.strokeStyle = css("--wind");
        ctx.strokeRect(a + 0.5, g.g.t + 0.5, w, h - 1);
        ctx.restore();
      }
    }

    _draw() {
      const g = this.geom();
      if (!g.w || !g.h) return;
      const dpr = window.devicePixelRatio || 1;
      const c = this.canvas, ctx = this.ctx;
      if (c.width !== Math.round(g.w * dpr) || c.height !== Math.round(g.h * dpr)) {
        c.width = Math.round(g.w * dpr); c.height = Math.round(g.h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, g.w, g.h);

      const { t0, t1 } = this.window();
      const left = this.yRange(undefined, this._oL);
      const { step } = left;
      let { lo, hi } = left;
      const pw = g.w - g.l - g.r, ph = g.h - g.t - g.b;
      const X = (t) => g.l + ((t - t0) / (t1 - t0)) * pw;
      const scale = (a, b) => (v) => g.t + (1 - (v - a) / (b - a || 1)) * ph;
      const YL = scale(lo, hi);
      let Y = YL;
      // second scale (on the right) and scale of a series
      const r2 = this.yRange2(left), Y2 = r2 ? scale(r2.lo, r2.hi) : null;
      const axisOf = (s) => (r2 && s.axis === "right" ? { Y: Y2, lo: r2.lo, hi: r2.hi } : { Y: YL, lo: left.lo, hi: left.hi });
      this._g = { X, Y: YL, t0, t1, g, pw };

      const gridC = css("--grid"), muted = css("--text-3"), surface = css("--surface"), textC = css("--text");
      ctx.font = "11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
      ctx.lineWidth = 1;

      // Horizontal grid + Y labels
      ctx.textAlign = "right"; ctx.textBaseline = "middle"; ctx.fillStyle = muted;
      // decimals of the Y labels according to the step (2.5 -> 1 decimal, 0.25 -> 2…)
      const yDec = Math.max(0, -Math.floor(Math.log10(step) + 1e-9) + (Math.abs(step / Math.pow(10, Math.floor(Math.log10(step) + 1e-9)) - 2.5) < 1e-6 ? 1 : 0));
      for (let v = lo; v <= hi + step * 1e-6; v += step) {
        const y = Math.round(Y(v)) + 0.5;
        ctx.strokeStyle = gridC;
        ctx.beginPath(); ctx.moveTo(g.l, y); ctx.lineTo(g.w - g.r, y); ctx.stroke();
        ctx.fillText(this.o.yFormat ? this.o.yFormat(v) : fmtNum(v, yDec), g.l - 6, y);
      }
      // labels of the second scale (on the right, colour of its first series)
      if (r2) {
        // decimals: just what is needed to write the step (1.5 -> 1; 0.25 -> 2)
        const d2 = [0, 1, 2, 3].find((k) => Math.abs(r2.step * 10 ** k - Math.round(r2.step * 10 ** k)) < 1e-6) ?? 3;
        ctx.textAlign = "left"; ctx.fillStyle = css(this.series.find((s) => s.axis === "right").color) || muted;
        for (let v = r2.lo; v <= r2.hi + r2.step * 1e-6; v += r2.step) ctx.fillText(fmtNum(v, d2), g.w - g.r + 5, Math.round(Y2(v)) + 0.5);
        ctx.fillStyle = muted;
      }

      // X gridlines (labels thinned out if they overlap)
      ctx.textBaseline = "top";
      // zoom: gridlines adapted to the displayed duration
      const span = t1 - t0;
      const mode = this._zoom && this.o.xTicks !== "list"
        ? (span <= 4 * 3600 ? "h1" : span <= 12 * 3600 ? "h2" : span <= 2 * 86400 ? "h6" : this.o.xTicks)
        : this.o.xTicks;
      const ticks = xTicks(mode, t0, t1, this.o.xTickList);
      let every = 1;
      if (ticks.length > 1) {
        const widest = Math.max(...ticks.map((k) => ctx.measureText(k.label).width)) + 10;
        const spacing = pw / ticks.length;
        every = Math.max(1, Math.ceil(widest / spacing));
      }
      ticks.forEach((k, i) => {
        const x = Math.round(X(k.t)) + 0.5;
        ctx.strokeStyle = gridC;
        ctx.beginPath(); ctx.moveTo(x, g.t); ctx.lineTo(x, g.t + ph + 3); ctx.stroke();
        if (i % every) return;
        ctx.textAlign = k.align;
        const lx = k.align === "left" ? x + 3 : x;
        const lw = ctx.measureText(k.label).width;
        if (k.align === "left" && lx + lw > g.w) return;
        if (k.align === "center" && (lx + lw / 2 > g.w || lx - lw / 2 < 0)) return;
        ctx.fillText(k.label, lx, g.t + ph + 5);
      });

      ctx.save();
      ctx.beginPath(); ctx.rect(g.l, 0, pw + 1, g.h); ctx.clip();

      for (const s of this.series) {
        if (s.ghost) continue;          // tooltip only
        const col = css(s.color);
        ({ Y, lo, hi } = axisOf(s));    // scale of the series (left or right)

        if (s.type === "bar") {
          ctx.fillStyle = col;
          ctx.globalAlpha = isNum(s.alpha) ? s.alpha : 1;     // e.g. paler provisional bar
          for (const p of s.data) {
            const v = p[1], end = MiniChart.barEnd(s, p);
            // base (e.g. 0 for an anomaly): bar from the base to the value, upwards or
            // downwards; without a base: positive bars only, from the bottom of the scale
            const hasBase = isNum(s.base);
            if ((hasBase ? !isNum(v) || v === s.base : !(v > 0)) || end < t0 || p[0] > t1) continue;
            const slot = X(end) - X(p[0]);
            const bw = Math.max(1, Math.min(24, slot - 2));
            const x = X((p[0] + end) / 2) - bw / 2;
            const yv = Y(v), yb = Y(hasBase ? Math.max(lo, Math.min(hi, s.base)) : lo);
            const down = yv > yb;                     // value below the base: bar pointing down
            const y = down ? yb + Math.max(1, yv - yb) : yb - Math.max(1, yb - yv), y0 = yb;
            const h = Math.abs(y0 - y), r = Math.min(4, bw / 2, h);
            const k = down ? -1 : 1;                  // rounded corners on the value side
            ctx.beginPath();
            ctx.moveTo(x, y0); ctx.lineTo(x, y + k * r);
            ctx.quadraticCurveTo(x, y, x + r, y);
            ctx.lineTo(x + bw - r, y); ctx.quadraticCurveTo(x + bw, y, x + bw, y + k * r);
            ctx.lineTo(x + bw, y0); ctx.closePath(); ctx.fill();
          }
          ctx.globalAlpha = 1;
          continue;
        }

        const pg = s.maxGap ?? this.o.maxGap;
        const pts = s.data.filter((p) => p[0] >= t0 - pg && p[0] <= t1 + pg);
        if (!pts.length) continue;

        if (s.type === "range") {
          // width: one slot per point (bucket), 2 px gap, 24 px max.
          const slot = ((s.bucket || 86400) / (t1 - t0)) * pw;
          const gap = slot > 6 ? 2 : slot * 0.3;
          const bw = Math.max(1, Math.min(24, slot - gap));
          for (const p of pts) {
            if (p[1] === null || p[2] === null) continue;
            const x = X(p[0]) - bw / 2, yTop = Y(p[2]), yBot = Y(p[1]);
            const h = Math.max(1, yBot - yTop), r = Math.min(4, bw / 2, h / 2);
            ctx.fillStyle = s.pointColor ? canvasColor(s.pointColor(p._src || p)) : col;
            ctx.beginPath();
            if (r >= 1 && ctx.roundRect) ctx.roundRect(x, yTop, bw, h, r); else ctx.rect(x, yTop, bw, h);
            ctx.fill();
            // marker of the mean (p[3]): small tick circled with the background colour
            if (s.midTick && p[3] !== null && p[3] !== undefined && bw >= 6) {
              const ym = Math.round(Y(p[3])) + 0.5, w = Math.max(4, bw - 6);
              ctx.fillStyle = surface; ctx.fillRect(X(p[0]) - w / 2 - 1, ym - 2.5, w + 2, 5);
              ctx.fillStyle = textC; ctx.fillRect(X(p[0]) - w / 2, ym - 1, w, 2);
            }
            // max. (above) and min. (below) labels if there is room
            if (s.valueLabels && bw >= 14) {
              ctx.save();
              ctx.font = "10px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
              ctx.fillStyle = muted; ctx.textAlign = "center";
              ctx.textBaseline = "bottom"; ctx.fillText(fmtNum(p[2], this._u ? this._u.L.d : this.o.decimals), X(p[0]), yTop - 2);
              ctx.textBaseline = "top"; ctx.fillText(fmtNum(p[1], this._u ? this._u.L.d : this.o.decimals), X(p[0]), yBot + 2);
              ctx.restore();
            }
          }
          continue;
        }

        if (s.type === "dots") {
          ctx.fillStyle = rgba(col, s.alpha || 0.75);
          for (const [t, v] of pts) {
            if (v === null || v === undefined) continue;
            ctx.beginPath(); ctx.arc(X(t), Y(v), s.r || 2, 0, Math.PI * 2); ctx.fill();
          }
          continue;
        }

        // vertical temperature gradient (colour according to the value, Y axis)
        // (steps in °C: Y scale and bounds brought back to °C if the series is converted)
        const toC = s._g === "temp" ? (v) => WXU.back("temp", v) : (v) => v;
        const Yc = s._g === "temp" ? (v) => Y(WXU.conv("temp", v)) : Y;
        const tg = s.tempScale && window.TempScale ? TempScale.gradient(ctx, Yc, toC(lo), toC(hi)) : null;

        if (s.type === "band") {
          ctx.fillStyle = tg ? tg.fill : rgba(col, s.alpha || 0.2);
          if (tg) ctx.globalAlpha = s.alpha || 0.22;
          for (const seg of this.segments(pts, s.maxGap ?? this.o.maxGap)) {
            ctx.beginPath();
            seg.forEach((p, i) => (i ? ctx.lineTo(X(p[0]), Y(p[2])) : ctx.moveTo(X(p[0]), Y(p[2]))));
            for (let i = seg.length - 1; i >= 0; i--) ctx.lineTo(X(seg[i][0]), Y(seg[i][1]));
            ctx.closePath();
            ctx.fill();
          }
          ctx.globalAlpha = 1;
          continue;
        }

        for (const seg of this.segments(pts, s.maxGap ?? this.o.maxGap)) {
          if (s.fill && window.WX_CHART_FILL && seg.length > 1) {
            ctx.beginPath();
            ctx.moveTo(X(seg[0][0]), Y(lo));
            for (const [t, v] of seg) ctx.lineTo(X(t), Y(v));
            ctx.lineTo(X(seg[seg.length - 1][0]), Y(lo));
            ctx.closePath();
            if (tg) { ctx.fillStyle = tg.fill; ctx.globalAlpha = 0.14; }
            else ctx.fillStyle = rgba(col, 0.1);
            ctx.fill();
            ctx.globalAlpha = 1;
          }
          ctx.beginPath();
          seg.forEach(([t, v], i) => (i ? ctx.lineTo(X(t), Y(v)) : ctx.moveTo(X(t), Y(v))));
          ctx.strokeStyle = tg ? tg.stroke : col; ctx.lineWidth = s.width || 2;
          ctx.lineJoin = "round"; ctx.lineCap = "round";
          if (s.alpha) ctx.globalAlpha = s.alpha;
          if (s.dash) ctx.setLineDash(s.dash);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;
        }

        if (s.endDot !== false) {
          const [t, v] = pts[pts.length - 1];
          if (isNum(v)) dot(ctx, X(t), Y(v), tg ? TempScale.lineColor(toC(v)) : col, surface);
        }
      }
      ctx.restore();
      ({ Y, lo, hi } = axisOf({}));

      // Crosshair
      this._hits = []; this._hx = null;
      const synced = this.hover === null && this._syncT !== null && this._syncT !== undefined && this._syncT >= t0 && this._syncT <= t1;
      if (this.hover !== null || synced) {
        const hx = synced ? X(this._syncT) : Math.max(g.l, Math.min(g.l + pw, this.hover));
        const ht = synced ? this._syncT : t0 + ((hx - g.l) / pw) * (t1 - t0);
        for (const s of this.series) {
          if (s.noTip) continue;     // decorative series (background, marker): neither crosshair nor tooltip
          const p = nearest(s, ht, Math.max(this.o.maxGap || 0, s.bucket || 0, (s.tipEnd && s.maxGap) || 0));
          if (p) this._hits.push({ s, p });
        }
        if (this._hits.some((h) => h.s.tipRank !== undefined)) {
          this._hits.sort((a, b) => (a.s.tipRank || 0) - (b.s.tipRank || 0));
        }
        const ref = this._hits[0];
        if (ref) {
          const x = Math.round(X(center(ref.s, ref.p))) + 0.5;
          this._hx = x;
          ctx.strokeStyle = muted; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(x, g.t); ctx.lineTo(x, g.t + ph); ctx.stroke();
          for (const { s, p } of this._hits) {
            if (!isNum(p[1]) || s.ghost) continue;
            const ts = s.tempScale && window.TempScale;
            const toC = s._g === "temp" ? (v) => WXU.back("temp", v) : (v) => v;
            const col = (v) => (ts ? TempScale.lineColor(toC(v)) : css(s.color));
            const Ys = axisOf(s).Y;
            if (s.type === "line" || s.type === "dots") dot(ctx, X(p[0]), Ys(p[1]), col(p[1]), surface);
            else if (s.type === "band") { dot(ctx, X(p[0]), Ys(p[1]), col(p[1]), surface, 3); dot(ctx, X(p[0]), Ys(p[2]), col(p[2]), surface, 3); }
          }
        }
      }
    }

    showTip(e) {
      const el = tip();
      if (!el) return;
      if (!this._hits || !this._hits.length) { el.hidden = true; return; }
      const cs = this._tipCharts();
      if (cs.length < 2) el.innerHTML = `<div class="t">${this.tipHead()}</div>${this.tipRows().join("")}`;
      else {
        // one section per chart (title, values), separated by a rule; title omitted
        // for a single value with the same label (e.g. Solar radiation);
        // syncHead option: if the times differ, each section has its own, without common heading
        const head = this.tipHead(), split = !!this.o.syncHead && cs.some((c) => c.tipHead() !== head);
        el.innerHTML = (split ? "" : `<div class="t">${head}</div>`) + cs.map((c) => {
          const rows = c.tipRows(), title = split ? c.tipHead() : typeof c.o.title === "function" ? c.o.title() : c.o.title;
          const one = c._hits.length === 1 && c._hits[0].s.label === title;
          return `<div class="tip-sec">${title && !one ? `<div class="tip-h">${esc(title)}</div>` : ""}${rows.join("")}</div>`;
        }).join("");
      }
      el.hidden = false;
      const w = el.offsetWidth, h = el.offsetHeight;
      let x = e.clientX + 14, y = e.clientY - h - 12;
      if (x + w > innerWidth - 8) x = e.clientX - w - 14;
      if (y < 8) y = e.clientY + 16;
      el.style.left = x + "px"; el.style.top = y + "px";
    }
    // tooltip heading (date of the first crosshair point: this._hits)
    tipHead() {
      const { s, p } = this._hits[0];
      const tc = center(s, p);
      if (this.o.tipHead) return this.o.tipHead(tc, s, p);
      if (s.type === "bar") return `${fr(p[0], { hour: "2-digit", minute: "2-digit" })} – ${fr(MiniChart.barEnd(s, p), { hour: "2-digit", minute: "2-digit" })}`;
      return fr(p[0], { weekday: "short", hour: "2-digit", minute: "2-digit" });
    }
    // tooltip lines: one per crosshair point
    tipRows() {
      return this._hits.map(({ s, p }) => {
        // displayed unit and decimals (WXU); second scale: y2 options
        const U = (this._u || {})[s.axis === "right" ? "R" : "L"] || { d: this.o.decimals, u: this.o.unit || "" };
        const d = U.d, u = esc(U.u);
        const toC = s._g === "temp" ? (v) => WXU.back("temp", v) : (v) => v;
        const val = this.o.valueFormat ? `<b>${this.o.valueFormat(p[1])}</b>`
          : s.type === "range" && s.midTick && p[3] !== null && p[3] !== undefined
            ? `<b>${fmtNum(p[1], d)}</b> – <b>${fmtNum(p[2], d)}</b> ${u} · ${esc(WXL.t("Charts", "avg."))} <b>${fmtNum(p[3], d)}</b> ${u}`
          : s.type === "band" || s.type === "range" ? `<b>${fmtNum(p[1], d)}</b> – <b>${fmtNum(p[2], d)}</b> ${u}`
          : `<b>${fmtNum(p[1], d)}</b> ${u}`;
        const sw = s.pointColor ? s.pointColor(p._src || p)
          : s.tempScale && window.TempScale ? TempScale.stepColor(toC(s.type === "band" ? (p[1] + p[2]) / 2 : p[1])) : css(s.color);
        return `<div><i style="background:${esc(sw)}"></i>${esc(s.label)} ${val}</div>`;
      });
    }
  }

  // ------------------------------------------------------------------
  // Clickable legends: hide / show a curve again
  // ------------------------------------------------------------------
  const chartsOf = (ul) => (ul && ul._mc ? ul._mc : []);
  function syncLegend(ul) {
    const cs = chartsOf(ul);
    ul.querySelectorAll(":scope > li[data-s]").forEach((li) => {
      const c = cs[+(li.dataset.sc || 0)];
      // a chart with a single series: nothing to hide
      if (!c || !c.series || c.series.length < 2) { li.classList.remove("lg-tg", "lg-off"); li.removeAttribute("role"); li.removeAttribute("tabindex"); return; }
      const idx = li.dataset.s.split(",").map(Number);
      const off = idx.every((i) => c.off.has(i));
      const name = li.textContent.replace(/\s+/g, " ").trim();
      li.classList.add("lg-tg");
      li.classList.toggle("lg-off", off);
      li.setAttribute("role", "button");
      li.tabIndex = 0;
      li.setAttribute("aria-pressed", String(!off));
      li.title = WXL.t("Common", off ? "Show “{name}” on the chart" : "Hide “{name}” on the chart", { name });
    });
  }
  // links a legend (ul) to one or more charts; to be called again after each
  // rebuild of the legend (state of the items applied again)
  MiniChart.linkLegend = (ul, charts) => {
    if (!ul) return;
    const cs = (Array.isArray(charts) ? charts : [charts]).filter(Boolean);
    if (!cs.length) return;
    ul._mc = cs;
    const lis = [...ul.children].filter((x) => x.tagName === "LI");
    if (!lis.some((x) => x.dataset.s !== undefined) && cs[0].series && lis.length === cs[0].series.length) {
      lis.forEach((x, i) => (x.dataset.s = String(i)));
    }
    syncLegend(ul);
  };
  function onLegend(e) {
    const li = e.target.closest && e.target.closest("li.lg-tg[data-s]");
    if (!li) return;
    if (e.type === "keydown") {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
    }
    const ul = li.parentElement, c = chartsOf(ul)[+(li.dataset.sc || 0)];
    if (!c) return;
    c.toggleSeries(li.dataset.s.split(",").map(Number));
    syncLegend(ul);
  }
  document.addEventListener("click", onLegend);
  document.addEventListener("keydown", onLegend);

  function center(s, p) {
    return s.type === "bar" ? (p[0] + MiniChart.barEnd(s, p)) / 2 : p[0];
  }

  function dot(ctx, x, y, col, surface, r = 4) {
    ctx.beginPath(); ctx.arc(x, y, r + 2, 0, Math.PI * 2); ctx.fillStyle = surface; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
  }

  // closest point to t (null if too far: no crosshair over a gap)
  function nearest(s, t, maxGap) {
    const a = s.data;
    if (!a.length) return null;
    if (s.type === "bar") {
      // archive record: timestamped at the end of its interval, which belongs to it
      for (const p of a) if (s.rec ? t > p[0] && t <= p[2] : t >= p[0] && t < MiniChart.barEnd(s, p)) return p;
      return null;
    }
    let lo = 0, hi = a.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      // tipEnd: a point exactly at t is the start of the slot, as for the bars
      // (tipEnd: "incl", next to bars per record: it is the end of the slot)
      if (a[m][0] < t || (s.tipEnd && s.tipEnd !== "incl" && a[m][0] === t)) lo = m; else hi = m;
    }
    // tipEnd (running total next to bars): point at the end of the hovered time slot
    const p = s.tipEnd ? (a[lo][0] > t || (s.tipEnd === "incl" && a[lo][0] === t) ? a[lo] : a[hi])
      : Math.abs(a[lo][0] - t) <= Math.abs(a[hi][0] - t) ? a[lo] : a[hi];
    return maxGap && Math.abs(p[0] - t) > maxGap ? null : p;
  }

  window.MiniChart = MiniChart;

  // ------------------------------------------------------------------
  // Temperature colour scales (window.TempScale)
  //   TEMP_STOPS: continuous scale — Hi-Low bars (detail pages 30 / 365 / 730 d,
  //                "over the years"), legend legend(), swatch hiloSwatch()
  //   TEMP_STEPS: 3 °C steps — curves (tempScale), figures (textColor),
  //                legend stepLegend(), swatch swatch()
  // ------------------------------------------------------------------
  window.TempScale = (function () {
  // Colour of a temperature, interpolated between the stops. Three families separated by
  // sharp breaks (two stops at the same value):
  //   ≤ 0 °C: blues (from darkest to lightest); 0 – 10 °C: greens;
  //   > 10 °C: from yellow (10 °C) to orange then red (40 °C).
  // Two sets: light / dark theme (lightened shades on a dark background).
  const TEMP_STOPS = {
    light: [[-10, "#0b2a7a"], [-5, "#1a4fc4"], [0, "#5b9be8"],
            [0, "#2e8b57"], [10, "#7cb342"],
            [10, "#e6b800"], [20, "#f28c1e"], [27, "#e8501a"], [33, "#c81e1e"], [40, "#7a0a0a"]],
    dark:  [[-10, "#2f5fe0"], [-5, "#4a7ef0"], [0, "#7fb2f5"],
            [0, "#3fa86b"], [10, "#8fcc4f"],
            [10, "#ffd21a"], [20, "#ffa02a"], [27, "#ff6a2a"], [33, "#ff3b30"], [40, "#ff4d6d"]],
  };
  const darkMode = () => {
    const t = document.documentElement.dataset.theme;
    return t ? t === "dark" : DARK_MQ.matches;
  };
  function color(v) {
    const st = TEMP_STOPS[darkMode() ? "dark" : "light"];
    if (v <= st[0][0]) return st[0][1];
    if (v >= st[st.length - 1][0]) return st[st.length - 1][1];
    let i = 0; while (v > st[i + 1][0]) i++;
    const [v0, c0] = st[i], [v1, c1] = st[i + 1], f = (v - v0) / (v1 - v0);
    const a = parseInt(c0.slice(1), 16), b = parseInt(c1.slice(1), 16);
    const ch = (sh) => Math.round(((a >> sh) & 255) * (1 - f) + ((b >> sh) & 255) * f);
    return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
  }
  // gridlines and labels of the legends in the chosen unit (WXU, nav.js); positions in °C
  const tU = () => (window.WXU ? WXU.get("temp") : "°C");
  const tLab = (v) => (window.WXU ? WXU.fmt("temp", v, 0) : String(v)).replace("-", "−");
  function legend() {
    // gradient and gridlines proportional to the values (stops not evenly spaced)
    const st = TEMP_STOPS[darkMode() ? "dark" : "light"];
    const v0 = st[0][0], v1 = st[st.length - 1][0], pos = (v) => ((v - v0) / (v1 - v0)) * 100;
    const grad = st.map(([v, c]) => `${c} ${pos(v).toFixed(1)}%`).join(", ");
    const ticks = [-10, 0, 10, 20, 30, 40].filter((v) => v >= v0 && v <= v1)
      .map((v) => `<span style="left:${pos(v).toFixed(1)}%">${tLab(v)}</span>`).join("");
    return `<span class="tscale"><span class="tscale-bar" style="background:linear-gradient(90deg, ${grad})"></span>` +
      `<span class="tscale-lab">${ticks}</span></span> ` + WXL.t("Charts", "colour: daily mean ({unit})", { unit: tU() });
  }
  // ------------------------------------------------------------------
  // 3 °C steps (temperature curves and figures): one fixed colour per band,
  // [upper bound included, colour] — v gets the colour of the first band
  // whose bound is ≥ v; beyond the last bound, the last colour.
  //   ≤ 0 °C: blues; 0 – 10 °C: greens; > 10 °C: from yellow to red (3 °C bands
  //   from 10 °C, up to 40 °C). The 6 – 10 °C band is 4 °C wide so that the
  //   limit of the greens falls at 10 °C.
  // ------------------------------------------------------------------
  const TEMP_STEPS = {
    light: [[-9, "#0b2a7a"], [-6, "#1640a8"], [-3, "#2463d0"], [0, "#5b9be8"],
            [3, "#2e8b57"], [6, "#4f9e48"], [10, "#7cb342"],
            [13, "#e6c200"], [16, "#e6a800"], [19, "#f29400"], [22, "#f27f1e"], [25, "#ec6a1a"],
            [28, "#e5531a"], [31, "#d9381a"], [34, "#c81e1e"], [37, "#a51212"], [40, "#7a0a0a"]],
    dark:  [[-9, "#2f5fe0"], [-6, "#4a7ef0"], [-3, "#6a9cf3"], [0, "#8fbdf7"],
            [3, "#3fa86b"], [6, "#62b85a"], [10, "#8fcc4f"],
            [13, "#ffd21a"], [16, "#ffbf1a"], [19, "#ffa82a"], [22, "#ff922a"], [25, "#ff7a2a"],
            [28, "#ff632a"], [31, "#ff4d2e"], [34, "#ff3b30"], [37, "#ff3f55"], [40, "#ff4d6d"]],
  };
  const steps = () => TEMP_STEPS[darkMode() ? "dark" : "light"];
  function stepColor(v) {
    const st = steps();
    for (const [up, c] of st) if (v <= up) return c;
    return st[st.length - 1][1];
  }
  // Figures: 95 % of the band colour, 5 % of the text colour
  // (very slightly darkened in the light theme, lightened in the dark theme).
  function textColor(v) {
    return `color-mix(in oklab, ${stepColor(v)} 95%, var(--text))`;
  }
  // Curves (canvas: no color-mix nor CSS variables): same mix, 95 %.
  const rgbOf = (c) => {
    const m = /^#([0-9a-f]{6})$/i.exec(c.trim());
    if (m) { const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
    const r = /rgba?\(([^)]+)\)/.exec(c);
    return r ? r[1].split(",").slice(0, 3).map(Number) : [128, 128, 128];
  };
  const textRgb = () => rgbOf(css("--text") || "#000");
  function lineColor(v, k = 0.95, b = textRgb()) {
    const a = rgbOf(stepColor(v));
    return `rgb(${a.map((x, i) => Math.round(x * k + b[i] * (1 - k))).join(",")})`;
  }
  // Stepped vertical canvas gradient: fixed colour per band, sharp break at each
  // bound (Y: value -> pixel)
  function gradient(ctx, Y, lo, hi) {
    const y0 = Y(lo), y1 = Y(hi);
    if (!isFinite(y0) || !isFinite(y1) || y0 === y1) return null;
    const stroke = ctx.createLinearGradient(0, y0, 0, y1), fill = ctx.createLinearGradient(0, y0, 0, y1);
    const txt = textRgb(), eps = (hi - lo) * 1e-5, off = (v) => (v - lo) / (hi - lo);
    const add = (v, at) => { stroke.addColorStop(at, lineColor(v, 0.95, txt)); fill.addColorStop(at, stepColor(v)); };
    add(lo, 0);
    for (const [up] of steps()) {
      if (up > lo && up < hi) { add(up, off(up)); add(up + eps, Math.min(1, off(up) + 1e-6)); }
    }
    add(hi, 1);
    return { stroke, fill };
  }
  // Legend swatch (HTML) of a curve: four representative bands
  // (cold, cool, mild, warm)
  function swatch(band) {
    const c = [-2, 5, 14, 24].map(stepColor);
    const grad = `linear-gradient(90deg, ${c.map((x, i) => `${x} ${i * 25}% ${(i + 1) * 25}%`).join(", ")})`;
    return `<i class="${band ? "band " : ""}tgrad" style="background:${grad}${band ? ";opacity:.45" : ""}"></i>`;
  }
  // Legend swatch of the Hi-Low bars (continuous scale, warm at the top)
  function hiloSwatch() {
    const st = TEMP_STOPS[darkMode() ? "dark" : "light"];
    return `<i class="hilo" style="background:linear-gradient(0deg, ${st[0][1]}, ${st[Math.floor(st.length / 2)][1]}, ${st[st.length - 1][1]})"></i>`;
  }
  // Legend of the curves: 3 °C bands, proportional width (from −12 to 40 °C)
  function stepLegend() {
    const st = steps(), v0 = -12, v1 = 40, pos = (v) => ((Math.max(v0, Math.min(v1, v)) - v0) / (v1 - v0)) * 100;
    let prev = v0;
    const grad = st.map(([up, c]) => { const s = `${c} ${pos(prev).toFixed(1)}% ${pos(up).toFixed(1)}%`; prev = up; return s; }).join(", ");
    const ticks = [-9, 0, 10, 19, 28, 40].map((v) => `<span style="left:${pos(v).toFixed(1)}%">${tLab(v)}</span>`).join("");
    const w = (window.WXU ? WXU.delta("temp", 3) : 3).toLocaleString(WXL.locale, { maximumFractionDigits: 1 });
    return `<span class="tscale"><span class="tscale-bar" style="background:linear-gradient(90deg, ${grad})"></span>` +
      `<span class="tscale-lab">${ticks}</span></span> ` + WXL.t("Charts", "colour: steps of {step} {unit}", { step: w, unit: tU() });
  }
  return { color, stepColor, textColor, lineColor, gradient, swatch, hiloSwatch, legend, stepLegend, darkMode };
  })();
})();
