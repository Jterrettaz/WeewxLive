/* weewx-live — tableau de bord : cadres « Prévisions » et « Radar et satellite ».
 * Prévisions Open-Meteo sur plusieurs jours, modèle au choix (liste déroulante, choix
 * mémorisé), détail heure par heure d'un jour : data/forecast.json publié par weewx (cache
 * serveur), sinon appel direct à Open-Meteo avec cache dans le navigateur.
 * Radar et satellite : cartes Windy.com intégrées, ou animations Leaflet RainViewer (radar)
 * et EUMETSAT / EUMETView (satellite) sur un fond de carte configurable ([[basemap]]).
 * Cartes chargées seulement une fois visibles ; services tiers appelés par le navigateur. */
(function () {
  "use strict";

  const DEMO = new URLSearchParams(location.search).has("demo");
  const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const DARK = () => {
    const t = document.documentElement.dataset.theme;
    return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  };

  const DEFAULTS = {
    latitude: 48.11, longitude: -1.68,
    forecast: { enable: true, model: "best_match", models: [], days: 7, cache: 3600,
      symbol: { mode: "hourly", from: 7, to: 20, mm: 1, hours: 3, heavy: 4 } },
    // fond des cartes RainViewer / EUMETSAT : osm, esri, opentopomap ou carto (avec clé)
    basemap: { provider: "osm", key: "" },
    radar: { enable: true, provider: "windy", overlay: "radar", product: "radar", windyUrl: "", zoom: 7, frames: 13, delay: 500 },
    satellite: {
      enable: true, provider: "windy", overlay: "satellite", product: "satellite", windyUrl: "", url: "https://view.eumetsat.int/geoserver/wms",
      layers: [{ name: "mtg_fd:ir105_hrfi", label: WXL.t("Maps", "Infrared") }, { name: "mtg_fd:rgb_truecolour", label: WXL.t("Maps", "True colour") }],
      zoom: 5, frames: 12, step: 10, latency: 30, delay: 400,
    },
  };

  const $ = (id) => document.getElementById(id);
  // textes de la langue choisie (i18n.js)
  const tf = WXL.ctx("Forecast"), tm = WXL.ctx("Maps");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fmt = (v, d = 0) => (v === null || v === undefined || isNaN(v)) ? "--"
    : Number(v).toLocaleString(WXL.locale, { minimumFractionDigits: d, maximumFractionDigits: d });
  // dates et heures : fuseau de la station (WXT, nav.js) ; t en secondes. Les prévisions
  // Open-Meteo sont demandées dans ce fuseau (dates « AAAA-MM-JJTHH:MM » lues par WXT.iso).
  const hm = (t) => WXT.hm(t);
  // unités d'affichage (WXU, nav.js) : données métriques converties à l'affichage
  const uf = (g, v, d = 0) => WXU.fmt(g, v, d);
  const ul = (g) => WXU.get(g);

  // configuration intégrée à la page ou requête partagée avec nav.js (window.weewxConfig)
  async function getConfig() {
    let c = window.WEEWX_CONFIG || null;
    if (!c && window.weewxConfig) c = await window.weewxConfig.catch(() => null);
    c = c || {};
    const out = {};
    for (const k of Object.keys(DEFAULTS)) {
      out[k] = typeof DEFAULTS[k] === "object" ? Object.assign({}, DEFAULTS[k], c[k] || {}) : (c[k] ?? DEFAULTS[k]);
    }
    if (!out.satellite.layers || !out.satellite.layers.length) out.satellite.layers = DEFAULTS.satellite.layers;
    return out;
  }

  // ==================================================================
  // Prévisions Open-Meteo
  // ==================================================================
  // codes WMO et pictogrammes : wxicons.js (partagés avec le météogramme)
  const { WMO, nightIcon, icon, summarize, rainCode } = window.WxIcons;
  // état des prévisions affichées (jour ouvert, graphiques horaires, état des modèles…) ;
  // seq : numéro de la dernière requête (une réponse plus ancienne est ignorée)
  const fc = { daily: null, hourly: null, open: null, charts: null, f: null, updated: "", list: null, seq: 0 };
  const isNum = (v) => v !== null && v !== undefined && !isNaN(v);

  const dirName = (d) => (d === null || d === undefined ? "" : WXL.dir(d));

  // Prévisions : 1) fichier data/forecast.json publié par weewx (cache serveur partagé
  // par tous les visiteurs) ; 2) à défaut, appel direct à Open-Meteo avec un cache
  // dans le navigateur (localStorage) de même durée ; 3) en dernier recours, la
  // dernière copie locale, même périmée.
  // model : identifiant Open-Meteo choisi dans la liste déroulante
  async function getForecast(cfg, model) {
    const f = cfg.forecast;
    const ttl = Math.max(60, +f.cache || 3600) * 1000;
    let fileErr = null;
    if (!DEMO) {
      try {
        const r = await fetch("data/forecast.json?_=" + Math.floor(Date.now() / 60000), { cache: "no-store" });
        if (r.ok) {
          const j = await r.json();
          if (Array.isArray(j.models)) {
            fc.list = j.models;                     // état de chaque modèle (liste déroulante)
            const m = j.models.find((x) => x.id === model);
            if (m && m.daily && m.hourly) return Object.assign({}, m, { from: "weewx" });
            if (m && m.error) fileErr = m.error;
          } else if (j.daily && j.hourly && (j.model || f.model) === model) {
            return Object.assign(j, { from: "weewx" });   // fichier d'une version antérieure
          }
        }
      } catch (e) { /* on passe à l'appel direct */ }
    }
    if (fileErr) throw new Error(fileErr);
    const p = new URLSearchParams({
      latitude: cfg.latitude, longitude: cfg.longitude,
      daily: ["weather_code", "temperature_2m_max", "temperature_2m_min", "precipitation_sum",
        "precipitation_probability_max", "wind_speed_10m_max", "wind_gusts_10m_max",
        "wind_direction_10m_dominant", "sunrise", "sunset", "uv_index_max"].join(","),
      hourly: ["temperature_2m", "weather_code", "precipitation", "precipitation_probability",
        "wind_speed_10m", "wind_gusts_10m", "wind_direction_10m", "relative_humidity_2m", "is_day"].join(","),
      models: model, timezone: cfg.timezone || "auto", forecast_days: f.days,
    });
    const url = "https://api.open-meteo.com/v1/forecast?" + p;
    const key = "weewx-live:forecast";
    let stored = null;
    try { stored = JSON.parse(localStorage.getItem(key)); } catch (e) { /* stockage indisponible */ }
    if (stored && stored.url === url && Date.now() - stored.fetched < ttl) {
      return Object.assign(stored.data, { fetched: stored.fetched / 1000, from: "cache" });
    }
    try {
      const r = await fetch(url);
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.reason || "HTTP " + r.status);
      const now = Date.now();
      try { localStorage.setItem(key, JSON.stringify({ url, fetched: now, data: { daily: j.daily, hourly: j.hourly } })); } catch (e) { /* quota */ }
      return { daily: j.daily, hourly: j.hourly, fetched: now / 1000, from: "open-meteo" };
    } catch (e) {
      if (stored && stored.url === url) return Object.assign(stored.data, { fetched: stored.fetched / 1000, from: "cache", stale: true });
      throw e;
    }
  }

  // changement de thème clair / sombre : couleurs des températures recalculées
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (!fc.daily || !fc.f) return;
    renderForecast(fc.daily, fc.f, fc.hourly);
    if (fc.open !== null) openDay(fc.open, true);
  });

  // ------------------------------------------------------------------
  // Choix du modèle (liste déroulante de la carte ; choix mémorisé par le navigateur)
  // ------------------------------------------------------------------
  const FC_KEY = "weewx-live:fc-model";
  const fcModels = (cfg) => (cfg.forecast.models && cfg.forecast.models.length ? cfg.forecast.models
    : [{ id: cfg.forecast.model || "best_match", label: cfg.forecast.model || "best_match" }]);
  function currentModel(cfg) {
    const list = fcModels(cfg);
    let m = null;
    try { m = localStorage.getItem(FC_KEY); } catch (e) { /* stockage indisponible */ }
    return list.some((x) => x.id === m) ? m : (list.some((x) => x.id === cfg.forecast.model) ? cfg.forecast.model : list[0].id);
  }
  function modelSelect(cfg) {
    const sel = $("fc-select");
    if (!sel) return;
    const list = fcModels(cfg), cur = currentModel(cfg);
    const state = (id) => (fc.list || []).find((x) => x.id === id);
    sel.innerHTML = list.map((m) => {
      const st = state(m.id), bad = st && st.error;
      return `<option value="${esc(m.id)}"${m.id === cur ? " selected" : ""}${bad && m.id !== cur ? " disabled" : ""}>${esc(m.label)}${bad ? " " + esc(WXL.t("Common", "(unavailable)")) : ""}</option>`;
    }).join("");
    sel.hidden = list.length < 2;
    if (!sel.dataset.ready) {
      sel.dataset.ready = "1";
      sel.addEventListener("change", () => {
        try { localStorage.setItem(FC_KEY, sel.value); } catch (e) { /* stockage indisponible */ }
        loadForecast(cfg);
      });
    }
  }

  async function loadForecast(cfg) {
    const f = cfg.forecast;
    const model = currentModel(cfg);
    const seq = ++fc.seq;
    modelSelect(cfg);
    try {
      const j = await getForecast(cfg, model);
      if (seq !== fc.seq) return;          // modèle changé entre-temps
      fc.updated = "";
      if (j.fetched) {
        const t = hm(j.fetched);
        fc.updated = tf("updated at {time}", { time: t }) + (j.stale ? " " + tf("(previous copy)") : "");
      }
      renderForecast(j.daily, Object.assign({}, f, { model }), j.hourly);
      fc.daily = j.daily; fc.hourly = j.hourly;
      if (fc.open !== null) openDay(fc.open, true);
    } catch (e) {
      if (seq !== fc.seq) return;
      closeDay();
      fc.daily = null; fc.hourly = null;
      if ($("fc-title") && f.days) $("fc-title").textContent = tf("{days}-day forecast", { days: f.days });
      $("forecast").innerHTML = `<p class="muted">${esc(tf("Forecasts unavailable for this model ({error}).", { error: e.message }))}</p>`;
      $("fc-model").textContent = ""; $("fc-sun").textContent = "";
    }
    modelSelect(cfg);
  }

  // Couleur des températures : paliers de 3 °C (TempScale.textColor, minichart.js)
  // (valeur arrondie comme à l'affichage : « 0° » reste bleu même pour 0,3 °C)
  const tcol = (v) => (window.TempScale && isNum(v) ? ` style="color:${TempScale.textColor(Math.round(v))}"` : "");
  const tstep = (v) => (window.TempScale ? TempScale.stepColor(v) : "var(--temp)");

  // Jour sans données : au-delà de l'échéance du modèle (Météo-France, MeteoSwiss ICON… :
  // 4 à 5 jours), Open-Meteo renvoie des valeurs nulles ; ces jours ne sont pas affichés.
  const nul = (a, i) => !a || a[i] === null || a[i] === undefined;
  const hasDay = (d, i) => !(nul(d.temperature_2m_max, i) && nul(d.temperature_2m_min, i) && nul(d.weather_code, i));

  // Pictogramme d'un jour : code représentatif calculé à partir des codes horaires
  // ([[forecast]] symbol = hourly, défaut) sur les heures de la journée (day_hours, 7 à 20 h)
  // et, pour aujourd'hui, sur toutes les heures à venir jusqu'à minuit (nuit comprise) ;
  // symbol = open-meteo, ou heures absentes : code journalier d'Open-Meteo.
  // Renvoie [code, nuit] (nuit : toutes les heures retenues sont de nuit).
  function dayCode(d, i, f, h) {
    const orig = [d.weather_code[i], false];
    const s = f.symbol || {};
    if (s.mode === "open-meteo" || !h || !h.time || !h.weather_code) return orig;
    const from = isNum(s.from) ? +s.from : 7, to = isNum(s.to) ? +s.to : 20;
    const nowH = Math.floor(Date.now() / 3600000) * 3600;
    const all = [];
    h.time.forEach((t, k) => { if (t.startsWith(d.time[i]) && isNum(h.weather_code[k])) all.push(k); });
    const inDay = (k) => { const H = +h.time[k].slice(11, 13); return H >= from && H <= to; };
    const today = d.time[i] === WXT.ymd(WXT.now());
    let ks = today ? all.filter((k) => WXT.iso(h.time[k]) >= nowH) : all.filter(inDay);
    if (!ks.length) ks = all.filter(inDay);
    if (!ks.length) return orig;
    const code = summarize(ks.map((k) => h.weather_code[k]), ks.map((k) => (h.precipitation ? h.precipitation[k] : null)), s);
    if (code === null) return orig;
    return [code, !!h.is_day && ks.every((k) => h.is_day[k] === 0)];
  }

  // Aujourd'hui : conditions de l'heure en cours à la fin du jour, d'après les valeurs
  // horaires (températures, vent : heures à partir de l'heure en cours ; pluie : cumuls des
  // heures suivantes, chaque valeur horaire étant celle de l'heure écoulée). Renvoie null
  // sans données horaires (valeurs journalières d'Open-Meteo).
  function restOfDay(day, h) {
    if (!h || !h.time) return null;
    const nowH = Math.floor(Date.now() / 3600000) * 3600;
    const ks = [];
    h.time.forEach((t, k) => { if (t.startsWith(day) && WXT.iso(t) >= nowH) ks.push(k); });
    const vals = (a, ok = () => true) => (a ? ks.filter((k) => ok(k) && isNum(a[k])).map((k) => +a[k]) : []);
    const temps = vals(h.temperature_2m);
    if (!temps.length) return null;
    const max = (a) => (a.length ? Math.max(...a) : null);
    const prs = vals(h.precipitation, (k) => WXT.iso(h.time[k]) > nowH);
    const wind = vals(h.wind_speed_10m), gust = vals(h.wind_gusts_10m), pps = vals(h.precipitation_probability);
    // direction dominante : moyenne vectorielle pondérée par la vitesse
    let x = 0, y = 0;
    for (const k of ks) {
      const dd = h.wind_direction_10m ? h.wind_direction_10m[k] : null, s = h.wind_speed_10m ? h.wind_speed_10m[k] : null;
      if (!isNum(dd)) continue;
      const w = isNum(s) && s > 0 ? +s : 0.01, r = (dd * Math.PI) / 180;
      x += w * Math.sin(r); y += w * Math.cos(r);
    }
    const dir = x || y ? Math.round(((Math.atan2(x, y) * 180) / Math.PI + 360) % 360) : null;
    return {
      from: nowH, lo: Math.min(...temps), hi: Math.max(...temps),
      pr: Math.round(prs.reduce((s, v) => s + v, 0) * 10) / 10, pp: max(pps),
      wind: max(wind), gust: max(gust), dir,
    };
  }

  function renderForecast(d, f, h) {
    fc.f = f;
    const shown = d.time.map((_t, i) => i).filter((i) => hasDay(d, i));
    const n = shown.length;
    if (!n) throw new Error(WXL.t("Errors", "empty response"));
    // titre : nombre de jours réellement disponibles pour ce modèle
    if ($("fc-title")) $("fc-title").textContent = tf("{days}-day forecast", { days: n });
    const tmin = Math.min(...d.temperature_2m_min.filter((v) => v !== null));
    const tmax = Math.max(...d.temperature_2m_max.filter((v) => v !== null));
    const span = Math.max(1, tmax - tmin);
    const today = WXT.ymd(WXT.now());   // AAAA-MM-JJ de la station
    const days = [];
    for (const i of shown) {
      const date = WXT.iso(d.time[i]);
      const isToday = d.time[i] === today;
      // aujourd'hui : de l'heure en cours à la fin du jour (sinon valeurs de la journée)
      const r = isToday ? restOfDay(d.time[i], h) : null;
      const [code0, night] = dayCode(d, i, f, h);
      const pr = r ? r.pr : d.precipitation_sum[i];
      const pp = r ? r.pp : d.precipitation_probability_max ? d.precipitation_probability_max[i] : null;
      // pluie : 1 à 3 gouttes selon le cumul (« Couvert » s'il est nul)
      const code = rainCode(code0, pr, "day");
      const [label, ic0] = WMO[code] || ["—", "cloud"];
      const ic = night ? nightIcon(ic0, 0) : ic0;
      const name = isToday ? tf("Today")
        : WXT.fmt(date, { weekday: "long" }).replace(/^./, (c) => c.toUpperCase());
      const short = isToday ? tf("Tod.") : WXT.fmt(date, { weekday: "short" }).replace(/^./, (c) => c.toUpperCase());
      const lo = r ? r.lo : d.temperature_2m_min[i], hi = r ? r.hi : d.temperature_2m_max[i];
      const left = ((lo - tmin) / span) * 100, width = Math.max(4, ((hi - lo) / span) * 100);
      const wd = r ? r.dir : d.wind_direction_10m_dominant[i];
      const wmax = r ? r.wind : d.wind_speed_10m_max[i], gmax = r ? r.gust : d.wind_gusts_10m_max[i];
      // sous le nom du jour : la date, ou pour aujourd'hui l'heure de départ (« dès 14 h »)
      const sub = r ? tf("from {time}", { time: WXL.hour(WXT.parts(r.from).h) }) : WXT.fmt(date, { day: "numeric", month: "short" });
      days.push(`
        <li><button type="button" class="fc-day" data-i="${i}" aria-expanded="false" aria-controls="fc-hours" title="${esc(tf("{label} — hour-by-hour detail", { label }))}">
          <span class="fc-when"><b><span class="long">${esc(name)}</span><span class="short">${esc(short)}</span></b><span>${esc(sub)}</span></span>
          ${icon(ic, label)}
          <span class="fc-desc">${esc(label)}</span>
          <span class="fc-temp"><b${tcol(hi)}>${uf("temp", hi)}°</b><span${tcol(lo)}>${uf("temp", lo)}°</span></span>
          <span class="fc-bar" aria-hidden="true"><i style="left:${left.toFixed(1)}%;width:${width.toFixed(1)}%;background:linear-gradient(90deg, ${tstep(lo)}, ${tstep(hi)})"></i></span>
          <span class="fc-rain${pr > 0 ? "" : " dry"}"><span>${uf("rain", pr, 1)} ${ul("rain")}</span>${pp !== null && pp !== undefined ? `<span class="pp">${fmt(pp)} %</span>` : ""}</span>
          <span class="fc-wind">${isNum(wd) ? `<svg viewBox="0 0 12 12" aria-hidden="true" style="transform:rotate(${wd + 180}deg)"><path d="M6 1l3.5 9L6 8 2.5 10z"/></svg>` : ""}
            ${uf("wind", wmax)} ${ul("wind")} ${esc(dirName(wd))}<span>${esc(tf("gust {speed}", { speed: uf("wind", gmax) }))}</span></span>
        </button></li>`);
    }
    $("forecast").innerHTML = `<ol class="fc" style="--n:${n}">${days.join("")}</ol>
      <p class="fc-tip">${esc(tf("Pick a day to see the hour-by-hour forecast."))}</p>`;
    const i0 = d.time.indexOf(today);
    $("fc-sun").textContent = i0 >= 0
      ? tf("Sunrise {rise} · sunset {set}", { rise: hm(WXT.iso(d.sunrise[i0])), set: hm(WXT.iso(d.sunset[i0])) }) +
        (d.uv_index_max && d.uv_index_max[i0] !== null ? tf(" · max UV {uv}", { uv: fmt(d.uv_index_max[i0]) }) : "")
      : "";
    // modèle : liste déroulante (s'il n'y en a qu'un, son nom ici)
    const m1 = (f.models || []).find((x) => x.id === f.model);
    const one = $("fc-select") && $("fc-select").hidden
      ? tf("model {model} · ", { model: m1 && m1.label ? m1.label : f.model === "best_match" ? WXL.t("Models", "“best match”") : f.model }) : "";
    $("fc-model").textContent = one + (fc.updated || "");
  }

  // ------------------------------------------------------------------
  // Détail heure par heure d'un jour
  // ------------------------------------------------------------------

  function hourlyCharts() {
    if (fc.charts || !window.MiniChart) return fc.charts;
    // en-tête d'infobulle : heure (courbe) ou tranche horaire (barres, centrées sur la demi-heure)
    const dayTip = (t, s) => (s.type === "bar" ? `${hm(t - 1800)} – ${hm(t + 1800)}` : hm(t));
    fc.charts = {
      temp: new MiniChart($("fh-temp"), {
        unit: "°C", decimals: 1, minRange: 4, xTicks: "h6", maxGap: 7200, tipHead: dayTip, sync: "fc-day",
        series: [{ type: "line", fill: true, tempScale: true, label: tf("Temperature"), color: "--temp", endDot: false, data: [] }],
      }),
      rain: new MiniChart($("fh-rain"), {
        unit: "mm", decimals: 1, floor: 0, minRange: 1, xTicks: "h6", tipHead: dayTip, sync: "fc-day",
        series: [{ type: "bar", label: tf("Precipitation"), color: "--rain", bucket: 3600, data: [] }],
      }),
    };
    return fc.charts;
  }

  function openDay(i, keepScroll) {
    const d = fc.daily, h = fc.hourly;
    if (!d || !h || !d.time[i] || !hasDay(d, i)) { closeDay(); return; }
    fc.open = i;
    $("forecast").querySelectorAll(".fc-day").forEach((b) => b.setAttribute("aria-expanded", String(+b.dataset.i === i)));
    const day = d.time[i];
    const idx = [];
    h.time.forEach((t, k) => { if (t.startsWith(day)) idx.push(k); });
    const ts = (k) => WXT.iso(h.time[k]);

    $("fh-title").textContent = tf("{day} — hour by hour", { day: WXT.fmt(WXT.iso(day), { weekday: "long", day: "numeric", month: "long" })
      .replace(/^./, (c) => c.toUpperCase()) });

    // Graphiques (température ; précipitations, cumul de l'heure écoulée)
    const panel = $("fc-hours");
    panel.hidden = false;
    const ch = hourlyCharts();
    if (ch && idx.length) {
      const t0 = WXT.iso(day), t1 = WXT.addDays(t0, 1);
      ch.temp.setSeries([Object.assign(ch.temp.series[0], { data: idx.map((k) => [ts(k), h.temperature_2m[k]]).filter((p) => p[1] !== null) })], { range: [t0, t1] });
      ch.rain.setSeries([Object.assign(ch.rain.series[0], { data: idx.map((k) => [ts(k) - 3600, h.precipitation[k] || 0, ts(k)]) })], { range: [t0, t1] });
      $("fh-rainbox").classList.toggle("no-rain", !idx.some((k) => h.precipitation[k] > 0));
      ch.temp.draw(); ch.rain.draw();
    }

    // Bandeau des 24 heures
    const nowH = Math.floor(Date.now() / 3600000) * 3600;
    $("fh-strip").innerHTML = idx.map((k) => {
      const t = ts(k);
      const pr = h.precipitation[k];
      const [label, ic] = WMO[rainCode(h.weather_code[k], pr, "hour")] || ["—", "cloud"];
      const pp = h.precipitation_probability ? h.precipitation_probability[k] : null;
      const wd = h.wind_direction_10m[k];
      return `<li class="fh-hour${t === nowH ? " now" : ""}${t < nowH ? " past" : ""}">
        <span class="fh-h">${esc(t === nowH ? tf("Now") : WXL.hour(WXT.parts(t).h))}</span>
        ${icon(nightIcon(ic, h.is_day ? h.is_day[k] : 1), label)}
        <b class="fh-t"${tcol(h.temperature_2m[k])}>${uf("temp", h.temperature_2m[k])}°</b>
        <span class="fh-r${pr > 0 ? "" : " dry"}">${uf("rain", pr, 1)} ${ul("rain")}${pp !== null && pp !== undefined ? `<small>${fmt(pp)} %</small>` : ""}</span>
        <span class="fh-w">${isNum(wd) ? `<svg viewBox="0 0 12 12" aria-hidden="true" style="transform:rotate(${wd + 180}deg)"><path d="M6 1l3.5 9L6 8 2.5 10z"/></svg>` : ""}${uf("wind", h.wind_speed_10m[k])}<small>${esc(tf("gust {speed}", { speed: uf("wind", h.wind_gusts_10m[k]) }))}</small></span>
        <span class="fh-hu">${fmt(h.relative_humidity_2m[k])} %</span>
      </li>`;
    }).join("");
    const strip = $("fh-strip");
    const first = strip.querySelector(".now") || strip.querySelector("li:not(.past)");
    if (first && !keepScroll) strip.scrollLeft = Math.max(0, first.offsetLeft - strip.offsetLeft - 8);
    if (!keepScroll) panel.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "nearest" });
  }

  function closeDay() {
    fc.open = null;
    $("fc-hours").hidden = true;
    $("forecast").querySelectorAll(".fc-day").forEach((b) => b.setAttribute("aria-expanded", "false"));
  }

  // ==================================================================
  // Cartes animées (Leaflet)
  // ==================================================================
  function loadAsset(tag, attrs) {
    return new Promise((ok) => {
      const e = document.createElement(tag);
      Object.assign(e, attrs);
      e.onload = () => ok(true); e.onerror = () => ok(false);
      document.head.appendChild(e);
    });
  }
  let leafletPromise = null;
  function loadLeaflet() {
    if (window.L) return Promise.resolve(true);
    if (!leafletPromise) {
      leafletPromise = (async () => {
        await loadAsset("link", { rel: "stylesheet", href: "vendor/leaflet/leaflet.css" });
        if (!(await loadAsset("script", { src: "vendor/leaflet/leaflet.js" })) || !window.L) {
          await loadAsset("link", { rel: "stylesheet", href: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css" });
          await loadAsset("script", { src: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js" });
        }
        return !!window.L;
      })();
    }
    return leafletPromise;
  }

  // Fonds de carte (cartes RainViewer et EUMETSAT) ; [LiveJSON] [[basemap]] provider :
  //   osm         : OpenStreetMap (sans clé ; assombri par filtre CSS en thème sombre)
  //   esri        : Esri gris clair / gris foncé, noms de lieux au-dessus des images
  //   opentopomap : OpenTopoMap (relief)
  //   carto       : CARTO clair / sombre, clé d'API obligatoire depuis 2026 ([[basemap]] key)
  const OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
  function baseLayers(cfg, dark) {
    const b = cfg.basemap || {}, p = String(b.provider || "osm").toLowerCase();
    if (p === "carto" && b.key) {
      const style = dark ? "dark" : "light";
      const u = (v) => `https://basemaps.cartocdn.com/rastertiles/${v}/{z}/{x}/{y}.png?key=${encodeURIComponent(b.key)}`;
      const attr = `${OSM_ATTR} &copy; <a href="https://carto.com/attributions">CARTO</a>`;
      return { base: [u(`${style}_nolabels`), { maxZoom: 20, attribution: attr }], labels: [u(`${style}_only_labels`), { maxZoom: 20 }] };
    }
    if (p === "esri") {
      const tone = dark ? "Dark_Gray" : "Light_Gray";
      const u = (layer) => `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_${tone}_${layer}/MapServer/tile/{z}/{y}/{x}`;
      return { base: [u("Base"), { maxZoom: 16, attribution: esc(tm("Basemap © Esri, HERE, Garmin, © OpenStreetMap")) }], labels: [u("Reference"), { maxZoom: 16 }] };
    }
    if (p === "opentopomap") {
      return { base: ["https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", { subdomains: "abc", maxZoom: 17,
        attribution: `${OSM_ATTR}, SRTM | &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)` }], filter: dark };
    }
    return { base: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: OSM_ATTR }], filter: dark };
  }

  function baseMap(el, cfg, zoom, labelsOnTop) {
    const map = L.map(el, {
      center: [cfg.latitude, cfg.longitude], zoom, minZoom: 3, maxZoom: 10,
      scrollWheelZoom: false, attributionControl: true,
    });
    map.attributionControl.setPrefix(false);
    const dark = DARK();
    const layers = baseLayers(cfg, dark);
    L.tileLayer(...layers.base).addTo(map);
    // fond sans version sombre (OpenStreetMap, OpenTopoMap) : assombri en thème sombre
    el.classList.toggle("map-dim", !!layers.filter);
    if (layers.labels && labelsOnTop) {
      map.createPane("labels");
      map.getPane("labels").style.zIndex = 650;
      map.getPane("labels").style.pointerEvents = "none";
      L.tileLayer(layers.labels[0], Object.assign({}, layers.labels[1], { pane: "labels" })).addTo(map);
    } else if (layers.labels) {
      L.tileLayer(...layers.labels).addTo(map);
    }
    L.circleMarker([cfg.latitude, cfg.longitude], {
      radius: 5, weight: 2, color: "#ffffff", fillColor: "#e34948", fillOpacity: 1, pane: "markerPane",
    }).bindTooltip(esc(WXL.t("Common", "Station"))).addTo(map);
    return map;
  }

  // Lecteur d'animation : bouton lecture/pause, curseur, heure de l'image
  class Player {
    constructor(root, delay, onShow) {
      this.delay = delay; this.onShow = onShow; this.n = 0; this.i = -1; this.timer = null; this.times = [];
      root.innerHTML = `
        <button type="button" class="pl-btn" aria-label="${esc(tm("Play"))}"><svg viewBox="0 0 16 16"><path class="pl-play" d="M4 2.5v11l9-5.5z"/><g class="pl-pause"><rect x="3.5" y="2.5" width="3" height="11" rx="1"/><rect x="9.5" y="2.5" width="3" height="11" rx="1"/></g></svg></button>
        <input type="range" class="pl-range" min="0" max="0" value="0" aria-label="${esc(tm("Image"))}">
        <span class="pl-time">--:--</span>`;
      this.btn = root.querySelector(".pl-btn");
      this.range = root.querySelector(".pl-range");
      this.label = root.querySelector(".pl-time");
      this.btn.addEventListener("click", () => (this.timer ? this.pause() : this.play()));
      this.range.addEventListener("input", () => { this.pause(); this.show(+this.range.value); });
    }
    setFrames(times) {
      const playing = !!this.timer;
      this.pause();
      this.times = times; this.n = times.length; this.i = -1;
      this.range.max = Math.max(0, this.n - 1);
      if (this.n) this.show(this.n - 1);
      if (this.n > 1 && (playing || (!REDUCED && !this.started))) { this.started = true; this.play(); }
    }
    show(i) {
      if (!this.n) return;
      const prev = this.i;
      this.i = (i + this.n) % this.n;
      this.range.value = this.i;
      const t = this.times[this.i];
      const today = WXT.ymd(t) === WXT.ymd(WXT.now());
      this.label.textContent = (today ? "" : WXT.fmt(t, { weekday: "short" }) + " ") + hm(t);
      this.onShow(this.i, prev);
    }
    play() {
      if (this.n < 2) return;
      this.btn.classList.add("on"); this.btn.setAttribute("aria-label", tm("Pause"));
      const tick = () => {
        this.show(this.i + 1);
        this.timer = setTimeout(tick, this.i === this.n - 1 ? this.delay * 4 : this.delay);
      };
      this.timer = setTimeout(tick, this.delay);
    }
    pause() {
      clearTimeout(this.timer); this.timer = null;
      this.btn.classList.remove("on"); this.btn.setAttribute("aria-label", tm("Play"));
    }
  }

  // ---------------- Cartes Windy : radar et satellite (iframe officielle embed.windy.com) ----------------
  // prefix : "radar" ou "sat" (identifiants des éléments de la carte)
  function initWindy(cfg, c, prefix, title) {
    const q = new URLSearchParams({
      lat: cfg.latitude, lon: cfg.longitude, detailLat: cfg.latitude, detailLon: cfg.longitude,
      zoom: Math.max(3, Math.min(c.zoom, 11)), level: "surface",
      overlay: c.overlay, product: c.product,
      menu: "", message: "true", marker: "true", calendar: "now", pressure: "",
      type: "map", location: "coordinates", detail: "",
      // unités de la carte : celles choisies pour l'affichage (WXU)
      metricWind: { kn: "kt" }[ul("wind")] || ul("wind"), metricTemp: ul("temp"), radarRange: "-1",
    });
    const f = document.createElement("iframe");
    // adresse personnalisée (générateur embed.windy.com) ou construite à partir des réglages
    f.src = /^https:\/\/embed\.windy\.com\//.test(c.windyUrl || "") ? c.windyUrl : "https://embed.windy.com/embed2.html?" + q;
    f.title = title;
    f.loading = "lazy";
    f.referrerPolicy = "strict-origin-when-cross-origin";
    f.setAttribute("allowfullscreen", "");
    f.className = "windy";
    $(prefix + "-map").appendChild(f);
    $(prefix + "-player").hidden = true;
    const seg = $(prefix + "-layers");
    if (seg) seg.hidden = true;
    $(prefix + "-hint").textContent = ["radar", "satellite"].includes(c.overlay) ? tm("animation: ▶ button on the map") : "";
    $(prefix + "-credit").innerHTML = esc(tm("Map {credit}")).replace("{credit}", '<a href="https://www.windy.com/" rel="noopener">Windy.com</a>');
  }

  // ---------------- Radar RainViewer ----------------
  async function initRadar(cfg) {
    const rc = cfg.radar;
    const map = baseMap($("radar-map"), cfg, Math.min(rc.zoom, 10), false);
    let layers = [];
    const player = new Player($("radar-player"), rc.delay, (i, prev) => {
      if (layers[prev]) layers[prev].setOpacity(0);
      if (layers[i]) layers[i].setOpacity(0.8);
    });

    async function refresh() {
      try {
        const j = await (await fetch("https://api.rainviewer.com/public/weather-maps.json", { cache: "no-store" })).json();
        const past = ((j.radar && j.radar.past) || []).slice(-rc.frames);
        layers.forEach((l) => map.removeLayer(l));
        // tuiles 512 px (zoomOffset -1) : 4 fois moins de requêtes ; niveau 7 max. côté RainViewer
        layers = past.map((f) => L.tileLayer(`${j.host}${f.path}/512/{z}/{x}/{y}/2/1_1.png`, {
          tileSize: 512, zoomOffset: -1, maxNativeZoom: 8, maxZoom: 10, opacity: 0, zIndex: 5,
          attribution: '<a href="https://www.rainviewer.com/">RainViewer</a>',
        }).addTo(map));
        player.setFrames(past.map((f) => f.time));
        $("radar-msg").hidden = true;
      } catch (e) {
        $("radar-msg").textContent = tm("Radar unavailable for now.");
        $("radar-msg").hidden = false;
      }
    }
    await refresh();
    setInterval(refresh, 10 * 60 * 1000);
  }

  // ---------------- Satellite EUMETSAT (WMS) ----------------
  async function initSatellite(cfg) {
    const sc = cfg.satellite;
    const map = baseMap($("sat-map"), cfg, sc.zoom, true);
    let layer = sc.layers[0].name, overlays = [], times = [];

    const seg = $("sat-layers");
    if (sc.layers.length > 1) {
      seg.innerHTML = sc.layers.map((l, k) =>
        `<button type="button" data-l="${esc(l.name)}" aria-pressed="${k === 0}">${esc(l.label)}</button>`).join("");
      seg.addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b || b.dataset.l === layer) return;
        layer = b.dataset.l;
        seg.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        build();
      });
    }

    const player = new Player($("sat-player"), sc.delay, (i, prev) => {
      if (overlays[prev]) overlays[prev].setOpacity(0);
      if (overlays[i]) overlays[i].setOpacity(0.9);
    });

    function frameTimes() {
      const step = sc.step * 60;
      const last = Math.floor((Date.now() / 1000 - sc.latency * 60) / step) * step;
      const out = [];
      for (let k = sc.frames - 1; k >= 0; k--) out.push(last - k * step);
      return out;
    }

    function build() {
      overlays.forEach((o) => map.removeLayer(o));
      times = frameTimes();
      const b = map.getBounds(), size = map.getSize();
      const sw = L.CRS.EPSG3857.project(b.getSouthWest()), ne = L.CRS.EPSG3857.project(b.getNorthEast());
      const scale = Math.min(1, 1024 / Math.max(size.x, size.y));
      const w = Math.round(size.x * scale), h = Math.round(size.y * scale);
      overlays = times.map((t) => {
        const q = new URLSearchParams({
          service: "WMS", version: "1.3.0", request: "GetMap", layers: layer, styles: "",
          format: "image/jpeg", crs: "EPSG:3857",
          bbox: [sw.x, sw.y, ne.x, ne.y].map((v) => v.toFixed(0)).join(","),
          width: w, height: h, time: new Date(t * 1000).toISOString(),
        });
        const o = L.imageOverlay(`${sc.url}?${q}`, b, { opacity: 0, zIndex: 5, className: "sat-img" });
        o.on("error", () => o.setUrl("data:image/gif;base64,R0lGODlhAQABAAAAACw="));
        return o.addTo(map);
      });
      player.setFrames(times);
    }

    let deb = null;
    map.on("moveend", () => { clearTimeout(deb); deb = setTimeout(build, 400); });
    map.attributionControl.addAttribution(`Contains modified EUMETSAT Meteosat data ${new Date().getFullYear()}`);
    build();
    setInterval(build, sc.step * 60 * 1000);
  }

  // Initialisation paresseuse : les cartes ne se chargent qu'une fois visibles
  function whenVisible(el, fn) {
    if (!("IntersectionObserver" in window)) return fn();
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); fn(); }
    }, { rootMargin: "200px" });
    io.observe(el);
  }

  // ==================================================================
  (async () => {
    const cfg = await getConfig();
    if (cfg.latitude === null || cfg.latitude === undefined) { cfg.latitude = DEFAULTS.latitude; cfg.longitude = DEFAULTS.longitude; }

    $("fh-close").addEventListener("click", closeDay);
    // choix d'un jour : détail heure par heure (écouteur unique, jours redessinés à chaque lecture)
    $("forecast").addEventListener("click", (e) => {
      const b = e.target.closest(".fc-day");
      if (!b) return;
      const i = +b.dataset.i;
      if (fc.open === i) closeDay(); else openDay(i);
    });
    if (cfg.forecast.enable) {
      loadForecast(cfg);
      // relecture régulière ; les caches évitent tout appel superflu à Open-Meteo
      setInterval(() => loadForecast(cfg), Math.min(Math.max(60, +cfg.forecast.cache || 3600), 900) * 1000);
    } else $("fc-card").closest("section").hidden = true;

    // cadre « Radar et satellite » masqué si les deux cartes sont désactivées
    if (!cfg.radar.enable && !cfg.satellite.enable) $("radar-card").closest("section").hidden = true;
    const maps = [];
    if (!cfg.radar.enable) $("radar-card").hidden = true;
    else if (cfg.radar.provider === "windy") whenVisible($("radar-card"), () => initWindy(cfg, cfg.radar, "radar", tm("Windy radar map")));
    else maps.push(["radar-card", initRadar]);
    if (!cfg.satellite.enable) $("sat-card").hidden = true;
    else if (cfg.satellite.provider === "windy") whenVisible($("sat-card"), () => initWindy(cfg, cfg.satellite, "sat", tm("Windy satellite map")));
    else maps.push(["sat-card", initSatellite]);
    for (const [id, init] of maps) {
      whenVisible($(id), async () => {
        if (!(await loadLeaflet())) {
          $(id).querySelector(".map-msg").textContent = tm("The Leaflet library could not be loaded.");
          $(id).querySelector(".map-msg").hidden = false;
          return;
        }
        try { await init(cfg); } catch (e) { console.error(e); }
      });
    }
  })();
})();
