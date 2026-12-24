/* weewx-live — "Forecast verification" page (verification.html, "Forecasts" menu).
 * Data: data/verification.json, computed by weewx once a day before midnight
 * (livejson.verification_data): differences between the forecasts made the day before (D-1)
 * and three days before (D-3) by the models of [[forecast]] and the measured values. The rows
 * are already ranked by weewx. Reserved for the administrator if [[verification]] admin = true.
 * Metric values, shown in the units chosen by the visitor (WXU, nav.js);
 * texts: [Texts] [[Verification]] of the language files (i18n.js).
 * Taken from weewx-meteosciez. */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const root = $("vf-root");
  if (!root) return;

  const tr = WXL.ctx("Verification"), tc = WXL.ctx("Common");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const isNum = (v) => typeof v === "number" && !isNaN(v);
  const num = (v, d) => (isNum(v) ? v.toLocaleString(WXL.locale, { minimumFractionDigits: d, maximumFractionDigits: d }) : "--");
  const day = (iso) => WXT.fmt(WXT.iso(iso), { day: "numeric", month: "long", year: "numeric" });
  const banner = (html) => { root.innerHTML = `<p class="banner">${html}</p>`; };
  const LEADS = [1, 3];
  const lead = (n) => esc(tr("D-{n}", { n }));
  let D = null;

  // difference (°C or mm) in the visitor's unit, without offset; bias: always signed
  const diff = (g, v) => num(isNum(v) ? WXU.delta(g, v) : v, WXU.dec(g, 2));   // models are often close
  function bias(g, v) {
    const t = diff(g, v);
    if (!isNum(v)) return t;
    return !/[1-9]/.test(t) ? t.replace(/^[-\u2212]/, "") : v > 0 ? "+" + t : t;      // no "-0.00"
  }

  // ranks of the rows, already sorted by weewx: same ranking value, same rank (1, 2, 2, 4);
  // no rank without result
  function ranks(rows, value) {
    let rank = 0;
    return rows.map((r, i) => {
      if (!r.n) return "";
      if (!i || value(r) !== value(rows[i - 1])) rank = i + 1;
      return rank;
    });
  }

  // table of a card: cols = [header, unit], cells(row) = the cells after the name of the model,
  // value(row) = the ranking value
  function table(title, n, cols, rows, cells, value) {
    const rk = ranks(rows, value);
    return `<section class="card vf-card"><h3>${esc(title)} <span>${lead(n)}</span></h3><div class="vf-scroll">
      <table class="en-table vf-table"><thead><tr><th scope="col">${esc(tr("Model"))}</th>${cols.map(([h, u]) =>
        `<th scope="col">${esc(h)}${u ? `<small>${esc(u)}</small>` : ""}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((r, k) => `<tr><th scope="row"><div class="vf-name"><span class="vf-rank">${rk[k]}</span><span>${esc(D.models[r.id] || r.id)}</span></div></th>${cells(r).map((c, i) =>
        `<td>${i ? c : `<b>${c}</b>`}</td>`).join("")}</tr>`).join("")}</tbody></table></div></section>`;
  }
  const errTable = (key, n, title, g) => table(title, n,
    [[tr("Mean error"), WXU.get(g)], [tr("Bias"), WXU.get(g)], [tr("Days")]],
    D.tables[key][n], (r) => [diff(g, r.mae), bias(g, r.bias), r.n], (r) => r.mae);
  // ranked by % of missed rain + % of false alarms, as weewx does
  const detectTable = (n) => table(tr("Rain or no rain"), n,
    [[tr("Rain forecast"), "%"], [tr("False alarms"), "%"], [tr("Days")]],
    D.detect[n], (r) => [num(r.hit, 0), num(r.false, 0), r.n],
    (r) => ((isNum(r.hit) ? 100 - r.hit : 0) + (r.false || 0)).toFixed(1));

  // period really compared, not the one requested by "days" (count = 0: no date)
  function period() {
    if (!D.count) return tr("Forecasts of the models compared with the station's measurements");
    const end = day(D.last), n = { count: D.count, n: D.days };
    return D.first === D.last
      ? tr("Forecasts of the models compared with the station's measurements, on {day} (days compared: {count}, at most {n})", { day: end, ...n })
      : tr("Forecasts of the models compared with the station's measurements, from {start} to {end} (days compared: {count}, at most {n})", { start: day(D.first), end, ...n });
  }

  function render() {
    const t = `${WXU.fmt("rain", D.threshold, 1)} ${esc(WXU.get("rain"))}`;
    const b = (key) => `<b>${esc(tr(key))}</b>`;
    const any = Object.values(D.tables).some((x) => Object.values(x).some((rows) => rows.some((r) => r.n)));
    $("vf-sub").textContent = period();
    root.innerHTML = `${any ? "" : `<p class="banner">${esc(D.since
      ? tr("Forecasts saved; first results once the forecast days have been measured (the next day for D-1, three days later for D-3).")
      : tr("No forecast saved yet: this is done once a day, before midnight."))}</p>`}
      <div class="vf-grid">
        ${LEADS.map((n) => errTable("tmin", n, tr("Min. temperature"), "temp")).join("")}
        ${LEADS.map((n) => errTable("tmax", n, tr("Max. temperature"), "temp")).join("")}
        ${LEADS.map((n) => errTable("rain", n, tr("Rain"), "rain")).join("")}
        ${LEADS.map(detectTable).join("")}
      </div>
      <ul class="vf-notes">
        <li>${tr("{term}: forecast made the evening before, or three days before.", { term: `<b>${LEADS.map(lead).join(", ")}</b>` })}</li>
        <li>${tr("{term}: mean of the differences between forecast and measurement, whatever their sign; models are ranked from the smallest to the largest.", { term: b("Mean error") })}</li>
        <li>${tr("{term}: mean of the differences “forecast minus measured”; if positive, the model forecasts too warm or too much rain.", { term: b("Bias") })}</li>
        <li>${tr("{term}: only the days when the forecast or measured rain exceeds {threshold}.", { term: b("Rain"), threshold: t })}</li>
        <li>${tr("{term}: share of the days with measured rain (more than {threshold}) that the model had forecast.", { term: b("Rain forecast"), threshold: t })}
          ${tr("{term}: share of the days with forecast rain that stayed dry.", { term: b("False alarms") })}
          ${tr("Models are ranked by the total “% of missed rain + % of false alarms”, from the smallest to the largest.")}</li>
      </ul>`;
    $("gen").textContent = " · " + tr("computed on {when}", { when: WXT.fmt(D.computed, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) })
      + (D.version ? " · " + tc("computed by weewx-live {version}", { version: D.version }) : "");
  }

  const disabled = () => banner(esc(tr("Forecast verification is disabled on this site.")));

  async function load(cfg) {
    const c = (cfg && cfg.verification) || {};
    if (cfg && cfg.stationName) document.title = tr("Forecast verification — {station}", { station: cfg.stationName });
    if (c.enable === false) return disabled();
    if (!WXA.visible(c)) {
      return banner(tr("Page reserved for the administrator ({link}).", { link: `<a href="admin.html">${esc(tr("Settings → Admin"))}</a>` }));
    }
    try {
      const r = await fetch("data/verification.json?_=" + Math.floor(Date.now() / 60000), { cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const d = await r.json();
      if (d.enable === false) return disabled();
      if (d.error) throw new Error(d.error);
      D = d;
      render();
    } catch (e) {
      if (!D) banner(esc(tr("Verification unavailable ({error}).", { error: e.message || String(e) })));
    }
  }
  (window.weewxConfig || Promise.resolve(null)).catch(() => null).then((cfg) => {
    load(cfg);
    setInterval(() => load(cfg), 60 * 60 * 1000);
  });
})();
