/* weewx-live — "Settings → Appearance" page: mode (automatic / light / dark) and colour
 * theme chosen by the visitor, valid for all pages (WXS, theme.js; localStorage). By
 * default: settings of the site (skin.conf [LiveJSON] [[appearance]]).
 * Preview: the box of each theme is in the colours of that theme (background, text, border),
 * in the displayed mode (data-palette / data-theme attributes, colours of theme.css). Theme
 * names: [Texts] [[Themes]] of the language files. */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ta = WXL.ctx("Appearance");
  const MODE = {
    auto: [ta("Automatic"), ta("light or dark according to the device setting")],
    light: [ta("Light"), ta("always")],
    dark: [ta("Dark"), ta("always")],
  };
  // displayed mode: chosen, otherwise setting of the device
  const DARK_MQ = matchMedia("(prefers-color-scheme: dark)");
  const shownMode = () => (WXS.mode() === "auto" ? (DARK_MQ.matches ? "dark" : "light") : WXS.mode());

  const option = (group, value, checked, body, attrs = "") => `<label class="ap-opt"${attrs}>
      <input type="radio" name="ap-${group}" value="${esc(value)}"${checked ? " checked" : ""}>
      <span class="ap-body">${body}</span></label>`;

  function render() {
    const mode = WXS.mode(), theme = WXS.theme();
    const site = (on, txt) => (on ? ` <span class="ap-site">${esc(txt)}</span>` : "");
    $("ap-root").innerHTML = `
      <fieldset class="ap-set"><legend>${esc(ta("Mode"))}</legend><div class="ap-grid">${
        WXS.MODES.map((m) => option("mode", m, m === mode,
          `<b>${esc(MODE[m][0])}${site(m === WXS.siteMode(), ta("(site mode)"))}</b><small>${esc(MODE[m][1])}</small>`)).join("")}
      </div></fieldset>
      <fieldset class="ap-set"><legend>${esc(ta("Colour theme"))}</legend><div class="ap-grid">${
        WXS.THEMES.map((t) => option("theme", t, t === theme,
          `<b>${esc(WXS.name(t))}${site(t === WXS.siteTheme(), ta("(site theme)"))}</b>`,
          ` data-palette="${esc(t)}" data-theme="${shownMode()}"`)).join("")}
      </div></fieldset>`;
    $("ap-reset").disabled = !WXS.userChoice("mode") && !WXS.userChoice("theme");
  }

  $("ap-root").addEventListener("change", (e) => {
    const k = e.target.name === "ap-mode" ? "mode" : e.target.name === "ap-theme" ? "theme" : null;
    if (!k) return;
    WXS.set(k, e.target.value);
    if (k === "mode") rerender();            // theme boxes in the new mode
    $("ap-reset").disabled = !WXS.userChoice("mode") && !WXS.userChoice("theme");
    $("ap-live").textContent = k === "mode"
      ? ta("Mode: {name} (saved)", { name: MODE[WXS.mode()][0] })
      : ta("Colour theme: {name} (saved)", { name: WXS.name(WXS.theme()) });
  });
  $("ap-reset").addEventListener("click", () => {
    WXS.reset();
    render();
    $("ap-live").textContent = ta("Site appearance restored");
    const c = $("ap-root").querySelector("input:checked");
    if (c) c.focus();
  });
  // new rendering keeping the focus on the current choice
  function rerender() {
    const f = document.activeElement && document.activeElement.name;
    render();
    const c = f && $("ap-root").querySelector(`input[name="${f}"]:checked`);
    if (c) c.focus();
  }
  // choice made in another tab; automatic mode: device setting changed
  window.addEventListener("storage", rerender);
  DARK_MQ.addEventListener("change", rerender);

  render();
})();
