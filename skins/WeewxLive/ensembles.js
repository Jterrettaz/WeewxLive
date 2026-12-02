/* weewx-live — page « Prévisions — Ensembles » (ensembles.html).
 * Données : data/ensembles.json, produit par weewx (livejson.ensembles) à partir de l'API
 * Ensemble d'Open-Meteo : pour chaque modèle configuré ([LiveJSON] [[ensembles]] models),
 * les membres de température, vent et pression (un point toutes les « step » heures) et les
 * valeurs journalières de chaque membre (max., min., pluie, vent max., pression moyenne).
 * Tout le reste est calculé ici selon les modèles cochés et l'horizon choisi :
 *   - graphiques « chaque membre » (couleur du modèle) avec moyenne groupée et bande 10–90 % ;
 *   - pluie par jour (moyenne groupée, 90e centile, moyenne de chaque modèle) et probabilité ;
 *   - comparaison des modèles, tableau jour après jour.
 * Inspiré de la page « Prévisions Open-Meteo » de Météo Sciez (scripts de digitalurban). */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const root = $("en-root");
  if (!root) return;

  const isNum = (v) => v !== null && v !== undefined && !isNaN(v);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // textes de la langue choisie (i18n.js)
  const te = WXL.ctx("Ensembles"), tc = WXL.ctx("Common");
  const fmt = (v, d = 1) => (isNum(v) ? Number(v).toLocaleString(WXL.locale, { minimumFractionDigits: d, maximumFractionDigits: d }) : "—");
  // jours « AAAA-MM-JJ » et heures : fuseau de la station (WXT, nav.js)
  const tOf = WXT.iso;
  // unités d'affichage (WXU, nav.js) : données métriques converties à l'affichage ;
  // ud : écart (sans décalage, °C -> °F × 1,8)
  const uf = (g, v, d) => (isNum(v) ? WXU.fmt(g, v, d) : "—");
  const ul = (g) => WXU.get(g);
  const ud = (g, v, d) => fmt(WXU.delta(g, v), WXU.dec(g, d));
  const dayLabel = (iso) => WXT.fmt(tOf(iso), { weekday: "short", day: "numeric", month: "short" });
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const mean = (a) => (a.length ? sum(a) / a.length : null);
  function pct(sorted, q) {
    if (!sorted.length) return null;
    const x = (sorted.length - 1) * q, i = Math.floor(x), f = x - i;
    return i + 1 >= sorted.length ? sorted[i] : sorted[i] + f * (sorted[i + 1] - sorted[i]);
  }
  // statistiques d'une liste de valeurs (null ignorés)
  function stats(vals) {
    const v = vals.filter(isNum).sort((a, b) => a - b);
    if (!v.length) return null;
    return { n: v.length, mean: mean(v), p10: pct(v, 0.1), p90: pct(v, 0.9), min: v[0], max: v[v.length - 1], vals: v };
  }
  // couleurs des modèles (variables CSS --m1 … --m8, dans l'ordre de la configuration)
  const PAL = ["--m1", "--m2", "--m3", "--m4", "--m5", "--m6", "--m7", "--m8"];
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem("weewx-ens-" + k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem("weewx-ens-" + k, JSON.stringify(v)); } catch (e) { /* stockage indisponible */ } },
  };

  let D = null, MODELS = [], sel = new Set(), H = 3;
  const charts = {};

  // ------------------------------------------------------------------
  // Chargement
  // ------------------------------------------------------------------
  async function load() {
    let d;
    try {
      const opt = { cache: "no-store" };
      if (window.AbortSignal && AbortSignal.timeout) opt.signal = AbortSignal.timeout(30000);
      const r = await fetch("data/ensembles.json?_=" + Math.floor(Date.now() / 600000), opt);
      if (!r.ok) throw new Error("HTTP " + r.status);
      d = await r.json();
      if (d.error) throw new Error(d.error);
      if (!Array.isArray(d.models)) throw new Error(tc("no model"));
    } catch (e) {
      // relecture en échec : prévisions déjà affichées conservées
      if (!D) root.innerHTML = `<p class="muted">${esc(te("Ensemble forecasts unavailable ({error}).", { error: e.message }))}</p>`;
      return;
    }
    if (D && d.generated && d.generated === D.generated) return;   // fichier inchangé
    D = d;
    // version de l'extension qui a produit les données (diagnostic)
    if ($("gen") && D.version) $("gen").textContent = " · " + tc("computed by weewx-live {version}", { version: D.version });
    MODELS = D.models.filter((m) => !m.error && m.daily && m.daily.dates && m.daily.dates.length);
    MODELS.forEach((m, i) => (m.color = PAL[i % PAL.length]));
    const saved = store.get("sel");
    sel = new Set((Array.isArray(saved) ? saved : []).filter((id) => MODELS.some((m) => m.id === id)));
    if (!sel.size) MODELS.forEach((m) => sel.add(m.id));
    const hs = horizons();
    const sh = store.get("h");
    H = hs.includes(sh) ? sh : hs.includes(D.horizon) ? D.horizon : hs[0];
    if (!MODELS.length) {
      root.innerHTML = `<p class="muted">${esc(te("No model available for now."))}</p>${errors()}`;
      return;
    }
    build();
    update();
  }

  // horizons proposés (jours)
  const horizons = () => (Array.isArray(D.horizons) && D.horizons.length ? D.horizons : [3, 7, 10, 16]);

  function errors() {
    const bad = D.models.filter((m) => m.error);
    const stale = D.models.filter((m) => m.stale);
    return (bad.length ? `<p class="en-warn">${esc(te("Unavailable: {list}.", { list: bad.map((m) => `${m.short} (${m.error})`).join(", ") }))}</p>` : "") +
      (stale.length ? `<p class="en-warn">${esc(te("Previous data kept (download failed): {list}.", { list: stale.map((m) => m.short).join(", ") }))}</p>` : "");
  }

  // ------------------------------------------------------------------
  // Structure de la page
  // ------------------------------------------------------------------
  function build() {
    // page reconstruite (relecture des données) : anciens graphiques libérés
    Object.keys(charts).forEach((k) => { charts[k].destroy(); delete charts[k]; });
    const hs = horizons();
    root.innerHTML = `
      <div class="en-bar">
        <div class="en-chips" role="group" aria-label="${esc(te("Models shown"))}">
          ${MODELS.map((m) => `<button type="button" class="en-chip" data-id="${esc(m.id)}" style="--mc: var(${m.color})" title="${esc(m.label)}">
            <i></i><b>${esc(m.short)}</b><span>${esc(te("{n} members", { n: m.members }))}</span></button>`).join("")}
        </div>
        <div class="en-hz" role="group" aria-label="${esc(te("Horizon"))}">
          ${hs.map((h) => `<button type="button" data-h="${esc(h)}">${esc(te("{n} days", { n: h }))}</button>`).join("")}
        </div>
      </div>
      <p class="en-sum" id="en-sum"></p>
      ${errors()}
      <div class="en-grid">
        <article class="card en-card en-col-l"><header><h2>${esc(te("Temperature at 2 m — every member"))}</h2></header>
          <div class="chart en-chart" id="en-temp" role="img" aria-label="${esc(te("Temperature at 2 m: every member of the models"))}"></div>
          <ul class="legend" id="en-leg-temp"></ul></article>
        <article class="card en-card en-col-l" id="en-card-t850"><header><h2>${esc(te("Temperature at 850 hPa — every member"))}</h2></header>
          <div class="chart en-chart" id="en-t850" role="img" aria-label="${esc(te("Temperature at 850 hPa: every member of the models"))}"></div>
          <ul class="legend" id="en-leg-t850"></ul></article>
        <article class="card en-card en-col-l" id="en-card-t500"><header><h2>${esc(te("Temperature at 500 hPa — every member"))}</h2></header>
          <div class="chart en-chart" id="en-t500" role="img" aria-label="${esc(te("Temperature at 500 hPa: every member of the models"))}"></div>
          <ul class="legend" id="en-leg-t500"></ul></article>
        <article class="card en-card en-col-r"><header><h2>${esc(te("Rain — daily total and probability"))}</h2></header>
          <div class="chart en-chart en-chart-rain" id="en-rain" role="img" aria-label="${esc(te("Rain per day"))}"></div>
          <div class="chart en-chart-prob" id="en-prob" role="img" aria-label="${esc(te("Percentage of members forecasting rain"))}"></div>
          <ul class="legend" id="en-leg-rain"></ul></article>
        <article class="card en-card en-col-r"><header><h2>${esc(te("Mean wind — every member"))}</h2></header>
          <div class="chart en-chart" id="en-wind" role="img" aria-label="${esc(te("Wind: every member of the models"))}"></div>
          <ul class="legend" id="en-leg-wind"></ul></article>
        <article class="card en-card en-col-r"><header><h2>${esc(te("Pressure — every member"))}</h2></header>
          <div class="chart en-chart" id="en-press" role="img" aria-label="${esc(te("Pressure: every member of the models"))}"></div>
          <ul class="legend" id="en-leg-press"></ul></article>
      </div>
      <article class="card en-block" id="en-compare"></article>
      <article class="card en-block" id="en-days"></article>
      <p class="en-foot">${esc(te("Source: Open-Meteo Ensemble API · {models}.", { models: MODELS.map((m) => m.label).join(" · ") }))}
        ${te("This is not a human forecast; beyond day 7, treat it as a trend rather than a detailed forecast.")}</p>`;
    root.querySelectorAll(".en-chip").forEach((b) => b.addEventListener("click", () => {
      const id = b.dataset.id;
      if (sel.has(id)) { if (sel.size > 1) sel.delete(id); } else sel.add(id);
      store.set("sel", [...sel]);
      update();
    }));
    root.querySelectorAll(".en-hz button").forEach((b) => b.addEventListener("click", () => {
      H = +b.dataset.h; store.set("h", H); update();
    }));
  }

  // ------------------------------------------------------------------
  // Calculs : séries horaires groupées et statistiques journalières
  // ------------------------------------------------------------------
  const selected = () => MODELS.filter((m) => sel.has(m.id));

  // fenêtre affichée : du début des séries à minuit + H jours
  function window_() {
    const S = selected();
    const start = Math.min(...S.map((m) => m.t0).filter(isNum));
    const day0 = WXT.midnight(WXT.now());
    return { start, day0, end: WXT.addDays(day0, H) };
  }

  // séries d'une variable (temp / wind / press) : membres, moyennes par modèle, groupées.
  // Un modèle au pas de 3 ou 6 h publie des valeurs nulles entre ses échéances : seuls les
  // points présents sont gardés, et l'écart toléré entre deux points suit le pas réel le plus long.
  function hourly(key, w) {
    const S = selected();
    let step = 0;
    const members = [], perModel = [], cover = [];
    const bucket = new Map();     // t -> valeurs de tous les membres
    for (const m of S) {
      const rows = (m.series && m.series[key]) || [];
      const mm = new Map();
      for (const row of rows) {
        const data = [];
        row.forEach((v, i) => {
          const t = m.t0 + i * m.step;
          if (t > w.end || !isNum(v)) return;
          data.push([t, v]);
          if (!bucket.has(t)) bucket.set(t, []);
          bucket.get(t).push(v);
          if (!mm.has(t)) mm.set(t, []);
          mm.get(t).push(v);
        });
        members.push({ m, data });
      }
      const ts = [...mm.keys()].sort((a, b) => a - b);
      let ms = m.step || 3600;    // pas réel : plus petit écart entre deux échéances présentes
      for (let j = 1; j < ts.length; j++) ms = j === 1 ? ts[1] - ts[0] : Math.min(ms, ts[j] - ts[j - 1]);
      step = Math.max(step, ms);
      if (ts.length) cover.push({ has: mm, t0: ts[0], t1: ts[ts.length - 1] });
      perModel.push({ m, data: ts.map((t) => [t, mean(mm.get(t))]) });
    }
    // moyenne groupée : échéances communes à tous les modèles qui couvrent cet instant
    // (évite les dents de scie entre heures « un seul modèle » et heures « tous les modèles »)
    const ts = [...bucket.keys()].sort((a, b) => a - b)
      .filter((t) => cover.every((c) => t < c.t0 || t > c.t1 || c.has.has(t)));
    const grp = ts.map((t) => [t, stats(bucket.get(t))]);
    return { members, perModel, step, grp };
  }

  // statistiques journalières groupées (tous les modèles cochés) et par modèle
  function daily(w) {
    const S = selected();
    const dates = [];
    for (let i = 0; i < H; i++) dates.push(WXT.ymd(WXT.addDays(w.day0, i)));
    const thr = D.threshold;
    const days = dates.map((iso) => {
      const all = { tmax: [], tmin: [], rain: [], wind: [], press: [] };
      const per = [];
      let models = 0;
      for (const m of S) {
        const j = m.daily.dates.indexOf(iso);
        if (j < 0) continue;
        const pm = {};
        let any = false;
        for (const k of Object.keys(all)) {
          const v = (m.daily[k] || []).map((r) => r[j]).filter(isNum);
          if (v.length) any = true;
          all[k].push(...v);
          pm[k] = v.length ? mean(v) : null;
        }
        if (any) { models++; per.push({ m, ...pm }); }
      }
      const r = { iso, models, per, n: all.tmax.length };
      for (const k of Object.keys(all)) r[k] = stats(all[k]);
      if (r.rain) {
        r.prob = r.rain.vals.filter((v) => v >= thr - 1e-6).length / r.rain.n;
      }
      // confiance : dispersion des maxima (température) ; accord des membres et
      // dispersion des cumuls (pluie)
      if (r.tmax) {
        const sp = r.tmax.p90 - r.tmax.p10;
        r.confT = sp <= 2.5 ? 2 : sp <= 5 ? 1 : 0;
      }
      if (r.rain) {
        const a = Math.max(r.prob, 1 - r.prob), sp = r.rain.p90 - r.rain.p10;
        r.confR = a >= 0.85 && sp <= Math.max(3, r.rain.mean) ? 2 : a >= 0.7 ? 1 : 0;
      }
      return r;
    }).filter((r) => r.n);
    return days;
  }

  // ------------------------------------------------------------------
  // Graphiques
  // ------------------------------------------------------------------
  const CONF = [te("Low"), te("Medium"), te("High")];
  const confCls = (c) => ["en-low", "en-mid", "en-high"][c];

  function lineChart(id, key, unit, dec, w, opts) {
    const h = hourly(key, w);
    const many = h.members.length > 120;
    const s = [
      { type: "band", label: te("10–90 %"), color: "--text-2", alpha: 0.13, tipRank: 2,
        data: h.grp.map(([t, st]) => [t, st && st.n >= 3 ? st.p10 : null, st && st.n >= 3 ? st.p90 : null]) },
      ...h.members.map(({ m, data }) => ({ type: "line", label: m.short, color: m.color, width: 1, alpha: many ? 0.22 : 0.32, endDot: false, noTip: true, data, _m: m })),
      ...h.perModel.map(({ m, data }) => ({ type: "line", ghost: true, label: m.short, color: m.color, tipRank: 3, data, _m: m })),
      { type: "line", label: te("Ensemble mean"), color: "--text", width: 2.5, endDot: false, tipRank: 1,
        data: h.grp.map(([t, st]) => [t, st ? st.mean : null]) },
    ];
    const o = Object.assign({
      unit, decimals: dec, range: [w.start, w.end], xTicks: "day", maxGap: h.step * 1.5, yTicks: 4, padLeft: 44,
      tipHead: (t) => WXT.fmt(t, { weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }),
      series: s,
    }, opts || {});
    draw(id, o);
    const leg = $("en-leg-" + key);
    if (leg) {
      // indices des séries de chaque modèle (membres + moyenne du modèle) : clic sur la
      // légende = masquer / réafficher ce modèle
      const idx = (m) => s.map((x, i) => (x._m === m ? i : -1)).filter((i) => i >= 0).join(",");
      // modèles présents dans ce graphique (un modèle peut ne pas fournir la variable)
      leg.innerHTML = selected().filter((m) => m.series && m.series[key] && m.series[key].length).map((m) => `<li data-s="${idx(m)}"><i style="background:var(${m.color})"></i>${esc(m.short)}</li>`).join("") +
        `<li data-s="${s.length - 1}"><i style="background:var(--text)"></i>${esc(te("Ensemble mean"))}</li><li data-s="0"><i class="band" style="background:var(--text-2);opacity:.35"></i>${esc(te("10–90 %"))}</li>`;
      MiniChart.linkLegend(leg, charts[id]);
    }
  }

  function draw(id, o) {
    if (charts[id]) { charts[id].setSeries(o.series, o); charts[id].draw(); }
    else { charts[id] = new MiniChart($(id), o); charts[id].draw(); }
  }

  function rainCharts(days, w) {
    const u = D.units.rain;
    const series = [
      { type: "bar", label: te("90th percentile"), color: "--grid", bucket: 86400, tipRank: 2,
        data: days.filter((r) => r.rain).map((r) => [tOf(r.iso), r.rain.p90]) },
      { type: "bar", label: te("Ensemble mean"), color: "--rain", bucket: 86400, tipRank: 1,
        data: days.filter((r) => r.rain).map((r) => [tOf(r.iso), r.rain.mean]) },
    ];
    selected().forEach((m) => series.push({
      type: "dots", label: m.short, color: m.color, r: 3.5, alpha: 1, tipRank: 3,
      data: days.map((r) => { const p = r.per.find((x) => x.m === m); return [tOf(r.iso) + 43200, p ? p.rain : null]; }).filter((p) => isNum(p[1])),
    }));
    draw("en-rain", { unit: u, decimals: 1, range: [w.day0, w.end], xTicks: "day", floor: 0, maxGap: 43200, yTicks: 4, padLeft: 44,
      tipHead: (t) => WXT.fmt(t, { weekday: "short", day: "numeric", month: "short" }),
      series });
    draw("en-prob", { unit: "%", decimals: 0, range: [w.day0, w.end], xTicks: "day", yFixed: [0, 100, 50], maxGap: 86400 * 1.5, padLeft: 44,
      yFormat: (v) => `${v} %`,
      tipHead: (t) => WXT.fmt(t, { weekday: "short", day: "numeric", month: "short" }),
      series: [{ type: "line", label: te("Members with rain (≥ {value})", { value: `${uf("rain", D.threshold, 1)} ${ul("rain")}` }), color: "--text", width: 2, endDot: false,
        data: days.filter((r) => isNum(r.prob)).map((r) => [tOf(r.iso) + 43200, Math.round(r.prob * 100)]) },
      { type: "dots", label: "", color: "--text", r: 3, alpha: 1, noTip: true,
        data: days.filter((r) => isNum(r.prob)).map((r) => [tOf(r.iso) + 43200, Math.round(r.prob * 100)]) }] });
    // légende commune aux deux graphiques ; clic : masquer / réafficher une série du
    // graphique de pluie (0, 1, puis un modèle par série) ; probabilité : non masquable
    $("en-leg-rain").innerHTML = `<li data-s="0"><i style="background:var(--grid)"></i>${esc(te("90th percentile"))}</li><li data-s="1"><i style="background:var(--rain)"></i>${esc(te("Ensemble mean"))}</li>` +
      selected().map((m, i) => `<li data-s="${i + 2}"><i class="dot" style="background:var(${m.color})"></i>${esc(m.short)}</li>`).join("") +
      `<li><i style="background:var(--text)"></i>${esc(te("% of members with rain (≥ {value})", { value: `${uf("rain", D.threshold, 1)} ${ul("rain")}` }))}</li>`;
    MiniChart.linkLegend($("en-leg-rain"), charts["en-rain"]);
  }

  // ------------------------------------------------------------------
  // Tableaux : comparaison des modèles, jour après jour
  // ------------------------------------------------------------------
  const nj = (n) => te(n > 1 ? "{n} days" : "{n} day", { n });

  // moyennes par modèle sur la période
  function compareModels(days) {
    return selected().map((m) => {
      const per = days.map((r) => r.per.find((x) => x.m === m)).filter(Boolean);
      const v = (k) => per.map((p) => p[k]).filter(isNum);
      return { m, days: per.length, tmax: mean(v("tmax")), tmin: mean(v("tmin")),
               rain: v("rain").length ? sum(v("rain")) : null, wind: mean(v("wind")), press: mean(v("press")) };
    });
  }

  function compareTable(days) {
    const cmp = compareModels(days);
    const withT = cmp.filter((c) => isNum(c.tmax));
    const hot = withT.length > 1 ? withT.reduce((a, b) => (b.tmax > a.tmax ? b : a)) : null;
    const cold = withT.length > 1 ? withT.reduce((a, b) => (b.tmax < a.tmax ? b : a)) : null;
    return `<header><h2>${esc(te("Model comparison · {days}", { days: nj(days.length) }))}</h2></header>
      <div class="cm-scroll"><table class="en-table">
        <thead><tr><th scope="col">${esc(te("Model"))}</th><th scope="col">${esc(te("Members"))}</th><th scope="col">${esc(te("Mean max"))}</th><th scope="col">${esc(te("Mean min"))}</th>
          <th scope="col">${esc(te("Rain"))}</th><th scope="col">${esc(te("Wind {unit}", { unit: ul("wind") }))}</th><th scope="col">${ul("press")}</th><th scope="col">${esc(te("Days"))}</th></tr></thead>
        <tbody>${cmp.map((c) => `<tr>
          <th scope="row"><span class="en-sq" style="background:var(${c.m.color})"></span><b>${esc(c.m.label)}</b><small>${esc(c.m.origin || "")}</small></th>
          <td>${esc(c.m.members)}</td>
          <td>${tcol(c.tmax)}${c === hot ? `<small class="en-hot">${esc(te("warmest"))}</small>` : c === cold ? `<small class="en-cold">${esc(te("coolest"))}</small>` : ""}</td>
          <td>${tcol(c.tmin)}</td><td>${isNum(c.rain) ? `${uf("rain", c.rain, 1)} ${ul("rain")}` : "—"}</td>
          <td>${uf("wind", c.wind, 0)}</td><td>${uf("press", c.press, 0)}</td><td>${c.days}/${days.length}</td></tr>`).join("")}</tbody>
      </table></div>`;
  }
  const tcol = (v) => (isNum(v) ? `<span class="en-t"${window.TempScale ? ` style="color:${TempScale.textColor(Math.round(v * 10) / 10)}"` : ""}>${uf("temp", v, 1)}°</span>` : "—");

  function dayTable(days) {
    const nS = selected().length;
    return `<header><h2>${esc(te("Day after day · all models combined"))}</h2></header>
      <div class="cm-scroll"><table class="en-table en-days">
        <thead><tr><th scope="col">${esc(te("Day"))}</th><th scope="col">${esc(te("Max {unit}", { unit: ul("temp") }))}</th><th scope="col">${esc(te("Min {unit}", { unit: ul("temp") }))}</th><th scope="col">${esc(te("Temp. conf."))}</th>
          <th scope="col">${esc(te("Chance of rain"))}</th><th scope="col">${esc(te("Rain {unit}", { unit: ul("rain") }))}</th><th scope="col">${esc(te("Rain conf."))}</th><th scope="col">${esc(te("Wind {unit}", { unit: ul("wind") }))}</th><th scope="col">${ul("press")}</th></tr></thead>
        <tbody>${days.map((r) => `<tr>
          <th scope="row">${dayLabel(r.iso)}${r.models < nS ? ` <small class="en-cov" title="${esc(te("models available that day"))}">${r.models}/${nS}</small>` : ""}</th>
          <td>${r.tmax ? `${tcol(r.tmax.mean)}<small>${uf("temp", r.tmax.p10, 1)}–${uf("temp", r.tmax.p90, 1)}° · ${esc(te("peak {value}", { value: uf("temp", r.tmax.max, 1) + "°" }))}</small>` : "—"}</td>
          <td>${r.tmin ? `${tcol(r.tmin.mean)}<small>${uf("temp", r.tmin.p10, 1)}–${uf("temp", r.tmin.p90, 1)}° · ${esc(te("min. {value}", { value: uf("temp", r.tmin.min, 1) + "°" }))}</small>` : "—"}</td>
          <td class="${isNum(r.confT) ? confCls(r.confT) : ""}">${isNum(r.confT) ? CONF[r.confT] : "—"}</td>
          <td>${isNum(r.prob) ? `<span class="en-pbar"><i style="width:${Math.round(r.prob * 100)}%"></i></span><small>${esc(te("{pct} % of members", { pct: Math.round(r.prob * 100) }))}</small>` : "—"}</td>
          <td>${r.rain ? `<b>${uf("rain", r.rain.mean, 1)}</b><small>${uf("rain", r.rain.p10, 1)}–${uf("rain", r.rain.p90, 1)} · ${esc(te("max {value}", { value: `${uf("rain", r.rain.max, 1)} ${ul("rain")}` }))}</small>` : "—"}</td>
          <td class="${isNum(r.confR) ? confCls(r.confR) : ""}">${isNum(r.confR) ? CONF[r.confR] : "—"}</td>
          <td>${r.wind ? `<b>${uf("wind", r.wind.mean, 0)}</b><small>p90 ${uf("wind", r.wind.p90, 0)}</small>` : "—"}</td>
          <td>${r.press ? uf("press", r.press.mean, 0) : "—"}</td></tr>`).join("")}</tbody>
      </table></div>
      <p class="cm-note">${esc(te("Daily table note", { rain: `${uf("rain", D.threshold, 1)} ${ul("rain")}`,
        high: `${ud("temp", 2.5, 1)} ${ul("temp")}`, medium: `${ud("temp", 5, 0)} ${ul("temp")}` }))}</p>`;
  }

  // ------------------------------------------------------------------
  // Affichage selon les modèles cochés et l'horizon
  // ------------------------------------------------------------------
  function update() {
    root.querySelectorAll(".en-chip").forEach((b) => b.setAttribute("aria-pressed", sel.has(b.dataset.id) ? "true" : "false"));
    root.querySelectorAll(".en-hz button").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.h === H ? "true" : "false"));
    const S = selected();
    const w = window_();
    const fetched = Math.max(...S.map((m) => m.fetched || 0));
    const maxDays = Math.max(...S.map((m) => m.daily.dates.length));
    $("en-sum").textContent = te("{n} members · {models} · up to {days} days", { n: sum(S.map((m) => m.members)), models: S.map((m) => `${m.short} ${m.members}`).join(" · "), days: maxDays }) +
      (fetched ? " · " + tc("data from {when}", { when: WXT.fmt(fetched, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) }) : "");
    const U = D.units;
    lineChart("en-temp", "temp", U.temp, 1, w);
    // température en altitude : carte masquée si aucun modèle affiché ne la fournit
    for (const k of ["t850", "t500"]) {
      const has = selected().some((m) => m.series && m.series[k] && m.series[k].length);
      $("en-card-" + k).hidden = !has;
      if (has) lineChart("en-" + k, k, U.temp, 1, w);
    }
    lineChart("en-wind", "wind", U.wind, 0, w, { floor: 0 });
    lineChart("en-press", "press", U.press, 0, w, { minRange: 10 });
    const days = daily(w);
    rainCharts(days, w);
    $("en-compare").innerHTML = compareTable(days);
    $("en-days").innerHTML = dayTable(days);
  }

  load();
  // relecture toutes les 30 minutes (données recalculées par weewx)
  setInterval(load, 30 * 60 * 1000);
})();
