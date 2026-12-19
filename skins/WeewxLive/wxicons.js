/* weewx-live — WMO weather codes (labels) and SVG symbols (original drawings,
 * colours through CSS variables: classes .wx, .i-cloud, .i-sun…). Shared by the
 * dashboard (extras.js, forecasts) and the meteogram (meteogram.js). */
(function () {
  "use strict";
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // labels of the forecast weather: [Texts] [[WeatherCodes]] of the language file (key: WMO code)
  const w = (code) => WXL.t("WeatherCodes", String(code));
  const WMO = {
    0: [w(0), "sun"], 1: [w(1), "suncloud"], 2: [w(2), "suncloud"], 3: [w(3), "cloud"],
    45: [w(45), "fog"], 48: [w(48), "fog"],
    51: [w(51), "drizzle"], 53: [w(53), "drizzle"], 55: [w(55), "drizzle"],
    56: [w(56), "drizzle"], 57: [w(57), "drizzle"],
    61: [w(61), "rain1"], 63: [w(63), "rain2"], 65: [w(65), "rain3"],
    66: [w(66), "rain"], 67: [w(67), "rain"],
    71: [w(71), "snow"], 73: [w(73), "snow"], 75: [w(75), "snow"], 77: [w(77), "snow"],
    80: [w(80), "showers"], 81: [w(81), "showers"], 82: [w(82), "showers"],
    85: [w(85), "snow"], 86: [w(86), "snow"],
    95: [w(95), "storm"], 96: [w(96), "storm"], 99: [w(99), "storm"],
  };

  // 48 × 48 symbols
  const CLOUD = (dx = 0, dy = 0) => `<path class="i-cloud" transform="translate(${dx} ${dy})" d="M14 36h20a7.5 7.5 0 0 0 .6-15A10.5 10.5 0 0 0 14.4 19 8.5 8.5 0 0 0 14 36z"/>`;
  const SUN = (cx, cy, r) => {
    let rays = "";
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4, r1 = r + 3, r2 = r + 6.5;
      rays += `<line x1="${(cx + r1 * Math.cos(a)).toFixed(1)}" y1="${(cy + r1 * Math.sin(a)).toFixed(1)}" x2="${(cx + r2 * Math.cos(a)).toFixed(1)}" y2="${(cy + r2 * Math.sin(a)).toFixed(1)}"/>`;
    }
    return `<g class="i-sun"><circle cx="${cx}" cy="${cy}" r="${r}"/>${rays}</g>`;
  };
  const DROPS = (n, long) => {
    let s = "";
    // centred drops, 7 apart
    for (let i = 0; i < n; i++) { const x = 24 + (i - (n - 1) / 2) * 7; s += long ? `<line x1="${x}" y1="39" x2="${x - 3}" y2="45"/>` : `<circle cx="${x}" cy="${41 + (i % 2) * 3}" r="1.6"/>`; }
    return `<g class="i-rain">${s}</g>`;
  };
  const ICONS = {
    sun: SUN(24, 24, 8),
    suncloud: SUN(17, 16, 6) + CLOUD(3, 2),
    cloud: CLOUD(0, -2),
    fog: CLOUD(0, -6) + `<g class="i-fog"><line x1="10" y1="37" x2="38" y2="37"/><line x1="14" y1="42" x2="34" y2="42"/></g>`,
    drizzle: CLOUD(0, -6) + DROPS(3, false),
    rain: CLOUD(0, -6) + DROPS(3, true),
    // light rain, rain, heavy rain: 1, 2 or 3 drops
    rain1: CLOUD(0, -6) + DROPS(1, true),
    rain2: CLOUD(0, -6) + DROPS(2, true),
    rain3: CLOUD(0, -6) + DROPS(3, true),
    showers: SUN(17, 14, 5) + CLOUD(3, -4) + DROPS(3, true),
    snow: CLOUD(0, -6) + `<g class="i-snow"><circle cx="17" cy="40" r="2"/><circle cx="24" cy="44" r="2"/><circle cx="31" cy="40" r="2"/></g>`,
    storm: CLOUD(0, -6) + `<path class="i-bolt" d="M25 30l-6 9h5l-3 8 8-11h-5l3-6z"/>`,
  };
  // crescent moon centred on (24, 24), resized at (cx, cy) with factor k
  const MOON = (cx, cy, k) => `<path class="i-moon" transform="translate(${cx - 24 * k} ${cy - 24 * k}) scale(${k})" d="M27 12a12 12 0 1 0 9 19A10 10 0 0 1 27 12z"/>`;
  ICONS.moon = MOON(24, 24, 0.9);
  ICONS.mooncloud = MOON(17, 16, 0.6) + CLOUD(3, 2);
  // night variant (is_day = 0): moon instead of sun; showers -> rain
  const nightIcon = (k, isDay) => (isDay === 0 ? ({ sun: "moon", suncloud: "mooncloud", showers: "rain" }[k] || k) : k);
  const icon = (k, label) => `<svg class="wx" viewBox="0 0 48 48" role="img" aria-label="${esc(label)}">${ICONS[k] || ICONS.cloud}</svg>`;

  // ------------------------------------------------------------------
  // Representative code of a period (a day) from the hourly codes
  // ------------------------------------------------------------------
  // codes: hourly WMO codes; precs: precipitation of each hour (mm, null allowed);
  // o: thresholds of [[forecast]] (config.json, forecast.symbol):
  //   mm    : total of the period from which precipitation is significant
  //   hours : number of hours of precipitation from which it is significant too
  //   heavy : precipitation of one hour (mm) considered heavy (always shown)
  // Order: thunderstorm (always); heavy precipitation (always); significant
  // precipitation; otherwise mean cloud cover (sunny … overcast) or fog if it
  // covers more than half of the hours. Returns null if there is no code.
  const HEAVY = new Set([65, 67, 75, 82, 86]);
  // precipitation families (equal hours: the first one wins), then types
  const FAMILIES = [
    [[66, 67], [56, 57]],                              // freezing: rain, drizzle
    [[71, 73, 75, 77], [85, 86]],                      // snow, snow showers
    [[61, 63, 65], [80, 81, 82], [51, 53, 55]],        // rain, showers, drizzle
  ];
  const count = (arr, pred) => arr.reduce((n, c) => n + (pred(c) ? 1 : 0), 0);
  // most frequent value of a list (tie: the first one in "order")
  const mostOf = (arr, order, pred) => {
    let best = null, bestN = 0;
    for (const x of order) { const n = count(arr, (c) => pred(x, c)); if (n > bestN) { best = x; bestN = n; } }
    return best;
  };
  function wetCode(wet) {
    const fam = mostOf(wet, FAMILIES, (f, c) => f.some((g) => g.includes(c)));
    const grp = mostOf(wet, fam, (g, c) => g.includes(c));
    // most frequent code of the type; tie: the most intense
    return mostOf(wet, grp.slice().reverse(), (x, c) => x === c);
  }
  function summarize(codes, precs, o) {
    o = Object.assign({ mm: 1, hours: 3, heavy: 4 }, o || {});
    const ks = [];
    codes.forEach((c, j) => { if (c !== null && c !== undefined && !isNaN(c)) ks.push(j); });
    if (!ks.length) return null;
    const cs = ks.map((j) => +codes[j]);
    const storms = cs.filter((c) => c >= 95);
    if (storms.length) return Math.max(...storms);
    let total = 0;
    const wet = [], heavy = [];
    ks.forEach((j, n) => {
      const c = cs[n], p = precs && +precs[j] > 0 ? +precs[j] : 0;
      total += p;
      if (c >= 51) {
        wet.push(c);
        if (HEAVY.has(c) || p >= o.heavy) heavy.push(c);
      }
    });
    if (heavy.length) return wetCode(heavy);
    if (wet.length && (total >= o.mm || wet.length >= o.hours)) return wetCode(wet);
    const fog = cs.filter((c) => c === 45 || c === 48);
    if (fog.length * 2 > cs.length) return count(fog, (c) => c === 48) * 2 > fog.length ? 48 : 45;
    // cloud cover: 0 sunny, 1 mostly sunny, 2 sunny spells, 3 overcast (fog
    // and non-significant precipitation: overcast sky)
    const mean = cs.reduce((s, c) => s + (c <= 3 ? c : 3), 0) / cs.length;
    return Math.round(mean);
  }

  // ------------------------------------------------------------------
  // Rain intensity according to the forecast amount
  // ------------------------------------------------------------------
  // Thresholds (mm) of light rain / rain / heavy rain, per hour and per day: [[forecast]]
  // rain_levels_hour and rain_levels_day (config.json, forecast.rainLevels).
  const LEVELS = { hour: [0.1, 2.5, 7.5], day: [0.1, 10, 30] };
  function setRainLevels(f) {
    const r = f && f.rainLevels;
    if (!r) return;
    for (const k of ["hour", "day"]) {
      const v = r[k];
      if (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number" && x >= 0) && v[0] <= v[1] && v[1] <= v[2]) LEVELS[k] = v.slice();
    }
  }
  if (window.WEEWX_CONFIG) setRainLevels(window.WEEWX_CONFIG.forecast);
  else if (window.weewxConfig) window.weewxConfig.then((c) => setRainLevels(c && c.forecast), () => {});
  // rain code (61, 63, 65) adjusted to the amount mm (per: "hour" or "day"): light
  // rain, rain or heavy rain; below the first threshold (0 mm): 3, overcast sky.
  // Other codes, or unknown amount: code unchanged.
  function rainCode(code, mm, per) {
    if (code !== 61 && code !== 63 && code !== 65) return code;
    if (mm === null || mm === undefined || mm === "" || isNaN(mm)) return code;
    const [l1, l2, l3] = LEVELS[per] || LEVELS.hour;
    mm = +mm;
    return mm >= l3 ? 65 : mm >= l2 ? 63 : mm >= l1 ? 61 : 3;
  }

  window.WxIcons = { WMO, nightIcon, icon, summarize, rainCode, setRainLevels };
})();
