/* weewx-live — page « Climatologie globale » (climatology.html) : une ligne par année de
 * l'historique de la station pour un jour (ex. tous les 2 décembre), un mois, une saison
 * météorologique ou l'année entière, et une ligne « Moyenne » (périodes complètes).
 * Données : data/climatology.json (séries journalières de toute la base, valeurs
 * métriques : tn, tx, tm en °C, rr en mm, fr en heures sous 0 °C) ; agrégation ici.
 * Vues « jour » et « mois » : graphiques par année (températures min. – max. et moyenne,
 * précipitations), comme le cadre « Ce jour et ce mois au fil des ans » du tableau de bord.
 * Choix de la vue et de la période dans l'adresse (#month-12, #day-12-02, #season-0, #year). */
(function () {
  "use strict";

  const REFRESH = 30 * 60 * 1000;
  const $ = (id) => document.getElementById(id);
  const isNum = (v) => v !== null && v !== undefined && !isNaN(v);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // textes de la langue choisie (i18n.js)
  const tg = WXL.ctx("Climatology"), tc = WXL.ctx("Common"), tl = WXL.ctx("Climate");
  const num = (v, d = 1) => (isNum(v) ? Number(v).toLocaleString(WXL.locale, { minimumFractionDigits: d, maximumFractionDigits: d }) : "—");
  // valeurs métriques affichées dans l'unité choisie par le visiteur (WXU, nav.js)
  const tv = (v) => (isNum(v) ? num(WXU.conv("temp", v), WXU.dec("temp", 1)) : "—");
  const rv = (v) => (isNum(v) ? num(WXU.conv("rain", v), WXU.dec("rain", 1)) : "—");
  const thr = (g, v, d = 1) => `${num(WXU.conv(g, v), WXU.dec(g, d))} ${WXU.get(g)}`;
  const MONTHS = WXL.months;
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  // saisons météorologiques : hiver (déc. – févr.), printemps, été, automne
  const SEASONS = ["Winter (Dec – Feb)", "Spring (Mar – May)", "Summer (Jun – Aug)", "Autumn (Sep – Nov)"];
  const SEASON_MONTHS = [[12, 1, 2], [3, 4, 5], [6, 7, 8], [9, 10, 11]];
  const ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 2.5h7l4 4v4.2M15 17.5H4v-15" fill="none"/><path d="M11 2.5v4h4" fill="none"/>' +
    '<circle cx="12.5" cy="13" r="3" fill="none"/><path d="M14.7 15.2l2.8 2.8"/></svg>';
  const UP = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 7.5l3-3 3 3"/></svg>';
  const DOWN = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3"/></svg>';
  const COMPLETE = 0.9;   // part des jours mesurés pour qu'une période soit complète

  let data = null, cfg = null;
  let idx = null;          // calendrier des jours de data/climatology.json
  const charts = {};
  const today = WXT.parts(WXT.now());
  const state = { view: "month", m: today.m, d: today.d, s: seasonOf(today.m), sort: "label", dir: -1 };

  function seasonOf(m) { return SEASON_MONTHS.findIndex((l) => l.includes(m)); }
  const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

  // ------------------------------------------------------------------
  // Adresse de la page : #month-12, #day-12-02, #season-1, #year
  // ------------------------------------------------------------------
  function readHash() {
    const h = location.hash.slice(1).split("-");
    if (!["day", "month", "season", "year"].includes(h[0])) return;
    state.view = h[0];
    if (h[0] === "month" && +h[1] >= 1 && +h[1] <= 12) state.m = +h[1];
    if (h[0] === "day" && +h[1] >= 1 && +h[1] <= 12) {
      state.m = +h[1];
      if (+h[2] >= 1) state.d = Math.min(+h[2], daysIn(2000, state.m));
    }
    if (h[0] === "season" && +h[1] >= 0 && +h[1] <= 3) state.s = +h[1];
  }
  function writeHash() {
    const p2 = (n) => String(n).padStart(2, "0");
    const h = state.view === "month" ? `month-${p2(state.m)}` : state.view === "day" ? `day-${p2(state.m)}-${p2(state.d)}`
      : state.view === "season" ? `season-${state.s}` : "year";
    history.replaceState(null, "", "#" + h);
  }

  // ------------------------------------------------------------------
  // Calendrier des séries : année, mois, jour de chaque indice
  // ------------------------------------------------------------------
  function buildIndex(d) {
    const [y0, m0, d0] = d.first.split("-").map(Number);
    const base = Date.UTC(y0, m0 - 1, d0);
    const n = d.days.tn.length;
    const Y = new Int16Array(n), M = new Int8Array(n), D = new Int8Array(n);
    for (let i = 0; i < n; i++) {
      const t = new Date(base + i * 864e5);
      Y[i] = t.getUTCFullYear(); M[i] = t.getUTCMonth() + 1; D[i] = t.getUTCDate();
    }
    const [ty, tm, td] = d.today.split("-").map(Number);
    return { Y, M, D, n, y0, m0, d0, first: base, today: Date.UTC(ty, tm - 1, td), ty };
  }
  const indexOf = (y, m, dd) => Math.round((Date.UTC(y, m - 1, dd) - idx.first) / 864e5);

  // périodes de la vue choisie : [{ label, key (tri), y, from, to (dates UTC incluses) }]
  function periods() {
    const out = [];
    // hiver en cours : décembre de l'année, hiver « année-(année + 1) »
    const last = state.view === "season" && state.s === 0 ? idx.ty + 1 : idx.ty;
    for (let y = idx.y0; y <= last; y++) {
      if (state.view === "day") {
        if (state.d > daysIn(y, state.m)) continue;              // 29 février
        const t = Date.UTC(y, state.m - 1, state.d);
        out.push({ label: String(y), key: y, y, from: t, to: t });
      } else if (state.view === "month") {
        out.push({ label: String(y), key: y, y, from: Date.UTC(y, state.m - 1, 1), to: Date.UTC(y, state.m - 1, daysIn(y, state.m)) });
      } else if (state.view === "season") {
        const ms = SEASON_MONTHS[state.s];
        if (state.s === 0) {                                       // hiver : décembre de l'année précédente
          out.push({ label: `${y - 1}-${y}`, key: y, y, from: Date.UTC(y - 1, 11, 1), to: Date.UTC(y, 1, daysIn(y, 2)) });
        } else {
          out.push({ label: String(y), key: y, y, from: Date.UTC(y, ms[0] - 1, 1), to: Date.UTC(y, ms[2] - 1, daysIn(y, ms[2])) });
        }
      } else {
        out.push({ label: String(y), key: y, y, from: Date.UTC(y, 0, 1), to: Date.UTC(y, 11, 31) });
      }
    }
    // périodes entièrement avant le début des données ou après aujourd'hui : écartées
    return out.filter((p) => p.to >= idx.first && p.from <= idx.today);
  }

  // statistiques d'une période
  function stats(p) {
    const T = data.days, th = data.thresholds || {};
    const frostC = th.frost ?? 0, iceC = th.ice ?? 0, heatC = th.heat ?? 30, rainMm = th.rain ?? 0.2;
    const expected = Math.round((p.to - p.from) / 864e5) + 1;
    const current = p.to >= idx.today;      // jour en cours compris (valeurs provisoires)
    const elapsed = Math.round((Math.min(p.to, idx.today) - p.from) / 864e5) + 1;
    const i0 = Math.max(0, indexOf(...ymdOf(p.from))), i1 = Math.min(idx.n - 1, indexOf(...ymdOf(p.to)));
    const sum = { tm: [0, 0], tn: [0, 0], tx: [0, 0] };
    let tmin = null, tmax = null, frost = 0, ice = 0, heat = 0, fr = null, rain = null, rainDays = 0, rainMax = null, measured = 0;
    for (let i = i0; i <= i1; i++) {
      const tn = T.tn[i], tx = T.tx[i], tm = T.tm[i], rr = T.rr[i], f = T.fr ? T.fr[i] : null;
      if (isNum(tn) || isNum(tx)) measured++;
      if (isNum(tm)) { sum.tm[0] += tm; sum.tm[1]++; }
      if (isNum(tn)) {
        sum.tn[0] += tn; sum.tn[1]++;
        if (tmin === null || tn < tmin) tmin = tn;
        if (tn < frostC) frost++;
      }
      if (isNum(tx)) {
        sum.tx[0] += tx; sum.tx[1]++;
        if (tmax === null || tx > tmax) tmax = tx;
        if (tx <= iceC) ice++;
        if (tx > heatC) heat++;
      }
      if (isNum(f)) fr = (fr || 0) + f;
      if (isNum(rr)) {
        rain = (rain || 0) + rr;
        if (rr >= rainMm - 1e-6) rainDays++;
        if (rainMax === null || rr > rainMax) rainMax = rr;
      }
    }
    const avg = (a) => (a[1] ? a[0] / a[1] : null);
    const hasT = sum.tn[1] || sum.tx[1];
    return {
      label: p.label, key: p.key, y: p.y, from: p.from, current,
      incomplete: measured < COMPLETE * (current ? elapsed : expected),
      empty: !measured && rain === null,
      tavg: avg(sum.tm), tminAvg: avg(sum.tn), tmin, tmaxAvg: avg(sum.tx), tmax,
      frost: hasT ? frost : null, ice: hasT ? ice : null, heat: hasT ? heat : null,
      frostH: fr, rain, rainDays: rain !== null ? rainDays : null, rainMax,
    };
  }
  function ymdOf(t) { const d = new Date(t); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]; }

  // ------------------------------------------------------------------
  // Colonnes
  // ------------------------------------------------------------------
  function columns() {
    const th = (data && data.thresholds) || {};
    const day = state.view === "day";
    const T = [
      { k: "tavg", h: tg("mean"), f: tv, cls: "gc-avg" },
      day ? { k: "tmin", h: tg("min."), f: tv, cls: "gc-lo gc-b" } : { k: "tminAvg", h: tg("mean min"), f: tv, cls: "gc-lo" },
      !day && { k: "tmin", h: tg("absolute min."), f: tv, cls: "gc-lo gc-b" },
      day ? { k: "tmax", h: tg("max."), f: tv, cls: "gc-hi gc-b" } : { k: "tmaxAvg", h: tg("mean max"), f: tv, cls: "gc-hi" },
      !day && { k: "tmax", h: tg("absolute max."), f: tv, cls: "gc-hi gc-b" },
      !day && { k: "frost", h: tg("frost days"), sub: tg("min < {value}", { value: thr("temp", th.frost ?? 0, 0) }), f: (v) => num(v, 0), avgD: 1 },
      !day && { k: "ice", h: tg("ice days"), sub: tg("max ≤ {value}", { value: thr("temp", th.ice ?? 0, 0) }), f: (v) => num(v, 0), avgD: 1 },
      { k: "frostH", h: tg("frost duration"), sub: tg("(h)"), f: (v) => num(v, 1) },
      !day && { k: "heat", h: tg("days > {value}", { value: thr("temp", th.heat ?? 30, 0) }), sub: tg("max."), f: (v) => num(v, 0), avgD: 1 },
    ].filter(Boolean);
    const R = [
      { k: "rain", h: tg("total"), sub: `(${WXU.get("rain")})`, f: rv },
      !day && { k: "rainDays", h: tg("rain days"), sub: `≥ ${thr("rain", th.rain ?? 0.2, 1)}`, f: (v) => num(v, 0), avgD: 1 },
      !day && { k: "rainMax", h: tg("daily max."), sub: `(${WXU.get("rain")})`, f: rv },
    ].filter(Boolean);
    return { T, R };
  }

  function periodName() {
    if (state.view === "day") return WXL.dayMonth(state.d, MONTHS[state.m - 1]);
    if (state.view === "month") return MONTHS[state.m - 1];
    if (state.view === "season") return tg(SEASONS[state.s]);
    return tg("Year");
  }

  // lien vers la page d'archives de la période (icône à gauche de l'année)
  function archLink(r) {
    const a = cfg && cfg.archives;
    if (!a) return "";
    const p2 = (n) => String(n).padStart(2, "0");
    if (state.view === "day" && a.day) {
      const [y, m, d] = ymdOf(r.from);
      if (a.days && (idx.today - r.from) / 864e5 >= a.days) return "";
      return `archive/day-${y}-${p2(m)}-${p2(d)}.html`;
    }
    if (state.view === "month") return a.climato ? `archive/climato-${r.y}-${p2(state.m)}.html` : a.month ? `archive/month-${r.y}-${p2(state.m)}.html` : "";
    if (state.view === "year") return a.climato ? `archive/climato-${r.y}.html` : a.year ? `archive/year-${r.y}.html` : "";
    return "";
  }

  // ------------------------------------------------------------------
  // Tableau
  // ------------------------------------------------------------------
  function renderTable(rows) {
    const { T, R } = columns();
    const cols = [...T, ...R];
    // ligne « Moyenne » : périodes complètes (ni en cours, ni incomplètes)
    const full = rows.filter((r) => !r.current && !r.incomplete);
    const mean = {};
    for (const c of cols) {
      const v = full.map((r) => r[c.k]).filter(isNum);
      mean[c.k] = v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    }
    // tri
    const k = state.sort, dir = state.dir;
    const sorted = rows.slice().sort((a, b) => {
      const va = k === "label" ? a.key : a[k], vb = k === "label" ? b.key : b[k];
      if (!isNum(va) && !isNum(vb)) return b.key - a.key;
      if (!isNum(va)) return 1;
      if (!isNum(vb)) return -1;
      return (va - vb) * dir || b.key - a.key;
    });
    const sortBtns = (key, label) => `<span class="gc-sort">` +
      [[1, UP, tg("ascending sort")], [-1, DOWN, tg("descending sort")]].map(([d, svg, t]) =>
        `<button type="button" data-sort="${key}" data-dir="${d}" aria-pressed="${state.sort === key && state.dir === d}"
          title="${esc(t)}" aria-label="${esc(label + " — " + t)}">${svg}</button>`).join("") + `</span>`;
    const head = (c) => `<th scope="col" class="cm-sub2">${esc(c.h)}${c.sub ? `<small>${esc(c.sub)}</small>` : ""}${sortBtns(c.k, c.h)}</th>`;
    const pname = cap(periodName().split(" (")[0]);
    const cell = (c, r) => {
      const v = r[c.k];
      return `<td class="${c.cls || ""}">${isNum(v) ? c.f(v) : "—"}</td>`;
    };
    const body = sorted.map((r) => {
      const href = archLink(r);
      const mark = r.current ? `<span class="cm-p" title="${esc(tg("current period (provisional values)"))}">*</span>`
        : r.incomplete ? `<span class="cm-p" title="${esc(tg("incomplete period"))}">°</span>` : "";
      const lab = href ? `<a class="cm-day" href="${esc(href)}">${ICON}<span>${esc(r.label)}</span>${mark}</a>`
        : `<span class="cm-day"><span class="cm-noicon"></span><span>${esc(r.label)}</span>${mark}</span>`;
      const cls = [r.current ? "gc-cur" : "", r.incomplete && !r.current ? "gc-inc" : ""].filter(Boolean).join(" ");
      return `<tr${cls ? ` class="${cls}"` : ""}><th scope="row">${lab}</th>${cols.map((c) => cell(c, r)).join("")}</tr>`;
    }).join("");
    const foot = `<tr><th scope="row">${esc(tg("Mean"))}</th>${cols.map((c) => {
      const v = mean[c.k];
      return `<td class="${c.cls || ""}">${isNum(v) ? (c.avgD ? num(v, 1) : c.f(v)) : "—"}</td>`;
    }).join("")}</tr>`;
    const tempH = `${tg("Temperature")} ${WXU.get("temp")}`;
    return `<table class="cm-table gc-table">
      <thead>
        <tr><th rowspan="2" scope="col" class="gc-pcol">${esc(pname)}${sortBtns("label", pname)}</th>
          <th colspan="${T.length}" scope="colgroup" class="cm-grp">${esc(tempH)}</th>
          <th colspan="${R.length}" scope="colgroup" class="cm-grp">${esc(tg("Precipitation"))}</th></tr>
        <tr>${T.map(head).join("")}${R.map(head).join("")}</tr>
      </thead>
      <tbody>${body || `<tr><td colspan="${cols.length + 1}" class="muted">${esc(tc("No data yet"))}</td></tr>`}</tbody>
      <tfoot>${foot}</tfoot>
    </table>`;
  }

  // ------------------------------------------------------------------
  // Graphiques (années en abscisse) : vues « jour » et « mois »
  // ------------------------------------------------------------------
  function yearChart(id, rows, kind, tip) {
    if (!window.MiniChart) return;
    const years = rows.map((r) => r.y);
    if (!years.length) return;
    const y0 = Math.min(...years), y1 = Math.max(...years);
    const opts = {
      range: [y0 - 0.6, y1 + 0.6], xTicks: "list", xTickList: years.map((y) => ({ t: y, label: String(y) })), yTicks: 4, padLeft: 40,
      tipHead: (t) => tip(Math.round(t)),
    };
    let series;
    if (kind === "temp") {
      Object.assign(opts, { unit: "°C", decimals: 1, minRange: 5 });
      series = [{
        type: "range", label: tc("Min. – max."), color: "--temp", bucket: 1, midTick: true, valueLabels: true,
        data: rows.filter((r) => isNum(r.tmin) && isNum(r.tmax)).map((r) => [r.y, r.tmin, r.tmax, r.tavg]),
        pointColor: (p) => (isNum(p[3]) ? TempScale.color(p[3]) : "var(--text-3)"),
      }];
    } else {
      Object.assign(opts, { unit: "mm", decimals: 1, floor: 0, minRange: 1 });
      series = [{ type: "bar", label: tl("Rain"), color: "--rain", data: rows.filter((r) => isNum(r.rain)).map((r) => [r.y - 0.5, r.rain, r.y + 0.5]) }];
    }
    if (!charts[id]) charts[id] = new MiniChart($(id), Object.assign({ series }, opts));
    else charts[id].setSeries(series, opts);
    charts[id].draw();
  }

  function renderCharts(rows) {
    const box = $("gc-charts");
    const show = state.view === "day" || state.view === "month";
    box.hidden = !show;
    if (!show) return;
    const mn = MONTHS[state.m - 1];
    let tip;
    if (state.view === "day") {
      const dm = WXL.dayMonth(state.d, mn);
      $("gc-th").textContent = tg("Temperatures on {date} over the years", { date: dm });
      $("gc-rh").textContent = tg("Precipitation on {date} over the years", { date: dm });
      tip = (y) => dm + " " + y;
    } else {
      $("gc-th").textContent = tg("Temperatures in {month} over the years", { month: mn, of_month: WXL.ofMonth(mn) });
      $("gc-rh").textContent = tg("Precipitation in {month} over the years", { month: mn, of_month: WXL.ofMonth(mn) });
      tip = (y) => WXL.fill(WXL.loc("month_year", "{month} {year}"), { month: mn, year: y });
    }
    const cur = (y) => (y === idx.ty && rows.some((r) => r.y === y && r.current) ? " " + tc("(current)") : "");
    const chartRows = rows.slice().sort((a, b) => a.y - b.y);
    yearChart("gc-temp", chartRows, "temp", (y) => tip(y) + cur(y));
    yearChart("gc-rain", chartRows, "rain", (y) => tip(y) + cur(y));
    $("gc-scale").innerHTML = TempScale.legend();
    document.querySelectorAll("#gc-charts .legend i.hilo").forEach((e) => (e.outerHTML = TempScale.hiloSwatch()));
  }

  // ------------------------------------------------------------------
  // Choix de la période
  // ------------------------------------------------------------------
  function renderPicker() {
    const opt = (v, label, sel) => `<option value="${v}"${sel ? " selected" : ""}>${esc(label)}</option>`;
    const monthSel = `<select id="gc-m" aria-label="${esc(tg("month"))}">${MONTHS.map((m, i) => opt(i + 1, m, i + 1 === state.m)).join("")}</select>`;
    let html = "";
    if (state.view === "day") {
      const n = daysIn(2000, state.m);
      html = `<label for="gc-d">${esc(tg("day:"))}</label><select id="gc-d">${Array.from({ length: n }, (_, i) => opt(i + 1, String(i + 1), i + 1 === state.d)).join("")}</select>${monthSel}`;
    } else if (state.view === "month") {
      html = `<label for="gc-m">${esc(tg("month:"))}</label>${monthSel}`;
    } else if (state.view === "season") {
      html = `<label for="gc-s">${esc(tg("season:"))}</label><select id="gc-s">${SEASONS.map((s, i) => opt(i, tg(s), i === state.s)).join("")}</select>`;
    }
    $("gc-pick").innerHTML = html;
    const on = (id, f) => { const e = $(id); if (e) e.addEventListener("change", () => { f(+e.value); update(); }); };
    on("gc-m", (v) => { state.m = v; state.d = Math.min(state.d, daysIn(2000, v)); });
    on("gc-d", (v) => { state.d = v; });
    on("gc-s", (v) => { state.s = v; });
    document.querySelectorAll("#gc-bar [data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === state.view)));
  }

  function subtitle() {
    const [y, m] = data.first.split("-").map(Number);
    const since = WXL.fill(WXL.loc("month_year", "{month} {year}"), { month: MONTHS[m - 1], year: y });
    const what = state.view === "day" ? tg("One row per year: values of the day {date}", { date: WXL.dayMonth(state.d, MONTHS[state.m - 1]) })
      : state.view === "season" ? tg(state.s === 0 ? "One row per meteorological winter (December to February)"
        : "One row per meteorological season (Spring: March to May, Summer: June to August, Autumn: September to November)")
      : tg("One row per year of the station history");
    return `${what} · ${tg("data since {since}", { since })}`;
  }

  function update() {
    if (!data) return;
    writeHash();
    renderPicker();
    const rows = periods().map(stats).filter((r) => !r.empty);
    $("gc-sub").textContent = subtitle();
    $("gc-wrap").innerHTML = renderTable(rows);
    const note = $("gc-note");
    note.hidden = false;
    note.textContent = tg("Days from 0:00 to 24:00 (station time). Frost duration: time spent below 0 °C (sum of the archive intervals).")
      .replace("0 °C", thr("temp", 0, 0)) + " " + tg("* current period (provisional values); ° incomplete period (less than 90 % of the days measured, greyed). Mean row: mean of the complete periods. Arrows below the headings: ascending or descending sort.");
    renderCharts(rows);
  }

  // clics : vue, tri
  $("gc-bar").addEventListener("click", (e) => {
    const b = e.target.closest("[data-view]");
    if (!b) return;
    state.view = b.dataset.view;
    update();
  });
  $("gc-wrap").addEventListener("click", (e) => {
    const b = e.target.closest("[data-sort]");
    if (!b) return;
    state.sort = b.dataset.sort; state.dir = +b.dataset.dir;
    update();
    const again = $("gc-wrap").querySelector(`[data-sort="${state.sort}"][data-dir="${state.dir}"]`);
    if (again) again.focus();
  });
  window.addEventListener("hashchange", () => { readHash(); update(); });
  // thème clair / sombre : légende et graphiques redessinés
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", update);

  async function load() {
    try {
      const r = await fetch("data/climatology.json?_=" + Math.floor(Date.now() / 60000), { cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      if (j.error) throw new Error(j.error);
      data = j;
      idx = buildIndex(j);
      $("gen").textContent = j.generated ? " · " + tg("generated {when}", { when: WXT.fmt(j.generated, { weekday: "short", hour: "2-digit", minute: "2-digit" }) }) : "";
      update();
    } catch (e) {
      if (!data) $("gc-wrap").innerHTML = `<p class="muted">${esc(tc("No data yet"))} (${esc(e.message)})</p>`;
      console.warn("climatology.json :", e.message);
    }
  }

  readHash();
  renderPicker();
  if (window.weewxConfig) window.weewxConfig.then((c) => { cfg = c; if (data) update(); }).catch(() => {});
  load();
  setInterval(load, REFRESH);
})();
