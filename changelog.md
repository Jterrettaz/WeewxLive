# Change log — weewx-live

*Version française : [changelog.fr.md](changelog.fr.md).*

## 1.44

- New "Forecast verification" page (`verification.html`), at the bottom of the "Forecasts" menu: min. / max. temperature and rain forecast by each model the day before (D-1) and three days before (D-3), compared with the station's measurements (mean error, bias, rain forecast, false alarms). Forecasts are saved once a day, at 23:30: the tables fill up from the day after the installation. Options in the new `[[verification]]` section (`enable = true`, `admin = false`, `days`, `time`, `rain_threshold`). The history `weewx-live-verification.json`, in the folder of the weewx database, should be backed up with it.
- Forecasts, hour-by-hour detail of a day: the precipitation chart also shows the running total of the day (curve, scale on the right), and the rain expected between 23:00 and midnight, which was missing; in the tooltip shared with the temperature chart, each value has its own time (hour for the temperature, one-hour slot for the rain)
- If custom templates are added to the [[SummaryByDay]], [[SummaryByMonth]] or [[SummaryByYear]] sections of [CheetahGenerator], they are also produced in background for the past periods; but are not compressed even if `[[archives]] compress = true`
- Forecast model names: only one list in livejson.py for the dashboard forecasts, the verification and the meteogram (displayed names unchanged; ARPAE COSMO models removed, discontinued by Open-Meteo). The manual contains the complete list of available models, with their range and whether they have data aloft, and the list of those usable for the meteogram.
- Charts: the area under the curves is no longer coloured. New option `chart_fill` of `[LiveJSON]` (`false` by default): `chart_fill = true` shows it again, as in the previous versions.
- Rain charts over 24 h (dashboard, "day" archives, detail pages) and 7 days: one bar per weewx archive record instead of hourly totals (also for the added `sum` parameters in mm).
- 30-day charts, all parameters: hourly values instead of daily values (mean and min.–max., gusts, prevailing wind direction, totals). `data/p30d.json` is larger (about 200 KB).
- "Month" archives: hourly values too. Months already produced keep their daily values; to redo them, delete the `archive/month-*` files of `HTML_ROOT` (produced again in the background).

## 1.43

- Climate analysis : new option "era5_seamless" with temperature of ERA5-Land (0.1°, about 10 km, finer near relief and lakes) precipitation of ERA5 (0.25°), since 1950
- New weewx service `user.livejson.LiveArchiveService` (added to `report_services` by the installer): the report only produces the current period, and the missing past periods (archives and NOAA reports) are produced in the background by a separate thread, most recent first, pausing while a report runs and between two files (option `fill_pause` of `[[archives]]`). A first installation on a large database no longer delays the reports. **So now, by default, the generation of daily archive data is enabled in skin.conf** : `[[archives]]` `day = true` .
- New option `compress` of `[[archives]]`: by default, data are written compressed (`archive/*.json.gz` instead of `.json`), decompressed by the browser; `compress = false` restores the `.json` files. A past period whose `.json.gz` exists is not produced again.
- Archives (day, month, year): a parameter without any data over the period (sensor not yet installed…) no longer has a panel, a section or a quick link. Totals (rain…) are hidden without any reading (day) or with a zero total (month, year). Also works with the archives already produced.
- Upgrade: the old `archive/*.html` pages are no longer produced (the installer removes their templates); those already on the server still work and can be deleted (see the manual, "Archives", for an `.htaccess` redirect).

## 1.42

