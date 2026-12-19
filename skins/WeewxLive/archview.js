/* weewx-live — archives page (archive.html): reads the address, loads the data of the
 * period (JSON file of the archive/ folder, produced only once by weewx), inserts the wanted
 * template of the page, then loads the script that shows it:
 *   ?day=YYYY-MM-DD    archive/day-YYYY-MM-DD.json   dashboard panels (app.js)
 *   ?month=YYYY-MM     archive/month-YYYY-MM.json    one section per parameter (detail.js)
 *   ?year=YYYY         archive/year-YYYY.json        same
 *   ?climato=YYYY-MM   archive/climato-YYYY-MM.json  monthly climatological table (climato.js)
 *   ?climato=YYYY      archive/climato-YYYY.json     yearly climatological table
 *   (no parameter)     finest period produced for today
 * Header: date picker (archive.js), previous / next period; for the climatological tables,
 * choice of the month or year (climato.js).
 * Configuration (archive types produced, dates covered): WEEWX_CONFIG.archives, that of the
 * current site. Format of the data files: { format: 1, kind, data }.
 * Option [[archives]] compress: data in ….json.gz (decompressed here, or by the browser
 * if the server sends them with Content-Encoding: gzip); empty .json (marker of earlier
 * 1.43 builds, left on the server): treated as missing;
 * the other form is tried if the first one is missing (option changed, FTP upload in progress). */
