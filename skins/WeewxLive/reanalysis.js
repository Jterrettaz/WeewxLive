/* weewx-live — page « Analyse climatique » (reanalysis.html, menu « Climatologie »).
 * Données : data/reanalysis.json, calculé par weewx (livejson.reanalysis_data) à partir des
 * valeurs journalières de l'API historique d'Open-Meteo (réanalyse ERA5 depuis 1940) :
 *   - indicateurs : pluie et température moyenne du mois en cours (du 1er au dernier jour
 *     disponible) et depuis le 1er janvier, écart à la normale, rang parmi toutes les années ;
 *   - cumul de pluie et température moyenne journalière de l'année, comparés à la normale,
 *     à la plage minimum – maximum de toutes les années et aux années extrêmes ; pluie et
 *     température par mois ; anomalie thermique annuelle ;
 *   - classements : mois en cours et « à ce jour » (1er janvier -> même jour), les plus secs,
 *     pluvieux, chauds et froids (10 premiers, puis le rang de l'année en cours).
 * Valeurs métriques, affichées dans les unités choisies par le visiteur (WXU, nav.js) ;
 * textes : [Texts] [[Reanalysis]] des fichiers de langue (i18n.js).
 * Repris de weewx-meteosciez (page « Analyse climatique », source Open-Meteo). */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const root = $("ra-root");
  if (!root) return;

  const tr = WXL.ctx("Reanalysis"), tc = WXL.ctx("Common");
  const isNum = (v) => v !== null && v !== undefined && !isNaN(v);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const num = (v, d) => v.toLocaleString(WXL.locale, { minimumFractionDigits: d, maximumFractionDigits: d });
  const month = (m) => WXL.months[m - 1];
  const uv = (g, v, d) => (isNum(v) ? `${WXU.fmt(g, v, d)} ${WXU.get(g)}` : "—");
  // écart de température (sans décalage °C -> °F), signé
  const dT = (v, d = 1) => (isNum(v) ? `${v >= 0 ? "+" : "−"}${num(Math.abs(WXU.delta("temp", v)), d)} ${WXU.get("temp")}` : "—");
  // rang : 1er, 2e… (règles ordinales de la langue : rank_one, rank_two, rank_few, rank_other)
  const ORD = (() => { try { return new Intl.PluralRules(WXL.locale, { type: "ordinal" }); } catch (e) { return null; } })();
  const ord = (n) => {
    const k = "rank_" + (ORD ? ORD.select(n) : "other"), s = tr(k);
    return WXL.fill(s === k ? tr("rank_other") : s, { n });
  };
  const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
  // « 1er novembre », « 16 novembre » (i18n.js)
  const dm = (d, m) => WXL.dayMonth(d, month(m));
  // période du 1er du mois m1 au jour d2 du mois m2 : « du 1er au 16 novembre » (même mois),
  // « du 1er janvier au 16 novembre »
  const fromTo = (m1, d2, m2) => (m1 === m2 && d2 === 1 ? tr("from {start}", { start: dm(1, m1) })
    : m1 === m2 ? tr("from {start} to {end} {month}", { start: WXL.dayMonth(1, "").trim(), end: d2, month: month(m2) })
      : tr("from {start} to {end}", { start: dm(1, m1), end: dm(d2, m2) }));

  let D = null;
  const charts = [];

  // ------------------------------------------------------------------
  // Classements : [{ y, v }] triés ; rang de l'année en cours
  // ------------------------------------------------------------------
  function ranking(vals, asc) {
    const rows = D.years.map((y, i) => ({ y, v: vals[i] })).filter((r) => isNum(r.v));
    rows.sort((a, b) => (asc ? a.v - b.v : b.v - a.v) || a.y - b.y);
    const rank = rows.findIndex((r) => r.y === D.year) + 1;
    return { rows, rank, n: rows.length };
  }
  // normale d'une fenêtre : moyenne des années de la période de référence
  function normalOf(vals) {
    const [a, b] = D.normal || [0, 0];
    return mean(D.years.map((y, i) => (y >= a && y <= b && y !== D.year ? vals[i] : null)).filter(isNum));
  }
  const cur = (vals) => vals[D.years.indexOf(D.year)];
  const NORM = () => D.normal.join("–");

  // ------------------------------------------------------------------
  // Indicateurs
  // ------------------------------------------------------------------
  function kpis() {
    const pr = cur(D.period.rain), pn = normalOf(D.period.rain);
    const yr = cur(D.ytd.rain), yn = normalOf(D.ytd.rain);
    const pt = cur(D.period.temp), ptn = normalOf(D.period.temp);
    const yt = cur(D.ytd.temp), ytn = normalOf(D.ytd.temp);
    const dryP = isNum(pr) && isNum(pn) && pr < pn, dryY = isNum(yr) && isNum(yn) && yr < yn;
    const rP = ranking(D.period.rain, dryP), rY = ranking(D.ytd.rain, dryY);
    const coldP = isNum(pt) && isNum(ptn) && pt < ptn, coldY = isNum(yt) && isNum(ytn) && yt < ytn;
    const tP = ranking(D.period.temp, coldP), tY = ranking(D.ytd.temp, coldY);
    const pct = (a, b) => (isNum(a) && b > 0 ? Math.round((a / b) * 100) : null);
    // normale comparée à la même période (du 1er au jour J) ; normale du mois entier en plus
    const full = (D.monthly || {}).normal_rain ? D.monthly.normal_rain[D.month - 1] : null;
    const fullT = (D.monthly || {}).normal_temp ? D.monthly.normal_temp[D.month - 1] : null;
    const per = fromTo(D.month, D.day, D.month), ytd = fromTo(1, D.day, D.month);
    // rang 1 à 3 : valeur remarquable (carte mise en évidence)
    const card = (label, big, sub, hot) => `<div class="ra-kpi${hot ? " ra-hot" : ""}"><div class="ra-k">${esc(label)}</div><div class="ra-v">${big}</div><div class="ra-s">${sub}</div></div>`;
    const rkText = (r, key) => (r.rank ? tr(key, { rank: ord(r.rank) }) : "—");
    const outOf = (r) => esc(tr("out of {n} years", { n: r.n }));
    const wm = (v, g, d) => (isNum(v) ? esc(tr(" · whole month: {value}", { value: uv(g, v, d) })) : "");
    const ofNormal = (a, b, d) => (pct(a, b) !== null ? esc(tr("{pct} % of the normal for the same period ({normal})", { pct: pct(a, b), normal: uv("rain", b, d) })) : "");
    return `<div class="ra-kpis">
      ${card(tr("Rain {period} {year}", { period: per, year: D.year }), uv("rain", pr, 1), ofNormal(pr, pn, 1) + (ofNormal(pr, pn, 1) ? wm(full, "rain", 1) : ""), false)}
      ${card(tr("Rain ranking {period}", { period: per }), rkText(rP, dryP ? "{rank} driest" : "{rank} wettest"), outOf(rP), rP.rank && rP.rank <= 3)}
      ${card(tr("Rain {period} {year}", { period: ytd, year: D.year }), uv("rain", yr, 0),
        [ofNormal(yr, yn, 0), rY.rank ? `${rkText(rY, dryY ? "{rank} driest" : "{rank} wettest")} ${outOf(rY)}` : ""].filter(Boolean).join(" · "), rY.rank && rY.rank <= 3)}
      ${card(tr("Mean temperature {period} {year}", { period: per, year: D.year }), uv("temp", pt, 1),
        isNum(ptn) ? esc(tr("{delta} compared with the normal for the same period ({normal})", { delta: dT(pt - ptn), normal: uv("temp", ptn, 1) })) + wm(fullT, "temp", 1) : "", false)}
      ${card(tr("Temperature ranking {period}", { period: per }), rkText(tP, coldP ? "{rank} coldest" : "{rank} warmest"), outOf(tP), tP.rank && tP.rank <= 3)}
      ${card(tr("Temperature ranking {period}", { period: ytd }), rkText(tY, coldY ? "{rank} coldest" : "{rank} warmest"),
        `${esc(tr("mean {value}", { value: uv("temp", yt, 1) }))} · ${outOf(tY)}`, tY.rank && tY.rank <= 3)}
    </div>`;
  }

  // ------------------------------------------------------------------
  // Graphiques (axe du temps : année en cours, 365 jours)
  // ------------------------------------------------------------------
  const dayT = (k) => { const d = new Date(Date.UTC(2001, 0, 1 + k)); return WXT.mk(D.year, d.getUTCMonth() + 1, d.getUTCDate(), 12); };
  const line = (arr) => (arr || []).map((v, k) => [dayT(k), isNum(v) ? v : null]);
  // trait de légende : plein, tirets (dash), pointillés (dot) ou pâle (pale), couleur de la série
  const legend = (id, items) => `<ul class="legend" id="${id}">${items.map(([c, t, cls], i) => `<li data-s="${i}">${cls
    ? `<i class="ra-${cls}" style="color:${c}"></i>` : `<i style="background:${c}"></i>`}${esc(t)}</li>`).join("")}</ul>`;
  const chartBlock = (id, title, leg, half) => `<section class="card ra-chart${half ? " ra-half" : ""}"><h3 class="ra-h">${esc(title)}</h3>
      <div class="chart ra-c" id="${id}"></div>${leg}</section>`;
  // mois en cours incomplet (barre plus pâle sur les graphiques par mois)
  const partialMonth = () => D.day < new Date(Date.UTC(D.year, D.month, 0)).getUTCDate();
  const curMonthLabel = () => tr("{month} {year} (provisional, {period})", { month: month(D.month), year: D.year, period: fromTo(D.month, D.day, D.month) });

  function drawCharts() {
    charts.splice(0).forEach((c) => c.destroy && c.destroy());
    const t0 = WXT.mk(D.year, 1, 1), t1 = WXT.mk(D.year + 1, 1, 1);
    const base = { range: [t0, t1], xTicks: "month", yTicks: 5, padLeft: 46, maxGap: 3 * 86400,
      tipHead: (t) => WXT.fmt(t, { day: "numeric", month: "long" }) };
    const E = D.extremes || {}, dl = D.daily;
    const mk = (id, opts) => { const c = new MiniChart($(id), Object.assign({}, base, opts)); c.draw(); charts.push(c); return c; };
    const ser = (label, color, data, o) => Object.assign({ type: "line", label, color, data, width: 1.6 }, o);
    // plage minimum – maximum de toutes les années (fond gris)
    const RY = D.range_years;
    const range = (lo, hi) => (RY && lo && hi ? [{ type: "band", label: tr("Range {years}", { years: RY.join("–") }), color: "--text-3", alpha: 0.16,
      data: lo.map((v, k) => [dayT(k), isNum(v) ? v : null, isNum(hi[k]) ? hi[k] : null]) }] : []);
    const normal = tr("Normal {years}", { years: NORM() });
    // cumul de pluie
    const c1 = mk("ra-cum", { unit: "mm", decimals: 1, floor: 0, series: [
      ...range(dl.min_cum, dl.max_cum),
      ser(normal, "--text-2", line(dl.normal_cum), { dash: [6, 4] }),
      ser(String(D.year), "--rain", line(dl.cum), { width: 2.6 }),
      ...(E.dry ? [ser(tr("Driest year ({year})", { year: E.dry.year }), "--sun", line(E.dry.cum), { dash: [2, 3], alpha: 0.85 })] : []),
      ...(E.wet ? [ser(tr("Wettest year ({year})", { year: E.wet.year }), "--text-3", line(E.wet.cum), { dash: [2, 3], alpha: 0.85 })] : []),
    ] });
    MiniChart.linkLegend($("ra-leg-cum"), c1);
    // température moyenne journalière
    const c2 = mk("ra-temp", { unit: "°C", decimals: 1, series: [
      ...range(dl.min_t, dl.max_t),
      ser(normal, "--text-2", line(dl.normal_t), { dash: [6, 4] }),
      ser(String(D.year), "--bad", line(dl.t), { width: 2.2 }),
      ...(E.cold ? [ser(tr("Coldest year ({year})", { year: E.cold.year }), "--wind", line(E.cold.t), { dash: [2, 3], alpha: 0.8, width: 1.2 })] : []),
      ...(E.warm ? [ser(tr("Warmest year ({year})", { year: E.warm.year }), "--sun", line(E.warm.t), { dash: [2, 3], alpha: 0.8, width: 1.2 })] : []),
    ] });
    MiniChart.linkLegend($("ra-leg-temp"), c2);
    // par mois : normale (barre de gauche) et année en cours (barre de droite)
    const mb = (arr, half) => (arr || []).map((v, i) => (isNum(v) ? [WXT.mk(D.year, i + 1, half ? 16 : 3), v, WXT.mk(D.year, i + 1, half ? 28 : 15)] : null)).filter(Boolean);
    // mois en cours (du 1er au jour J, provisoire) : barre à part, plus pâle, à ne pas
    // confondre avec un mois complet face à la normale du mois entier
    const cm = D.month - 1, partial = partialMonth();
    const done = (arr) => (arr || []).map((v, i) => (partial && i === cm ? null : v));
    const now = (arr) => (arr || []).map((v, i) => (partial && i === cm ? v : null));
    const mo = Object.assign({}, base, { tipHead: (t) => `${month(WXT.parts(t).m)} ${D.year}` });
    const c3 = new MiniChart($("ra-mrain"), Object.assign({}, mo, { unit: "mm", decimals: 1, floor: 0, series: [
      { type: "bar", label: tr("Normal"), color: "--text-3", data: mb(D.monthly.normal_rain, false) },
      { type: "bar", label: String(D.year), color: "--rain", data: mb(done(D.monthly.rain), true) },
      ...(partial ? [{ type: "bar", label: curMonthLabel(), color: "--rain", alpha: 0.45, data: mb(now(D.monthly.rain), true) }] : []),
    ] })); c3.draw(); charts.push(c3);
    MiniChart.linkLegend($("ra-leg-mrain"), c3);
    // barres de température depuis 0 °C (32 °F ; base dans l'unité affichée) : un mois à
    // moyenne négative descend sous la ligne (sans base, il ne serait pas dessiné)
    const b0 = WXU.conv("temp", 0);
    const c4 = new MiniChart($("ra-mtemp"), Object.assign({}, mo, { unit: "°C", decimals: 1, series: [
      { type: "bar", label: tr("Normal"), color: "--text-3", base: b0, data: mb(D.monthly.normal_temp, false) },
      { type: "bar", label: tr("Mean {year}", { year: D.year }), color: "--bad", base: b0, data: mb(done(D.monthly.temp), true) },
      ...(partial ? [{ type: "bar", label: curMonthLabel(), color: "--bad", alpha: 0.45, base: b0, data: mb(now(D.monthly.temp), true) }] : []),
    ] })); c4.draw(); charts.push(c4);
    MiniChart.linkLegend($("ra-leg-mtemp"), c4);
    drawAnom();
  }

  // Anomalie thermique annuelle : température moyenne de chaque année moins la moyenne de la
  // période normale ; année en cours (provisoire) : du 1er janvier au dernier jour, comparée
  // à la normale de la même période. Positive en rouge, négative en bleu.
  function anomBlock() {
    const a = D.annual;
    if (!a || !isNum(a.normal) || !(a.years || []).length) return "";
    const c = a.current, y0 = a.years[0], y1 = c ? c.year : a.years[a.years.length - 1];
    const ytd = fromTo(1, D.day, D.month);
    const leg = legend("ra-leg-anom", [
      ["var(--bad)", tr("Year warmer than normal")], ["var(--frost)", tr("Year colder than normal")],
      ...(c ? [[`var(${c.anomaly >= 0 ? "--bad" : "--frost"})`, tr("{year} provisional ({period})", { year: c.year, period: ytd }), "pale"]] : []),
    ]) + `<p class="ra-note">${esc(tr("Anomaly = mean temperature of the year − mean of the years {normal} ({value}), {first}–{last}.",
      { normal: NORM(), value: uv("temp", a.normal, 1), first: y0, last: y1 }))}${c
      ? " " + esc(tr("{year}: {period}, compared with the normal for the same period ({normal}): {anomaly}.",
        { year: c.year, period: ytd, normal: uv("temp", c.normal, 1), anomaly: dT(c.anomaly, 2) })) : ""}</p>`;
    return chartBlock("ra-anom", tr("Annual temperature anomaly"), leg);
  }
  function drawAnom() {
    const a = D.annual, el = $("ra-anom");
    if (!el || !a) return;
    const c = a.current, y0 = a.years[0], y1 = c ? c.year : a.years[a.years.length - 1];
    // écarts convertis ici sans décalage (WXU.delta : +1 °C -> +1,8 °F), sans conversion par
    // MiniChart (ugroup null), qui ajouterait le décalage °C -> °F
    const bar = (y, v) => [WXT.mk(y, 1, 1), Math.round(WXU.delta("temp", v) * 100) / 100, WXT.mk(y + 1, 1, 1)];
    const an = a.years.map((y, i) => bar(y, a.temp[i] - a.normal));
    const ticks = [];
    for (let y = Math.ceil(y0 / 10) * 10; y <= y1; y += 10) ticks.push({ t: WXT.mk(y, 7, 1), label: String(y), align: "center" });
    const series = [
      { type: "bar", label: tr("Warmer than normal"), color: "--bad", base: 0, data: an.filter((p) => p[1] >= 0) },
      { type: "bar", label: tr("Colder than normal"), color: "--frost", base: 0, data: an.filter((p) => p[1] < 0) },
    ];
    if (c) series.push({ type: "bar", label: tr("{year} (provisional)", { year: c.year }), color: c.anomaly >= 0 ? "--bad" : "--frost", base: 0, alpha: 0.45,
      data: [bar(c.year, c.anomaly)] });
    const ch = new MiniChart(el, { unit: WXU.get("temp"), ugroup: null, decimals: 2, minRange: WXU.delta("temp", 1), yTicks: 5, padLeft: 46,
      range: [WXT.mk(y0, 1, 1), WXT.mk(y1 + 1, 1, 1)], xTicks: "list", xTickList: ticks,
      tipHead: (t) => String(WXT.parts(t).y), series });
    ch.draw(); charts.push(ch);
    MiniChart.linkLegend($("ra-leg-anom"), ch);
  }

  // ------------------------------------------------------------------
  // Tableaux de classement
  // ------------------------------------------------------------------
  function table(title, head, vals, asc, g) {
    const r = ranking(vals, asc);
    const lo = Math.min(...r.rows.map((x) => x.v)), hi = Math.max(...r.rows.map((x) => x.v));
    const w = (v) => (g === "rain" ? (hi > 0 ? v / hi : 0) : hi > lo ? (v - lo) / (hi - lo) : 1);
    const row = (x, i) => `<tr${x.y === D.year ? ' class="ra-cur"' : ""}><td>${ord(i + 1)}</td><td>${x.y}</td>
      <td class="ra-num">${uv(g, x.v, 1)}</td><td class="ra-bar"><span style="width:${Math.max(2, Math.round(w(x.v) * 100))}%"></span></td></tr>`;
    let body = r.rows.slice(0, 10).map(row).join("");
    if (r.rank > 10) body += `<tr class="ra-gap"><td colspan="4">…</td></tr>` + row(r.rows[r.rank - 1], r.rank - 1);
    return `<section class="card ra-tab"><h3 class="ra-h">${esc(title)}</h3>
      <table class="ra-table"><thead><tr><th scope="col">${esc(tr("Rank"))}</th><th scope="col">${esc(tr("Year"))}</th><th scope="col">${esc(head)}</th><th scope="col"><span class="sr">${esc(tr("Comparison"))}</span></th></tr></thead>
      <tbody>${body}</tbody></table></section>`;
  }

  function build() {
    const model = String(D.model || "era5").toUpperCase().replace(/_/g, " ");
    const lastTxt = WXT.fmt(WXT.iso(D.last), { day: "numeric", month: "long", year: "numeric" });
    const when = isNum(D.fetched) ? tr(" · downloaded on {when}", { when: WXT.fmt(D.fetched, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) }) : "";
    $("ra-sub").textContent = tr("{model} reanalysis {first}–{year} · normals {normal} · data up to {date}",
      { model, first: D.first, year: D.year, normal: NORM(), date: lastTxt }) + when;
    // légende de la plage minimum – maximum
    const rangeLeg = (lo) => (D.range_years && lo ? [["var(--text-3)", tr("Range {years} (minimum – maximum)", { years: D.range_years.join("–") })]] : []);
    // légende du mois en cours (barre plus pâle), sauf le dernier jour du mois
    const curLeg = (c) => (partialMonth() ? [[c, curMonthLabel(), "pale"]] : []);
    const normal = tr("Normal {years}", { years: NORM() });
    // classements : « 1–16 novembre » (mois en cours), « 1 janv. → 16 nov. » (depuis le 1er janvier)
    const span = D.day === 1 ? dm(1, D.month) : tr("{first}–{last} {month}", { first: 1, last: D.day, month: month(D.month) });
    const short = (m, d) => WXT.fmt(WXT.mk(D.year, m, d, 12), { day: "numeric", month: "short" });
    const ytdHead = `${short(1, 1)} → ${short(D.month, D.day)}`;
    const E = D.extremes || {};
    root.innerHTML = `
      ${D.stale ? `<p class="en-warn">${esc(tr("Previous data kept (download failed: {error}).", { error: D.warning || "" }))}</p>` : ""}
      ${kpis()}
      ${chartBlock("ra-cum", tr("Rain accumulation in {year} compared with the {normal} normals", { year: D.year, normal: NORM() }), legend("ra-leg-cum", [
        ...rangeLeg(D.daily.min_cum),
        ["var(--text-2)", normal, "dash"], ["var(--rain)", String(D.year)],
        ...(E.dry ? [["var(--sun)", tr("Driest year ({year})", { year: E.dry.year }), "dot"]] : []),
        ...(E.wet ? [["var(--text-3)", tr("Wettest year ({year})", { year: E.wet.year }), "dot"]] : [])]))}
      ${chartBlock("ra-temp", tr("Daily mean temperatures in {year} compared with the {normal} normals", { year: D.year, normal: NORM() }), legend("ra-leg-temp", [
        ...rangeLeg(D.daily.min_t),
        ["var(--text-2)", normal, "dash"], ["var(--bad)", String(D.year)],
        ...(E.cold ? [["var(--wind)", tr("Coldest year ({year})", { year: E.cold.year }), "dot"]] : []),
        ...(E.warm ? [["var(--sun)", tr("Warmest year ({year})", { year: E.warm.year }), "dot"]] : [])]))}
      <div class="ra-grid">
        ${chartBlock("ra-mrain", tr("Rain · {year} and normal {normal}", { year: D.year, normal: NORM() }), legend("ra-leg-mrain", [["var(--text-3)", tr("Normal (whole month)")], ["var(--rain)", String(D.year)], ...curLeg("var(--rain)")]), true)}
        ${chartBlock("ra-mtemp", tr("Mean temperature · {year} and normal {normal}", { year: D.year, normal: NORM() }), legend("ra-leg-mtemp", [["var(--text-3)", tr("Normal (whole month)")], ["var(--bad)", tr("Mean {year}", { year: D.year })], ...curLeg("var(--bad)")]), true)}
      </div>
      ${anomBlock()}
      <div class="ra-grid">
        ${table(tr("{span}: driest", { span }), tr("Rain"), D.period.rain, true, "rain")}
        ${table(tr("Driest year to date"), ytdHead, D.ytd.rain, true, "rain")}
        ${table(tr("{span}: wettest", { span }), tr("Rain"), D.period.rain, false, "rain")}
        ${table(tr("Wettest year to date"), ytdHead, D.ytd.rain, false, "rain")}
        ${table(tr("{span}: warmest", { span }), tr("Mean temp."), D.period.temp, false, "temp")}
        ${table(tr("Warmest year to date (mean temp.)"), ytdHead, D.ytd.temp, false, "temp")}
        ${table(tr("{span}: coldest", { span }), tr("Mean temp."), D.period.temp, true, "temp")}
        ${table(tr("Coldest year to date (mean temp.)"), ytdHead, D.ytd.temp, true, "temp")}
      </div>
      <p class="en-foot">${esc(tr("Source: Open-Meteo archives ({model} reanalysis), daily values since {first}, grid point {lat}, {lon}",
        { model, first: D.first, lat: isNum(D.latitude) ? num(D.latitude, 2) : "?", lon: isNum(D.longitude) ? num(D.longitude, 2) : "?" }))}${isNum(D.elevation)
        ? esc(tr(" (model elevation {alt})", { alt: uv("alt", D.elevation, 0) })) : ""}.
        ${esc(tr("Normals: mean {normal} ({n} years).", { normal: NORM(), n: D.normal_years }))}
        ${esc(tr("A reanalysis is a gridded reconstruction of the climate: it does not exactly match the station's measurements, but it is homogeneous over the whole period, which makes comparisons between years relevant. The last days are published with a few days' delay."))}
        <br>${tr("Inspired by the script of {link}", { link: '<a href="https://github.com/digitalurban/fenland" target="_blank" rel="noopener">digitalurban</a>' })}</p>`;
    drawCharts();
  }

  async function load() {
    try {
      const r = await fetch("data/reanalysis.json?_=" + Math.floor(Date.now() / 600000), { cache: "no-store" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      const d = await r.json();
      if (d.error) throw new Error(d.error);
      if (D && d.generated === D.generated) return;
      D = d;
    } catch (e) {
      if (!D) root.innerHTML = `<p class="muted">${esc(tr("Analysis unavailable ({error}).", { error: e.message || String(e) }))}</p>`;
      return;
    }
    const cfg = await (window.weewxConfig || Promise.resolve(null));
    const name = (cfg && cfg.stationName) || "";
    if (name) document.title = tr("Climate analysis — {station}", { station: name });
    if ($("gen") && D.version) $("gen").textContent = " · " + tc("computed by weewx-live {version}", { version: D.version });
    build();
  }
  // changement de thème du système : graphiques redessinés
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (D) build(); });
  load();
  setInterval(load, 60 * 60 * 1000);
})();
