/* weewx-live — climatological tables of the archives page (archive.html?climato=…),
 * data read by archview.js from archive/climato-….json (window.WEEWX_CLIMATO):
 *  - monthly (?climato=YYYY-MM, livejson.climato_data): one row per day
 *    (min. / mean / max. temperatures, mean wind and max. gust, prevailing sector, rain,
 *    humidity, pressure) and a summary row for the month; the icon to the left of the day
 *    number opens the archive of that day;
 *  - yearly (?climato=YYYY, livejson.climato_year_data): one row per month in three
 *    tables (temperatures and day counts, rain, wind) and a "Year" row;
 *    the icon to the left of the month opens the monthly table.
 * Colours: temperatures according to the 3 °C steps of the site (TempScale.stepColor,
 * minichart.js); wind, rain, humidity and pressure according to scales specific to these tables. */
(function () {
  "use strict";

  const D = window.WEEWX_CLIMATO;
  const wrap = document.getElementById("cm-wrap");
  const bar = document.getElementById("cm-bar");
  if (!D || !wrap) return;
  const U = D.units || {};

  const isNum = (v) => v !== null && v !== undefined && !isNaN(v);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // texts of the chosen language (i18n.js): [[Climato]], [[Common]]
  const tk = WXL.ctx("Climato"), tc = WXL.ctx("Common");
  const num = (v, d = 1) => (isNum(v) ? Number(v).toLocaleString(WXL.locale, { minimumFractionDigits: 0, maximumFractionDigits: d }) : "—");
  // metric values shown in the chosen unit (WXU, nav.js); colours and day counts
  // are still computed on the metric values
  const withUnit = (v, u, d) => {
    const g = WXU.groupOf(u);
    return g ? `${num(WXU.conv(g, v), WXU.dec(g, d))}<span class="u"> ${esc(WXU.get(g))}</span>`
      : `${num(v, d)}<span class="u"> ${esc(u || "")}</span>`;
  };
  // (metric) threshold of a column heading, converted: "0 °C" -> "32 °F"
  const thr = (g, v, d = 1) => `${num(WXU.conv(g, v), WXU.dec(g, d))} ${esc(WXU.get(g))}`;
  const SECT = WXL.dirs.filter((x, i) => i < 16 && i % 2 === 0);   // 8 sectors
  const sector = (deg) => SECT[Math.round(deg / 45) % 8];
  // computation method (skin.conf [[archives]] climato_method): text of the tables' note
  const METHOD = D.method === "omm"
    ? tk("WMO method (UTC): Tn from the previous day 18:00 to the day 18:00; Tx and rain from the day 06:00 to the next day 06:00; mean temperature: mean of the 8 three-hourly readings (00, 03 … 21:00); wind, humidity and pressure: day from 0:00 to 24:00.")
    : tk("Days from 0:00 to 24:00 (station time), from weewx daily summaries.");
  // provisional values (window of the day not yet closed): italics and asterisk;
  // "until": time when the value becomes final (tooltip), true if not specified
  const PROV_NOTE = D.method === "omm"
    ? tk("* Provisional value: Tn final at 18:00 UTC, Tx and rain the next day at 06:00 UTC.")
    : tk("* Provisional value: final at the end of the day (midnight).");
  const provAttr = (until) => {
    if (!until) return "";
    const when = typeof until === "number" && window.WXT
      ? tk(" (final on {when})", { when: WXT.fmt(until, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) }) : "";
    return ` data-prov="1" title="${esc(tk("Provisional value") + when)}"`;
  };
  const provMark = (until) => (until ? `<span class="cm-p" aria-label="${esc(tk("provisional"))}">*</span>` : "");
  const MONTHS = WXL.months;
  // archives page; old HTML pages of the archive/ folder (data-base="../"): prefix
  const ARCH = (document.body.dataset.base || "") + "archive.html";
  const monthYear = (m, y) => WXL.fill(WXL.loc("month_year", "{month} {year}"), { month: MONTHS[m - 1], year: y });

  // ------------------------------------------------------------------
  // Background colours (with black or white text according to the background luminance)
  // ------------------------------------------------------------------
  const rgb = (c) => {
    const m = /^#([0-9a-f]{6})$/i.exec(c);
    if (m) { const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
    const r = /rgba?\(([^)]+)\)/.exec(c);
    return r ? r[1].split(",").slice(0, 3).map(Number) : null;
  };
  const lum = ([r, g, b]) => {
    const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const fill = (bg) => {
    const c = rgb(bg);
    if (!c) return "";
    return ` style="background:${bg};color:${lum(c) > 0.22 ? "#111" : "#fff"}"`;
  };
  // continuous scale [[value, colour]] -> interpolated colour
  function ramp(stops, v) {
    if (v <= stops[0][0]) return stops[0][1];
    if (v >= stops[stops.length - 1][0]) return stops[stops.length - 1][1];
    let i = 0; while (v > stops[i + 1][0]) i++;
    const [v0, c0] = stops[i], [v1, c1] = stops[i + 1], f = (v - v0) / (v1 - v0);
    const a = rgb(c0), b = rgb(c1);
    return `rgb(${a.map((x, k) => Math.round(x + (b[k] - x) * f)).join(",")})`;
  }
  // temperatures: 3 °C steps of the site (values converted to °C if needed)
  const toC = (v) => ((U.tmin || U.temp) === "°F" ? (v - 32) * 5 / 9 : v);
  const tFill = (v) => (window.TempScale && isNum(v) ? fill(TempScale.stepColor(toC(v))) : "");
  // daily rain (mm): pale green (light) -> cyan -> blue -> violet (heavy)
  const RAIN = [[0.1, "#9ef0c0"], [1, "#6ee0b4"], [3, "#5cc8e8"], [6, "#3a8de8"], [10, "#2525e6"], [25, "#3b0aa0"]];
  const rainMm = (v) => (U.rain === "in" ? v * 25.4 : U.rain === "cm" ? v * 10 : v);
  const rFill = (v) => (isNum(v) && rainMm(v) >= 0.1 ? fill(ramp(RAIN, rainMm(v))) : "");
  // mean humidity (%): yellow (dry) -> green -> cyan (humid)
  const HUM = [[55, "#f5e04a"], [65, "#c9ef4f"], [72, "#8ee65a"], [80, "#7fe6a0"], [86, "#86ecf4"], [95, "#5bbcf2"]];
  const hFill = (v) => (isNum(v) ? fill(ramp(HUM, v)) : "");
  // mean pressure (hPa): low (cyan) -> normal (green) -> high (yellow)
  const BARO = [[995, "#5bbcf2"], [1008, "#6fe3cf"], [1015, "#7fe38a"], [1022, "#b9ef5a"], [1032, "#f5e04a"]];
  const pHpa = (v) => (U.baro === "inHg" ? v * 33.8639 : U.baro === "mmHg" ? v * 1.33322 : U.baro === "kPa" ? v * 10 : v);
  const pFill = (v) => (isNum(v) && /hPa|mbar|inHg|mmHg|kPa/.test(U.baro || "") ? fill(ramp(BARO, pHpa(v))) : "");
  // wind: grey, darker as the wind is stronger (relative to the maximum of the column)
  const grey = (v, max) => {
    if (!isNum(v) || !max) return "";
    const p = Math.round(4 + 18 * Math.min(1, v / max));
    return ` style="background:color-mix(in oklab, var(--text) ${p}%, var(--surface))"`;
  };
  // monthly rain (mm): pale green -> blue -> violet
  const RAIN_M = [[5, "#9ef0c0"], [20, "#5cc8e8"], [45, "#3a8de8"], [75, "#2525e6"], [110, "#7a1fd0"], [180, "#3b0a70"]];
  const rmFill = (v) => (isNum(v) && rainMm(v) > 0 ? fill(ramp(RAIN_M, rainMm(v))) : "");

  // ------------------------------------------------------------------
  // Table
  // ------------------------------------------------------------------
  const ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 2.5h7l4 4v4.2M15 17.5H4v-15" fill="none"/><path d="M11 2.5v4h4" fill="none"/>' +
    '<circle cx="12.5" cy="13" r="3" fill="none"/><path d="M14.7 15.2l2.8 2.8"/></svg>';
  const cfg = bar ? bar.dataset : {};
  const dayPages = cfg.day === "1";

  function render() { return D.months ? renderYear() : renderMonth(); }

  // ------------------------------------------------------------------
  // Yearly tables: temperatures, rain, wind (one row per month)
  // ------------------------------------------------------------------
  function renderYear() {
    const M = D.months || [], T = D.total || {}, TH = D.thresholds || {};
    const has = (...ks) => ks.some((k) => M.some((r) => isNum(r[k])) || isNum(T[k]));
    const any = (r) => Object.keys(r).some((k) => k !== "m" && k !== "ym" && isNum(r[k]));
    const ext = (k, f) => { const v = M.map((r) => r[k]).filter(isNum); return v.length ? f(...v) : null; };
    // cell; prov: provisional value (current month not closed)
    const val = (v, u, d, style, rec, prov) => {
      const p = prov && isNum(v);
      const cls = [rec ? "cm-rec" : "", p ? "cm-prov" : ""].filter(Boolean).join(" ");
      return `<td${style || ""}${cls ? ` class="${cls}"` : ""}${p ? provAttr(true) : ""}>${isNum(v) ? (u === null ? v : withUnit(v, u, d)) + provMark(p) : "—"}</td>`;
    };
    const cnt = (v, r) => val(v, null, 0, "", false, r && r.prov);
    const monthCell = (r) => {
      const label = monthYear(r.m, D.year);
      return `<th scope="row">${any(r)
        ? `<a class="cm-day" href="${ARCH}?climato=${r.ym}" title="${esc(tk("Climatology of {label}", { label }))}" aria-label="${esc(tk("Climatology of {label}", { label }))}">${ICON}<span>${MONTHS[r.m - 1]}</span></a>`
        : `<span class="cm-day"><span class="cm-noicon"></span><span>${MONTHS[r.m - 1]}</span></span>`}</th>`;
    };
    // table: heading group, columns [title, cell(r, total)]
    const table = (title, cols, caption) => `<div class="cm-scroll">
      <table class="cm-table cm-year">
        <caption class="sr">${esc(caption)}</caption>
        <thead><tr><th rowspan="2" scope="col" class="cm-jour">${esc(tc("Month"))}</th><th colspan="${cols.length}" scope="colgroup" class="cm-grp">${title}</th></tr>
          <tr>${cols.map(([h]) => `<th scope="col" class="cm-sub2">${h}</th>`).join("")}</tr></thead>
        <tbody>${M.map((r) => `<tr>${monthCell(r)}${cols.map(([, c]) => c(r, false)).join("")}</tr>`).join("")}</tbody>
        <tfoot><tr><th scope="row" class="cm-tot">${esc(tc("Year"))}</th>${cols.map(([, c]) => c(T, true)).join("")}</tr></tfoot>
      </table></div>`;
    const out = [];
    const ut = U.temp, ur = U.rain;

    if (has("tavg", "tmin", "tmax")) {
      const lo = ext("tmin", Math.min), hi = ext("tmax", Math.max);
      const tcol = (k, rec) => (r, tot) => val(r[k], ut, 1, tot ? "" : tFill(r[k]), !tot && rec && r[k] === rec, r.prov);
      // heading "text<br><small>(threshold)</small>"
      const hs = (k, sk, v) => `${esc(tk(k))}<br><small>${esc(tk(sk, { value: "\u0000" })).replace("\u0000", v)}</small>`;
      out.push(table(esc(tk("Temperature")), [
        [esc(tc("avg")), tcol("tavg")], [esc(tk("mean min")), tcol("tminAvg")], [esc(tc("min")), tcol("tmin", lo)],
        [esc(tk("mean max")), tcol("tmaxAvg")], [esc(tc("max")), tcol("tmax", hi)],
        [hs("Ice days", "(max ≤ {value})", thr("temp", TH.ice)), (r) => cnt(r.ice, r)],
        [hs("Frost days", "(min < {value})", thr("temp", TH.frost)), (r) => cnt(r.frost, r)],
        [hs("Days", "(max > {value})", thr("temp", TH.heat)), (r) => cnt(r.heat, r)],
      ], tk("Temperatures by month, {year}", { year: D.year })));
    }
    if (has("rain")) {
      const top = ext("rain", Math.max);
      const hs = (k, sk, v) => `${esc(tk(k))}<br><small>${esc(tk(sk, { value: "\u0000" })).replace("\u0000", v)}</small>`;
      out.push(table(esc(tk("Rain")), [
        [esc(tk("total rain")), (r, tot) => val(r.rain, ur, 1, tot ? "" : rmFill(r.rain), !tot && r.rain === top && top > 0, r.prov)],
        [hs("rain days", "(≥ {value})", thr("rain", TH.rain)), (r) => cnt(r.rainDays, r)],
        [esc(tk("days ≥ {value}", { value: "\u0000" })).replace("\u0000", thr("rain", TH.heavy)), (r) => cnt(r.heavyDays, r)],
      ], tk("Rain by month, {year}", { year: D.year })));
    }
    if (has("wind", "gust")) {
      const mw = ext("windMax", Math.max), mg = ext("gust", Math.max);
      out.push(table(esc(tk("Wind")), [
        [esc(tk("mean wind")), (r) => val(r.wind, U.wind, 1, "", false, r.prov)],
        [`${esc(tk("max mean wind"))}<br><small>${esc(tk("(archive interval)"))}</small>`, (r, tot) => val(r.windMax, U.wind, 1, tot ? "" : grey(r.windMax, mw), !tot && r.windMax === mw, r.prov)],
        [esc(tk("max gust")), (r, tot) => val(r.gust, U.gust, 1, tot ? "" : grey(r.gust, mg), !tot && r.gust === mg, r.prov)],
      ], tk("Wind by month, {year}", { year: D.year })));
    }
    wrap.innerHTML = out.length ? `<div class="cm-tables">${out.join("")}</div>
      <p class="cm-note">${esc(METHOD)} ${esc(tk("In bold: extremes of the year."))}${M.some((r) => r.prov) ? ` <span class="cm-p">*</span> ${esc(tk("Current month: provisional values (the last day of the month is not closed yet)."))}` : ""}
      ${esc(tk("“Year” row: means, extremes, totals and counts for the year."))}</p>`
      : `<p class="muted">${esc(tk("No data for this year."))}</p>`;
  }

  // ------------------------------------------------------------------
  // Monthly table (one row per day)
  // ------------------------------------------------------------------
  function renderMonth() {
    const days = D.days || [];
    const T = D.total || {};
    const has = (k) => days.some((r) => isNum(r[k])) || isNum(T[k]);
    const cols = { temp: has("tmin") || has("tmax"), wind: has("wind") || has("gust"), dir: has("dir"),
                   rain: has("rain"), hum: has("hum"), baro: has("baro") };
    const windMax = Math.max(0, ...days.map((r) => (isNum(r.wind) ? r.wind : 0)));
    const ext = (k, f) => { const v = days.map((r) => r[k]).filter(isNum); return v.length ? f(...v) : null; };
    const lowMin = ext("tmin", Math.min), highMax = ext("tmax", Math.max), topGust = ext("gust", Math.max);
    const [y, m] = ((days[0] && days[0].iso) || "").split("-");
    const mName = m ? monthYear(+m, y) : "";

    // cell; prov: time when the value becomes final (or true), otherwise nothing
    const td = (v, u, d, style, bold, prov) => {
      const p = prov && isNum(v);
      const cls = [bold ? "cm-rec" : "", p ? "cm-prov" : ""].filter(Boolean).join(" ");
      return `<td${style || ""}${cls ? ` class="${cls}"` : ""}${p ? provAttr(prov) : ""}>${isNum(v) ? withUnit(v, u, d) + provMark(p) : "—"}</td>`;
    };
    // day: r.prov = {key: time}; "Month" row: r.prov = [keys]
    const pv = (r, k) => (Array.isArray(r.prov) ? r.prov.includes(k) : r.prov && r.prov[k]);
    const windCell = (r, total) => {
      const w = isNum(r.wind) ? withUnit(r.wind, U.wind, 1) : "—";
      const g = isNum(r.gust) ? ` (${withUnit(r.gust, U.gust, 1)})` : "";
      const rec = !total && isNum(r.gust) && r.gust === topGust;
      return `<td class="cm-wind${rec ? " cm-rec" : ""}"${total ? "" : grey(r.wind, windMax)}>${w}${g}</td>`;
    };
    const cells = (r, total) => [
      cols.temp ? td(r.tmin, U.tmin, 1, total ? "" : tFill(r.tmin), !total && r.tmin === lowMin, pv(r, "tmin")) +
                  td(r.tavg, U.tavg, 1, total ? "" : tFill(r.tavg)) +
                  td(r.tmax, U.tmax, 1, total ? "" : tFill(r.tmax), !total && r.tmax === highMax, pv(r, "tmax")) : "",
      cols.wind ? windCell(r, total) : "",
      cols.dir ? `<td class="cm-dir">${isNum(r.dir) ? sector(r.dir) : "—"}</td>` : "",
      cols.rain ? td(r.rain, U.rain, 1, total ? "" : rFill(r.rain), false, pv(r, "rain")) : "",
      cols.hum ? td(r.hum, U.hum, 0, total ? "" : hFill(r.hum)) : "",
      cols.baro ? td(r.baro, U.baro, U.baro === "inHg" ? 2 : 1, total ? "" : pFill(r.baro)) : "",
    ].join("");

    const rows = days.map((r) => {
      const empty = !["tmin", "tmax", "wind", "rain", "hum", "baro"].some((k) => isNum(r[k]));
      const link = dayPages && !empty && r.iso >= (cfg.dayFirst || "") && r.iso <= (cfg.today || "9999");
      const label = WXL.fill(WXL.loc("day_month", "{day} {month}"), { day: r.d, month: mName });
      const day = link
        ? `<a class="cm-day" href="${ARCH}?day=${r.iso}" title="${esc(tk("Archives of {label}", { label }))}" aria-label="${esc(tk("Archives of {label}", { label }))}">${ICON}<span>${r.d}</span></a>`
        : `<span class="cm-day"><span class="cm-noicon"></span><span>${r.d}</span></span>`;
      return `<tr><th scope="row">${day}</th>${cells(r, false)}</tr>`;
    }).join("");

    const head1 = [
      `<th rowspan="2" scope="col" class="cm-jour">${esc(tc("Day"))}</th>`,
      cols.temp ? `<th colspan="3" scope="colgroup" class="cm-grp">${esc(tk("Temperature"))}</th>` : "",
      cols.wind || cols.dir ? `<th colspan="${(cols.wind ? 1 : 0) + (cols.dir ? 1 : 0)}" scope="colgroup" class="cm-grp">${esc(tk("Wind"))}</th>` : "",
      cols.rain ? `<th rowspan="2" scope="col">${esc(tk("Rain"))}</th>` : "",
      cols.hum ? `<th rowspan="2" scope="col">${esc(tk("Humidity"))}</th>` : "",
      cols.baro ? `<th rowspan="2" scope="col">${esc(tk("Pressure"))}</th>` : "",
    ].join("");
    const head2 = [
      cols.temp ? `<th scope="col" class="cm-sub2">${esc(tc("min"))}</th><th scope="col" class="cm-sub2">${esc(tc("avg"))}</th><th scope="col" class="cm-sub2">${esc(tc("max"))}</th>` : "",
      cols.wind ? `<th scope="col" class="cm-sub2">${esc(tk("Mean wind (max gust)"))}</th>` : "",
      cols.dir ? `<th scope="col" class="cm-sub2">${esc(tk("Sector"))}</th>` : "",
    ].join("");

    wrap.innerHTML = days.length ? `
      <table class="cm-table">
        <caption class="sr">${esc(tk("Monthly climatology, {month}: daily values", { month: mName }))}</caption>
        <thead><tr>${head1}</tr><tr>${head2}</tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr><th scope="row" class="cm-tot">${esc(tc("Month"))}</th>${cells(T, true)}</tr></tfoot>
      </table>
      <p class="cm-note">${esc(METHOD)} ${esc(tk("In bold: lowest and highest temperature and strongest gust of the month."))}${days.some((r) => r.prov) ? ` <span class="cm-p">*</span> ${esc(PROV_NOTE.slice(2))}` : ""}
      ${esc(tk("“Month” row: minimum, mean and maximum of the month, mean wind (max gust), total rain, mean humidity and pressure."))}</p>`
      : `<p class="muted">${esc(tk("No data for this month."))}</p>`;
  }

  // ------------------------------------------------------------------
  // Choice of the month (?climato=YYYY-MM) or year (?climato=YYYY), if covered by the archives
  // ------------------------------------------------------------------
  if (bar) {
    const msg = document.getElementById("cm-msg");
    bar.addEventListener("submit", async (e) => {
      e.preventDefault();
      const selM = document.getElementById("cm-month");
      const year = !selM;                      // yearly table: choice of the year only
      const ym = document.getElementById("cm-year").value + (year ? "" : `-${selM.value}`);
      const n = year ? 4 : 7;
      const first = (cfg.first || "").slice(0, n), last = (cfg.today || "").slice(0, n);
      if (ym < first || ym > last) {
        const f = (s) => { if (year) return s; const [a, b] = s.split("-"); return monthYear(+b, a); };
        msg.textContent = tk(year ? "No data for this year (archives from {first} to {last})." : "No data for this month (archives from {first} to {last}).", { first: f(first), last: f(last) });
        return;
      }
      if (ym === (year ? cfg.y : cfg.ym)) return;
      const data = `archive/climato-${ym}.json`;
      msg.textContent = "";
      try {
        const r = await fetch((document.body.dataset.base || "") + data, { method: "HEAD", cache: "no-store" });
        if (!r.ok) { msg.textContent = WXL.t("Archives", "Archive not available ({file}).", { file: data }); return; }
      } catch (err) { /* offline or HEAD refused: try to open it anyway */ }
      location.href = `${ARCH}?climato=${ym}`;
    });
    bar.querySelectorAll("select").forEach((s) => s.addEventListener("change", () => (msg.textContent = "")));
  }

  render();
  // light / dark theme change: temperature colours recomputed
  const mq = window.matchMedia && matchMedia("(prefers-color-scheme: dark)");
  if (mq && mq.addEventListener) mq.addEventListener("change", render);
})();
