/* weewx-live — order and display of the frames and measurement panels of the dashboard
 * (index.html).
 * Default orders: frames according to [LiveJSON] [[dashboard]] order, panels according to
 * [[parameters]] (the template emits them in that order). Each visitor can change them:
 * "Rearrange" button, then ↑ / ↓ on each frame and, in "Station measurements",
 * on each panel (frames collapsed during the rearrangement), as well as "Expand" /
 * "Collapse" on each panel (weewx-live:compact storage of app.js). Both orders are
 * remembered by the browser (localStorage) and applied on loading. Each frame and
 * each panel can also be hidden ("Hide" / "Show", remembered in the same way).
 * "Default" goes back to the administrator's orders and shows everything again; with a
 * default profile ([[dashboard]] default_profile), it applies that profile, also applied once
 * on a visitor's first visit (no remembered choice; weewx-live:dash-default).
 * Profiles: while rearranging, the layout (orders and hidden items) can be saved under a
 * name; the "Profile" list at the top of the dashboard applies a profile of the visitor, a
 * profile of the station ([LiveJSON] [[dashboard]] [[[profiles]]], data-profiles attribute
 * of the dashboard) or the station layout (localStorage: weewx-live:dash-profiles, current
 * profile: weewx-live:dash-profile, "u:<name>" or "s:<name>"; any later change deselects
 * it). Example profiles of the station (editable option): copied only once into the
 * visitor's profiles (identifiers already copied: weewx-live:dash-seeded), who can then
 * change or delete them. A profile also keeps the expanded panels (the others collapsed;
 * weewx-live:compact storage of app.js, notified by the "wx-compact" event, which reports
 * changes with "wx-compact-changed"), and the panels shown as a gauge (the others as text;
 * weewx-live:gauges storage of app.js, "wx-gauge" and "wx-gauge-changed" events).
 * This script is loaded just after the frames, before the other scripts: maps and
 * charts are created once the frames and panels are in place. */