- New "Climate analysis" page ("Climatology" menu, `reanalysis.html`, `data/reanalysis.json`): the current year at the station's location compared with the normals (1991–2020) and with every year since 1940, from the ERA5 reanalysis of Open-Meteo (archive API) — indicators of the current month and of the year with their rank, rain accumulation and daily mean temperature charts (normal, min. – max. range of all the years, extreme years), month by month, annual temperature anomaly, rankings of the driest, wettest, warmest and coldest years; history downloaded once and kept on disk, then the last days every 6 hours; section `[[reanalysis]]` (**disabled by default**).
- Dashboard: **gauges** for the Temperature, Wind, Wind direction, Humidity and Pressure panels. A small button of the panel replaces the text with a gauge (value, needle, day's extremes; compass with the prevailing direction for the wind direction), with scales in the chosen units. The choice is remembered per panel by the browser and saved in the profiles (profiles saved before: text / gauge choice unchanged), and "Default" puts the panels back to text.. Station profiles in skin.conf `[[dashboard]]` `[[[profiles]]]` : new option `gauges` (list of panels, `all` or `none`). 
- Dashboard: new option `default_profile` of `[[dashboard]]`: station profile applied to new visitors (once) and by the "Default" button of "Rearrange".


## 1.42

- Dashboard: **gauges** for the Temperature, Wind, Wind direction, Humidity and Pressure panels. A small button of the panel replaces the text with a gauge (value, needle, day's extremes; compass with the prevailing direction for the wind direction), with scales in the chosen units. The choice is remembered per panel by the browser and saved in the profiles (profiles saved before: text / gauge choice unchanged), and "Default" puts the panels back to text.. Station profiles in skin.conf `[[dashboard]]` `[[[profiles]]]` : new option `gauges` (list of panels, `all` or `none`). 
- Dashboard: new option `default_profile` of `[[dashboard]]`: station profile applied to new visitors (once) and by the "Default" button of "Rearrange".

## 1.41

- All pages: round "Back to top" button at the bottom right (dark in the light theme, light in the dark theme), shown after scrolling down 400 px; a click goes back to the top of the page (smooth scrolling, unless "reduce motion" is set).
- Dashboard: synchronised tooltips — hovering a chart shows the crosshair at the same time on the charts of the other expanded panels, with a single tooltip grouping their values, one section per panel (as on the Meteogram page), and between the two charts of the hour-by-hour forecast (option `sync` of MiniChart).
- Dashboard forecasts: the panel of the current day shows the conditions from the current hour to the end of the day ("from 14 h"): symbol, temperatures, precipitation, wind and gusts computed from the hourly values.
- Dashboard forecasts: the symbol of each day is computed from the hourly codes, over the hours of the day (7 to 20 h) and, for today, all the hours to come until midnight: a thunderstorm or heavy precipitation is always shown, other precipitation only when significant (at least 1 mm or 3 hours), otherwise the prevailing cloud cover or fog. New options `symbol`, `day_hours`, `precip_mm`, `precip_hours` and `heavy_mm` of `[[forecast]]`; `symbol = open-meteo` keeps the daily code of Open-Meteo.
- Forecasts and meteogram: rain symbol with 1, 2 or 3 drops and matching text ("Light rain", "Rain", "Heavy rain") depending on the expected amount, with thresholds per hour (`rain_levels_hour`, 0.1 / 2.5 / 7.5 mm) and per day (`rain_levels_day`, 0.1 / 10 / 30 mm) in `[[forecast]]`; an hour or a day with a rain code but 0 mm shows a cloud alone, "Overcast".
- Temperature panel: dew point value to the right of the temperature and dew point curve on the chart, computed from the temperature and the humidity; option `dewpoint` of `[[parameters]] [[[outTemp]]]` (shown by default); each visitor can hide or show it with the "Dew point" button of the Temperature panel in "Rearrange".


## 1.4

- New "Global climatology" page ("Climatology" menu, `climatology.html`, `data/climatology.json`): one row per year of the station history for a chosen day, month, meteorological season (winter Dec – Feb, spring, summer, autumn) or the whole year — mean, minimum and maximum temperatures (means and absolutes), frost, ice and > 30 °C days, frost duration, precipitation total, rain days and daily maximum — with a "Mean" row (complete periods) and sorting on each column. "Day" and "Month" views: temperature (min. – max., mean) and precipitation charts over the years.
- 7-day charts (detail pages and "Last 7 days"): each archive reading instead of hourly values, with time zoom (drag with the mouse, buttons, double-click).
- Wind (detail page, "Last 24 h / 7 / 30 / 365 days" pages, monthly and yearly archives): the statistics tiles and a wind rose share one row, followed by the speed chart and, below it, a wind direction chart (each reading over 24 h and 7 days, prevailing direction of each day over longer periods). The 30, 365 and 730-day files now carry the daily prevailing direction and the wind rose of the period; monthly and yearly archive pages generated earlier get the new layout without being regenerated (daily directions read from `data/p730d.json` for the last two years).
- "Ensembles" page: temperature at 850 hPa and at 500 hPa charts, below the 2 m temperature (models that supply them).

## 1.31

- Rain panel: when the rain rate is zero, "No rain for …" (time since the last rain) replaces the "Rate" line.
- New greek language file (gr.conf) - Thanks to Stefanos Kalaitzis for the translation


## 1.3

- NOAA reports (text) for every month and year (`NOAA/NOAA-YYYY-MM.txt`, `NOAA-YYYY.txt`), shown by the new "Climatology" → "NOAA reports" page; option `noaa` of `[[archives]]`.
- Documentation: short installation guide in `README.md` / `README.fr.md`; the full documentation moves to `docs/manual.md` / `docs/manual.fr.md`.

## 1.2

- "Sun and Moon": sun path in the sky (direction / altitude) to the right of the altitude chart: today, 21 June, equinox, 21 December, moon from rise to set.
- "Rearrange": "Expand" / "Collapse" button on each measurement panel.
- Dashboard profiles: while rearranging, the layout (order and visibility of frames and panels)
  and the expanded / collapsed state of each panel can be saved under a name; a "Profile" list at
  the top of the dashboard applies a saved profile. The administrator can offer station profiles
  to all visitors (`[[dashboard]] [[[profiles]]]`).
- Colour themes (`theme.css`: Classic, Navy,Grassland,  Slate, Forest) and "Settings → Appearance" page:
  each visitor chooses the light / dark mode and the colour theme (remembered by their browser).
  Site default: `[LiveJSON] [[appearance]]`; theme names: `[Texts] [[Themes]]` of the language files.

## 1.0

- Final release.