(function () {
  "use strict";

  const CFG = window.WEEWX_CONFIG || {}, A = CFG.archives || {};
  const head = document.getElementById("arch-head");
  const main = document.getElementById("arch-body");
  const empty = document.getElementById("arch-empty");
  if (!head || !main) return;

  const FORMAT = 1;                         // most recent known data format
  // texts of the chosen language (i18n.js)
  const ta = WXL.ctx("Archives"), tc = WXL.ctx("Common"), tk = WXL.ctx("Climato");
  const MONTHS = WXL.months, WD = WXL.weekdays;     // January…; Monday…
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const pad = (n) => String(n).padStart(2, "0");
  const parse = (iso) => iso.split("-").map(Number);
  const addDays = (s, n) => { const [y, m, d] = parse(s), t = new Date(Date.UTC(y, m - 1, d + n)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; };
  const addMonths = (ym, n) => { const [y, m] = parse(ym), t = new Date(Date.UTC(y, m - 1 + n, 1)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}`; };

  // dates covered (YYYY-MM-DD): first day of the database, day of the last report,
  // first "day" archive produced ([[archives]] days)
  const today = A.today || (window.WXT ? WXT.ymd(WXT.now()) : new Date().toISOString().slice(0, 10));
  const first = A.first || today;
  const dayFirst = A.dayFirst || first;

  // addresses: page and data file
  const PARAM = { day: "day", month: "month", year: "year", climato: "climato", climato_year: "climato" };
  const url = (kind, key) => `archive.html?${PARAM[kind]}=${key}`;
  const file = (kind, key) => `archive/${kind === "climato_year" ? "climato" : kind}-${key}.json`;
  const enabled = (kind) => !!(kind.startsWith("climato") ? A.climato : A[kind]);

  // requested period: { kind, key }; null if the address is invalid
  function request() {
    const q = new URLSearchParams(location.search), g = (n) => q.get(n) || "";
    if (q.has("day")) return /^\d{4}-\d\d-\d\d$/.test(g("day")) ? { kind: "day", key: g("day") } : null;
    if (q.has("month")) return /^\d{4}-\d\d$/.test(g("month")) ? { kind: "month", key: g("month") } : null;
    if (q.has("year")) return /^\d{4}$/.test(g("year")) ? { kind: "year", key: g("year") } : null;
    if (q.has("climato")) {
      const c = g("climato");
      return /^\d{4}-\d\d$/.test(c) ? { kind: "climato", key: c } : /^\d{4}$/.test(c) ? { kind: "climato_year", key: c } : null;
    }
    // no parameter: finest period produced for today
    if (A.day) return { kind: "day", key: today };
    if (A.month) return { kind: "month", key: today.slice(0, 7) };
    if (A.year) return { kind: "year", key: today.slice(0, 4) };
    if (A.climato) return { kind: "climato", key: today.slice(0, 7) };
    return null;
  }

  // titles: "Monday 14 December 2026", "December 2026", "Year 2026" (language file)
  const monthYear = (y, m) => WXL.fill(WXL.loc("month_year", "{month} {year}"), { month: MONTHS[m - 1], year: y });
  function label(kind, key) {
    const [y, m, d] = parse(key);
    if (kind === "day") {
      const wd = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
      return WXL.fill(WXL.loc("date_long", "{weekday} {day} {month} {year}"), { weekday: WD[wd], day: d, month: MONTHS[m - 1], year: y });
    }
    if (kind === "month" || kind === "climato") return monthYear(y, m);
    return kind === "year" ? WXL.fill(WXL.loc("year", "Year {year}"), { year: y }) : String(y);
  }
  const fmtDate = (iso) => {
    const [y, m, d] = parse(iso);
    return new Date(y, m - 1, d).toLocaleDateString(WXL.locale, { day: "numeric", month: "long", year: "numeric" });
  };

  // period covered by the archives? (text of the error otherwise)
  function outOfRange(kind, key) {
    const n = key.length;
    if (key < first.slice(0, n) || key > today.slice(0, n)) {
      return ta("No data for this period (archives from {first} to {last}).", { first: fmtDate(first), last: fmtDate(today) });
    }
    if (kind === "day" && key < dayFirst) {
      return ta("Day pages available from {date}; try “Month” or “Year”.", { date: fmtDate(dayFirst) });
    }
    return "";
  }

  // ------------------------------------------------------------------
  // Headers
  // ------------------------------------------------------------------
  // day, month, year: date picker (calendar: archive.js), Day / Month / Year,
  // previous / next period, link to the climatological table
  function periodHead(kind, key) {
    const iso = kind === "day" ? key : kind === "month" ? `${key}-01` : `${key}-01-01`;
    const TXT = { day: ["‹ Previous day", "Next day ›"], month: ["‹ Previous month", "Next month ›"], year: ["‹ Previous year", "Next year ›"] }[kind];
    let prev = "", next = "";
    if (kind === "day") {
      const p = addDays(key, -1), n = addDays(key, 1);
      if (p >= dayFirst && p <= today) prev = p;
      if (n <= today && n >= dayFirst) next = n;
    } else if (kind === "month") {
      const p = addMonths(key, -1), n = addMonths(key, 1);
      if (p >= first.slice(0, 7) && p <= today.slice(0, 7)) prev = p;
      if (n <= today.slice(0, 7) && n >= first.slice(0, 7)) next = n;
    } else {
      const p = String(+key - 1), n = String(+key + 1);
      if (p >= first.slice(0, 4) && p <= today.slice(0, 4)) prev = p;
      if (n <= today.slice(0, 4) && n >= first.slice(0, 4)) next = n;
    }
    const kindBtn = (k, txt) => (A[k] ? `<button type="button" data-kind="${k}"${k === kind ? ' aria-current="page"' : ""}>${esc(txt)}</button>` : "");
    const link = (k, txt, rel) => (k ? `<a class="day-${rel}" href="${url(kind, k)}" rel="${rel}">${esc(ta(txt))}</a>` : `<span class="day-${rel}" aria-hidden="true"></span>`);
    const climato = A.climato && kind !== "day"
      ? `<p class="arch-links"><a href="${url(kind === "month" ? "climato" : "climato_year", key)}">${esc(ta(kind === "month" ? "Monthly climatological table ›" : "Yearly climatological table ›"))}</a></p>` : "";
    head.innerHTML = `
      <form class="arch-bar" id="arch-bar" data-first="${first}" data-today="${today}" data-day-first="${dayFirst}" onsubmit="return false">
        <label for="arch-date">${esc(ta("Station history — pick a date:"))}</label>
        <input type="date" id="arch-date" value="${iso}" min="${first}" max="${today}" required>
        <span class="arch-see">${esc(ta("view"))}</span>
        ${kindBtn("day", tc("Day"))}${kindBtn("month", tc("Month"))}${kindBtn("year", tc("Year"))}
        <span class="arch-msg" id="arch-msg" role="status" aria-live="polite"></span>
      </form>
      <nav class="day-nav" aria-label="${esc(tc("Periods"))}">
        ${link(prev, TXT[0], "prev")}
        <h2 class="day-title">${esc(label(kind, key))}</h2>
        ${link(next, TXT[1], "next")}
      </nav>${climato}`;
  }

  // climatological tables: choice of the month and year (climato.js), previous / next,
  // other pages of the period
  function climatoHead(kind, key, D) {
    const year = kind === "climato_year", [y, m] = parse(key);
    const fy = +first.slice(0, 4), ty = +today.slice(0, 4), years = [];
    for (let i = fy; i <= ty; i++) years.push(i);
    document.getElementById("cm-title").textContent = year
      ? tk("Yearly climatology for {year}", { year: y }) : tk("Monthly climatology for {label}", { label: label(kind, key) });
    document.getElementById("cm-sub").textContent = D && D.method === "omm"
      ? tk("Daily values according to WMO hourly rules (UTC)") : tk("Daily values from 0:00 to 24:00");
    const bar = document.getElementById("cm-bar");
    Object.assign(bar.dataset, year ? { first, today, y: String(y) }
      : { first, today, ym: key, day: A.day ? "1" : "0", dayFirst });
    let prev = "", next = "";
    if (year) {
      if (y > fy) prev = String(y - 1);
      if (y < ty) next = String(y + 1);
    } else {
      const p = addMonths(key, -1), n = addMonths(key, 1);
      if (p >= first.slice(0, 7)) prev = p;
      if (n <= today.slice(0, 7)) next = n;
    }
    const lnk = (k, txt, rel) => (k ? `<a class="cm-link" href="${url(kind, k)}" rel="${rel}">${esc(ta(txt))}</a>` : "");
    bar.innerHTML = `
      ${year ? "" : `<label class="sr" for="cm-month">${esc(tc("Month"))}</label>
      <select id="cm-month">${MONTHS.map((n, i) => `<option value="${pad(i + 1)}"${i + 1 === m ? " selected" : ""}>${esc(n)}</option>`).join("")}</select>`}
      <label class="sr" for="cm-year">${esc(tc("Year"))}</label>
      <select id="cm-year">${years.map((v) => `<option value="${v}"${v === y ? " selected" : ""}>${v}</option>`).join("")}</select>
      <button type="submit" class="cm-go">${esc(tk("Show"))}</button>
      ${lnk(prev, year ? "‹ Previous year" : "‹ Previous month", "prev")}
      ${lnk(next, year ? "Next year ›" : "Next month ›", "next")}
      ${year ? (A.year ? `<a class="cm-link" href="${url("year", key)}">${esc(tk("Charts for the year"))}</a>` : "")
        : `${A.month ? `<a class="cm-link" href="${url("month", key)}">${esc(tk("Charts for the month"))}</a>` : ""}<a class="cm-link" href="${url("climato_year", String(y))}">${esc(tk("Climatology {year}", { year: y }))}</a>`}
      <span class="arch-msg" id="cm-msg" role="status" aria-live="polite"></span>`;
  }

  // ------------------------------------------------------------------
  // Loading
  // ------------------------------------------------------------------
  // content of a data file (.json or .json.gz); null: missing or empty (old marker)
  async function readData(path) {
    const res = await fetch(path, { cache: "no-cache" });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    let buf = new Uint8Array(await res.arrayBuffer());
    if (!buf.length) return null;
    if (buf[0] === 0x1f && buf[1] === 0x8b) {          // gzip (not already decompressed by the browser)
      if (!window.DecompressionStream) throw new Error(ta("browser too old for compressed archives"));
      const s = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
      buf = new Uint8Array(await new Response(s).arrayBuffer());
    }
    return JSON.parse(new TextDecoder().decode(buf));
  }
  async function loadData(kind, key) {
    const base = file(kind, key), order = A.compress ? [base + ".gz", base] : [base, base + ".gz"];
    for (const p of order) {
      const j = await readData(p);
      if (j) return j;
    }
    throw new Error(ta("not produced yet"));
  }
  const loadScript = (src) => new Promise((ok, ko) => {
    const s = document.createElement("script");
    s.src = src; s.async = false;
    s.onload = ok; s.onerror = () => ko(new Error(ta("script {src} not found", { src })));
    document.body.appendChild(s);
  });
  function fail(text) {
    empty.textContent = text;
    empty.hidden = false;
  }
  const station = CFG.stationName || (document.getElementById("station-name") || {}).textContent || tc("Weather station");
  const setSrc = (text) => { const e = document.querySelector(".foot #src"); if (e) e.textContent = text; };

  async function start() {
    const r = request();
    if (!r) { fail(ta("Invalid archive address.")); return; }
    const { kind, key } = r, climato = kind.startsWith("climato"), lbl = label(kind, key);
    document.title = climato ? tk("{station} — climatology {label}", { station, label: lbl }) : `${station} — ${lbl}`;
    // page template, inserted before the data (the header stays usable on error)
    const tpl = document.getElementById(kind === "day" ? "t-day" : climato ? "t-climato" : "t-span");
    document.body.classList.add(...(kind === "day" ? ["day-page"] : climato ? ["climato-page"] : ["detail", "arch-page"]));
    if (!climato) periodHead(kind, key);
    const why = !enabled(kind) ? ta("These archives are not produced by this site.") : outOfRange(kind, key);
    let data = null, err = why;
    if (!err) {
      try {
        const j = await loadData(kind, key);
        if (!j || typeof j !== "object" || !j.data) throw new Error(ta("invalid file"));
        if (+j.format > FORMAT) throw new Error(ta("newer format than this page: reload it"));
        data = j.data;
      } catch (e) {
        err = ta("Archive not available ({file}: {error}).", { file: file(kind, key), error: e.message });
      }
    }
    if (climato) {
      main.appendChild(tpl.content.cloneNode(true));
      climatoHead(kind, key, data);
      setSrc(tk("weewx archive — climatology {label}", { label: lbl }));
    }
    if (err) {
      fail(err);
      if (climato) {
        document.getElementById("cm-wrap").innerHTML = "";
        // without climato.js: choice of the month or year anyway
        document.getElementById("cm-bar").addEventListener("submit", (e) => {
          e.preventDefault();
          const mo = document.getElementById("cm-month"), y = document.getElementById("cm-year").value;
          location.href = mo ? url("climato", `${y}-${mo.value}`) : url("climato_year", y);
        });
      } else {
        await loadScript("archive.js");     // calendar of the header
      }
      return;
    }
    try {
      if (kind === "day") {
        main.appendChild(tpl.content.cloneNode(true));
        setSrc(ta("weewx archive of {label}", { label: lbl }));
        window.WEEWX_DAY = data;
        await loadScript("app.js");
        await loadScript("archive.js");
      } else if (climato) {
        window.WEEWX_CLIMATO = data;
        await loadScript("climato.js");
      } else {
        main.appendChild(tpl.content.cloneNode(true));
        document.getElementById("p-title").textContent = lbl;
        setSrc(WXL.t("Detail", "weewx archive — {label}", { label: lbl }));
        window.WEEWX_PERIOD = { kind, label: lbl, data };
        await loadScript("detail.js");
        await loadScript("archive.js");
      }
    } catch (e) {
      fail(ta("Display failed: {error}.", { error: e.message }));
    }
  }
  start();
})();