(function () {
  "use strict";

  const dash = document.getElementById("dash");
  if (!dash) return;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const grid = dash.querySelector("main.grid");

  // Reorderable list: container, items, identifier, storage key
  function orderable(box, sel, key, idOf) {
    const items = () => (box ? [...box.querySelectorAll(`:scope > ${sel}`)] : []);
    const ids = () => items().map(idOf);
    const o = { box, items, ids, key, idOf, DEFAULT: ids() };
    o.apply = (order) => {
      const byId = new Map(items().map((el) => [idOf(el), el]));
      const seq = (order || []).filter((id) => byId.has(id));
      o.DEFAULT.forEach((id) => { if (!seq.includes(id)) seq.push(id); });
      // items created afterwards (unknown to the default order): left at the end
      byId.forEach((_el, id) => { if (!seq.includes(id)) seq.push(id); });
      seq.forEach((id) => box.appendChild(byId.get(id)));
    };
    o.custom = () => ids().join() !== o.DEFAULT.join();
    o.load = () => { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } };
    o.save = () => {
      try { if (o.custom()) localStorage.setItem(key, JSON.stringify(ids())); else localStorage.removeItem(key); }
      catch (e) { /* storage unavailable */ }
    };
    const saved = o.load();
    if (box && Array.isArray(saved)) o.apply(saved);
    return o;
  }
  const BLOCKS = orderable(dash, ".dash-block", "weewx-live:dash-order", (b) => b.dataset.block);
  const PANELS = orderable(grid, ".card[data-param]", "weewx-live:panel-order", (c) => c.dataset.param);

  // Items hidden by the visitor: { b: [frames], p: [panels] } (user-hidden class)
  const HKEY = "weewx-live:hidden";
  const hidden = (() => {
    let h = null;
    try { h = JSON.parse(localStorage.getItem(HKEY)); } catch (e) { /* storage unavailable */ }
    return { b: new Set(h && Array.isArray(h.b) ? h.b : []), p: new Set(h && Array.isArray(h.p) ? h.p : []) };
  })();
  const saveHidden = () => {
    try {
      if (hidden.b.size || hidden.p.size) localStorage.setItem(HKEY, JSON.stringify({ b: [...hidden.b], p: [...hidden.p] }));
      else localStorage.removeItem(HKEY);
    } catch (e) { /* storage unavailable */ }
  };
  const applyHidden = () => {
    BLOCKS.items().forEach((b) => b.classList.toggle("user-hidden", hidden.b.has(b.dataset.block)));
    PANELS.items().forEach((c) => c.classList.toggle("user-hidden", hidden.p.has(c.dataset.param)));
  };
  applyHidden();

  // admin-only panel outside admin mode (hidden by the style sheet): missing from
  // the "Rearrange" list and skipped by ↑ / ↓
  const adminHidden = (c) => !!c && c.matches && c.matches("[data-admin]") &&
    !document.documentElement.classList.contains("wx-admin");
  const shownPanels = () => PANELS.items().filter((c) => !adminHidden(c));

  // name of a panel (title, without the arrow of the detail link)
  const panelName = (c) => {
    const h = c.querySelector("h2");
    return (h ? h.textContent : c.dataset.param).replace(/[›>]\s*$/, "").replace(/\s+/g, " ").trim();
  };

  // ------------------------------------------------------------------
  // Profiles: layouts { n: name, b, p: orders, hb, hp: hidden, x: expanded panels
  // (missing: collapsed / expanded state unchanged), g: panels as gauges (missing: text /
  // gauge choice unchanged) }, of the visitor (u:) or
  // of the station (s:, read-only)
  // ------------------------------------------------------------------
  const PKEY = "weewx-live:dash-profiles", AKEY = "weewx-live:dash-profile";
  const store = {
    get: (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } },
    set: (k, v) => { try { if (v === null || v === undefined) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  };
  const arr = (a) => (Array.isArray(a) ? a.map(String) : []);
  const saved = store.get(PKEY, []);
  let profiles = (Array.isArray(saved) ? saved : []).filter((x) => x && typeof x.n === "string" && x.n.trim())
    .map((x) => ({ n: x.n.trim(), b: arr(x.b), p: arr(x.p), hb: arr(x.hb), hp: arr(x.hp), x: Array.isArray(x.x) ? arr(x.x) : null, g: Array.isArray(x.g) ? arr(x.g) : null }));
  // expanded panels (storage of app.js; without a remembered choice: collapsed)
  const CKEY = "weewx-live:compact";
  const expanded = () => {
    const l = store.get(CKEY, {}) || {};
    return PANELS.ids().filter((id) => l[id] === false);
  };
  function applyExpanded(list) {
    if (list && list.length) store.set(CKEY, Object.fromEntries(PANELS.ids().map((id) => [id, !list.includes(id)])));
    else store.set(CKEY, null);
    window.dispatchEvent(new Event("wx-compact"));
  }
  // panels shown as gauges (storage of app.js; without a remembered choice: text)
  const GKEY = "weewx-live:gauges";
  const gauges = () => {
    const l = store.get(GKEY, {}) || {};
    return PANELS.ids().filter((id) => l[id] === true);
  };
  function applyGauges(list) {
    store.set(GKEY, list && list.length ? Object.fromEntries(list.map((id) => [id, true])) : null);
    window.dispatchEvent(new Event("wx-gauge"));
  }
  // station profiles: listed frames / panels shown in that order, the others
  // hidden; missing list (null): default order, everything shown
  // (id: subsection of skin.conf; e: example profile, copied for the visitor)
  const allSite = (() => {
    let d = [];
    try { d = JSON.parse(dash.dataset.profiles || "[]"); } catch (e) { d = []; }
    const conv = (list, all) => (Array.isArray(list) ? { o: arr(list), h: all.filter((id) => !list.includes(id)) } : { o: all, h: [] });
    return (Array.isArray(d) ? d : []).filter((x) => x && typeof x.n === "string" && x.n.trim()).map((x) => {
      const b = conv(x.b, BLOCKS.DEFAULT), q = conv(x.p, PANELS.DEFAULT);
      return { id: String(x.id || x.n), e: !!x.e, d: !!x.d, n: x.n.trim(), b: b.o, p: q.o, hb: b.h, hp: q.h, x: arr(x.x), g: Array.isArray(x.g) ? arr(x.g) : null };
    });
  })();
  const siteProfiles = allSite.filter((x) => !x.e);
  const findProfile = (n) => profiles.find((x) => x.n === n);
  // example profiles: copied once (even if deleted later, they do not come back); name
  // already used by a profile of the visitor: no copy
  (() => {
    const SKEY = "weewx-live:dash-seeded";
    const seeded = arr(store.get(SKEY, []));
    let changed = false;
    allSite.filter((x) => x.e && !seeded.includes(x.id)).forEach((x) => {
      if (!findProfile(x.n)) { profiles.push({ n: x.n, b: x.b, p: x.p, hb: x.hb, hp: x.hp, x: x.x, g: x.g }); changed = true; }
      seeded.push(x.id);
    });
    if (seeded.length) store.set(SKEY, seeded);
    if (changed) store.set(PKEY, profiles);
  })();
  // profile of a key "u:<name>" (visitor) or "s:<name>" (station)
  const byKey = (k) => (typeof k !== "string" ? null : k.startsWith("u:") ? findProfile(k.slice(2)) || null
    : k.startsWith("s:") ? siteProfiles.find((x) => x.n === k.slice(2)) || null : null);
  let active = store.get(AKEY, null);
  if (typeof active === "string" && !/^[us]:/.test(active)) active = "u:" + active;
  if (!byKey(active)) active = null;
  // dew point of the Temperature panel (app.js): shown unless the visitor chose otherwise
  const DKEY = "weewx-live:dewpoint";
  const hasDew = () => !!grid && !!grid.querySelector(':scope > .card[data-param="outTemp"] [data-chart="outTemp"][data-dew]');
  const dewShown = () => store.get(DKEY, true) !== false;
  const setDew = (on) => { store.set(DKEY, on ? null : false); window.dispatchEvent(new Event("wx-dew")); };
  const snapshot = (n) => ({ n, b: BLOCKS.ids(), p: PANELS.ids(), hb: [...hidden.b], hp: [...hidden.p], x: expanded(), g: gauges() });
  const isStation = () => !BLOCKS.custom() && !PANELS.custom() && !hidden.b.size && !hidden.p.size && !expanded().length && !gauges().length && dewShown();
  const setActive = (n) => { active = n; store.set(AKEY, n); };
  // default profile of the station (default_profile): "Default" button and first
  // visit; without a g list, panels as text; example profile: visitor's copy selected
  const DEF = (() => {
    const d = allSite.find((x) => x.d);
    return d ? { ...d, g: d.g || [] } : null;
  })();
  const defKey = () => (!DEF ? "" : !DEF.e ? "s:" + DEF.n : findProfile(DEF.n) ? "u:" + DEF.n : null);
  // current layout identical to the default profile (orders, hidden, expanded, gauges)
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const sameSet = (a, b) => same([...a].sort(), [...b].sort());
  const seq = (list, all) => list.filter((id) => all.includes(id)).concat(all.filter((id) => !list.includes(id)));
  const isDefault = () => (!DEF ? isStation()
    : same(BLOCKS.ids(), seq(DEF.b, BLOCKS.DEFAULT)) && same(PANELS.ids(), seq(DEF.p, PANELS.DEFAULT)) &&
      sameSet(hidden.b, DEF.hb) && sameSet(hidden.p, DEF.hp) &&
      sameSet(expanded(), DEF.x.filter((id) => PANELS.ids().includes(id))) &&
      sameSet(gauges(), DEF.g.filter((id) => PANELS.ids().includes(id))) && dewShown());
  // layout of a profile (null: that of the station) applied and remembered
  function applyLayout(pr) {
    BLOCKS.apply(pr ? pr.b : BLOCKS.DEFAULT); PANELS.apply(pr ? pr.p : PANELS.DEFAULT);
    BLOCKS.save(); PANELS.save();
    hidden.b.clear(); hidden.p.clear();
    if (pr) { pr.hb.forEach((id) => hidden.b.add(id)); pr.hp.forEach((id) => hidden.p.add(id)); }
    saveHidden(); applyHidden();
    // collapsed / expanded panels (station: all collapsed; old profile without x: unchanged)
    if (!pr || pr.x) applyExpanded(pr ? pr.x : null);
    // text / gauge (station: all as text; profile without g: unchanged)
    if (!pr || pr.g) applyGauges(pr ? pr.g : null);
    // station layout or default profile: dew point shown again
    if ((!pr || pr === DEF) && !dewShown()) setDew(true);
  }
  // first visit (no remembered layout): default profile applied, only once
  if (DEF) {
    const DFKEY = "weewx-live:dash-default";
    const keys = [BLOCKS.key, PANELS.key, HKEY, CKEY, GKEY, DKEY, AKEY, DFKEY];
    let fresh = true;
    try { fresh = keys.every((k) => localStorage.getItem(k) === null); } catch (e) { fresh = false; }
    if (fresh) {
      applyLayout(DEF);
      active = defKey(); store.set(AKEY, active);
      store.set(DFKEY, DEF.id);
    }
  }

  // ------------------------------------------------------------------
  // "Rearrange" mode
  // ------------------------------------------------------------------
  const btn = document.getElementById("dash-edit");
  const tools = document.getElementById("grid-tools");
  if (!btn || !tools) return;
  // texts of the chosen language (i18n.js); "(hidden)" of the hidden items: style.css
  const tl = WXL.ctx("Layout"), tc = WXL.ctx("Common");
  document.documentElement.style.setProperty("--wx-hidden-label", JSON.stringify(" " + tl("(hidden)")));
  const reset = document.createElement("button");
  reset.type = "button"; reset.hidden = true; reset.textContent = tl("Default");
  reset.title = DEF ? tl("Apply the station's default profile “{name}”", { name: DEF.n })
    : tl("Restore the station's default order and show all items");
  btn.after(reset);
  const live = document.createElement("span");
  live.className = "sr"; live.setAttribute("aria-live", "polite");
  tools.appendChild(live);

  // "Profile" list (at the top of the dashboard, if there is at least one profile)
  const pick = document.createElement("label");
  pick.className = "prof-pick";
  pick.innerHTML = `<span>${esc(tl("Profile"))}</span><select id="dash-profile"></select>`;
  tools.prepend(pick);
  const sel = pick.querySelector("select");
  // editing of the profiles (visible while rearranging): name, save, delete
  const pedit = document.createElement("div");
  pedit.className = "prof-edit"; pedit.hidden = true;
  pedit.setAttribute("role", "group"); pedit.setAttribute("aria-label", tl("Profiles"));
  pedit.innerHTML = `<label for="prof-name">${esc(tl("Profile name"))}</label>
    <input id="prof-name" type="text" maxlength="40" autocomplete="off" list="prof-names">
    <datalist id="prof-names"></datalist>
    <button type="button" id="prof-save" title="${esc(tl("Save the current order and visibility of the frames and panels under this name"))}">${esc(tl("Save as profile"))}</button>
    <button type="button" id="prof-del" hidden></button>`;
  tools.after(pedit);
  const pname = pedit.querySelector("#prof-name"), psave = pedit.querySelector("#prof-save"), pdel = pedit.querySelector("#prof-del");

  function renderProfiles() {
    const cur = byKey(active) ? active : isStation() ? "" : "*";
    const opts = (list, pre) => list.map((x) => `<option value="${esc(pre + x.n)}">${esc(x.n)}</option>`).join("");
    // the two kinds of profiles: "Station profiles" / "My profiles" groups
    const both = siteProfiles.length && profiles.length;
    const group = (label, html) => (both ? `<optgroup label="${esc(label)}">${html}</optgroup>` : html);
    sel.innerHTML = (cur === "*" ? `<option value="*" disabled>${esc(tl("Custom layout"))}</option>` : "") +
      `<option value="">${esc(tl("Station layout"))}</option>` +
      (siteProfiles.length ? group(tl("Station profiles"), opts(siteProfiles, "s:")) : "") +
      (profiles.length ? group(tl("My profiles"), opts(profiles, "u:")) : "");
    sel.value = cur;
    pick.hidden = !profiles.length && !siteProfiles.length;
    pedit.querySelector("datalist").innerHTML = profiles.map((x) => `<option value="${esc(x.n)}"></option>`).join("");
    renderEditor();
  }
  function renderEditor() {
    const n = pname.value.trim(), ex = findProfile(n);
    psave.disabled = !n;
    psave.textContent = tl(ex ? "Update profile" : "Save as profile");
    pdel.hidden = !ex;
    if (ex) pdel.textContent = tl("Delete profile “{name}”", { name: n });
  }
  // change of the layout: no current profile any more
  const modified = () => { if (active) setActive(null); renderProfiles(); };
  // panel collapsed or expanded by the visitor (app.js): rearrangement buttons updated
  window.addEventListener("wx-compact-changed", () => { syncExpand(); refresh(); modified(); });
  // text / gauge chosen by the visitor (app.js)
  window.addEventListener("wx-gauge-changed", () => { refresh(); modified(); });

  sel.addEventListener("change", () => {
    const pr = sel.value ? byKey(sel.value) : null;
    if (sel.value && !pr) return;
    applyLayout(pr);
    setActive(pr ? sel.value : null);
    if (pr && sel.value.startsWith("u:")) pname.value = pr.n;
    renderProfiles();
    if (document.body.classList.contains("dash-editing")) build(true);
    else window.dispatchEvent(new Event("resize"));     // charts of the panels shown again
    live.textContent = pr ? tl("Profile “{name}” applied", { name: pr.n }) : tl("Default order restored, all items shown");
  });
  pname.addEventListener("input", renderEditor);
  pname.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); psave.click(); } });
  psave.addEventListener("click", () => {
    const n = pname.value.trim().slice(0, 40);
    if (!n) { pname.focus(); return; }
    const i = profiles.findIndex((x) => x.n === n);
    if (i >= 0) profiles[i] = snapshot(n); else profiles.push(snapshot(n));
    store.set(PKEY, profiles);
    setActive("u:" + n);
    renderProfiles();
    live.textContent = tl(i >= 0 ? "Profile “{name}” updated" : "Profile “{name}” saved", { name: n });
  });
  pdel.addEventListener("click", () => {
    const n = pname.value.trim();
    if (!findProfile(n) || !confirm(tl("Delete profile “{name}”?", { name: n }))) return;
    profiles = profiles.filter((x) => x.n !== n);
    store.set(PKEY, profiles.length ? profiles : null);
    if (active === "u:" + n) setActive(null);
    pname.value = "";
    renderProfiles();
    live.textContent = tl("Profile “{name}” deleted", { name: n });
    pname.focus();
  });

  const moveButtons = (name, kind) => `<button type="button" data-${kind}="-1" aria-label="${esc(tl("Move up “{name}”", { name }))}">↑<span class="w"> ${esc(tl("Move up"))}</span></button>
    <button type="button" data-${kind}="1" aria-label="${esc(tl("Move down “{name}”", { name }))}">↓<span class="w"> ${esc(tl("Move down"))}</span></button>`;
  // Hide / Show button (kind: hb = frame, hp = panel)
  const hideButton = (name, kind, id, isHidden) => `<button type="button" class="dash-hide" data-${kind}="${esc(id)}"
    aria-pressed="${isHidden}" aria-label="${esc(tc(isHidden ? "Show “{name}”" : "Hide “{name}”", { name }))}">${esc(tc(isHidden ? "Show" : "Hide"))}</button>`;

  // Expand / Collapse button of a panel (aria-pressed: expanded)
  const isExpanded = (id) => (store.get(CKEY, {}) || {})[id] === false;
  const expandButton = (name, id, ex) => `<button type="button" class="dash-expand" data-xp="${esc(id)}"
    aria-pressed="${ex}" aria-label="${esc(tl(ex ? "Collapse “{name}”" : "Expand “{name}”", { name }))}">${esc(tl(ex ? "Collapse" : "Expand"))}</button>`;
  // Dew point button of the Temperature panel (aria-pressed: shown)
  const dewName = () => {
    const d = grid.querySelector(':scope > .card[data-param="outTemp"] .dew');
    const li = grid.querySelector(':scope > .card[data-param="outTemp"] .dew-legend li:last-child');
    return ((d && d.title) || (li && li.textContent) || WXL.label("dewpoint", "Dew point")).trim();
  };
  const dewButton = () => {
    const on = dewShown(), name = dewName();
    return `<button type="button" class="dash-dew" data-dew="1" aria-pressed="${on}"
    aria-label="${esc(tc(on ? "Hide “{name}”" : "Show “{name}”", { name }))}">${on ? "✓ " : ""}${esc(name)}</button>`;
  };
  function syncExpand() {
    dash.querySelectorAll(".dash-sub > li").forEach((li) => {
      const b = li.querySelector("[data-xp]");
      if (!b) return;
      const ex = isExpanded(li.dataset.param), name = li.querySelector(".dash-pname").textContent;
      b.setAttribute("aria-pressed", String(ex));
      b.textContent = tl(ex ? "Collapse" : "Expand");
      b.setAttribute("aria-label", tl(ex ? "Collapse “{name}”" : "Expand “{name}”", { name }));
      li.classList.toggle("is-expanded", ex);
    });
  }

  function build(on) {
    BLOCKS.items().forEach((b) => {
      b.querySelectorAll(":scope > .dash-bar, :scope > .dash-sub").forEach((x) => x.remove());
      if (!on) return;
      const name = b.dataset.label || b.dataset.block;
      const bar = document.createElement("div");
      bar.className = "dash-bar";
      bar.innerHTML = `<span class="dash-name">${esc(name)}</span>${moveButtons(name, "move")}${hideButton(name, "hb", b.dataset.block, hidden.b.has(b.dataset.block))}`;
      b.prepend(bar);
      // measurement panels: reorderable sublist
      if (b.contains(grid) && shownPanels().length) {
        const sub = document.createElement("ol");
        sub.className = "dash-sub";
        sub.setAttribute("aria-label", tl("Order of the measurement panels"));
        sub.innerHTML = shownPanels().map((c) => {
          const id = c.dataset.param, ex = isExpanded(id), cls = [hidden.p.has(id) && "is-hidden", ex && "is-expanded"].filter(Boolean);
          return `<li data-param="${esc(id)}"${cls.length ? ` class="${cls.join(" ")}"` : ""}>
          <span class="dash-pname">${esc(panelName(c))}</span>${id === "outTemp" && hasDew() ? dewButton() : ""}${moveButtons(panelName(c), "pmove")}${expandButton(panelName(c), id, ex)}${hideButton(panelName(c), "hp", id, hidden.p.has(id))}</li>`;
        }).join("");
        bar.after(sub);
      }
    });
    refresh();
  }
  function refresh() {
    const set = (list, attr) => list.forEach((el, i) => {
      const up = el.querySelector(`:scope > [data-${attr}="-1"], :scope > .dash-bar [data-${attr}="-1"]`);
      const down = el.querySelector(`:scope > [data-${attr}="1"], :scope > .dash-bar [data-${attr}="1"]`);
      if (up) up.disabled = i === 0;
      if (down) down.disabled = i === list.length - 1;
    });
    set(BLOCKS.items(), "move");
    set([...dash.querySelectorAll(".dash-sub > li")], "pmove");
    reset.disabled = isDefault();
  }
  // swaps an item with its neighbour (dir -1 / +1) in its container
  function swap(el, dir) {
    const step = (x) => (dir < 0 ? x.previousElementSibling : x.nextElementSibling);
    let other = step(el);
    while (adminHidden(other)) other = step(other);
    if (!other || other.matches(".dash-bar, .dash-sub")) return false;
    if (dir < 0) el.parentNode.insertBefore(el, other); else el.parentNode.insertBefore(other, el);
    return true;
  }

  dash.addEventListener("click", (e) => {
    // dew point shown / hidden (applied by app.js: "wx-dew" event)
    const dw = e.target.closest("[data-dew].dash-dew");
    if (dw) {
      const on = !dewShown(), name = dewName();
      setDew(on);
      dw.outerHTML = dewButton();
      dash.querySelector(".dash-dew").focus();
      refresh(); modified();
      live.textContent = tl(on ? "“{name}” shown" : "“{name}” hidden", { name });
      return;
    }
    // expand / collapse a panel (applied by app.js: "wx-compact" event)
    const x = e.target.closest("[data-xp]");
    if (x) {
      const id = x.dataset.xp, ex = !isExpanded(id);
      const l = store.get(CKEY, {}) || {};
      l[id] = !ex;
      store.set(CKEY, l);
      window.dispatchEvent(new Event("wx-compact"));
      syncExpand(); refresh(); modified();
      const name = x.closest("li").querySelector(".dash-pname").textContent;
      live.textContent = tl(ex ? "“{name}” expanded" : "“{name}” collapsed", { name });
      return;
    }
    // hide / show a frame or a panel
    const h = e.target.closest("[data-hb], [data-hp]");
    if (h) {
      const isBlock = h.dataset.hb !== undefined, id = isBlock ? h.dataset.hb : h.dataset.hp;
      const set = isBlock ? hidden.b : hidden.p;
      const now = !set.has(id);
      if (now) set.add(id); else set.delete(id);
      saveHidden(); applyHidden();
      const name = isBlock ? h.closest(".dash-block").dataset.label : h.closest("li").querySelector(".dash-pname").textContent;
      h.setAttribute("aria-pressed", String(now));
      h.textContent = tc(now ? "Show" : "Hide");
      h.setAttribute("aria-label", tc(now ? "Show “{name}”" : "Hide “{name}”", { name }));
      if (!isBlock) h.closest("li").classList.toggle("is-hidden", now);
      live.textContent = tl(now ? "“{name}” hidden" : "“{name}” shown", { name });
      refresh(); modified();
      return;
    }
    const m = e.target.closest("[data-move], [data-pmove]");
    if (!m) return;
    if (m.dataset.move) {                    // frame
      const b = m.closest(".dash-block"), dir = +m.dataset.move;
      if (!swap(b, dir)) return;
      BLOCKS.save(); refresh(); modified();
      live.textContent = tl("“{name}”: position {pos} of {count}", { name: b.dataset.label, pos: BLOCKS.ids().indexOf(b.dataset.block) + 1, count: BLOCKS.ids().length });
      (m.disabled ? b.querySelector(`.dash-bar [data-move="${-dir}"]`) : m).focus();
      b.scrollIntoView({ block: "nearest" });
    } else {                                 // measurement panel
      const li = m.closest("li"), dir = +m.dataset.pmove;
      const card = grid.querySelector(`:scope > .card[data-param="${CSS.escape(li.dataset.param)}"]`);
      if (!card || !swap(li, dir)) return;
      swap(card, dir);
      PANELS.save(); refresh(); modified();
      const ids = shownPanels().map((c) => c.dataset.param);
      live.textContent = tl("“{name}”: position {pos} of {count}", { name: panelName(card), pos: ids.indexOf(card.dataset.param) + 1, count: ids.length });
      (m.disabled ? li.querySelector(`[data-pmove="${-dir}"]`) : m).focus();
    }
  });
  reset.addEventListener("click", () => {
    applyLayout(DEF);
    setActive(defKey()); renderProfiles();
    build(true);
    live.textContent = DEF ? tl("Profile “{name}” applied", { name: DEF.n }) : tl("Default order restored, all items shown");
    reset.focus();
  });
  btn.addEventListener("click", () => {
    const on = btn.getAttribute("aria-pressed") !== "true";
    btn.setAttribute("aria-pressed", String(on));
    btn.textContent = WXL.t("Dashboard", on ? "Done" : "Rearrange");
    reset.hidden = !on;
    pedit.hidden = !on;
    if (on && !pname.value && active && active.startsWith("u:")) pname.value = active.slice(2);
    renderEditor();
    document.body.classList.toggle("dash-editing", on);
    build(on);
    // end of the rearrangement: frames and panels reappear, charts recomputed
    if (!on) window.dispatchEvent(new Event("resize"));
  });
  renderProfiles();
})();
