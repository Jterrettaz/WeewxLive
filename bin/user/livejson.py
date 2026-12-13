# -*- coding: utf-8 -*-
"""
weewx-live — extension de liste de recherche (SearchList) pour weewx 4.x / 5.x

Fournit aux gabarits Cheetah du skin « WeewxLive » :

  $livejson_history        JSON : séries des dernières 24 h + extrêmes et cumuls du jour
  $livejson_config         JSON : configuration de la page (MQTT, paramètres, prévisions…)
  $livejson_config_inline  idem, prêt à être intégré dans un <script> (index.html.tmpl)
  $livejson_forecast       JSON : prévisions Open-Meteo de plusieurs modèles (cache en
                           mémoire, 1 h par défaut)
  $livejson_meteogram      JSON : météogramme Open-Meteo multi-modèle (sol et altitude)
  $livejson_ensembles      JSON : prévisions d'ensemble Open-Meteo (membres de chaque modèle)
  $livejson_reanalysis     JSON : analyse climatique (réanalyse ERA5 d'Open-Meteo, data/reanalysis.json)
  $livejson_climate        JSON : « ce jour / ce mois au fil des ans »
  $livejson_extremes       JSON : records de la station (page « Extrêmes »)
  $livejson_astro          JSON : soleil et lune du jour (almanach weewx)
  $livejson_day, $livejson_span, $livejson_arch : pages d'archives (archive/day-AAAA-MM-JJ,
                           month-AAAA-MM, year-AAAA.html : SummaryByDay / Month / Year)
  $livejson_climato, $livejson_climato_year : tableaux climatologiques mensuel et annuel
  $livejson_noaa_month, $livejson_noaa_year : rapports NOAA (texte, NOAA/NOAA-AAAA[-MM].txt) ;
  $livejson_noaa_index : période couverte (page noaa.html)
                           (archive/climato-AAAA-MM.html, climato-AAAA.html)
  $livejson_period.p24h …  JSON : pages de détail (24 h, 7, 30, 365 et 730 jours)
  $livejson_params, $livejson_station, $livejson_logo, $livejson_hardware,
  $livejson_dash_order, $livejson_dash_profiles, $livejson_refresh, $livejson_fc_days : valeurs pour les gabarits
                           HTML (index.html.tmpl, pages d'archives)
  $livejson_tz             fuseau horaire de la station, chaîne JSON (wxtime.js.tmpl)
  $livejson_units          unités d'affichage par défaut, objet JSON (wxtime.js.tmpl)
  $livejson_admin          empreinte du mot de passe admin, chaîne JSON ou null (wxtime.js.tmpl)
  $livejson_appearance     mode et thème de couleurs par défaut, objet JSON (theme.js.tmpl)
  $livejson_i18n           script des textes de la langue choisie (i18n.js.tmpl)
  $livejson_lang, $livejson_months, $lt("Contexte", "clé", nom=valeur) : langue de la page,
                           noms des mois et textes échappés pour le HTML (gabarits)

Textes : fichier skins/WeewxLive/lang/<langue>.conf, choisi par l'option « lang » du rapport
(skin.conf : lang = fr ; à changer dans weewx.conf [StdReport] [[WeewxLive]]) et fusionné par
weewx dans la configuration du skin ([Texts], [Labels] [[Generic]], [Almanac]).

Le générateur LiveCheetahGenerator applique l'option [[archives]] (types de pages
d'archives produits, nombre de pages « jour »).

Les fichiers sont régénérés par weewx à chaque période d'archive (ou selon stale_age),
puis envoyés sur le serveur web public par le rapport FTP/RSYNC habituel de weewx : le
serveur weewx n'a pas besoin d'être joignable depuis internet.

Les valeurs sont converties en °C, km/h, mm, mm/h, hPa, W/m², %… quel que soit le système
d'unités de la base (paramètres standard et groupes d'unités de GROUP_TARGET ; les autres
mesures sont publiées dans l'unité de la base).
"""

import bisect
import calendar
import datetime
import hashlib
import html
import json
import logging
import math
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request

import weewx
import weewx.almanac
import weewx.units
import weewx.xtypes
from weewx.cheetahgenerator import CheetahGenerator, SearchList
from weeutil.config import accumulateLeaves
from weeutil.weeutil import TimeSpan, archiveDaySpan, to_bool

try:
    from weeutil.weeutil import getFileName          # weewx 5.4 et suivants
except ImportError:                                  # weewx 4 et 5.0 à 5.3
    def getFileName(template, timestamp):
        """Nom du fichier produit par un gabarit (copie de weeutil.weeutil.getFileName) :
        YYYY, MM, WW, DD et formats strftime remplacés, « .tmpl » retiré."""
        report_time = datetime.datetime.fromtimestamp(timestamp)
        filename = os.path.basename(template).replace(".tmpl", "")
        if "YYYY" in filename or "MM" in filename or "DD" in filename or "WW" in filename:
            filename = filename.replace("YYYY", "%4d" % report_time.year)
            filename = filename.replace("MM", "%02d" % report_time.month)
            filename = filename.replace("WW", "%02d" % report_time.isocalendar()[1])
            filename = filename.replace("DD", "%02d" % report_time.day)
        return report_time.strftime(filename)

log = logging.getLogger(__name__)

VERSION = "1.42"

# Périodes des pages de détail : nom -> (nombre de jours civils, résolution des séries)
PERIODS = {
    "24h": (1, "raw"),      # 24 h glissantes, enregistrements d'archive bruts
    "7d": (7, "archive"),   # 7 jours civils (aujourd'hui inclus), enregistrements d'archive
                            # bruts (et statistiques journalières de la période)
    "30d": (30, "day"),     # 30 jours, agrégats journaliers (résumés journaliers weewx)
    "365d": (365, "day"),   # 365 jours, agrégats journaliers
    "730d": (730, "day"),   # 730 jours (2 ans), agrégats journaliers
}

# Statistiques sur la période : (observation, agrégats)
PERIOD_AGGREGATES = (
    ("outTemp", ("min", "max", "avg")),
    ("outHumidity", ("min", "max", "avg")),
    ("barometer", ("min", "max", "avg")),
    ("windSpeed", ("max", "avg")),
    ("windGust", ("max",)),
    ("rainRate", ("max",)),
)

# Séries agrégées : observation -> agrégats (horaires ou journaliers)
SERIES_AGGREGATES = {
    "outTemp": ("min", "max", "avg"),
    "outHumidity": ("min", "max", "avg"),
    "barometer": ("min", "max", "avg"),
    "windSpeed": ("avg",),
    "windGust": ("max",),
    "rain": ("sum",),
}

# Seuils des comptages journaliers
FROST_C = 0.0
HOT_C = 25.0
RAIN_DAY_MM = 0.2      # mm (valeur incluse) : jour de pluie

# observation weewx -> unité cible
TARGET = {
    "outTemp": "degree_C",
    "outHumidity": "percent",
    "barometer": "mbar",            # 1 mbar = 1 hPa
    "windSpeed": "km_per_hour",
    "windGust": "km_per_hour",
    "windDir": "degree_compass",
    "rain": "mm",
    "rainRate": "mm_per_hour",
}

UNIT_LABELS = {
    "outTemp": "°C", "outHumidity": "%", "barometer": "hPa", "windSpeed": "km/h",
    "windGust": "km/h", "windDir": "°", "rain": "mm", "rainRate": "mm/h",
}

# Extrêmes du jour : (observation, agrégats)
DAY_AGGREGATES = (
    ("outTemp", ("min", "max")),
    ("outHumidity", ("min", "max")),
    ("barometer", ("min", "max")),
    ("windSpeed", ("min", "max")),
    ("windGust", ("max",)),
    ("rainRate", ("max",)),
)


# ----------------------------------------------------------------------
# Paramètres affichés (skin.conf : [LiveJSON] [[parameters]])
# ----------------------------------------------------------------------
# Paramètres « standard » : panneaux spécialisés (vent + rafales, pluie + cumul, etc.).
# id : (titre de secours, colonne SQLite, clé MQTT, agrégat par défaut, clé interne des données) ;
# titre affiché : option « title », sinon [Labels] [[Generic]] du fichier de langue
BUILTIN_PARAMS = {
    "outTemp": ("Temperature", "outTemp", "outTemp", "min-max", "outTemp"),
    "wind": ("Wind", "windSpeed", "windSpeed", "min-max", "windSpeed"),
    "windDir": ("Wind direction", "windDir", "windDir", "direction", "windDir"),
    "rain": ("Rain", "rain", "rain", "sum", "rain"),
    "outHumidity": ("Relative humidity", "outHumidity", "outHumidity", "min-max", "outHumidity"),
    "barometer": ("Pressure", "barometer", "barometer", "min-max", "barometer"),
}
AGGREGATES = ("min-max", "max", "sum")
GROUP_AGGREGATES = ("min-max", "max")       # agrégats possibles d'un panneau groupé
# couleurs des courbes d'un panneau groupé (palette catégorielle, dans cet ordre)
GROUP_PALETTE = ("--wind", "--temp", "--hum", "--sun", "--press")

# noms de secours (anglais) si le fichier de langue n'en fournit pas ([Texts] [[Locale]], [Almanac])
WEEKDAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September",
          "October", "November", "December")

# Phases de la lune (index weewx 0 à 7)
MOON_PHASES = ("New moon", "Waxing crescent", "First quarter", "Waxing gibbous",
               "Full moon", "Waning gibbous", "Last quarter", "Waning crescent")
DIRECTIONS = ("N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW",
              "NW", "NNW", "N/A")

# groupe d'unités weewx -> (unité cible, libellé affiché)
GROUP_TARGET = {
    "group_temperature": ("degree_C", "°C"),
    "group_speed": ("km_per_hour", "km/h"),
    "group_speed2": ("km_per_hour2", "km/h"),
    "group_rain": ("mm", "mm"),
    "group_rainrate": ("mm_per_hour", "mm/h"),
    "group_pressure": ("mbar", "hPa"),
    "group_radiation": ("watt_per_meter_squared", "W/m²"),
    "group_percent": ("percent", "%"),
    "group_direction": ("degree_compass", "°"),
    "group_uv": ("uv_index", ""),
    "group_illuminance": ("lux", "lx"),
    "group_concentration": ("microgram_per_meter_cubed", "µg/m³"),
    "group_moisture": ("centibar", "cb"),
    "group_distance": ("km", "km"),
    "group_altitude": ("meter", "m"),
    "group_volt": ("volt", "V"),
    "group_fraction": ("ppm", "ppm"),
    "group_interval": ("hour", "h"),      # durées en minutes (ex. interval)
    "group_deltatime": ("hour", "h"),     # durées en secondes (ex. sunshineDur, rainDur)
    "group_pressurerate": ("mbar_per_hour", "hPa/h"),
    "group_length": ("cm", "cm"),
    "group_degree_day": ("degree_C_day", "°C·d"),     # libellé traduit ([[Units]])
    "group_energy": ("watt_hour", "Wh"),
}

COLOR_RE = re.compile(r"^--[A-Za-z0-9_-]+$")    # couleur = nom de variable CSS (ex. --temp)


TZ_NAME_RE = re.compile(r"^[A-Za-z][A-Za-z0-9_+-]*(?:/[A-Za-z0-9_+-]+)*$")


def _valid_tz(name):
    """Vrai si « name » est un fuseau IANA connu (non vérifiable avant Python 3.9 : accepté)."""
    if not TZ_NAME_RE.match(name):
        return False
    try:
        import zoneinfo
    except ImportError:
        return True
    try:
        zoneinfo.ZoneInfo(name)
        return True
    except Exception:
        return False


def _station_tz(value=None):
    """Fuseau horaire IANA de la station (ex. « Europe/Paris »).

    weewx compte les jours, mois et années en heure locale du système : les pages affichent
    cette même heure, quel que soit le fuseau du visiteur. Ordre : option [LiveJSON]
    timezone, variable TZ, /etc/timezone, lien /etc/localtime ; à défaut, heure fixe du
    moment (Etc/GMT±N, sans changement d'heure) ou None (fuseau du navigateur)."""
    env = os.environ.get("TZ", "").lstrip(":")
    cands = [("timezone", str(value or "").strip()), ("TZ", env)]
    # TZ définie (même au format POSIX, ex. CET-1CEST) : c'est elle que suit weewx, les
    # fichiers du système ne s'appliquent pas
    if not env:
        try:
            with open("/etc/timezone") as f:
                cands.append(("/etc/timezone", f.read().strip()))
        except OSError:
            pass
        link = os.path.realpath("/etc/localtime")
        if "zoneinfo/" in link:
            cands.append(("/etc/localtime", link.split("zoneinfo/", 1)[1]))
    for src, name in cands:
        if name and _valid_tz(name):
            return name
        if name and src == "timezone":
            log.error("livejson: timezone = %s: unknown time zone, auto-detecting", name)
    off = -(time.altzone if time.localtime().tm_isdst > 0 else time.timezone)
    if off == 0:
        return "UTC"
    if off % 3600 == 0:
        # convention POSIX des noms Etc/ : signe inversé (Etc/GMT-1 = UTC+1)
        log.info("livejson: time zone not found, using fixed offset UTC%+d", off // 3600)
        return "Etc/GMT%+d" % (-off // 3600)
    log.error("livejson: time zone not found (timezone option): using browser time")
    return None


def _int(v, default, lo=None, hi=None):
    """Entier tolérant (valeur absente, « None », texte invalide -> défaut), borné."""
    try:
        r = int(float(v)) if v not in (None, "", "None") else default
    except (TypeError, ValueError):
        r = default
    if lo is not None:
        r = max(lo, r)
    if hi is not None:
        r = min(hi, r)
    return r


def _color(c, default):
    """Couleur d'un paramètre : nom de variable CSS uniquement (sécurité du HTML généré)."""
    c = str(c or "").strip()
    if c and not COLOR_RE.match(c):
        log.error("livejson: color '%s' ignored (expected: CSS variable, e.g. --temp)", c)
        c = ""
    return c or default


# groupes convertis dans le navigateur (unités d'affichage : [[units]] et choix du visiteur) :
# publiés toujours dans l'unité de GROUP_TARGET (métrique), [[unit_groups]] / units refusés
BROWSER_GROUPS = ("group_temperature", "group_speed", "group_speed2", "group_rain", "group_rainrate",
                  "group_pressure", "group_altitude", "group_length")

# unité weewx -> libellé affiché (unités publiables par [[unit_groups]] ou l'option units)
UNIT_SYMBOLS = {
    "watt_per_meter_squared": "W/m²", "kilowatt_per_meter_squared": "kW/m²", "percent": "%",
    "km": "km", "mile": "mi", "meter": "m", "foot": "ft", "cm": "cm", "mm": "mm", "inch": "in",
    "lux": "lx", "microgram_per_meter_cubed": "µg/m³", "centibar": "cb", "kPa": "kPa",
    "volt": "V", "amp": "A", "watt": "W", "kilowatt": "kW", "watt_hour": "Wh",
    "kilowatt_hour": "kWh", "mega_joule": "MJ", "watt_second": "Ws", "joule": "J",
    "ppm": "ppm", "hour": "h", "minute": "min", "second": "s", "day": "d",
    "mbar_per_hour": "hPa/h", "hPa_per_hour": "hPa/h", "inHg_per_hour": "inHg/h",
    "mmHg_per_hour": "mmHg/h", "kPa_per_hour": "kPa/h",
    "degree_C_day": "°C·d", "degree_F_day": "°F·d", "degree_compass": "°", "uv_index": "",
    "liter": "l", "gallon": "gal", "cubic_foot": "ft³", "count": "",
}


def _unit_label(unit, L=None):
    """Libellé d'une unité weewx (°C·d, °F·d, d : traduits par [[Units]])."""
    label = UNIT_SYMBOLS.get(unit, unit)
    if L is not None and label in ("°C·d", "°F·d", "d"):
        label = L("Units", label)
    return label


def _unit_groups(opts):
    """[[unit_groups]] : unité de publication par groupe weewx ({groupe: unité}), options
    invalides ignorées (groupe inconnu, groupe converti dans le navigateur, unité étrangère
    au groupe)."""
    sec = opts.get("unit_groups", {}) or {}
    out = {}
    for g, u in sec.items():
        g, u = str(g).strip(), str(u).strip()
        if _check_unit(g, u, "[[unit_groups]] %s" % g):
            out[g] = u
    return out


def _check_unit(group, unit, where):
    """Vrai si « unit » est une unité de publication possible pour « group » (sinon : erreur
    dans le journal de weewx)."""
    if group in BROWSER_GROUPS:
        log.error("livejson: %s = %s: group converted in the browser, unit set by "
                  "[[units]] (ignored)", where, unit)
        return False
    base = GROUP_TARGET.get(group)
    if base is None:
        log.error("livejson: %s = %s: unknown unit group (%s)", where, unit,
                  ", ".join(sorted(g for g in GROUP_TARGET if g not in BROWSER_GROUPS)))
        return False
    if unit == base[0]:
        return True
    try:
        weewx.units.convert(weewx.units.ValueTuple(1.0, base[0], group), unit)
        return True
    except Exception:
        log.error("livejson: %s = %s: unknown unit or not in group %s", where, unit, group)
        return False


def _unit_info(column, L=None, groups=None, units=None, where=""):
    """(unité cible, libellé, décimales par défaut) d'une colonne, d'après son groupe d'unités
    weewx ; unité cible None si le groupe est inconnu (valeurs publiées sans conversion).
    groups : [[unit_groups]] ({groupe: unité}) ; units : option « units » du paramètre
    (unité weewx, prioritaire)."""
    group = weewx.units.obs_group_dict.get(column)
    target, label = GROUP_TARGET.get(group, (None, ""))
    if L is not None and label == "°C·d":
        label = L("Units", label)
    decimals = 0 if group in ("group_percent", "group_radiation", "group_direction") else 1
    chosen = None
    if units:
        if group is None:
            log.error("livejson: %s units = %s: unit group of column %s unknown to weewx "
                      "(ignored)", where, units, column)
        elif _check_unit(group, units, "%s units" % where):
            chosen = units
    if chosen is None and groups and group in groups:
        chosen = groups[group]
    if chosen and chosen != target:
        target, label = chosen, _unit_label(chosen, L)
    return target, label, decimals


def _archive_options(opts):
    """[LiveJSON] [[archives]] : pages d'archives (jour, mois, année). Compatibilité avec
    l'ancienne section [[day_pages]] (enable, days)."""
    old = opts.get("day_pages", {})
    a = opts.get("archives", {})
    return {
        "day": to_bool(a.get("day", old.get("enable", True))),
        "days": _int(a.get("days", old.get("days")), 0, 0, 100000),     # 0 = toutes (défaut)
        "month": to_bool(a.get("month", True)),
        "year": to_bool(a.get("year", True)),
        "climato": to_bool(a.get("climato", True)),    # tableaux climatologiques mensuels et annuels
        "noaa": to_bool(a.get("noaa", True)),          # rapports NOAA (texte), mensuels et annuels
        # méthode des tableaux climatologiques : civil (journées de 0 h à 24 h, résumés
        # journaliers) ou omm (fenêtres UTC de l'OMM / Météo-France, enregistrements d'archive)
        "climato_method": "omm" if str(a.get("climato_method", "civil")).strip().lower() in ("omm", "wmo") else "civil",
    }


def _parse_params(opts, L):
    """Liste ordonnée des paramètres à afficher, d'après [[parameters]] (sinon : les 6 standard).

    Une sous-section contenant elle-même des sous-sections décrit un panneau groupé
    (plusieurs mesures dans un même panneau, ex. particules PM1 / PM2.5 / PM10) :
    l'entrée renvoyée a type = "group" et la liste de ses mesures dans « members ».
    L : textes de la langue (_Lang) : titres par défaut, sous-titre « cumul du jour »."""
    section = opts.get("parameters")
    ids = list(section.sections) if section is not None and section.sections else list(BUILTIN_PARAMS)
    ids = _apply_order(ids, section.get("order") if section is not None else None)
    out = []
    palette = ("--press", "--hum", "--sun", "--temp", "--wind")   # couleurs des paramètres ajoutés
    n_generic = 0
    seen = set()
    groups = _unit_groups(opts)          # [[unit_groups]] : unités de publication par groupe
    for pid in ids:
        sec = section[pid] if section is not None and pid in section else None
        conf = {k: sec[k] for k in sec.scalars} if sec is not None else {}
        if not to_bool(conf.get("enable", True)):
            continue
        if sec is not None and sec.sections:
            grp = _parse_group(pid, sec, conf, seen, L, groups)
            if grp:
                out.append(grp)
            continue
        b = BUILTIN_PARAMS.get(pid)
        title = conf.get("title") or L.label(pid, b[0] if b else pid)
        column = conf.get("column", b[1] if b else pid)
        mqtt = conf.get("mqtt", b[2] if b else column)
        agg = str(conf.get("aggregate", b[3] if b else "min-max")).lower().replace("_", "-")
        if b is None and agg not in AGGREGATES:
            log.error("livejson: unknown aggregate '%s' for %s (min-max, max, sum)", agg, pid)
            agg = "min-max"
        # panneau spécialisé si paramètre standard avec son agrégat d'origine
        builtin = b is not None and agg == b[3]
        key = b[4] if builtin else pid
        if key in seen or pid in seen:
            log.error("livejson: parameter %s defined twice, ignored", pid)
            continue
        seen.update((key, pid))
        color = _color(conf.get("color"), "" if builtin else palette[n_generic % len(palette)])
        if not builtin:
            n_generic += 1
        target, label, decimals = _unit_info(column, L, groups, None if builtin else conf.get("units"),
                                             "[[parameters]] %s" % pid)
        if builtin and conf.get("units"):
            log.error("livejson: [[parameters]] %s units: standard parameter, units set by "
                      "[[units]] (ignored)", pid)
        out.append({
            "id": pid, "key": key, "type": "single", "title": title, "column": column, "mqtt": mqtt,
            "aggregate": agg, "builtin": builtin, "target": target,
            "unit": conf.get("unit", label if target else ""),
            "decimals": _int(conf.get("decimals"), decimals, 0, 4),
            "color": color,
            "hint": conf.get("hint", L("Panels", "today's total") if agg == "sum" and not builtin else ""),
            # admin = true : affiché seulement en mode admin ([[admin]] password)
            "admin": to_bool(conf.get("admin", False)),
            # panneau Température : point de rosée (valeur et courbe), calculé dans le
            # navigateur à partir de la température et de l'humidité (dewpoint = false : masqué)
            "dewpoint": builtin and key == "outTemp" and to_bool(conf.get("dewpoint", True)),
            "dewpoint_title": L.label("dewpoint", "Dew point"),
        })
    return out


ADMIN_SALT = "weewx-live:"     # préfixe du mot de passe avant le calcul de l'empreinte


def _admin_hash(opts, params):
    """[[admin]] password : empreinte SHA-256 (hexadécimal) de ADMIN_SALT + mot de passe,
    publiée dans wxtime.js à la place du mot de passe ; None si aucun mot de passe."""
    adm = opts.get("admin", {}) or {}
    pw = adm.get("password", "")
    if isinstance(pw, (list, tuple)):         # configobj : virgules -> liste
        pw = ",".join(str(x) for x in pw)
    pw = str(pw or "")
    n_admin = [p["id"] for p in params if p.get("admin")]
    if not pw:
        if n_admin:
            log.error("livejson: admin-only parameters (%s) without [[admin]] password: "
                      "they are shown to no one", ", ".join(n_admin))
        return None
    return hashlib.sha256((ADMIN_SALT + pw).encode("utf-8")).hexdigest()


def _apply_order(ids, order):
    """Option « order » de [[parameters]] : identifiants listés d'abord, dans cet ordre,
    puis les autres dans l'ordre des sous-sections. Permet de réordonner depuis weewx.conf,
    où les sections ajoutées se placent après celles de skin.conf."""
    if not order:
        return ids
    if isinstance(order, str):
        order = order.split(",")
    first = []
    for pid in (str(x).strip() for x in order):
        if not pid or pid in first:
            continue
        if pid not in ids:
            log.error("livejson: order: unknown parameter '%s', ignored", pid)
            continue
        first.append(pid)
    return first + [pid for pid in ids if pid not in first]


def _parse_group(gid, sec, conf, seen, L, groups=None):
    """Panneau groupé : [[[gid]]] (titre, agrégat, unité…) + une sous-section par mesure."""
    if gid in seen:
        log.error("livejson: identifier %s defined twice, group ignored", gid)
        return None
    seen.add(gid)
    agg = str(conf.get("aggregate", "min-max")).lower().replace("_", "-")
    if agg not in GROUP_AGGREGATES:
        log.error("livejson: aggregate '%s' not supported for group %s (min-max, max)", agg, gid)
        agg = "min-max"
    members = []
    for mid in sec.sections:
        m = {k: sec[mid][k] for k in sec[mid].scalars}
        if not to_bool(m.get("enable", True)):
            continue
        if mid in seen or mid == gid:
            log.error("livejson: measurement %s (group %s) defined twice, ignored", mid, gid)
            continue
        seen.add(mid)
        column = m.get("column", mid)
        target, label, decimals = _unit_info(column, L, groups, m.get("units", conf.get("units")),
                                             "[[parameters]] %s %s" % (gid, mid))
        members.append({
            "id": mid, "key": mid, "type": "member", "group": gid,
            "title": m.get("title") or L.label(mid, mid), "column": column, "mqtt": m.get("mqtt", column),
            "aggregate": agg, "builtin": False, "target": target,
            "unit": m.get("unit", conf.get("unit", label if target else "")),
            "decimals": _int(m.get("decimals", conf.get("decimals")), decimals, 0, 4),
            "color": _color(m.get("color"), GROUP_PALETTE[len(members) % len(GROUP_PALETTE)]),
            "hint": "", "admin": False,
        })
    if not members:
        log.error("livejson: group %s has no measurement, ignored", gid)
        return None
    units = {m["unit"] for m in members}
    unit = conf.get("unit", members[0]["unit"] if len(units) == 1 else "")
    return {
        "id": gid, "key": gid, "type": "group", "title": conf.get("title", gid),
        "column": "", "mqtt": "", "aggregate": agg, "builtin": False, "target": None,
        "unit": unit,
        "decimals": _int(conf.get("decimals"), members[0]["decimals"], 0, 4),
        "color": "", "hint": conf.get("hint", unit), "members": members,
        "admin": to_bool(conf.get("admin", False)),
    }


def _round(v, nd=2):
    return None if v is None else round(float(v), nd)


def _convert(vt, obs, target=None):
    """Convertit un ValueTuple (scalaire ou liste) vers l'unité cible de « obs »
    (target : table clé -> unité, par défaut TARGET)."""
    if vt is None or vt.value is None:
        return vt
    unit = (target if target is not None else TARGET).get(obs)
    if unit is None:
        return vt
    try:
        return weewx.units.convert(vt, unit)
    except KeyError:
        # unité inconnue du groupe : on laisse telle quelle
        return vt


def _to_float(v, default=None):
    try:
        return round(float(v), 4)
    except (TypeError, ValueError):
        return default


# libellés des couches EUMETSAT connues ([Texts] [[Maps]]), si [[satellite]] layers n'en donne pas
LAYER_LABELS = {"mtg_fd:ir105_hrfi": "Infrared", "mtg_fd:rgb_truecolour": "True colour"}


def _layers(spec, L=None):
    """'nom|libellé, nom2|libellé2' (chaîne ou liste configobj) -> [{name, label}] ; sans
    libellé : libellé traduit d'une couche connue (LAYER_LABELS), sinon le nom."""
    if isinstance(spec, str):
        spec = spec.split(",")
    out = []
    for item in spec:
        item = item.strip()
        if not item:
            continue
        name, _, label = item.partition("|")
        name = name.strip()
        if not label.strip() and name in LAYER_LABELS:
            label = L("Maps", LAYER_LABELS[name]) if L is not None else LAYER_LABELS[name]
        out.append({"name": name, "label": (label or name).strip()})
    return out


# ----------------------------------------------------------------------
# Page « Webcam » ([[webcam]])
# ----------------------------------------------------------------------
WEBCAM_VIDEO_EXT = (".mp4", ".m4v", ".webm", ".mov", ".ogv")
WEBCAM_IMAGE_EXT = (".jpg", ".jpeg", ".png", ".gif", ".webp", ".avif")


def _media_url(src):
    """Adresse d'une image ou d'une vidéo : http(s), chemin absolu ou relatif ; None sinon."""
    src = str(src or "").strip()
    if not src:
        return None
    low = src.lower()
    if ":" in low.split("/")[0] and not low.startswith(("http://", "https://")):
        return None
    return src


def _webcam(opts):
    """[[webcam]] : une sous-section par image ou vidéo, dans l'ordre d'affichage
    (title, url, type = image | video, sinon déduit de l'extension, admin, refresh)."""
    sec = opts.get("webcam", {}) or {}
    refresh = _int(sec.get("refresh"), 60, 0, 86400)
    items = []
    for wid in getattr(sec, "sections", []):
        w = sec[wid]
        if not to_bool(w.get("enable", True)):
            continue
        url = _media_url(w.get("url"))
        if not url:
            log.error("livejson: [[webcam]] %s: address (url) missing or not allowed, item ignored", wid)
            continue
        kind = str(w.get("type", "") or "").strip().lower()
        if kind not in ("image", "video"):
            if kind:
                log.error("livejson: [[webcam]] %s: unknown type '%s' (image, video)", wid, kind)
            path = url.split("?", 1)[0].split("#", 1)[0].lower()
            kind = "video" if path.endswith(WEBCAM_VIDEO_EXT) else "image"
            if not path.endswith(WEBCAM_VIDEO_EXT + WEBCAM_IMAGE_EXT):
                log.info("livejson: [[webcam]] %s: unrecognized extension, shown as image (otherwise set type = video)", wid)
        items.append({
            "id": wid, "title": str(w.get("title", wid) or wid), "url": url, "type": kind,
            "caption": str(w.get("caption", "") or ""),
            "admin": to_bool(w.get("admin", False)),
            # images : rechargement (s, 0 = jamais) ; vidéos : lecture automatique (muette)
            "refresh": _int(w.get("refresh"), refresh, 0, 86400),
            "autoplay": to_bool(w.get("autoplay", False)),
        })
    return {"enable": to_bool(sec.get("enable", True)) and bool(items), "items": items}



def _model_names(opts):
    """[[model_names]] : noms des modèles Open-Meteo dans les listes (prévisions du tableau de
    bord, météogramme, ensembles), une ligne par modèle : identifiant = nom affiché."""
    sec = opts.get("model_names", {}) or {}
    out = {}
    for k in sec.keys():
        if isinstance(sec[k], dict):
            continue
        mid, name = str(k).strip().lower(), str(sec[k] or "").strip()
        if not ENSEMBLE_MODEL_RE.match(mid) or not name:
            log.error("livejson: [[model_names]] '%s' ignored (invalid identifier or name)", k)
            continue
        out[mid] = name
    return out


def _about(opts):
    """[[about]] : menu « À propos » (désactivé par défaut) ouvrant la page d'information du
    site (about.html, exemple livré avec le skin, à adapter ; ou une autre page : page = …)."""
    sec = opts.get("about", {}) or {}
    page = _media_url(sec.get("page", "about.html")) or "about.html"
    return {"enable": to_bool(sec.get("enable", False)), "page": page}


def _footer(opts):
    """[[footer]] : pied de page commun à toutes les pages (nav.js) : nom de la station,
    logiciel weewx et sa version, clause de non-responsabilité (titre, paragraphes
    disclaimer_1, disclaimer_2… dans l'ordre de leur numéro, avertissement final), copyright
    et adresse de contact. Textes de l'administrateur, affichés tels quels (sans HTML)."""
    sec = opts.get("footer", {}) or {}
    txt = lambda k: str(sec.get(k, "") or "").strip()
    paras = []
    for k in sec.keys():
        m = re.match(r"^disclaimer_(\d+)$", str(k))
        if m and txt(k):
            paras.append((int(m.group(1)), txt(k)))
    email = txt("email")
    if email and not re.match(r"^[^@\s<>\"']+@[^@\s<>\"']+\.[^@\s<>\"']+$", email):
        log.error("livejson: [[footer]] invalid email '%s', ignored", email)
        email = ""
    return {
        "enable": to_bool(sec.get("enable", True)),
        "station": txt("station"),
        "software": to_bool(sec.get("software", True)),
        "weewx_version": str(getattr(weewx, "__version__", "") or ""),
        # version de weewx-live (dernière ligne du pied de page, lien vers le projet)
        "skin_version": VERSION,
        "disclaimer_title": txt("disclaimer_title"),
        "disclaimers": [p for _n, p in sorted(paras)],
        "warning": txt("warning"),
        "copyright": txt("copyright"),
        "email": email,
        "email_label": txt("email_label"),
    }


# ----------------------------------------------------------------------
# Vigilance météo MeteoAlarm (EUMETNET) : avertissements des services météorologiques
# nationaux, flux JSON par pays (https://feeds.meteoalarm.org/api/v1/warnings/feeds-<pays>).
# Un téléchargement par pays et par période de cache (5 min par défaut), en mémoire du
# processus weewxd ; en cas d'échec, la copie précédente est conservée.
# ----------------------------------------------------------------------
METEOALARM_URL = "https://feeds.meteoalarm.org/api/v1/warnings/feeds-%s"
# codes ISO acceptés pour l'option country (sinon : nom anglais du flux, ex. united-kingdom)
METEOALARM_COUNTRIES = {
    "at": "austria", "be": "belgium", "ba": "bosnia-herzegovina", "bg": "bulgaria",
    "hr": "croatia", "cy": "cyprus", "cz": "czechia", "dk": "denmark", "ee": "estonia",
    "fi": "finland", "fr": "france", "de": "germany", "gr": "greece", "hu": "hungary",
    "is": "iceland", "ie": "ireland", "il": "israel", "it": "italy", "lv": "latvia",
    "lt": "lithuania", "lu": "luxembourg", "mt": "malta", "md": "moldova", "me": "montenegro",
    "nl": "netherlands", "mk": "republic-of-north-macedonia", "no": "norway", "pl": "poland",
    "pt": "portugal", "ro": "romania", "rs": "serbia", "sk": "slovakia", "si": "slovenia",
    "es": "spain", "se": "sweden", "ch": "switzerland", "ua": "ukraine", "gb": "united-kingdom",
    "uk": "united-kingdom",
}
# types de phénomènes MeteoAlarm (paramètre CAP awareness_type « N; nom »)
METEOALARM_TYPES = {1: "wind", 2: "snow-ice", 3: "thunderstorm", 4: "fog", 5: "high-temperature",
                    6: "low-temperature", 7: "coastal-event", 8: "forest-fire", 9: "avalanches",
                    10: "rain", 12: "flooding", 13: "rain-flood",
                    # types propres à weewx-live (NWS, ECCC : pas d'équivalent MeteoAlarm)
                    14: "tornado", 15: "tropical-cyclone"}
# type déduit du nom du phénomène quand awareness_type manque (ex. MétéoSuisse) : mots-clés
# des textes anglais, allemands, français et italiens (le premier trouvé l'emporte)
METEOALARM_KEYWORDS = (
    (14, ("tornado", "tornade", "tromba")),
    (15, ("hurricane", "tropical storm", "tropical cyclone", "typhoon", "cyclone", "ouragan",
          "tempête tropicale", "uragano", "orkan")),
    (9, ("avalanch", "lawin", "valang")),
    (8, ("forest fire", "fire", "red flag", "waldbrand", "feux de for", "incendi")),
    (7, ("coastal", "storm surge", "surge", "high surf", "surf", "rip current", "tsunami", "marine",
         "small craft", "gale", "küste", "sturmflut", "vagues", "submersion", "côtier", "mareggiat")),
    (13, ("rain-flood", "rain flood")),
    (12, ("flood", "hochwasser", "überschwemm", "inondation", "crue", "alluvion", "piena")),
    (3, ("thunder", "gewitter", "orage", "temporal")),
    (6, ("wind chill", "refroidissement éolien")),
    (2, ("snow", "ice", "winter", "blizzard", "freezing rain", "freezing drizzle", "sleet", "schnee",
         "glätte", "glatteis", "neige", "verglas", "poudrerie", "pluie verglaçante", "neve", "ghiaccio")),
    (5, ("heat", "high temp", "hitze", "canicule", "chaleur", "caldo", "calore")),
    (6, ("frost", "freeze", "cold", "low temp", "kälte", "grand froid", "froid", "gel", "freddo", "gelo")),
    (4, ("fog", "nebel", "brouillard", "nebbia")),
    (10, ("rain", "regen", "pluie", "pioggia")),
    (1, ("wind", "storm", "dust", "sturm", "vent", "vento")),
)
_SEVERITY_LEVEL = {"minor": 1, "moderate": 2, "severe": 3, "extreme": 4}
_MA_CACHE = {}   # URL -> (horodatage du téléchargement, données)
_MA_FAIL = {}    # URL -> horodatage du dernier échec


def _ma_fetch(url, timeout):
    """Flux MeteoAlarm d'un pays -> (données, erreur)."""
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "weewx-live/%s" % VERSION,
                                                   "Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        if not isinstance(data, dict) or not isinstance(data.get("warnings"), list):
            raise ValueError("réponse inattendue")
        return data, None
    except urllib.error.HTTPError as e:
        return None, "HTTP %s" % e.code
    except Exception as e:
        return None, str(e)


def _ma_country(v):
    c = re.sub(r"[\s_]+", "-", str(v or "").strip().lower())
    return METEOALARM_COUNTRIES.get(c, c)


def _ma_time(s):
    """Date CAP (ISO 8601 avec décalage) -> secondes epoch, ou None."""
    if not s:
        return None
    try:
        d = datetime.datetime.fromisoformat(str(s).strip().replace("Z", "+00:00"))
        if d.tzinfo is None:
            d = d.replace(tzinfo=datetime.timezone.utc)
        return int(d.timestamp())
    except ValueError:
        return None


def _ma_params(info):
    out = {}
    for p in info.get("parameter") or []:
        if isinstance(p, dict) and p.get("valueName"):
            out[str(p["valueName"]).strip().lower()] = str(p.get("value", "")).strip()
    return out


def _ma_level_type(infos):
    """Niveau (1 vert … 4 rouge) et type (METEOALARM_TYPES, 0 = autre) d'une alerte."""
    level = typ = 0
    for info in infos:
        prm = _ma_params(info)
        m = re.match(r"\s*(\d+)", prm.get("awareness_level", ""))
        if m and not level:
            level = int(m.group(1))
        m = re.match(r"\s*(\d+)", prm.get("awareness_type", ""))
        if m and not typ:
            typ = int(m.group(1))
    if not level:
        level = max([_SEVERITY_LEVEL.get(str(i.get("severity", "")).lower(), 0) for i in infos] or [0])
    if not typ:
        # nom du phénomène, en anglais d'abord
        names = [str(i.get("event", "")).lower() for i in sorted(
            infos, key=lambda i: not str(i.get("language", "")).lower().startswith("en"))]
        typ = _type_from_names(names)
    return level, (typ if typ in METEOALARM_TYPES else 0)


def _type_from_names(names):
    """Type de phénomène d'après des noms d'avertissement (mots-clés, en début de mot)."""
    for t, words in METEOALARM_KEYWORDS:
        if any(re.search(r"(?<!\w)" + re.escape(w), n) for n in names for w in words):
            return t
    return 0


def _ma_polygons(area):
    polys = area.get("polygon") or []
    if isinstance(polys, str):
        polys = [polys]
    out = []
    for p in polys:
        pts = []
        for pair in str(p).split():
            try:
                la, lo = pair.split(",")[:2]
                pts.append((float(la), float(lo)))
            except ValueError:
                pass
        if len(pts) >= 3:
            out.append(pts)
    return out


def _point_in_poly(lat, lon, pts):
    inside = False
    j = len(pts) - 1
    for i in range(len(pts)):
        yi, xi = pts[i]
        yj, xj = pts[j]
        if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / ((yj - yi) or 1e-12) + xi:
            inside = not inside
        j = i
    return inside


def _ma_area_match(loc, area):
    """La zone CAP « area » concerne-t-elle le lieu « loc » ? (code de région, nom de zone,
    ou point dans un polygone)."""
    if loc["regions"]:
        codes = {str(g.get("value", "")).strip().upper() for g in (area.get("geocode") or [])
                 if isinstance(g, dict)}
        if codes & loc["regions"]:
            return True
    if loc["areas"] and str(area.get("areaDesc", "")).strip().casefold() in loc["areas"]:
        return True
    if loc["point"]:
        lat, lon = loc["point"]
        return any(_point_in_poly(lat, lon, p) for p in _ma_polygons(area))
    return False


def _meteoalarm(opts):
    """[[meteoalarm]] : options et lieux suivis (une sous-section par lieu : title, source =
    meteoalarm (défaut), nws (États-Unis) ou eccc (Canada), country (MeteoAlarm), region =
    codes de zone (EMMA_ID, NUTS3… ; zones NWS), area = noms de zone, latitude / longitude)."""
    sec = opts.get("meteoalarm", {}) or {}
    locs = []
    for lid in getattr(sec, "sections", []):
        s = sec[lid]
        if not to_bool(s.get("enable", True)):
            continue
        source = str(s.get("source", "meteoalarm") or "meteoalarm").strip().lower()
        if source not in ALERT_SOURCES:
            log.error("livejson: [[meteoalarm]] %s: unknown source '%s' (meteoalarm, nws, eccc), location ignored", lid, source)
            continue
        if source == "nws":
            country = "united-states"
        elif source == "eccc":
            country = "canada"
        else:
            country = _ma_country(s.get("country"))
            if not re.match(r"^[a-z][a-z-]{1,40}$", country):
                log.error("livejson: [[meteoalarm]] %s: country missing or invalid, location ignored", lid)
                continue
        regions = {str(x).strip().upper() for x in _as_list(s.get("region", "")) if str(x).strip()}
        areas = {str(x).strip().casefold() for x in _as_list(s.get("area", "")) if str(x).strip()}
        lat, lon = _to_float(s.get("latitude")), _to_float(s.get("longitude"))
        locs.append({"id": lid, "title": str(s.get("title", lid) or lid), "country": country, "source": source,
                     "regions": regions, "areas": areas,
                     "point": (lat, lon) if lat is not None and lon is not None else None})
    return {
        "enable": to_bool(sec.get("enable", True)) and bool(locs),
        "cache": _int(sec.get("cache"), 300, 60, 3600),
        "timeout": _int(sec.get("timeout"), 20, 5, 120),
        "min_level": _int(sec.get("min_level"), 2, 2, 4),
        "locations": locs,
    }


# ----------------------------------------------------------------------
# Vigilance météo : autres sources que MeteoAlarm (option source d'un lieu de [[meteoalarm]])
#   nws  : National Weather Service (États-Unis), https://api.weather.gov/alerts/active
#          (GeoJSON, propriétés CAP ; requête par point ou par zone NWS)
#   eccc : Environnement et Changement climatique Canada, collection « weather-alerts » de
#          MSC GeoMet (https://api.weather.gc.ca, GeoJSON, une entité par région d'alerte)
# ----------------------------------------------------------------------
ALERT_SOURCES = ("meteoalarm", "nws", "eccc")
NWS_URL = "https://api.weather.gov/alerts/active"
ECCC_URL = "https://api.weather.gc.ca/collections/weather-alerts/items"
ECCC_LEVEL = {"yellow": 2, "orange": 3, "red": 4}


def _json_fetch(url, timeout, accept="application/json"):
    """Requête JSON (NWS, ECCC) -> (données, erreur). Le NWS exige un User-Agent identifiable."""
    try:
        req = urllib.request.Request(url, headers={
            "User-Agent": "weewx-live/%s (https://github.com/Jterrettaz/WeewxLive)" % VERSION,
            "Accept": accept})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        if not isinstance(data, dict) or not isinstance(data.get("features"), list):
            raise ValueError("réponse inattendue")
        return data, None
    except urllib.error.HTTPError as e:
        return None, "HTTP %s" % e.code
    except Exception as e:
        return None, str(e)


def _geojson_rings(geom):
    """Contours extérieurs d'une géométrie GeoJSON (Polygon, MultiPolygon) en (lat, lon)."""
    if not isinstance(geom, dict):
        return []
    t, c = geom.get("type"), geom.get("coordinates") or []
    polys = [c] if t == "Polygon" else c if t == "MultiPolygon" else []
    out = []
    for poly in polys:
        try:
            ring = [(float(p[1]), float(p[0])) for p in poly[0]]
        except (TypeError, ValueError, IndexError):
            continue
        if len(ring) >= 3:
            out.append(ring)
    return out


def _nws_level(event, severity):
    """Niveau (2 jaune, 3 orange, 4 rouge) d'une alerte NWS : gravité CAP, relevée d'après le
    type de message (Advisory / Watch : jaune, Warning : orange, Emergency : rouge)."""
    lvl = _SEVERITY_LEVEL.get(str(severity or "").lower(), 0)
    e = str(event or "").lower()
    kw = 4 if "emergency" in e else 3 if "warning" in e else 2 if ("watch" in e or "advisory" in e) else 1
    return max(lvl, kw)


def _nws_text(s):
    """Texte NWS : lignes coupées à ~70 caractères recollées, paragraphes et listes conservés."""
    s = str(s or "").replace("\r\n", "\n").strip()
    return re.sub(r"(?<=\S)\n(?=[^\n*\-•])", " ", s)


def _cap_first(s):
    s = str(s or "").strip()
    return s[:1].upper() + s[1:]

# ----------------------------------------------------------------------
# Téléchargements Open-Meteo (prévisions, météogramme, ensembles)
# ----------------------------------------------------------------------
# échéance refusée par Open-Meteo (erreur 400 : « … forecast_days … range from 0 to 4 »)
_DAYS_RANGE_RE = re.compile(r"(?i)forecast.?days.*?\b0\s*(?:to|-|…|\.\.)\s*(\d+)")


def _om_fetch(url, timeout):
    """Requête Open-Meteo -> (données, erreur, raison, échéance maximale) : en cas de succès
    (données, None, "", None) ; en cas d'échec, données = None, erreur = message pour le
    journal et le JSON, raison = texte de l'erreur Open-Meteo, échéance maximale = nombre de
    jours annoncé par une erreur HTTP 400 sur forecast_days (sinon None)."""
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "weewx-live/%s" % VERSION})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        if data.get("error"):
            raise ValueError(data.get("reason", "erreur Open-Meteo"))
        return data, None, "", None
    except urllib.error.HTTPError as e:
        # raison donnée par Open-Meteo ({"error": true, "reason": "…"})
        reason = ""
        try:
            reason = json.loads(e.read().decode("utf-8")).get("reason", "")
        except Exception:
            pass
        m = _DAYS_RANGE_RE.search(reason) if e.code == 400 else None
        return (None, "HTTP %s%s" % (e.code, " : " + reason if reason else ""), reason,
                int(m.group(1)) if m else None)
    except Exception as e:
        return None, str(e), "", None


# ----------------------------------------------------------------------
# Analyse climatique (page reanalysis.html, [[reanalysis]]) : valeurs journalières de
# l'API historique d'Open-Meteo (réanalyse ERA5 depuis 1940), gardées sur disque ;
# historique complet téléchargé une seule fois, puis seulement les « refresh_days » derniers
# jours toutes les « cache » secondes (une requête de N jours compte pour environ N / 14
# appels dans le quota gratuit d'Open-Meteo). Repris de weewx-meteosciez.
# ----------------------------------------------------------------------
REANALYSIS_URL = "https://archive-api.open-meteo.com/v1/archive"
_RA_CACHE = {}       # chemin du fichier de cache -> données en mémoire
_RA_FAIL = {}        # chemin -> horodatage du dernier échec (nouvel essai après FORECAST_RETRY)


def _ra_doy(m, d):
    """Indice 0..364 d'un jour (29 février : celui du 28)."""
    if m == 2 and d == 29:
        d = 28
    return (datetime.date(2001, m, d) - datetime.date(2001, 1, 1)).days


def _ra_stats(start, temps, rains, normal, last=None):
    """Statistiques de la page à partir des séries journalières (start : date du premier
    jour ; temps / rains : listes alignées, None = absent) : pour chaque année, pluie et
    température du mois en cours (du 1er au jour J) et depuis le 1er janvier (au même
    jour) ; normales journalières et mensuelles ; années extrêmes ; année en cours."""
    n = len(temps)
    # dernier jour avec les deux valeurs
    li = max((i for i in range(n) if temps[i] is not None and rains[i] is not None), default=-1)
    if li < 0:
        return {"error": "no data"}
    lastd = start + datetime.timedelta(li)
    cy, M, D = lastd.year, lastd.month, lastd.day
    by = {}                                   # année -> {(m, d): (t, p)}
    for i in range(li + 1):
        d = start + datetime.timedelta(i)
        by.setdefault(d.year, {})[(d.month, d.day)] = (temps[i], rains[i])
    years = sorted(by)
    first_full = years[0] if start.month == 1 and start.day == 1 else years[0] + 1
    years = [y for y in years if y >= first_full]

    def window(y, keys):
        vals = [by[y].get(k) for k in keys]
        vals = [v for v in vals if v is not None]
        tv = [v[0] for v in vals if v[0] is not None]
        pv = [v[1] for v in vals if v[1] is not None]
        need = 0.9 * len(keys)
        return (round(sum(pv), 1) if len(pv) >= need else None,
                round(sum(tv) / len(tv), 2) if len(tv) >= need else None)

    def keys_between(y, m1, d1, m2, d2):
        a, b = datetime.date(y, m1, d1), datetime.date(y, m2, d2)
        return [((a + datetime.timedelta(k)).month, (a + datetime.timedelta(k)).day) for k in range((b - a).days + 1)]

    mon_r, mon_t, ytd_r, ytd_t = [], [], [], []
    for y in years:
        try:
            r, t = window(y, keys_between(y, M, 1, M, D))
        except ValueError:                    # 29 février d'une année non bissextile
            r, t = window(y, keys_between(y, M, 1, M, D - 1))
        mon_r.append(r); mon_t.append(t)
        try:
            r, t = window(y, keys_between(y, 1, 1, M, D))
        except ValueError:
            r, t = window(y, keys_between(y, 1, 1, M, D - 1))
        ytd_r.append(r); ytd_t.append(t)

    # séries de 365 jours d'une année : température et cumul de pluie (29 février : pluie
    # ajoutée au 28, température ignorée)
    def year_series(y, upto=None):
        t = [None] * 365; p = [None] * 365
        for (m, d), (tv, pv) in by.get(y, {}).items():
            if upto and (m, d) > upto:
                continue
            k = _ra_doy(m, d)
            if not (m == 2 and d == 29):
                t[k] = tv
            if pv is not None:
                p[k] = (p[k] or 0) + pv
        cum, c = [], 0.0
        for k in range(365):
            if p[k] is None:
                cum.append(None if (upto and k > _ra_doy(*upto)) else round(c, 1))
            else:
                c += p[k]; cum.append(round(c, 1))
        return t, cum, p

    complete = [y for y in years if y < cy and len(by[y]) >= 365]
    norm_years = [y for y in complete if normal[0] <= y <= normal[1]]
    if not norm_years:
        norm_years = complete[-30:]
    nt = [[] for _ in range(365)]; nc = [[] for _ in range(365)]
    mon_rain = {m: [] for m in range(1, 13)}; mon_temp = {m: [] for m in range(1, 13)}
    for y in norm_years:
        t, cum, _p = year_series(y)
        for k in range(365):
            if t[k] is not None: nt[k].append(t[k])
            if cum[k] is not None: nc[k].append(cum[k])
        for m in range(1, 13):
            vals = [v for (mm, _d), v in by[y].items() if mm == m]
            pv = [v[1] for v in vals if v[1] is not None]; tv = [v[0] for v in vals if v[0] is not None]
            if pv: mon_rain[m].append(sum(pv))
            if tv: mon_temp[m].append(sum(tv) / len(tv))
    mean = lambda a: sum(a) / len(a) if a else None
    raw = [mean(a) for a in nt]
    # normale journalière de température lissée (moyenne glissante centrée de 15 jours)
    norm_t = []
    for k in range(365):
        w = [raw[(k + j) % 365] for j in range(-7, 8) if raw[(k + j) % 365] is not None]
        norm_t.append(round(sum(w) / len(w), 1) if w else None)
    norm_cum = [round(mean(a), 1) if a else None for a in nc]
    # plage de toutes les années complètes : minimum et maximum de chaque jour (cumul de pluie,
    # température moyenne)
    et = [[] for _ in range(365)]; ec = [[] for _ in range(365)]
    for y in complete:
        t, cum, _p = year_series(y)
        for k in range(365):
            if t[k] is not None: et[k].append(t[k])
            if cum[k] is not None: ec[k].append(cum[k])
    rng = {"min_t": [round(min(a), 1) if a else None for a in et], "max_t": [round(max(a), 1) if a else None for a in et],
           "min_cum": [round(min(a), 1) if a else None for a in ec], "max_cum": [round(max(a), 1) if a else None for a in ec]}

    cur_t, cur_cum, _p = year_series(cy, upto=(M, D))
    # années extrêmes (années complètes) : pluie annuelle, température moyenne annuelle
    tot = {y: sum(v[1] for v in by[y].values() if v[1] is not None) for y in complete}
    avg = {}
    for y in complete:
        tv = [v[0] for v in by[y].values() if v[0] is not None]
        if tv: avg[y] = sum(tv) / len(tv)
    ext = {}
    if tot:
        for name, y in (("dry", min(tot, key=tot.get)), ("wet", max(tot, key=tot.get))):
            ext[name] = {"year": y, "total": round(tot[y], 1), "cum": year_series(y)[1]}
    if avg:
        for name, y in (("cold", min(avg, key=avg.get)), ("warm", max(avg, key=avg.get))):
            ext[name] = {"year": y, "mean": round(avg[y], 2), "t": year_series(y)[0]}
    # anomalie thermique annuelle : température moyenne de chaque année complète moins la
    # moyenne de la période normale ; année en cours : du 1er janvier au dernier jour,
    # comparée à la normale de la même période (moyenne « à ce jour » des années normales)
    norm_avg = [avg[y] for y in norm_years if y in avg]
    n_ann = sum(norm_avg) / len(norm_avg) if norm_avg else None
    ytd_by = dict(zip(years, ytd_t))
    n_ytd = [ytd_by[y] for y in norm_years if ytd_by.get(y) is not None]
    annual = {
        "years": [y for y in complete if y in avg],
        "temp": [round(avg[y], 2) for y in complete if y in avg],
        "normal": round(n_ann, 2) if n_ann is not None else None,
        "current": ({"year": cy, "temp": ytd_by[cy], "normal": round(sum(n_ytd) / len(n_ytd), 2),
                     "anomaly": round(ytd_by[cy] - sum(n_ytd) / len(n_ytd), 2)}
                    if ytd_by.get(cy) is not None and n_ytd else None),
    }
    # mois de l'année en cours
    cur_mon_r, cur_mon_t = [], []
    for m in range(1, 13):
        vals = [v for (mm, _d), v in by[cy].items() if mm == m]
        pv = [v[1] for v in vals if v[1] is not None]; tv = [v[0] for v in vals if v[0] is not None]
        cur_mon_r.append(round(sum(pv), 1) if pv else None)
        cur_mon_t.append(round(sum(tv) / len(tv), 2) if tv else None)
    return {
        "first": years[0], "year": cy, "last": lastd.isoformat(), "month": M, "day": D,
        "normal": [norm_years[0], norm_years[-1]] if norm_years else None,
        "normal_years": len(norm_years),
        # par année (même ordre que « years ») : mois en cours du 1er au jour J, et du
        # 1er janvier au jour J
        "years": years,
        "period": {"rain": mon_r, "temp": mon_t},
        "ytd": {"rain": ytd_r, "temp": ytd_t},
        # 365 jours (29 février ignoré) : normales, année en cours, années extrêmes
        "daily": dict({"normal_t": norm_t, "normal_cum": norm_cum, "t": cur_t, "cum": cur_cum}, **rng),
        # années de la plage minimum – maximum
        "range_years": [complete[0], complete[-1]] if complete else None,
        "extremes": ext,
        "annual": annual,
        "monthly": {
            "normal_rain": [round(mean(mon_rain[m]), 1) if mon_rain[m] else None for m in range(1, 13)],
            "normal_temp": [round(mean(mon_temp[m]), 2) if mon_temp[m] else None for m in range(1, 13)],
            "rain": cur_mon_r, "temp": cur_mon_t,
        },
    }


# ----------------------------------------------------------------------
# Prévisions Open-Meteo du tableau de bord : cache en mémoire du processus weewxd
# (clé = URL de la requête -> (horodatage du téléchargement, données))
# ----------------------------------------------------------------------
OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
FORECAST_DAILY = ("weather_code", "temperature_2m_max", "temperature_2m_min", "precipitation_sum",
                  "precipitation_probability_max", "wind_speed_10m_max", "wind_gusts_10m_max",
                  "wind_direction_10m_dominant", "sunrise", "sunset", "uv_index_max")
FORECAST_HOURLY = ("temperature_2m", "weather_code", "precipitation", "precipitation_probability",
                   "wind_speed_10m", "wind_gusts_10m", "wind_direction_10m", "relative_humidity_2m",
                   "is_day")
_FORECAST_CACHE = {}
# dernier échec de téléchargement (clé = URL) : pas de nouvel essai avant FORECAST_RETRY s,
# pour ne pas bloquer chaque rapport quand Open-Meteo est injoignable (délai commun aux
# prévisions, au météogramme et aux ensembles, borné par leur durée de cache)
_FORECAST_FAIL = {}
FORECAST_RETRY = 900
_FORECAST_MAXDAYS = {}   # modèle -> échéance maximale annoncée par Open-Meteo (erreur 400)
# modèles proposés par défaut (liste déroulante des prévisions du tableau de bord)
FORECAST_DEFAULT_MODELS = "best_match, icon_seamless, meteofrance_seamless, ecmwf_ifs025, gfs_seamless"
FORECAST_MAX_MODELS = 5


# ----------------------------------------------------------------------
# Prévisions d'ensemble Open-Meteo (page « Prévisions — Ensembles ») : un téléchargement
# par modèle, au plus une fois par période de cache, en mémoire du processus weewxd.
# ----------------------------------------------------------------------
ENSEMBLE_URL = "https://ensemble-api.open-meteo.com/v1/ensemble"
# identifiant Open-Meteo (paramètre models=) -> (nom court, nom complet, origine,
# échéance maximale en jours)
ENSEMBLE_MODELS = {
    "ecmwf_ifs025": ("ECMWF", "ECMWF ENS", "Reading", 15),
    "ecmwf_ifs025_ensemble": ("ECMWF", "ECMWF ENS", "Reading", 15),
    "ecmwf_ifs_europe_ensemble": ("ECMWF-EU", "ECMWF ENS Europe", "Reading", 15),
    "ecmwf_aifs025": ("AIFS", "ECMWF AIFS ENS (AI)", "Reading", 15),
    "ecmwf_aifs025_ensemble": ("AIFS", "ECMWF AIFS ENS (AI)", "Reading", 15),
    "ecmwf_aifs_europe_ensemble": ("AIFS-EU", "ECMWF AIFS ENS Europe (AI)", "Reading", 15),
    "gfs_seamless": ("GFS", "NOAA GEFS", "United States", 35),
    "ncep_gefs_seamless": ("GFS", "NOAA GEFS", "United States", 35),
    "ncep_gefs025": ("GFS", "NOAA GEFS 0,25°", "United States", 16),
    "ncep_gefs05": ("GFS", "NOAA GEFS 0,5°", "United States", 35),
    "ncep_aigefs025": ("AIGEFS", "NOAA AIGEFS (AI)", "United States", 16),
    "icon_seamless_eps": ("ICON", "DWD ICON EPS", "Germany", 7.5),
    "icon_global_eps": ("ICON", "DWD ICON EPS Global", "Germany", 7.5),
    "icon_eu_eps": ("ICON-EU", "DWD ICON EPS Europe", "Germany", 5),
    "icon_d2_eps": ("ICON-D2", "DWD ICON EPS D2", "Germany", 2),
    "gem_global": ("GEM", "ECCC GEPS", "Canada", 16),
    "gem_global_ensemble": ("GEM", "ECCC GEPS", "Canada", 16),
    "google_weathernext2_ensemble": ("GWE", "Google WeatherNext 2 (AI)", "United States", 15),
    "ukmo_global_ensemble_20km": ("UKMO", "Met Office MOGREPS-G", "United Kingdom", 8),
    "ukmo_uk_ensemble_2km": ("UKMO-UK", "Met Office MOGREPS-UK", "United Kingdom", 5),
    "bom_access_global_ensemble": ("ACCESS", "BOM ACCESS-GE", "Australia", 10),
    "meteoswiss_icon_ch1": ("CH1", "MeteoSuisse ICON-CH1", "Switzerland", 1.5),
    "meteoswiss_icon_ch2": ("CH2", "MeteoSuisse ICON-CH2", "Switzerland", 5),
    # identifiants de la documentation d'Open-Meteo (mêmes modèles)
    "meteoswiss_icon_ch1_ensemble": ("CH1", "MeteoSuisse ICON-CH1", "Switzerland", 1.5),
    "meteoswiss_icon_ch2_ensemble": ("CH2", "MeteoSuisse ICON-CH2", "Switzerland", 5),
    "dwd_icon_seamless_eps": ("ICON", "DWD ICON EPS", "Germany", 7.5),
    "dwd_icon_global_eps": ("ICON", "DWD ICON EPS Global", "Germany", 7.5),
    "dwd_icon_eu_eps": ("ICON-EU", "DWD ICON EPS Europe", "Germany", 5),
    "dwd_icon_d2_eps": ("ICON-D2", "DWD ICON EPS D2", "Germany", 2),
    "cmc_gem_geps": ("GEM", "ECCC GEPS", "Canada", 16),
}
# anciens identifiants (versions 1.49 à 1.52, erronés) -> identifiants Open-Meteo
ENSEMBLE_ALIASES = {
    "ecmwf_ifs_025": "ecmwf_ifs025", "ecmwf_aifs_025": "ecmwf_aifs025",
    "ecmwf_ifs_europe": "ecmwf_ifs_europe_ensemble", "ecmwf_aifs_europe": "ecmwf_aifs_europe_ensemble",
    "gfs_025": "ncep_gefs025", "gfs_05": "ncep_gefs05", "aigefs_025": "ncep_aigefs025",
    "weathernext_ensemble_2": "google_weathernext2_ensemble",
    "ukmo_mogreps_global": "ukmo_global_ensemble_20km", "ukmo_mogreps_uk": "ukmo_uk_ensemble_2km",
    "bom_access_ge": "bom_access_global_ensemble",
}
ENSEMBLE_DEFAULT_MODELS = "ecmwf_ifs025, gfs_seamless, icon_seamless_eps, gem_global, google_weathernext2_ensemble"
# variables horaires téléchargées : (clé publiée, variable Open-Meteo, décimales)
ENSEMBLE_VARS = (("temp", "temperature_2m", 1), ("rain", "precipitation", 1),
                 ("wind", "wind_speed_10m", 1), ("press", "pressure_msl", 1),
                 # température en altitude (niveaux de pression ; selon le modèle)
                 ("t850", "temperature_850hPa", 1), ("t500", "temperature_500hPa", 1))
ENSEMBLE_MODEL_RE = re.compile(r"^[a-z0-9_]{2,40}$")
_ENS_CACHE = {}      # modèle -> (clé de requête, horodatage, réponse)
_ENS_FAIL = {}       # modèle -> horodatage du dernier échec
_ENS_MAXDAYS = {}    # modèle -> échéance maximale annoncée par Open-Meteo (erreur 400)
_ENS_SKIPVARS = {}   # modèle -> variables refusées par Open-Meteo pour ce modèle (erreur 400)


# ----------------------------------------------------------------------
# Météogramme (page meteogram.html) : prévision horaire Open-Meteo au sol et en altitude
# (niveaux de pression) de chaque modèle de [[meteogram]] models, téléchargée au plus une
# fois par période de cache, en mémoire du processus weewxd.
# ----------------------------------------------------------------------
METEOGRAM_SURFACE = ("temperature_2m", "relative_humidity_2m", "precipitation", "showers", "snowfall",
                     "snow_depth", "weather_code", "cloud_cover", "wind_speed_10m", "wind_direction_10m",
                     "wind_gusts_10m", "is_day", "freezing_level_height")
# niveaux de pression (hPa) : du sol à environ 12 km
METEOGRAM_LEVELS = (1000, 975, 950, 925, 900, 850, 800, 700, 600, 500, 400, 300, 250, 200)
# variable par niveau : (clé publiée, préfixe Open-Meteo, décimales)
METEOGRAM_LVARS = (("z", "geopotential_height", 0), ("t", "temperature", 1), ("cc", "cloud_cover", 0),
                   ("ws", "wind_speed", 0), ("wd", "wind_direction", 0))
METEOGRAM_MODELS = {
    "icon_seamless": "DWD ICON (ICON-D2, then ICON-EU, then global)",
    "icon_d2": "DWD ICON-D2", "icon_eu": "DWD ICON-EU", "icon_global": "DWD ICON global",
    "best_match": "Best model (Open-Meteo best match)",
    "meteofrance_seamless": "Météo-France (AROME, then ARPEGE)",
    "meteofrance_arome_france": "Météo-France AROME", "meteofrance_arpege_europe": "Météo-France ARPEGE",
    "ecmwf_ifs025": "ECMWF IFS", "gfs_seamless": "NOAA GFS", "gem_seamless": "ECCC GEM",
    "meteoswiss_icon_ch1": "MeteoSuisse ICON-CH1", "meteoswiss_icon_ch2": "MeteoSuisse ICON-CH2",
    "ukmo_seamless": "Met Office UKMO (UK 2 km, then global 10 km)",
}

# Noms des modèles Open-Meteo, d'après la documentation d'Open-Meteo (open-meteo.com/en/docs,
# /en/docs/ensemble-api ; site open-meteo-website, octobre 2026) et les alias de l'API.
# Utilisés quand ni [[model_names]] (skin.conf), ni [Texts] [[Models]] (langue), ni
# METEOGRAM_MODELS ne donnent de nom.
OPEN_METEO_MODEL_NAMES = {
    # prévisions (API forecast)
    'best_match': 'Best match',
    'ecmwf_ifs': 'ECMWF IFS HRES 9km',
    'ecmwf_ifs025': 'ECMWF IFS 0.25°',
    'ecmwf_aifs025_single': 'ECMWF AIFS 0.25° Single',
    'cma_grapes_global': 'CMA GRAPES Global',
    'bom_access_global': 'BOM ACCESS Global',
    'ncep_gfs_seamless': 'NCEP GFS Seamless',
    'ncep_gfs_global': 'NCEP GFS Global 0.11°/0.25°',
    'ncep_hrrr_conus': 'NCEP HRRR U.S. Conus',
    'ncep_nbm_conus': 'NCEP NBM U.S. Conus',
    'ncep_nam_conus': 'NCEP NAM U.S. Conus',
    'ncep_aigfs025': 'NCEP AIGFS 0.25°',
    'ncep_hgefs025_ensemble_mean': 'NCEP HGEFS 0.25° Ensemble Mean',
    'jma_seamless': 'JMA Seamless',
    'jma_msm': 'JMA MSM',
    'jma_gsm': 'JMA GSM',
    'kma_seamless': 'KMA Seamless',
    'kma_ldps': 'KMA LDPS',
    'kma_gdps': 'KMA GDPS',
    'dwd_icon_seamless': 'DWD ICON Seamless',
    'dwd_icon_global': 'DWD ICON Global',
    'dwd_icon_global_native': 'DWD ICON Global Native',
    'dwd_aicon_global_native': 'DWD AICON Global Native',
    'dwd_icon_eu': 'DWD ICON EU',
    'dwd_icon_eu_native': 'DWD ICON EU Native',
    'dwd_icon_d2': 'DWD ICON D2',
    'dwd_icon_d2_native': 'DWD ICON D2 Native',
    'dwd_icon_d2_ruc_native': 'DWD ICON D2 RUC Native',
    'cmc_gem_seamless': 'GEM Seamless',
    'cmc_gem_gdps': 'GEM Global',
    'cmc_gem_rdps': 'GEM Regional',
    'cmc_gem_hrdps': 'GEM HRDPS Continental',
    'cmc_gem_hrdps_west': 'GEM HRDPS West',
    'meteofrance_seamless': 'Météo-France Seamless',
    'meteofrance_arpege_world': 'Météo-France ARPEGE World',
    'meteofrance_arpege_europe': 'Météo-France ARPEGE Europe',
    'meteofrance_arome_france': 'Météo-France AROME France',
    'meteofrance_arome_france_hd': 'Météo-France AROME France HD',
    'italia_meteo_arpae_icon_2i': 'ItaliaMeteo ARPAE ICON 2I',
    'metno_seamless': 'MET Norway Nordic Seamless (with ECMWF)',
    'metno_nordic': 'MET Norway Nordic',
    'knmi_seamless': 'KNMI Seamless (with ECMWF)',
    'knmi_harmonie_arome_europe': 'KNMI Harmonie AROME Europe',
    'knmi_harmonie_arome_netherlands': 'KNMI Harmonie AROME Netherlands',
    'dmi_seamless': 'DMI Seamless (with ECMWF)',
    'dmi_harmonie_arome_europe': 'DMI Harmonie AROME Europe',
    'ukmo_seamless': 'UK Met Office Seamless',
    'ukmo_global_deterministic_10km': 'UK Met Office Global 10km',
    'ukmo_uk_deterministic_2km': 'UK Met Office UK 2km',
    'meteoswiss_icon_seamless': 'MeteoSwiss ICON Seamless',
    'meteoswiss_icon_ch1': 'MeteoSwiss ICON CH1',
    'meteoswiss_icon_ch2': 'MeteoSwiss ICON CH2',
    'geosphere_seamless': 'GeoSphere Seamless (with ECMWF)',
    'geosphere_arome_austria': 'GeoSphere AROME Austria',
    'chmi_aladin_seamless': 'CHMI Aladin Seamless',
    'chmi_aladin_central_europe_2km': 'CHMI Aladin Central Europe 2km',
    'chmi_aladin_cz_1km': 'CHMI Aladin CZ 1km',
    # ensembles (API ensemble)
    'dwd_icon_seamless_eps': 'DWD ICON EPS Seamless',
    'dwd_icon_global_eps': 'DWD ICON EPS Global',
    'dwd_icon_global_eps_native': 'DWD ICON EPS Global Native',
    'dwd_icon_eu_eps': 'DWD ICON EPS EU',
    'dwd_icon_eu_eps_native': 'DWD ICON EPS EU Native',
    'dwd_icon_d2_eps': 'DWD ICON EPS D2',
    'dwd_icon_d2_eps_native': 'DWD ICON EPS D2 Native',
    'ncep_gefs_seamless': 'GFS Ensemble Seamless',
    'ncep_gefs025': 'GFS Ensemble 0.25°',
    'ncep_gefs05': 'GFS Ensemble 0.5°',
    'ncep_aigefs025': 'AIGEFS 0.25°',
    'ecmwf_ifs025_ensemble': 'ECMWF IFS 0.25° Ensemble',
    'ecmwf_ifs_europe_ensemble': 'ECMWF IFS 9 km (O1280) Europe Ensemble',
    'ecmwf_aifs025_ensemble': 'ECMWF AIFS 0.25° Ensemble',
    'ecmwf_aifs_europe_ensemble': 'ECMWF AIFS 31 km (N320) Europe Ensemble',
    'ukmo_global_ensemble_20km': 'UK MetOffice Global 20km',
    'ukmo_uk_ensemble_2km': 'UK MetOffice UK 2km',
    'gem_global_ensemble': 'GEM Global Ensemble',
    'meteoswiss_icon_ch1_ensemble': 'MeteoSwiss ICON CH1',
    'meteoswiss_icon_ch2_ensemble': 'MeteoSwiss ICON CH2',
    'google_weathernext2_ensemble': 'Google WeatherNext 2 Ensemble',
    # alias de l'API et variantes
    'gfs_global': 'NCEP GFS Global 0.11°/0.25°',
    'gfs025': 'NCEP GFS 0.25°',
    'gfs013': 'NCEP GFS 0.13°',
    'gfs05': 'NCEP GFS 0.5°',
    'gfs_hrrr': 'NCEP HRRR U.S. Conus',
    'gfs_graphcast025': 'NCEP GFS GraphCast 0.25°',
    'ncep_seamless': 'NCEP Seamless',
    'ncep_gfs025': 'NCEP GFS 0.25°',
    'ncep_gfs013': 'NCEP GFS 0.13°',
    'ncep_gfs_graphcast025': 'NCEP GFS GraphCast 0.25°',
    'ncep_hrrr_conus_15min': 'NCEP HRRR U.S. Conus (15 min)',
    'ncep_rrfs_seamless': 'NCEP RRFS Seamless',
    'ncep_rrfs_conus': 'NCEP RRFS U.S. Conus',
    'ncep_rrfs_north_america': 'NCEP RRFS North America',
    'ncep_rrfs_conus_15min': 'NCEP RRFS U.S. Conus (15 min)',
    'ncep_aigefs025_ensemble_mean': 'NCEP AIGEFS 0.25° Ensemble Mean',
    'meteofrance_arpege_seamless': 'Météo-France ARPEGE Seamless',
    'meteofrance_arome_seamless': 'Météo-France AROME Seamless',
    'meteofrance_arome_france0025': 'Météo-France AROME France 0.025°',
    'meteofrance_arpege_world025': 'Météo-France ARPEGE World 0.25°',
    'meteofrance_arome_france_15min': 'Météo-France AROME France (15 min)',
    'meteofrance_arome_france_hd_15min': 'Météo-France AROME France HD (15 min)',
    'arpege_seamless': 'Météo-France ARPEGE Seamless',
    'arpege_world': 'Météo-France ARPEGE World',
    'arpege_europe': 'Météo-France ARPEGE Europe',
    'arome_seamless': 'Météo-France AROME Seamless',
    'arome_france': 'Météo-France AROME France',
    'arome_france_hd': 'Météo-France AROME France HD',
    'jma_msm_upper_level': 'JMA MSM (upper levels)',
    'gem_global': 'GEM Global',
    'gem_regional': 'GEM Regional',
    'gem_hrdps_continental': 'GEM HRDPS Continental',
    'gem_hrdps_west': 'GEM HRDPS West',
    'icon_eu': 'DWD ICON EU',
    'icon_d2': 'DWD ICON D2',
    'dwd_icon': 'DWD ICON',
    'dwd_icon_d2_15min': 'DWD ICON D2 (15 min)',
    'dwd_icon_d2_ruc_native_15min': 'DWD ICON D2 RUC Native (15 min)',
    'dwd_icon_d2_native_15min': 'DWD ICON D2 Native (15 min)',
    'ecmwf_ifs04': 'ECMWF IFS 0.4°',
    'ecmwf_aifs025': 'ECMWF AIFS 0.25°',
    'arpae_cosmo_seamless': 'ARPAE COSMO Seamless',
    'arpae_cosmo_2i': 'ARPAE COSMO 2I',
    'arpae_cosmo_2i_ruc': 'ARPAE COSMO 2I RUC',
    'arpae_cosmo_5m': 'ARPAE COSMO 5M',
    'icon_seamless_eps': 'DWD ICON EPS Seamless',
    'icon_global_eps': 'DWD ICON EPS Global',
    'icon_eu_eps': 'DWD ICON EPS EU',
    'icon_d2_eps': 'DWD ICON EPS D2',
    'cmc_gem_geps': 'GEM Global Ensemble',
    'bom_access_global_ensemble': 'BOM ACCESS Global Ensemble',
}
# modèles proposés par défaut (liste déroulante de la page ; le premier est affiché) ;
# METEOGRAM_MODELS sert aussi aux libellés des modèles des prévisions du tableau de bord ;
# libellés anglais de secours, traduits par [Texts] [[Models]] (clé : identifiant du modèle)
METEOGRAM_DEFAULT_MODELS = "icon_seamless, meteofrance_seamless, ecmwf_ifs025, gfs_seamless, ukmo_seamless"
METEOGRAM_MAX_MODELS = 5
_MG_CACHE = {}       # clé de requête -> (horodatage, réponse)
_MG_FAIL = {}        # clé de requête -> horodatage du dernier échec
_MG_MAXDAYS = {}     # modèle -> échéance maximale annoncée par Open-Meteo (erreur 400)


# fonds de carte possibles pour les cartes RainViewer / EUMETSAT ([[basemap]] provider)
BASEMAPS = ("osm", "esri", "opentopomap", "carto")

# cadres du tableau de bord ([LiveJSON] [[dashboard]] order) : ordre par défaut
DASH_BLOCKS = ("parameters", "forecast", "maps", "astro", "climate")


def _dash_order(opts):
    """Ordre des cadres du tableau de bord : ceux de l'option order (identifiants connus,
    sans doublon), puis les cadres oubliés, dans l'ordre par défaut."""
    order = []
    for b in _as_list(opts.get("dashboard", {}).get("order", ", ".join(DASH_BLOCKS))):
        b = b.lower()
        if b not in DASH_BLOCKS:
            log.error("livejson: [[dashboard]] order: unknown panel '%s' (%s)", b, ", ".join(DASH_BLOCKS))
        elif b not in order:
            order.append(b)
    return order + [b for b in DASH_BLOCKS if b not in order]


# courses du soleil aux solstices et à l'équinoxe (astro.json), par (année, latitude, longitude)
_SUN_PATHS = {}


# panneaux standard du tableau de bord affichables en jauge (app.js, GAUGES)
GAUGE_PANELS = ("outTemp", "wind", "windDir", "outHumidity", "barometer")


def _dash_profiles(opts, panel_ids, L=None):
    """Profils de disposition du tableau de bord proposés par la station ([[dashboard]]
    [[[profiles]]], une sous-section par profil) : [{"id": sous-section, "n": nom, "b": cadres,
    "p": panneaux, "x": panneaux développés, "e": profil d'exemple (option editable : copié
    une fois dans les profils du visiteur, qui peut le modifier ou le supprimer)}]. b / p : identifiants affichés, dans cet ordre (les autres sont
    masqués) ; None si l'option est absente (ordre par défaut, tout affiché). x : panneaux
    développés (les autres réduits ; absent : tous réduits). "g" : panneaux affichés en jauge
    (option gauges, les autres en texte ; all : tous, none : aucun ; None si absente : choix du
    visiteur inchangé). "d" : profil par défaut ([[dashboard]] default_profile = <sous-section>) :
    appliqué au premier passage d'un visiteur et par le bouton « Par défaut ». Identifiants
    inconnus ignorés.
    Nom : option title, sinon [Texts] [[Profiles]] <sous-section> du fichier de langue (L),
    sinon le nom de la sous-section."""
    sec = (opts.get("dashboard", {}) or {}).get("profiles", {}) or {}
    out, names = [], set()

    def ids(conf, opt, known, what, name):
        if opt not in conf:
            return None
        res = []
        for x in _as_list(conf.get(opt)):
            k = x.lower() if opt == "blocks" else x
            if k not in known:
                log.error("livejson: [[dashboard]] [[[profiles]]] %s: unknown %s '%s' (%s)",
                          name, what, x, ", ".join(known))
            elif k not in res:
                res.append(k)
        return res

    for key, conf in sec.items():
        if not isinstance(conf, dict):
            log.error("livejson: [[dashboard]] [[[profiles]]] %s: subsection [[[[%s]]]] expected", key, key)
            continue
        name = str(conf.get("title", "") or (L("Profiles", key, default=key) if L else key)).strip()[:40]
        if not name or name in names:
            log.error("livejson: [[dashboard]] [[[profiles]]] %s: empty or duplicate name, ignored", key)
            continue
        names.add(name)
        known = [k for k in GAUGE_PANELS if k in panel_ids]
        word = [x.lower() for x in _as_list(conf.get("gauges", []))]
        gauges = known if word == ["all"] else [] if word == ["none"] else ids(conf, "gauges", known, "panneau", key)
        out.append({"id": str(key), "e": to_bool(conf.get("editable", False)),
                    "n": name, "b": ids(conf, "blocks", list(DASH_BLOCKS), "cadre", key),
                    "p": ids(conf, "panels", list(panel_ids), "panneau", key),
                    "x": ids(conf, "expanded", list(panel_ids), "panneau", key) or [],
                    "g": gauges})
    dflt = str((opts.get("dashboard", {}) or {}).get("default_profile", "") or "").strip()
    if dflt:
        hit = [x for x in out if x["id"] == dflt]
        if hit:
            hit[0]["d"] = True
        else:
            log.error("livejson: [[dashboard]] default_profile = %s: unknown profile (%s)",
                      dflt, ", ".join(x["id"] for x in out) or "no [[[profiles]]]")
    return out


# unités d'affichage par défaut ([LiveJSON] [[units]]) : option -> (grandeur de nav.js (WXU),
# {nom accepté (minuscules) : libellé affiché}). Les données restent métriques ; la conversion
# se fait dans le navigateur, et chaque visiteur peut choisir les siennes (Réglages → Unités).
DISPLAY_UNITS = {
    "temperature": ("temp", {"°c": "°C", "c": "°C", "degree_c": "°C", "celsius": "°C",
                             "°f": "°F", "f": "°F", "degree_f": "°F", "fahrenheit": "°F"}),
    "wind": ("wind", {"km/h": "km/h", "km_per_hour": "km/h", "kmh": "km/h",
                      "m/s": "m/s", "meter_per_second": "m/s", "mph": "mph", "mile_per_hour": "mph",
                      "kn": "kn", "knot": "kn", "kt": "kn", "nœud": "kn", "noeud": "kn"}),
    "rain": ("rain", {"mm": "mm", "in": "in", "inch": "in"}),
    "rain_rate": ("rainRate", {"mm/h": "mm/h", "mm_per_hour": "mm/h",
                               "in/h": "in/h", "inch_per_hour": "in/h"}),
    "pressure": ("press", {"hpa": "hPa", "mbar": "hPa", "inhg": "inHg", "inch_hg": "inHg",
                           "mmhg": "mmHg", "mm_hg": "mmHg", "kpa": "kPa"}),
    "altitude": ("alt", {"m": "m", "meter": "m", "ft": "ft", "foot": "ft"}),
    "snow": ("snow", {"cm": "cm", "in": "in", "inch": "in"}),
}


def _display_units(opts):
    """Unités par défaut des pages ({grandeur WXU : libellé}), options invalides ignorées."""
    sec = opts.get("units", {}) or {}
    out = {}
    for k, v in sec.items():
        key = str(k).strip().lower()
        if key not in DISPLAY_UNITS:
            log.error("livejson: [[units]]: unknown quantity '%s' (%s)", k, ", ".join(DISPLAY_UNITS))
            continue
        g, names = DISPLAY_UNITS[key]
        u = names.get(str(v).strip().lower())
        if u is None:
            log.error("livejson: [[units]] %s = %s: unknown unit (%s)", k, v,
                      ", ".join(sorted(set(names.values()), key=list(names.values()).index)))
            continue
        out[g] = u
    return out


APPEARANCE_MODES = ("auto", "light", "dark")
# thèmes de couleurs fournis (theme.css), proposés par défaut
APPEARANCE_THEMES = ("classic", "leman", "alpage", "slate")
_THEME_ID_RE = re.compile(r"^[a-z0-9_-]+$")


def _appearance(opts):
    """Apparence par défaut des pages ([[appearance]]) : {"mode", "theme", "themes"} pour
    theme.js (window.WX_APPEARANCE). Identifiants de thèmes : ceux de theme.css."""
    sec = opts.get("appearance", {}) or {}
    mode = str(sec.get("mode", "auto") or "auto").strip().lower()
    if mode not in APPEARANCE_MODES:
        log.error("livejson: [[appearance]] mode = %s: unknown value (%s)", mode, ", ".join(APPEARANCE_MODES))
        mode = "auto"
    themes = []
    for t in (_as_list(sec.get("themes")) or list(APPEARANCE_THEMES)):
        t = t.lower()
        if not _THEME_ID_RE.match(t):
            log.error("livejson: [[appearance]] themes: invalid identifier '%s' (a-z, 0-9, - and _)", t)
        elif t not in themes:
            themes.append(t)
    theme = str(sec.get("theme", "") or "").strip().lower() or (themes[0] if themes else "classic")
    if not _THEME_ID_RE.match(theme):
        log.error("livejson: [[appearance]] theme = %s: invalid identifier", theme)
        theme = themes[0] if themes else "classic"
    if theme not in themes:
        themes.insert(0, theme)          # thème du site toujours proposé
    return {"mode": mode, "theme": theme, "themes": themes}


def _as_list(v):
    """Liste d'une option configobj (« a, b » -> ['a', 'b'])."""
    if v is None:
        return []
    if isinstance(v, (list, tuple)):
        return [str(x).strip() for x in v if str(x).strip()]
    return [x.strip() for x in str(v).split(",") if x.strip()]


_VAR_RE = re.compile(r"\{(\w+)\}")


def _section_dict(sec):
    """Section configobj -> dictionnaire simple (sous-sections comprises)."""
    out = {}
    for k, v in sec.items():
        out[str(k)] = _section_dict(v) if isinstance(v, dict) else (list(v) if isinstance(v, (list, tuple)) else str(v))
    return out


class _Lang(object):
    """Textes de la langue choisie : fichier lang/<code>.conf du skin, fusionné par weewx dans
    la configuration du skin (option « lang »). L("Contexte", "clé", nom=valeur) : texte de
    [Texts] [[Contexte]], {nom} remplacé ; clé (anglais) si le texte manque."""

    def __init__(self, skin_dict):
        self.texts = skin_dict.get("Texts", {}) or {}
        self.generic = (skin_dict.get("Labels", {}) or {}).get("Generic", {}) or {}
        loc = self.texts.get("Locale", {}) or {}
        self.lang = str(loc.get("html_lang", "") or skin_dict.get("lang", "") or "en").split("_")[0]
        self.locale = str(loc.get("intl_locale", "") or self.lang)
        self.weekdays = _as_list(loc.get("weekdays"))
        self.weekdays = self.weekdays if len(self.weekdays) == 7 else list(WEEKDAYS)
        self.months = _as_list(loc.get("months"))
        self.months = self.months if len(self.months) == 12 else list(MONTHS)
        moon = _as_list((skin_dict.get("Almanac", {}) or {}).get("moon_phases"))
        self.moon = moon if len(moon) == 8 else list(MOON_PHASES)
        dirs = _as_list(((skin_dict.get("Units", {}) or {}).get("Ordinates", {}) or {}).get("directions"))
        self.dirs = dirs if len(dirs) == 17 else list(DIRECTIONS)

    @staticmethod
    def fill(text, kw):
        if not kw:
            return text
        return _VAR_RE.sub(lambda m: str(kw[m.group(1)]) if m.group(1) in kw else m.group(0), text)

    def __call__(self, ctx, key, default=None, **kw):
        sec = self.texts.get(ctx)
        v = sec.get(key) if isinstance(sec, dict) else None
        if not isinstance(v, str):
            if default is None:
                log.debug("livejson: text missing from language file: [[%s]] %s", ctx, key)
            v = key if default is None else default
        return self.fill(v, kw)

    def html(self, ctx, key, **kw):
        """Texte échappé pour le HTML (gabarits : $lt("Contexte", "clé", nom=valeur)) ; les
        valeurs {nom} sont insérées telles quelles (HTML permis, à échapper par l'appelant)."""
        return self.fill(html.escape(self(ctx, key), quote=True), {k: str(v) for k, v in kw.items()})

    def label(self, obs, default):
        """Titre d'une mesure : [Labels] [[Generic]], sinon « default »."""
        v = self.generic.get(obs)
        return v if isinstance(v, str) and v.strip() else default

    def date_long(self, d):
        return self("Locale", "date_long", "{weekday} {day} {month} {year}", weekday=self.weekdays[d.weekday()],
                    day=d.day, month=self.months[d.month - 1], year=d.year)

    def month_year(self, d):
        return self("Locale", "month_year", "{month} {year}", month=self.months[d.month - 1], year=d.year)

    def script(self):
        """Contenu de i18n.js : window.WXL (textes, langue, noms des mois, directions…)."""
        data = {"lang": self.lang, "locale": self.locale, "texts": _section_dict(self.texts),
                "months": self.months, "weekdays": self.weekdays, "dirs": self.dirs, "moon": self.moon,
                "labels": {str(k): str(v) for k, v in self.generic.items() if isinstance(v, str)}}
        return I18N_JS.replace("__DATA__", json.dumps(data, ensure_ascii=False, separators=(",", ":")))


# script publié dans i18n.js (chargé avant les autres scripts de chaque page)
I18N_JS = """window.WXL = (function (D) {
  "use strict";
  const T = D.texts || {}, L = T.Locale || {};
  // {nom} remplacé par v.nom (valeurs absentes : laissé tel quel)
  const fill = (s, v) => (v ? String(s).replace(/\\{(\\w+)\\}/g, (m, k) => (v[k] === undefined || v[k] === null ? m : v[k])) : String(s));
  // texte du contexte « ctx » (clé anglaise si absent ; textes manquants : window.WXL_MISSING)
  const miss = (window.WXL_MISSING = window.WXL_MISSING || new Set());
  const t = (ctx, key, v) => {
    const c = T[ctx], ok = c && typeof c[key] === "string";
    if (!ok) miss.add(ctx + " | " + key);
    return fill(ok ? c[key] : key, v);
  };
  const loc = (k, d) => (typeof L[k] === "string" ? L[k] : d);
  return {
    lang: D.lang, locale: D.locale, t, fill,
    // fonction de traduction d'un contexte : const t = WXL.ctx("Panels"); t("Gust")
    ctx: (c) => (key, v) => t(c, key, v),
    months: D.months, weekdays: D.weekdays, dirs: D.dirs, moon: D.moon,
    // titre d'une mesure ([Labels] [[Generic]]), sinon « d »
    label: (obs, d) => (D.labels && D.labels[obs]) || d,
    // nom d'une direction (degrés) : 16 secteurs ; « — » si absente
    dir: (deg) => (deg === null || deg === undefined || isNaN(deg) ? "—" : D.dirs[Math.round(deg / 22.5) % 16]),
    // « de juin » / « d'août » (français) ; « June » (anglais)
    ofMonth: (m) => fill(/^[aeiouyhàâéèêîôû]/i.test(m) ? loc("of_month_vowel", "{month}") : loc("of_month", "{month}"), { month: m }),
    // « 1er octobre » / « 12 octobre »
    dayMonth: (d, m) => fill(+d === 1 ? loc("day_month_first", "{day} {month}") : loc("day_month", "{day} {month}"), { day: d, month: m }),
    // graduation horaire « 06 h »
    hour: (h) => fill(loc("hour_suffix", "{h} h"), { h }),
    loc,
  };
})(__DATA__);
"""


class _Lazy(object):
    """Calcul différé : Cheetah n'appelle __str__ que si le gabarit utilise la variable."""

    def __init__(self, fn):
        self.fn = fn
        self._cache = None

    def __str__(self):
        if self._cache is None:
            self._cache = self.fn()
        return self._cache


class _LazyDict(object):
    """Dictionnaire calculé au premier accès ($livejson_arch.label dans un gabarit)."""

    def __init__(self, fn):
        self._fn = fn
        self._d = None

    def _get(self):
        if self._d is None:
            self._d = self._fn()
        return self._d

    def __getattr__(self, k):
        if k.startswith("_"):
            raise AttributeError(k)
        try:
            return self._get()[k]
        except KeyError:
            raise AttributeError(k)

    def __getitem__(self, k):
        return self._get()[k]

    def has_key(self, k):
        return k in self._get()


class LiveJSON(SearchList):

    def __init__(self, generator):
        SearchList.__init__(self, generator)
        opts = generator.skin_dict.get("LiveJSON", {})
        # textes de la langue choisie (lang/<code>.conf, option « lang » du rapport)
        self.L = _Lang(generator.skin_dict)
        self.hours = _int(opts.get("hours"), 24, 1, 72)
        # rechargement complet du tableau de bord (s ; 0 = jamais)
        self.page_refresh = _int(opts.get("page_refresh"), 300, 0, 86400)
        self.binding = opts.get("data_binding", "wx_binding")
        self.pretty = to_bool(opts.get("pretty", False))
        self.station_name = opts.get("station_name", "") or ""
        # fuseau horaire des pages (heure de la station) ; les prévisions Open-Meteo sont
        # demandées dans ce même fuseau (dates « AAAA-MM-JJTHH:MM » lues par wxtime.js)
        self.tz = _station_tz(opts.get("timezone"))
        self.om_tz = self.tz or "auto"
        self.logo = self._logo(opts)
        self.mqtt = dict(opts.get("mqtt", {}))
        # écarts de température sur 1 h et 24 h du panneau Température ([[mqtt]] temp_deltas)
        self.temp_deltas = to_bool(self.mqtt.get("temp_deltas", True))
        self.forecast = dict(opts.get("forecast", {}))
        self.radar = dict(opts.get("radar", {}))
        self.satellite = dict(opts.get("satellite", {}))
        self.basemap = dict(opts.get("basemap", {}))
        self.basemap_cfg = self._basemap()        # validé une fois (erreurs journalisées une fois)
        self.astro = dict(opts.get("astro", {}))
        self.ensembles = dict(opts.get("ensembles", {}))
        # analyse climatique (page reanalysis.html, réanalyse ERA5 d'Open-Meteo)
        self.reanalysis = dict(opts.get("reanalysis", {}))
        self.meteogram = dict(opts.get("meteogram", {}))
        self.lightning = dict(opts.get("lightning", {}))
        self.webcam = _webcam(opts)
        # menu « À propos » ([[about]]) et pied de page commun ([[footer]])
        self.about = _about(opts)
        # noms des modèles Open-Meteo choisis par le propriétaire du site ([[model_names]])
        self.model_names = _model_names(opts)
        self.footer = _footer(opts)
        # vigilance météo MeteoAlarm ([[meteoalarm]] : lieux suivis)
        self.meteoalarm = _meteoalarm(opts)
        self.dash_order = _dash_order(opts)
        # unités d'affichage par défaut ([[units]]) : window.WX_UNITS (wxtime.js) et config.json
        self.display_units = _display_units(opts)
        # apparence par défaut ([[appearance]]) : window.WX_APPEARANCE (theme.js)
        self.appearance = _appearance(opts)
        self.arch = _archive_options(opts)
        ext = opts.get("extremes", {})
        self.ext_top = _int(ext.get("top"), 10, 3, 50)
        # mm : pluie journalière minimale d'un jour de « période de pluie »
        self.ext_wet = max(0.0, _to_float(ext.get("rain_day_threshold"), RAIN_DAY_MM))
        # fraction (0 à 1) du jour couverte par des mesures ; « 75 » est compris comme 75 %
        cov = _to_float(ext.get("min_day_coverage"), 0.75)
        self.ext_cover = min(1.0, max(0.0, cov / 100.0 if cov > 1 else cov))
        self._setup_params(opts)
        # profils de disposition proposés par la station (index.html.tmpl, data-profiles)
        self.dash_profiles = _dash_profiles(opts, [p["id"] for p in self.params], self.L)
        self.admin_hash = _admin_hash(opts, self.params)

    def _setup_params(self, opts):
        """Prépare colonnes, unités et agrégats à calculer selon [[parameters]]."""
        self.params = _parse_params(opts, self.L)
        # mesures individuelles (les panneaux groupés sont remplacés par leurs mesures)
        self.measures = [m for p in self.params for m in (p["members"] if p["type"] == "group" else (p,))]
        # tables propres à l'instance (les constantes du module ne sont jamais modifiées)
        self.target = dict(TARGET)
        self.units = dict(UNIT_LABELS)
        self._raw_cache = {}
        self._first_ts = None             # premier enregistrement de la base (pages d'archives)
        # clé interne -> colonne SQLite (par défaut : la clé elle-même)
        self.cols = {}
        self.series_aggs = {k: list(v) for k, v in SERIES_AGGREGATES.items()}
        self.period_aggs = {k: list(v) for k, v in PERIOD_AGGREGATES}
        self.day_aggs = {k: list(v) for k, v in DAY_AGGREGATES}
        self.sum_keys = ["rain"]
        need = {"min-max": (("min", "max", "avg"), ("min", "max", "avg"), ("min", "max")),
                "max": (("max", "avg"), ("max", "avg"), ("max",)),
                "sum": (("sum",), (), ())}
        for p in self.measures:
            key, col = p["key"], p["column"]
            self.cols[key] = col
            if p["target"]:
                self.target[key] = p["target"]
            elif key not in self.target:
                self.target[key] = None
            if p["unit"] or key not in self.units:
                self.units[key] = p["unit"]
            if p["builtin"]:
                continue
            s_aggs, p_aggs, d_aggs = need[p["aggregate"]]
            for dst, aggs in ((self.series_aggs, s_aggs), (self.period_aggs, p_aggs), (self.day_aggs, d_aggs)):
                cur = dst.setdefault(key, [])
                cur.extend(a for a in aggs if a not in cur)
            if p["aggregate"] == "sum" and key not in self.sum_keys:
                self.sum_keys.append(key)

    @property
    def raw_keys(self):
        """Mesures brutes utiles aux panneaux configurés (évite les requêtes inutiles)."""
        aux = {"outTemp": ("outTemp",), "wind": ("windSpeed", "windGust", "windDir"),
               "windDir": ("windDir", "windSpeed"), "rain": ("rain", "rainRate"),
               "outHumidity": ("outHumidity",), "barometer": ("barometer",)}
        keys = []
        for p in self.measures:
            for k in (aux.get(p["id"], ()) if p["builtin"] else (p["key"],)):
                if k not in keys:
                    keys.append(k)
        return keys

    def col(self, key):
        return self.cols.get(key, key)

    def _conv(self, vt, key):
        return _convert(vt, key, self.target)

    # ------------------------------------------------------------------
    def get_extension_list(self, timespan, db_lookup):
        stop = timespan.stop

        def period(name):
            return _Lazy(lambda: self._dump(self.period(name, stop, db_lookup)))

        return [{
            "livejson_history": _Lazy(lambda: self._dump(self.history(stop, db_lookup))),
            "livejson_config": _Lazy(lambda: self._dump(self.config())),
            "livejson_forecast": _Lazy(lambda: self._dump(self.forecast_data())),
            "livejson_climate": _Lazy(lambda: self._dump(self.climate(stop, db_lookup))),
            "livejson_extremes": _Lazy(lambda: self._dump(self.extremes(stop, db_lookup))),
            # page « Climatologie globale » (data/climatology.json)
            "livejson_climatology": _Lazy(lambda: self._dump(self.climatology_all(stop, db_lookup))),
            "livejson_astro": _Lazy(lambda: self._dump(self.astro_data(stop, db_lookup))),
            # prévisions d'ensemble Open-Meteo (data/ensembles.json)
            "livejson_ensembles": _Lazy(lambda: self._dump(self.ensembles_data())),
            # analyse climatique (data/reanalysis.json, réanalyse ERA5 d'Open-Meteo)
            "livejson_reanalysis": _Lazy(lambda: self._dump(self.reanalysis_data())),
            # vigilance météo MeteoAlarm (data/warnings.json)
            "livejson_warnings": _Lazy(lambda: self._dump(self.warnings_data())),
            # météogramme Open-Meteo (data/meteogram.json)
            "livejson_meteogram": _Lazy(lambda: self._dump(self.meteogram_data())),
            # pages « jour » (gabarit archive/day-%Y-%m-%d.html.tmpl, timespan = la journée)
            "livejson_day": _Lazy(lambda: self._dump(self.day_data(timespan, db_lookup)).replace("</", "<\\/")),
            # pages « mois » et « année » : statistiques et séries journalières de la période
            "livejson_span": _Lazy(lambda: self._dump(self.span_data(timespan, db_lookup)).replace("</", "<\\/")),
            # dates, titres et liens des pages d'archives (sélecteur de date compris)
            "livejson_arch": _LazyDict(lambda: self.arch_info(timespan, db_lookup)),
            # tableau climatologique mensuel (archive/climato-AAAA-MM.html)
            "livejson_climato": _Lazy(lambda: self._dump(self.climato_data(timespan, db_lookup)).replace("</", "<\\/")),
            # tableau climatologique annuel (archive/climato-AAAA.html)
            # rapports NOAA (texte) : mois et année du gabarit, période couverte (noaa.html)
            "livejson_noaa_month": _Lazy(lambda: self.noaa_month(timespan, db_lookup)),
            "livejson_noaa_year": _Lazy(lambda: self.noaa_year(timespan, db_lookup)),
            "livejson_noaa_index": _Lazy(lambda: json.dumps(self.noaa_index(stop, db_lookup))),
            "livejson_climato_year": _Lazy(lambda: self._dump(self.climato_year_data(timespan, db_lookup)).replace("</", "<\\/")),
            # gabarit index.html.tmpl : paramètres (chaînes déjà échappées pour le HTML),
            # nom de la station et configuration à intégrer dans la page
            "livejson_params": self.template_params(),
            "livejson_station": html.escape(self.station_label()),
            # logo (chaînes échappées) ou chaîne vide
            "livejson_logo": ({k: html.escape(str(v)) for k, v in self.logo.items()} if self.logo else ""),
            "livejson_hardware": html.escape(self.hardware_label()),
            # ordre des cadres du tableau de bord (index.html.tmpl)
            "livejson_dash_order": self.dash_order,
            # profils de disposition de la station (JSON échappé pour un attribut HTML)
            "livejson_dash_profiles": html.escape(json.dumps(self.dash_profiles, ensure_ascii=False, separators=(",", ":")), quote=True),
            "livejson_refresh": self.page_refresh,
            # méthode des tableaux climatologiques (civil / omm), sous-titre des pages climato
            "livejson_climato_method": self.arch["climato_method"],
            # ligne « Sur 1 h · Sur 24 h » du panneau Température ([[mqtt]] temp_deltas)
            "livejson_temp_deltas": self.temp_deltas,
            # fenêtre des graphiques du tableau de bord (heures, [LiveJSON] hours)
            "livejson_hours": self.hours,
            # fuseau horaire de la station (wxtime.js.tmpl), chaîne JSON ou null
            "livejson_tz": json.dumps(self.tz),
            # empreinte du mot de passe admin (null : mode admin non configuré), wxtime.js
            "livejson_admin": json.dumps(self.admin_hash),
            # unités d'affichage par défaut (wxtime.js.tmpl), objet JSON
            "livejson_units": json.dumps(self.display_units, ensure_ascii=True),
            # apparence par défaut (theme.js.tmpl), objet JSON
            "livejson_appearance": json.dumps(self.appearance, ensure_ascii=True),
            "livejson_fc_days": self._fc_days(),
            "livejson_config_inline": _Lazy(lambda: self._dump(self.config()).replace("</", "<\\/")),
            # $livejson_period.p7d, etc.
            "livejson_period": {"p" + name: period(name) for name in PERIODS},
            # langue : script i18n.js, attribut lang des pages, noms des mois, textes échappés
            # pour le HTML ($lt("Contexte", "clé", nom=valeur)), libellés de mesures
            "livejson_i18n": _Lazy(self.L.script),
            "livejson_lang": html.escape(self.L.lang),
            "livejson_months": [html.escape(m) for m in self.L.months],
            "lt": self.L.html,
        }]

    def _dump(self, obj):
        if self.pretty:
            return json.dumps(obj, indent=1, ensure_ascii=True)
        return json.dumps(obj, separators=(",", ":"), ensure_ascii=True)

    @staticmethod
    def _logo(opts):
        """Logo de la station : chemin relatif (ex. img/logo.png) ou adresse http(s)."""
        src = str(opts.get("logo", "") or "").strip()
        if not src:
            return None
        low = src.lower()
        if ":" in low.split("/")[0] and not low.startswith(("http://", "https://")):
            log.error("livejson: logo ignored (address not allowed): %s", src)
            return None
        return {"src": src, "alt": str(opts.get("logo_alt", "") or ""),
                "height": _int(opts.get("logo_height"), 48, 16, 200)}

    # ------------------------------------------------------------------
    def station_label(self):
        if self.station_name:
            return self.station_name
        try:
            return self.generator.stn_info.location or self.L("Common", "Weather station")
        except AttributeError:
            return self.L("Common", "Weather station")

    def hardware_label(self):
        """Sous-titre des pages : modèle de station (weewx.conf [Station]) · weewx."""
        hw = ""
        try:
            hw = self.generator.stn_info.hardware or ""
        except AttributeError:
            pass
        return (hw + " · weewx") if hw else "weewx"

    def template_params(self):
        def esc(p):
            q = {k: (html.escape(str(v)) if isinstance(v, str) else v) for k, v in p.items()}
            q["id_url"] = urllib.parse.quote(p["id"])
            if p["type"] == "group":
                q["members"] = [esc(m) for m in p["members"]]
            return q
        return [esc(p) for p in self.params]

    def _coords(self, section=None):
        """Coordonnées (latitude, longitude) : options de « section » ([[meteogram]],
        [[ensembles]]), sinon de [[forecast]], sinon celles de la station (weewx.conf)."""
        stn = self.generator.stn_info
        lat = _to_float(self.forecast.get("latitude"), getattr(stn, "latitude_f", None))
        lon = _to_float(self.forecast.get("longitude"), getattr(stn, "longitude_f", None))
        if section:
            lat = _to_float(section.get("latitude"), lat)
            lon = _to_float(section.get("longitude"), lon)
        return lat, lon

    def config(self):
        lat, lon = self._coords()
        f, r, sat = self.forecast, self.radar, self.satellite
        fc_models, fc_default = self._fc_models()
        return {
            "stationName": self.station_label(),
            "hardware": self.hardware_label(),
            "logo": self.logo,
            "timezone": self.tz,
            # unités d'affichage par défaut ({grandeur : unité}, [[units]]), lues par nav.js (WXU)
            "units": self.display_units,
            # fenêtre des graphiques et cumuls glissants du tableau de bord (heures)
            "hours": self.hours,
            "latitude": lat,
            "longitude": lon,
            # pages d'archives : archive/day-AAAA-MM-JJ.html, month-…, year-…, climato-…
            "archives": {k: self.arch[k] for k in ("day", "days", "month", "year", "climato", "noaa")},
            # « Soleil et Lune » : almanach weewx (data/astro.json)
            "astro": {"enable": to_bool(self.astro.get("enable", True))},
            # ordre des cadres du tableau de bord défini par l'administrateur (layout.js)
            "dashboard": {"order": self.dash_order},
            # prévisions d'ensemble (menu « Prévisions », page ensembles.html)
            "ensembles": {"enable": to_bool(self.ensembles.get("enable", True))},
            # analyse climatique (menu « Climatologie », page reanalysis.html)
            "reanalysis": {"enable": to_bool(self.reanalysis.get("enable", True))},
            "meteogram": {"enable": to_bool(self.meteogram.get("enable", True))},
            # menu « Éclairs » : carte Blitzortung centrée sur la station (nouvel onglet)
            "lightning": {"enable": to_bool(self.lightning.get("enable", True)),
                          "zoom": _int(self.lightning.get("zoom"), 7, 2, 12)},
            # page « Webcam » : images et vidéos ([[webcam]]), éléments admin compris
            "webcam": self.webcam,
            # menu « À propos » (désactivé par défaut) : page d'information du site
            "about": self.about,
            # pied de page commun à toutes les pages (nav.js) ; station vide : nom de la station
            "footer": dict(self.footer, station=self.footer["station"] or self.station_label()),
            # vigilance météo MeteoAlarm : bandeau du tableau de bord, page vigilance.html
            "meteoalarm": {"enable": self.meteoalarm["enable"], "cache": self.meteoalarm["cache"],
                           "locations": [{"id": l["id"], "title": l["title"]} for l in self.meteoalarm["locations"]]},
            "forecast": {
                "enable": to_bool(f.get("enable", True)),
                # modèle par défaut et modèles de la liste déroulante (identifiant, nom)
                "model": fc_default,
                "models": [{"id": m, "label": self._model_label(m)} for m in fc_models],
                "days": self._fc_days(),
                # durée de validité du cache (secondes), côté weewx et côté navigateur
                "cache": self._forecast_ttl(),
                # pictogramme de chaque jour : calculé à partir des codes horaires (extras.js)
                "symbol": self._fc_symbol(),
                # seuils (mm) de pluie faible / pluie / pluie forte, par heure et par jour
                # (pictogrammes à 1, 2 ou 3 gouttes : prévisions et météogramme)
                "rainLevels": {"hour": self._rain_levels("rain_levels_hour", (0.1, 2.5, 7.5)),
                               "day": self._rain_levels("rain_levels_day", (0.1, 10.0, 30.0))},
            },
            # fond des cartes RainViewer / EUMETSAT (osm, esri, opentopomap, carto + clé)
            "basemap": self.basemap_cfg,
            "radar": {
                "enable": to_bool(r.get("enable", True)),
                # windy (carte Windy.com intégrée) ou rainviewer (animation Leaflet)
                "provider": str(r.get("provider", "windy")).lower(),
                "overlay": r.get("windy_overlay", "radar"),
                "product": r.get("windy_product", "radar"),
                "windyUrl": r.get("windy_url", ""),
                "zoom": _int(r.get("zoom"), 7, 1, 12),
                "frames": _int(r.get("frames"), 13, 2, 13),
                "delay": _int(r.get("frame_delay"), 500, 100, 5000),
            },
            "satellite": {
                "enable": to_bool(sat.get("enable", True)),
                # windy (carte Windy.com intégrée) ou eumetsat (animation Leaflet)
                "provider": str(sat.get("provider", "windy")).lower(),
                "overlay": sat.get("windy_overlay", "satellite"),
                "product": sat.get("windy_product", "satellite"),
                "windyUrl": sat.get("windy_url", ""),
                "url": sat.get("url", "https://view.eumetsat.int/geoserver/wms"),
                "layers": _layers(sat.get("layers", "mtg_fd:ir105_hrfi, mtg_fd:rgb_truecolour"), self.L),
                "zoom": _int(sat.get("zoom"), 5, 1, 12),
                "frames": _int(sat.get("frames"), 12, 2, 36),
                "step": _int(sat.get("step_minutes"), 10, 5, 60),
                "latency": _int(sat.get("latency_minutes"), 30, 0, 240),
                "delay": _int(sat.get("frame_delay"), 400, 100, 5000),
            },
            # paramètres affichés (tableau de bord, pages de détail, menu « Données »)
            "parameters": [self._public_param(p) for p in self.params],
            "mqtt": {
                # false : pas de temps réel ; la page se met à jour à chaque archive weewx
                # (relecture de data/history.json toutes les archivePoll secondes)
                "enable": to_bool(self.mqtt.get("enable", True)),
                "archivePoll": _int(self.mqtt.get("archive_poll"), 60, 15, 3600),
                "url": self.mqtt.get("url", ""),
                "topic": self.mqtt.get("topic", "weather/loop"),
                "username": self.mqtt.get("username", ""),
                "password": self.mqtt.get("password", ""),
                # écarts « Sur 1 h / Sur 24 h » (false : ni affichés, ni clés lues) et clés
                # du paquet MQTT portant la température d'il y a 1 h et 24 h
                "tempDeltas": self.temp_deltas,
                "temp1hKey": self.mqtt.get("temp_1h_key", "OutTemp-1h_C"),
                "temp24hKey": self.mqtt.get("temp_24h_key", "OutTemp-24h_C"),
            },
        }

    def _model_label(self, m):
        """Nom d'un modèle Open-Meteo affiché dans les listes : [LiveJSON] [[model_names]] du
        propriétaire du site, sinon [Texts] [[Models]] (fichier de langue), sinon
        METEOGRAM_MODELS, sinon le nom de la documentation d'Open-Meteo
        (OPEN_METEO_MODEL_NAMES), sinon l'identifiant."""
        if m in self.model_names:
            return self.model_names[m]
        return self.L("Models", m, METEOGRAM_MODELS.get(m) or OPEN_METEO_MODEL_NAMES.get(m, m))

    def _basemap(self):
        """Fond des cartes RainViewer / EUMETSAT : fournisseur et clé (CARTO)."""
        prov = str(self.basemap.get("provider", "osm") or "osm").strip().lower()
        if prov not in BASEMAPS:
            log.error("livejson: [[basemap]] unknown provider '%s' (%s): using osm", prov, ", ".join(BASEMAPS))
            prov = "osm"
        key = str(self.basemap.get("key", "") or "").strip()
        if prov == "carto" and not key:
            log.error("livejson: [[basemap]] provider = carto without key: using osm")
            prov = "osm"
        return {"provider": prov, "key": key}

    @staticmethod
    def _public_param(p):
        q = {k: p[k] for k in ("id", "key", "type", "title", "column", "mqtt", "aggregate",
                               "builtin", "unit", "decimals", "color", "hint", "admin")}
        if p.get("dewpoint"):
            q["dewpoint"] = True
        if p["type"] == "group":
            q["members"] = [LiveJSON._public_param(m) for m in p["members"]]
        return q

    # ------------------------------------------------------------------
    # Prévisions Open-Meteo mises en cache
    # ------------------------------------------------------------------
    def _fc_days(self):
        return _int(self.forecast.get("days"), 7, 1, 16)

    def _forecast_ttl(self):
        return _int(self.forecast.get("cache"), 3600, 60, 86400)

    def _fc_symbol(self):
        """Réglages du pictogramme journalier des prévisions ([[forecast]]) : calculé dans le
        navigateur à partir des codes horaires (symbol = hourly) ou code journalier
        d'Open-Meteo (symbol = open-meteo) ; heures de la journée prises en compte et seuils
        à partir desquels pluie, neige ou orage l'emportent sur la nébulosité."""
        f = self.forecast
        mode = str(f.get("symbol", "hourly") or "hourly").strip().lower()
        if mode not in ("hourly", "open-meteo"):
            log.error("livejson: forecast: unknown symbol = '%s', using hourly", mode)
            mode = "hourly"
        hours = _as_list(f.get("day_hours", "7, 20"))
        start = _int(hours[0] if hours else None, 7, 0, 23)
        end = _int(hours[1] if len(hours) > 1 else None, 20, 0, 23)
        if end < start:
            start, end = 7, 20
        num = lambda k, d, lo, hi: max(lo, min(hi, _to_float(f.get(k), d)))
        return {"mode": mode, "from": start, "to": end,
                "mm": num("precip_mm", 1.0, 0.0, 100.0),
                "hours": _int(f.get("precip_hours"), 3, 1, 24),
                "heavy": num("heavy_mm", 4.0, 0.1, 100.0)}

    def _rain_levels(self, key, default):
        """Trois seuils croissants (mm) de [[forecast]] key, sinon les valeurs par défaut."""
        raw = self.forecast.get(key)
        if raw in (None, ""):
            return list(default)
        vals = [_to_float(x) for x in _as_list(raw)]
        if len(vals) != 3 or None in vals or vals[0] < 0 or vals != sorted(vals):
            log.error("livejson: forecast: invalid %s = '%s' (3 increasing values, mm), "
                      "using %s", key, ", ".join(_as_list(raw)), ", ".join("%g" % v for v in default))
            return list(default)
        return vals

    def _fc_models(self):
        """Modèles des prévisions du tableau de bord ([[forecast]] models, 5 au plus) et
        modèle affiché par défaut (option model, sinon le premier de la liste)."""
        f = self.forecast
        models = []
        for m in _as_list(f.get("models", FORECAST_DEFAULT_MODELS)):
            m = m.lower()
            if not ENSEMBLE_MODEL_RE.match(m):
                log.error("livejson: forecast: model '%s' ignored", m)
            elif m not in models:
                models.append(m)
        default = str(f.get("model", "") or "").strip().lower()
        if default and ENSEMBLE_MODEL_RE.match(default) and default not in models:
            models.insert(0, default)
        models = models[:FORECAST_MAX_MODELS] or ["best_match"]
        return models, (default if default in models else models[0])

    def _fc_fetch(self, model, lat, lon, days, ttl, timeout):
        """Prévisions d'un modèle (cache de « ttl » secondes) -> (données, horodatage, erreur)."""
        params = {
            "latitude": lat, "longitude": lon,
            "daily": ",".join(FORECAST_DAILY), "hourly": ",".join(FORECAST_HOURLY),
            "models": model, "timezone": self.om_tz,
            "forecast_days": min(days, _FORECAST_MAXDAYS.get(model, 99)),
        }
        url = OPEN_METEO_URL + "?" + urllib.parse.urlencode(params)
        now = time.time()
        cached = _FORECAST_CACHE.get(url)
        if cached is not None and now - cached[0] < ttl:
            return cached[1], cached[0], None
        if now - _FORECAST_FAIL.get(url, 0) < min(ttl, FORECAST_RETRY):
            err = self.L("Errors", "retrying after a recent failure")
        else:
            data, err, _reason, maxdays = _om_fetch(url, timeout)
            if data is not None:
                _FORECAST_CACHE[url] = (now, data)
                _FORECAST_FAIL.pop(url, None)
                log.debug("livejson: Open-Meteo forecast (%s) downloaded", model)
                return data, now, None
            # échéance refusée (« … range 0 to 4 … ») : limite retenue, nouvel essai
            if maxdays and model not in _FORECAST_MAXDAYS and maxdays < days:
                _FORECAST_MAXDAYS[model] = maxdays
                log.info("livejson: forecast %s: range limited to %s days", model, maxdays)
                return self._fc_fetch(model, lat, lon, days, ttl, timeout)
            _FORECAST_FAIL[url] = now
            log.error("livejson: Open-Meteo download failed (%s): %s", model, err)
        if cached is not None:
            return cached[1], cached[0], err           # copie précédente conservée
        return None, None, err

    def forecast_data(self):
        """Prévisions Open-Meteo de chaque modèle de [[forecast]] models, téléchargées au plus
        une fois par période de cache (1 h par défaut) et publiées dans data/forecast.json :
        les visiteurs lisent ce fichier (et y choisissent le modèle) au lieu d'interroger
        Open-Meteo chacun de leur côté."""
        f = self.forecast
        if not to_bool(f.get("enable", True)):
            return {"error": self.L("Errors", "forecasts disabled")}
        lat, lon = self._coords()
        if lat is None or lon is None:
            return {"error": self.L("Errors", "station coordinates unknown")}
        models, default = self._fc_models()
        ttl = self._forecast_ttl()
        days = self._fc_days()
        timeout = _int(f.get("timeout"), 15, 2, 60)
        # entrées du cache des modèles retirés de la configuration : supprimées
        for key in [k for k in _FORECAST_CACHE
                    if dict(urllib.parse.parse_qsl(k.split("?", 1)[-1])).get("models") not in models]:
            _FORECAST_CACHE.pop(key, None)
        out = []
        for m in models:
            data, fetched, err = self._fc_fetch(m, lat, lon, days, ttl, timeout)
            item = {"id": m, "label": self._model_label(m)}
            if data is None:
                item["error"] = err or self.L("Errors", "forecasts unavailable")
            else:
                item.update(fetched=int(fetched), expires=int(fetched + ttl), daily=data.get("daily"),
                            hourly=data.get("hourly"), utc_offset_seconds=data.get("utc_offset_seconds"))
                if err:
                    item["stale"] = True          # données de la période précédente, conservées
                    item["warning"] = err
            out.append(item)
        res = {"source": "open-meteo", "default": default, "cache": ttl, "models": out}
        # compatibilité (pages plus anciennes) : modèle par défaut au premier niveau
        first = next((x for x in out if x["id"] == default and "daily" in x), None) or \
            next((x for x in out if "daily" in x), None)
        if first:
            res.update(model=first["id"], fetched=first["fetched"], expires=first["expires"],
                       daily=first["daily"], hourly=first["hourly"],
                       utc_offset_seconds=first["utc_offset_seconds"])
        return res

    # ------------------------------------------------------------------
    # Prévisions d'ensemble Open-Meteo (data/ensembles.json, page ensembles.html).
    # weewx publie les membres bruts (échantillonnés) et les valeurs journalières de chaque
    # membre ; le navigateur calcule moyennes, percentiles et probabilités selon
    # les modèles cochés et l'horizon choisi.
    # ------------------------------------------------------------------
    def _ens_options(self):
        e = self.ensembles
        models = []
        for m in _as_list(e.get("models", ENSEMBLE_DEFAULT_MODELS)):
            m = m.lower()
            if m in ENSEMBLE_ALIASES:
                log.info("livejson: ensembles: model %s -> %s (Open-Meteo identifier)", m, ENSEMBLE_ALIASES[m])
                m = ENSEMBLE_ALIASES[m]
            models.append(m)
        bad = [m for m in models if not ENSEMBLE_MODEL_RE.match(m)]
        if bad:
            log.error("livejson: ensembles: model(s) ignored: %s", ", ".join(bad))
        models = [m for i, m in enumerate(models) if ENSEMBLE_MODEL_RE.match(m) and m not in models[:i]]
        step = _int(e.get("step"), 1, 1, 6)
        if 24 % step:
            step = 1
        # valeurs invalides (texte, 0) écartées avant de borner à 1-35 jours
        horizons = sorted({min(35, h) for h in (_int(x, 0) for x in _as_list(e.get("horizons", "3, 7, 10, 16"))) if h > 0})
        return {
            "enable": to_bool(e.get("enable", True)),
            "models": models,
            "days": _int(e.get("days"), 16, 1, 35),
            "step": step,                                   # heures entre deux points
            "cache": _int(e.get("cache"), 10800, 1800, 86400),
            "timeout": _int(e.get("timeout"), 30, 5, 120),
            "horizons": horizons or [3, 7, 10, 16],
            "horizon": _int(e.get("default_horizon"), 10, 1, 35),
            # mm : pluie « mesurable » (risque de pluie)
            "threshold": max(0.0, _to_float(e.get("rain_threshold"), RAIN_DAY_MM)),
        }

    def _ens_fetch(self, model, lat, lon, days, o):
        """Réponse Open-Meteo d'un modèle (cache de o['cache'] secondes). -> (données,
        horodatage, erreur)."""
        # forecast_days ne doit pas dépasser l'échéance du modèle (sinon : erreur 400)
        mdays = ENSEMBLE_MODELS.get(model, (0, 0, 0, days))[3]
        fdays = max(1, min(days, int(math.ceil(mdays)), _ENS_MAXDAYS.get(model, 99)))
        params = {
            "latitude": lat, "longitude": lon, "models": model,
            "hourly": ",".join(v for _k, v, _d in ENSEMBLE_VARS if v not in _ENS_SKIPVARS.get(model, ())),
            "timezone": self.om_tz, "timeformat": "unixtime",
            "forecast_days": fdays,
        }
        key = urllib.parse.urlencode(params)
        now = time.time()
        cached = _ENS_CACHE.get(model)
        if cached and cached[0] == key and now - cached[1] < o["cache"]:
            return cached[2], cached[1], None
        if now - _ENS_FAIL.get(model, 0) < min(o["cache"], FORECAST_RETRY):
            err = self.L("Errors", "retrying after a recent failure")
        else:
            data, err, reason, maxdays = _om_fetch(ENSEMBLE_URL + "?" + key, o["timeout"])
            if data is not None:
                _ENS_CACHE[model] = (key, now, data)
                _ENS_FAIL.pop(model, None)
                log.debug("livejson: ensemble %s downloaded", model)
                return data, now, None
            # échéance refusée (« … allowed range 0 to 15 … ») : limite retenue et nouvel
            # essai immédiat
            if maxdays is not None and maxdays < fdays and model not in _ENS_MAXDAYS:
                _ENS_MAXDAYS[model] = max(1, maxdays)
                log.info("livejson: ensemble %s: range limited to %s days", model, _ENS_MAXDAYS[model])
                return self._ens_fetch(model, lat, lon, days, o)
            # variable refusée pour ce modèle (nommée dans la raison, erreur 400) : retirée,
            # nouvel essai
            skip = _ENS_SKIPVARS.setdefault(model, set())
            bad = [v for _k, v, _d in ENSEMBLE_VARS if v not in skip and re.search(r"\b%s\b" % v, reason)]
            if err.startswith("HTTP 400") and bad and len(skip) + len(bad) < len(ENSEMBLE_VARS):
                skip.update(bad)
                log.warning("livejson: ensemble %s : variable(s) non disponible(s) : %s", model, ", ".join(bad))
                return self._ens_fetch(model, lat, lon, days, o)
            _ENS_FAIL[model] = now
            log.error("livejson: ensemble %s download failed: %s", model, err)
        if cached and cached[0] == key:
            return cached[2], cached[1], err            # données précédentes conservées
        return None, None, err

    @staticmethod
    def _ens_members(hourly, var, model):
        """Membres d'une variable : [contrôle, membre 1, …] (listes horaires)."""
        # suffixe de modèle éventuel (nom du domaine Open-Meteo, pas forcément l'identifiant demandé)
        rx = re.compile(r"^%s(?:_member(\d+))?(?:_[a-z][a-z0-9_]*)?$" % re.escape(var))
        found = []
        for k, v in hourly.items():
            m = rx.match(k)
            if m and isinstance(v, list):
                found.append((int(m.group(1) or 0), v))
        found.sort(key=lambda x: x[0])
        # membres entièrement vides (variable non fournie par ce modèle) : ignorés
        return [v for _, v in found if any(x is not None for x in v)]

    def _ens_process(self, data, model, o):
        hourly = data.get("hourly") or {}
        times = hourly.get("time") or []
        if not times:
            return {"error": self.L("Errors", "empty response")}
        now = time.time()
        i0 = next((i for i, t in enumerate(times) if t >= now - now % 3600), None)
        if i0 is None:
            return {"error": self.L("Errors", "outdated forecast")}
        st = o["step"]
        mem = {k: self._ens_members(hourly, var, model) for k, var, _d in ENSEMBLE_VARS}
        dec = {k: d for k, _v, d in ENSEMBLE_VARS}

        def rnd(v, d):
            return None if v is None else round(v, d)

        # séries échantillonnées (température à 2 m, 850 et 500 hPa, vent, pression) à partir
        # de l'heure en cours ; série absente si le modèle ne fournit pas la variable
        series, nmax = {}, 0
        for k in ("temp", "t850", "t500", "wind", "press"):
            rows = []
            for arr in mem[k]:
                row = []
                for a in range(i0, len(times), st):
                    v = arr[a] if a < len(arr) else None
                    if v is None:            # pas du modèle > 1 h : valeur voisine
                        v = next((arr[j] for j in range(a, min(a + st, len(arr))) if arr[j] is not None), None)
                    row.append(rnd(v, dec[k]))
                while row and row[-1] is None:
                    row.pop()
                rows.append(row)
            if rows and any(rows):
                n = max(len(r) for r in rows)
                series[k] = rows
                nmax = max(nmax, n)

        # valeurs journalières de chaque membre (jour local de la station, dès aujourd'hui)
        days, order = {}, []
        today = datetime.date.today()
        for i, t in enumerate(times):
            d = datetime.date.fromtimestamp(t)
            if d < today:
                continue
            if d not in days:
                days[d] = []
                order.append(d)
            days[d].append(i)

        def covered(arr, idx):
            """Indices utiles si la journée est couverte : au moins 4 valeurs, dont une avant
            6 h et une après 18 h (modèles au pas de 6 h compris)."""
            ok = [i for i in idx if i < len(arr) and arr[i] is not None]
            if len(ok) < 4:
                return None
            h0 = time.localtime(times[ok[0]]).tm_hour
            h1 = time.localtime(times[ok[-1]]).tm_hour
            return ok if h0 < 6 and h1 >= 18 else None

        daily = {"tmax": [], "tmin": [], "rain": [], "wind": [], "press": []}
        for arr in mem["temp"]:
            mx, mn = [], []
            for d in order:
                ok = covered(arr, days[d])
                mx.append(rnd(max(arr[i] for i in ok), 1) if ok else None)
                mn.append(rnd(min(arr[i] for i in ok), 1) if ok else None)
            daily["tmax"].append(mx)
            daily["tmin"].append(mn)
        for key, fn in (("rain", sum), ("wind", max), ("press", lambda v: sum(v) / len(v))):
            for arr in mem[key]:
                row = []
                for d in order:
                    ok = covered(arr, days[d])
                    row.append(rnd(fn([arr[i] for i in ok]), 1) if ok else None)
                daily[key].append(row)
        # jours sans aucune valeur en fin de prévision : retirés
        nd = len(order)
        while nd and not any(r[nd - 1] is not None for rows in daily.values() for r in rows if len(r) >= nd):
            nd -= 1
        daily = {k: [r[:nd] for r in rows] for k, rows in daily.items()}
        return {
            "t0": int(times[i0]), "step": st * 3600, "n": nmax,
            "members": max([len(v) for v in mem.values()] or [0]),
            "series": series,
            "daily": dict(daily, dates=[d.isoformat() for d in order[:nd]]),
        }

    # ------------------------------------------------------------------
    # Météogramme (data/meteogram.json, page meteogram.html)
    # ------------------------------------------------------------------
    def _mg_models(self):
        """Modèles du météogramme ([[meteogram]] models, 5 au plus) et modèle affiché par
        défaut (option model, sinon le premier de la liste)."""
        g = self.meteogram
        models = []
        for m in _as_list(g.get("models", METEOGRAM_DEFAULT_MODELS)):
            m = m.lower()
            if not ENSEMBLE_MODEL_RE.match(m):
                log.error("livejson: meteogram: model '%s' ignored", m)
            elif m not in models:
                models.append(m)
        default = str(g.get("model", "") or "").strip().lower()
        if default and ENSEMBLE_MODEL_RE.match(default) and default not in models:
            models.insert(0, default)
        models = models[:METEOGRAM_MAX_MODELS] or ["icon_seamless"]
        return models, (default if default in models else models[0])

    def meteogram_data(self):
        """Prévision horaire de chaque modèle du météogramme depuis l'heure en cours : valeurs
        au sol et, pour chaque niveau de pression, altitude, température, nébulosité et
        vent ; le navigateur dessine les coupes en altitude et propose le choix du modèle."""
        g = self.meteogram
        if not to_bool(g.get("enable", True)):
            return {"error": self.L("Errors", "meteogram disabled")}
        lat, lon = self._coords(g)
        if lat is None or lon is None:
            return {"error": self.L("Errors", "station coordinates unknown")}
        models, default = self._mg_models()
        days = _int(g.get("days"), 4, 1, 16)
        ttl = _int(g.get("cache"), 3600, 600, 86400)
        timeout = _int(g.get("timeout"), 30, 5, 120)
        # entrées du cache des modèles retirés de la configuration : supprimées
        for key in [k for k in _MG_CACHE if dict(urllib.parse.parse_qsl(k)).get("models") not in models]:
            _MG_CACHE.pop(key, None)
        out = [dict(self._mg_model(m, lat, lon, days, ttl, timeout), id=m, label=self._model_label(m))
               for m in models]
        return {
            "version": VERSION, "generated": int(time.time()), "source": "open-meteo",
            "latitude": lat, "longitude": lon, "cache": ttl, "default": default,
            "units": {"temp": "°C", "rain": "mm", "snow": "cm", "wind": "km/h", "z": "m"},
            # sommets des panneaux (m) ; top_humidity : ancien nom de top_clouds (avant 1.68)
            "top": {"clouds": _int(g.get("top_clouds", g.get("top_humidity")), 12000, 3000, 16000),
                    "temperature": _int(g.get("top_temperature"), 4500, 1500, 12000)},
            "models": out,
        }

    def _mg_model(self, model, lat, lon, days, ttl, timeout):
        """Prévision d'un modèle (cache de « ttl » secondes) ; {"error": …} si indisponible."""
        hourly = list(METEOGRAM_SURFACE) + ["%s_%dhPa" % (v, p) for p in METEOGRAM_LEVELS for _k, v, _d in METEOGRAM_LVARS]
        params = {"latitude": lat, "longitude": lon, "models": model, "hourly": ",".join(hourly),
                  "timezone": self.om_tz, "timeformat": "unixtime",
                  "forecast_days": min(days, _MG_MAXDAYS.get(model, 99))}
        key = urllib.parse.urlencode(params)
        now = time.time()
        cached = _MG_CACHE.get(key)
        err = None
        if cached is None or now - cached[0] >= ttl:
            if now - _MG_FAIL.get(key, 0) < min(ttl, FORECAST_RETRY):
                err = self.L("Errors", "retrying after a recent failure")
            else:
                data, err, _reason, maxdays = _om_fetch(OPEN_METEO_URL + "?" + key, timeout)
                if data is not None:
                    cached = (now, data)
                    _MG_CACHE[key] = cached
                    _MG_FAIL.pop(key, None)
                # échéance refusée (« … range 0 to 4 … ») : limite retenue, nouvel essai
                elif maxdays and model not in _MG_MAXDAYS and maxdays < days:
                    _MG_MAXDAYS[model] = maxdays
                    log.info("livejson: meteogram %s: range limited to %s days", model, maxdays)
                    return self._mg_model(model, lat, lon, days, ttl, timeout)
                else:
                    _MG_FAIL[key] = now
                    log.error("livejson: meteogram download failed (%s): %s", model, err)
        if cached is None:
            return {"error": err or self.L("Errors", "forecast unavailable")}
        fetched, data = cached
        h = data.get("hourly") or {}
        times = h.get("time") or []
        i0 = next((i for i, t in enumerate(times) if t >= now - now % 3600), len(times))
        n = len(times) - i0
        if n <= 0:
            return {"error": self.L("Errors", "empty or outdated forecast")}

        def col(name, dec):
            a = (h.get(name) or [])[i0:]
            a = a + [None] * (n - len(a))
            return [None if v is None else (round(v, dec) if dec else int(round(v))) for v in a]

        sdec = {"temperature_2m": 1, "relative_humidity_2m": 0, "precipitation": 1, "showers": 1,
                "snowfall": 1, "snow_depth": 2, "weather_code": 0, "cloud_cover": 0, "wind_speed_10m": 0,
                "wind_direction_10m": 0, "wind_gusts_10m": 0, "is_day": 0, "freezing_level_height": 0}
        surface = {k: col(k, d) for k, d in sdec.items()}
        levels = []
        for p in METEOGRAM_LEVELS:
            lv = {k: col("%s_%dhPa" % (v, p), d) for k, v, d in METEOGRAM_LVARS}
            if any(x is not None for x in lv["z"]) and any(x is not None for x in lv["t"]):
                lv["p"] = p
                levels.append(lv)
        out = {
            "elevation": data.get("elevation"), "fetched": int(fetched),
            "t0": int(times[i0]), "n": n, "surface": surface, "levels": levels,
        }
        if err:
            out["stale"] = True
            out["warning"] = err
        return out

    # ------------------------------------------------------------------
    # Vigilance météo (data/warnings.json, bandeau du tableau de bord et page
    # vigilance.html) : MeteoAlarm (Europe), NWS (États-Unis), ECCC (Canada)
    # ------------------------------------------------------------------
    def _alert_feed(self, url, fetch, label):
        """Téléchargement d'une source d'alertes, cache de [[meteoalarm]] cache secondes
        (clé = URL) -> (données, horodatage, erreur ; copie précédente conservée en cas d'échec)."""
        o = self.meteoalarm
        now = time.time()
        cached = _MA_CACHE.get(url)
        if cached is not None and now - cached[0] < o["cache"]:
            return cached[1], cached[0], None
        if now - _MA_FAIL.get(url, 0) < o["cache"]:
            err = self.L("Errors", "retrying after a recent failure")
        else:
            data, err = fetch(url, o["timeout"])
            if data is not None:
                _MA_CACHE[url] = (now, data)
                _MA_FAIL.pop(url, None)
                log.debug("livejson: %s alerts downloaded", label)
                return data, now, None
            _MA_FAIL[url] = now
            log.error("livejson: %s alerts download failed: %s", label, err)
        if cached is not None:
            return cached[1], cached[0], err
        return None, None, err

    def _ma_info(self, infos):
        """Bloc d'informations dans la langue des pages, sinon en anglais, sinon le premier."""
        lang = (self.L.lang or "en").lower()
        for pref in (lang, "en"):
            for i in infos:
                if str(i.get("language", "")).lower().split("-")[0] == pref:
                    return i
        return infos[0]

    @staticmethod
    def _warning(level, typ, **kw):
        w = {"level": level, "type": typ, "type_id": METEOALARM_TYPES.get(typ, "other"),
             "event": "", "headline": "", "description": "", "instruction": "", "onset": None,
             "expires": None, "sent": None, "areas": [], "sender": "", "web": "", "language": "",
             "severity": "", "certainty": "", "urgency": "", "msgType": "", "identifier": ""}
        w.update({k: v for k, v in kw.items() if v is not None})
        return w

    def _meteoalarm_warnings(self, data, loc, now):
        o = self.meteoalarm
        alerts = [w.get("alert") for w in data["warnings"] if isinstance(w, dict) and isinstance(w.get("alert"), dict)]
        # alertes remplacées (mise à jour ou annulation) : identifiants cités dans « references »
        replaced = set()
        for a in alerts:
            for ref in str(a.get("references", "") or "").split():
                parts = ref.split(",")
                if len(parts) >= 2:
                    replaced.add(parts[1])
        found = []
        for a in alerts:
            infos = [i for i in (a.get("info") or []) if isinstance(i, dict)]
            if not infos or a.get("identifier") in replaced:
                continue
            if str(a.get("status", "Actual")).lower() != "actual" or str(a.get("msgType", "")).lower() == "cancel":
                continue
            level, typ = _ma_level_type(infos)
            if level < o["min_level"]:
                continue
            info = self._ma_info(infos)
            expires = _ma_time(info.get("expires"))
            if expires is not None and expires <= now:
                continue
            areas = [ar for i in infos for ar in (i.get("area") or []) if isinstance(ar, dict)]
            hit = [ar for ar in areas if _ma_area_match(loc, ar)]
            if not hit:
                continue
            names = []
            for ar in hit:
                n = str(ar.get("areaDesc", "")).strip()
                if n and n not in names:
                    names.append(n)
            found.append(self._warning(
                level, typ, event=str(info.get("event", "") or ""),
                headline=str(info.get("headline", "") or ""),
                description=str(info.get("description", "") or ""),
                instruction=str(info.get("instruction", "") or ""),
                onset=_ma_time(info.get("onset")) or _ma_time(info.get("effective")) or _ma_time(a.get("sent")),
                expires=expires, sent=_ma_time(a.get("sent")), areas=names,
                sender=str(info.get("senderName", "") or a.get("sender", "") or ""),
                web=str(info.get("web", "") or ""), language=str(info.get("language", "") or ""),
                severity=str(info.get("severity", "") or ""), certainty=str(info.get("certainty", "") or ""),
                urgency=str(info.get("urgency", "") or ""), msgType=str(a.get("msgType", "") or ""),
                identifier=str(a.get("identifier", "") or "")))
        return found

    def _nws_warnings(self, data, now):
        """Alertes NWS (déjà limitées au point ou aux zones demandés par la requête)."""
        o = self.meteoalarm
        props = [f.get("properties") for f in data["features"] if isinstance(f, dict) and isinstance(f.get("properties"), dict)]
        replaced = set()
        for p in props:
            for r in p.get("references") or []:
                if isinstance(r, dict) and r.get("identifier"):
                    replaced.add(str(r["identifier"]))
        found = []
        for p in props:
            pid = str(p.get("id", "") or "")
            if pid in replaced or str(p.get("status", "Actual")) != "Actual" or str(p.get("messageType", "")) == "Cancel":
                continue
            ends = _ma_time(p.get("ends")) or _ma_time(p.get("expires"))
            if ends is not None and ends <= now:
                continue
            event = str(p.get("event", "") or "")
            level = _nws_level(event, p.get("severity"))
            if level < o["min_level"]:
                continue
            prm = p.get("parameters") or {}
            head = prm.get("NWSheadline") if isinstance(prm, dict) else None
            head = head[0] if isinstance(head, list) and head else str(p.get("headline", "") or "")
            areas = [a.strip() for a in str(p.get("areaDesc", "") or "").split(";") if a.strip()]
            found.append(self._warning(
                level, _type_from_names([event.lower()]), event=event, headline=str(head or ""),
                description=_nws_text(p.get("description")), instruction=_nws_text(p.get("instruction")),
                onset=_ma_time(p.get("onset")) or _ma_time(p.get("effective")) or _ma_time(p.get("sent")),
                expires=ends, sent=_ma_time(p.get("sent")), areas=areas,
                sender=str(p.get("senderName", "") or "NWS"), web=str(p.get("web", "") or "https://www.weather.gov"),
                language="en-US", severity=str(p.get("severity", "") or ""),
                certainty=str(p.get("certainty", "") or ""), urgency=str(p.get("urgency", "") or ""),
                msgType=str(p.get("messageType", "") or ""), identifier=pid))
        return found

    def _eccc_warnings(self, data, point, now):
        """Alertes ECCC : une entité par région d'alerte ; régions contenant le point du lieu,
        regroupées par alerte (texte le plus récent)."""
        o = self.meteoalarm
        fr = (self.L.lang or "en").lower() == "fr"
        sfx = "fr" if fr else "en"
        best = {}
        for f in data["features"]:
            if not isinstance(f, dict) or not isinstance(f.get("properties"), dict):
                continue
            p = f["properties"]
            if str(p.get("status_en", "") or "").strip().lower() in ("ended", "cancelled", "canceled"):
                continue
            rings = _geojson_rings(f.get("geometry"))
            if point and rings and not any(_point_in_poly(point[0], point[1], r) for r in rings):
                continue
            colour = str(p.get("risk_colour_en", "") or "").strip().lower()
            level = ECCC_LEVEL.get(colour) or (2 if str(p.get("alert_type", "")).lower() == "warning" else 1)
            if level < o["min_level"]:
                continue
            expires = _ma_time(p.get("event_end_datetime")) or _ma_time(p.get("expiration_datetime"))
            if expires is not None and expires <= now:
                continue
            fid = str(f.get("id", "") or "")
            key = fid.rsplit("_", 1)[0] if "_" in fid else (str(p.get("alert_code", "")), str(p.get("publication_datetime", "")))
            sent = _ma_time(p.get("publication_datetime"))
            prev = best.get(key)
            if prev is not None and (prev["sent"] or 0) > (sent or 0):
                if p.get("feature_name_" + sfx) and p.get("feature_name_" + sfx) not in prev["areas"]:
                    prev["areas"].append(str(p.get("feature_name_" + sfx)))
                continue
            areas = list(prev["areas"]) if prev else []
            name = str(p.get("feature_name_" + sfx, "") or "")
            if name and name not in areas:
                areas.append(name)
            best[key] = self._warning(
                level, _type_from_names([str(p.get("alert_name_en", "") or "").lower()]),
                event=_cap_first(p.get("alert_name_" + sfx)),
                description=str(p.get("alert_text_" + sfx, "") or "").replace("\r\n", "\n").strip(),
                onset=_ma_time(p.get("validity_datetime")) or sent, expires=expires, sent=sent, areas=areas,
                sender="Environnement et Changement climatique Canada" if fr else "Environment and Climate Change Canada",
                web="https://meteo.gc.ca/warnings/index_f.html" if fr else "https://weather.gc.ca/warnings/index_e.html",
                language="fr-CA" if fr else "en-CA", severity=str(p.get("impact_" + sfx, "") or ""),
                certainty=str(p.get("confidence_" + sfx, "") or ""), msgType=str(p.get("status_" + sfx, "") or ""),
                identifier=str(key if isinstance(key, str) else fid))
        return list(best.values())

    def warnings_data(self):
        """Avertissements en cours ou à venir (niveau ≥ min_level, non expirés, ni annulés, ni
        remplacés par une mise à jour) pour chaque lieu de [[meteoalarm]] (sources MeteoAlarm,
        NWS, ECCC)."""
        o = self.meteoalarm
        if not o["enable"]:
            return {"enable": False}
        now = time.time()
        st_lat, st_lon = self._coords()
        out = []
        for loc in o["locations"]:
            src = loc["source"]
            point = loc["point"] or ((st_lat, st_lon) if st_lat is not None and st_lon is not None else None)
            item = {"id": loc["id"], "title": loc["title"], "country": loc["country"], "source": src}
            if src == "meteoalarm":
                if not (loc["regions"] or loc["areas"] or loc["point"]) and point:
                    loc = dict(loc, point=point)     # coordonnées de la station
                url = METEOALARM_URL % urllib.parse.quote(loc["country"])
                data, fetched, err = self._alert_feed(url, _ma_fetch, "MeteoAlarm (%s)" % loc["country"])
                conv = (lambda d: self._meteoalarm_warnings(d, loc, now))
            elif src == "nws":
                if loc["regions"]:
                    q = {"zone": ",".join(sorted(loc["regions"]))}
                elif point:
                    q = {"point": "%.4f,%.4f" % point}
                else:
                    q = None
                if q is None:
                    data, fetched, err = None, None, self.L("Errors", "station coordinates unknown")
                else:
                    data, fetched, err = self._alert_feed(NWS_URL + "?" + urllib.parse.urlencode(q),
                                                          lambda u, t: _json_fetch(u, t, "application/geo+json"), "NWS")
                conv = (lambda d: self._nws_warnings(d, now))
            else:   # eccc
                if not point:
                    data, fetched, err = None, None, self.L("Errors", "station coordinates unknown")
                else:
                    lat, lon = point
                    q = {"f": "json", "limit": "500",
                         "bbox": "%.3f,%.3f,%.3f,%.3f" % (lon - 0.02, lat - 0.02, lon + 0.02, lat + 0.02)}
                    data, fetched, err = self._alert_feed(ECCC_URL + "?" + urllib.parse.urlencode(q), _json_fetch, "ECCC")
                conv = (lambda d: self._eccc_warnings(d, point, now))
            if data is None:
                item["error"] = err or self.L("Common", "unavailable")
                out.append(item)
                continue
            item["fetched"] = int(fetched)
            if err:
                item["stale"] = True
                item["warning"] = err
            try:
                found = conv(data)
            except Exception as e:
                log.error("livejson: %s alerts (%s): unexpected data: %s", src, loc["id"], e)
                item["error"] = self.L("Errors", "unexpected data")
                out.append(item)
                continue
            seen, uniq = set(), []
            for w in found:
                key = (w["level"], w["type"], w["onset"], w["expires"], w["event"])
                if key not in seen:
                    seen.add(key)
                    uniq.append(w)
            uniq.sort(key=lambda w: (-w["level"], w["onset"] or 0, w["type"]))
            item["warnings"] = uniq
            out.append(item)
        return {"enable": True, "version": VERSION, "generated": int(now), "source": "meteoalarm",
                "sources": sorted({l["source"] for l in o["locations"]}),
                "cache": o["cache"], "min_level": o["min_level"], "locations": out}

    def _ra_cache_file(self, lat, lon, model, start):
        """Fichier de cache de la réanalyse : option cache_dir, sinon dossier de la base
        SQLite de weewx (SQLITE_ROOT), sinon dossier temporaire."""
        d = self.reanalysis.get("cache_dir")
        if not d:
            cd = getattr(self.generator, "config_dict", {}) or {}
            root = cd.get("WEEWX_ROOT", "")
            sq = (cd.get("DatabaseTypes", {}) or {}).get("SQLite", {}) or {}
            d = os.path.join(root, sq.get("SQLITE_ROOT", "archive")) if root else ""
        if not d or not os.path.isdir(d):
            import tempfile
            d = tempfile.gettempdir()
        key = "%.3f_%.3f_%s_%s" % (lat, lon, model, start)
        return os.path.join(d, "weewx-live-reanalysis-%s.json" % hashlib.sha1(key.encode()).hexdigest()[:10])

    def _ra_fetch(self, lat, lon, model, d1, d2, timeout):
        params = {"latitude": lat, "longitude": lon, "start_date": d1.isoformat(), "end_date": d2.isoformat(),
                  "daily": "temperature_2m_mean,precipitation_sum", "timezone": self.om_tz}
        if model and model != "best_match":
            params["models"] = model
        data, err, _reason, _m = _om_fetch(REANALYSIS_URL + "?" + urllib.parse.urlencode(params), timeout)
        if data is None:
            return None, err
        dl = data.get("daily") or {}
        times = dl.get("time") or []
        tv = dl.get("temperature_2m_mean") or []; pv = dl.get("precipitation_sum") or []
        out = {}
        for i, t in enumerate(times):
            out[str(t)[:10]] = (tv[i] if i < len(tv) else None, pv[i] if i < len(pv) else None)
        return {"elevation": data.get("elevation"), "days": out}, None

    def reanalysis_data(self):
        """Analyse climatique (réanalyse ERA5 par défaut) : statistiques calculées sur les valeurs
        journalières depuis « start_year », comparées aux normales (normal_start à
        normal_end) ; historique gardé sur disque, fin de série relue toutes les « cache » s."""
        g = self.reanalysis
        if not to_bool(g.get("enable", True)):
            return {"error": self.L("Errors", "climate analysis disabled")}
        lat, lon = self._coords(g)
        if lat is None or lon is None:
            return {"error": self.L("Errors", "station coordinates unknown")}
        model = str(g.get("model", "era5") or "era5").strip()
        y0 = _int(g.get("start_year"), 1940, 1940, 2100)
        ttl = _int(g.get("cache"), 21600, 3600, 30 * 86400)
        timeout = _int(g.get("timeout"), 120, 10, 600)
        refresh = _int(g.get("refresh_days"), 400, 30, 3660)
        normal = (_int(g.get("normal_start"), 1991, 1940, 2100), _int(g.get("normal_end"), 2020, 1940, 2100))
        path = self._ra_cache_file(lat, lon, model, y0)
        c = _RA_CACHE.get(path)
        if c is None:
            try:
                with open(path, encoding="utf-8") as f:
                    c = json.load(f)
                c["days"] = {k: tuple(v) for k, v in c["days"].items()}
            except Exception:
                c = None
        now = time.time()
        today = datetime.date.today()
        warn = None
        if c is None or now - c.get("fetched", 0) >= ttl:
            if now - _RA_FAIL.get(path, 0) < min(ttl, FORECAST_RETRY):
                warn = self.L("Errors", "retrying after a recent failure")
            else:
                full = c is None
                d1 = datetime.date(y0, 1, 1) if full else max(datetime.date(y0, 1, 1), today - datetime.timedelta(refresh))
                res, err = self._ra_fetch(lat, lon, model, d1, today, timeout)
                if res is None:
                    _RA_FAIL[path] = now
                    warn = err
                    log.error("livejson: reanalysis (%s): download failed: %s", model, err)
                else:
                    _RA_FAIL.pop(path, None)
                    days = dict(c["days"]) if c else {}
                    # valeurs absentes (fin de série pas encore publiée) : anciennes valeurs gardées
                    for k, v in res["days"].items():
                        if v[0] is not None or v[1] is not None or k not in days:
                            days[k] = v
                    c = {"fetched": now, "full": c.get("full", now) if c else now, "elevation": res["elevation"],
                         "model": model, "days": days}
                    try:
                        tmp = path + ".tmp"
                        with open(tmp, "w", encoding="utf-8") as f:
                            json.dump(dict(c, days={k: list(v) for k, v in days.items()}), f, separators=(",", ":"))
                        os.replace(tmp, path)
                    except Exception as e:
                        log.error("livejson: reanalysis cache not saved (%s): %s", path, e)
        if c is None:
            return {"error": warn or self.L("Errors", "climate analysis unavailable")}
        _RA_CACHE[path] = c
        keys = sorted(c["days"])
        start = datetime.date.fromisoformat(keys[0])
        n = (datetime.date.fromisoformat(keys[-1]) - start).days + 1
        temps, rains = [None] * n, [None] * n
        for k, (tv, pv) in c["days"].items():
            i = (datetime.date.fromisoformat(k) - start).days
            temps[i], rains[i] = tv, pv
        out = _ra_stats(start, temps, rains, normal)
        if out.get("error"):
            return {"error": self.L("Errors", out["error"])}
        out.update({"version": VERSION, "generated": int(now), "fetched": int(c["fetched"]),
                    "source": "open-meteo", "model": model, "latitude": lat, "longitude": lon,
                    "elevation": c.get("elevation"), "cache": ttl})
        if warn:
            out["stale"] = True
            out["warning"] = warn
        return out

    def ensembles_data(self):
        """Prévisions d'ensemble de chaque modèle configuré ([LiveJSON] [[ensembles]])."""
        t1 = time.time()
        o = self._ens_options()
        if not o["enable"]:
            return {"error": self.L("Errors", "ensemble forecasts disabled")}
        lat, lon = self._coords(self.ensembles)
        if lat is None or lon is None:
            return {"error": self.L("Errors", "station coordinates unknown")}
        if not o["models"]:
            return {"error": self.L("Errors", "no model configured")}
        models = []
        for m in o["models"]:
            name = OPEN_METEO_MODEL_NAMES.get(m, m)
            # modèle inconnu de l'extension : nom de la documentation d'Open-Meteo, bouton court
            short, label, origin, _d = ENSEMBLE_MODELS.get(
                m, (name if len(name) <= 12 else m.upper()[:8], name, "", o["days"]))
            # pays d'origine et suffixe « (AI) » des modèles d'IA traduits ([[Models]])
            label = self.model_names.get(m) or label.replace("(AI)", self.L("Models", "(AI)"))
            info = {"id": m, "short": short, "label": label, "origin": self.L("Models", origin) if origin else ""}
            data, fetched, err = self._ens_fetch(m, lat, lon, o["days"], o)
            if data is None:
                models.append(dict(info, error=err or self.L("Common", "unavailable")))
                continue
            try:
                r = self._ens_process(data, m, o)
            except Exception as ex:
                log.error("livejson: ensemble %s: unexpected data: %s", m, ex)
                r = {"error": self.L("Errors", "unexpected data")}
            r.update(info, fetched=int(fetched))
            if err and "error" not in r:
                r["stale"] = True
                r["warning"] = err
            models.append(r)
        log.debug("livejson: ensembles computed in %.2f s", time.time() - t1)
        return {
            "version": VERSION, "generated": int(time.time()), "source": "open-meteo",
            "latitude": lat, "longitude": lon, "cache": o["cache"],
            "horizons": o["horizons"], "horizon": o["horizon"],
            "threshold": o["threshold"],
            "units": {"temp": "°C", "rain": "mm", "wind": "km/h", "press": "hPa"},
            "models": models,
        }

    def history(self, stop, db_lookup):
        """data/history.json : séries brutes des « hours » dernières heures, extrêmes et cumuls
        du jour de la station."""
        t1 = time.time()
        dbm = db_lookup(self.binding)
        start = stop - self.hours * 3600
        span = TimeSpan(start, stop)

        series = self._raw_series(span, dbm)
        day_span = archiveDaySpan(stop)
        day = self._day_aggregates(day_span, dbm)
        # température moyenne du jour (panneau Température du tableau de bord)
        try:
            vt = self._conv(weewx.xtypes.get_aggregate(self.col("outTemp"), day_span, "avg", dbm), "outTemp")
            if vt is not None and vt.value is not None:
                day.setdefault("outTemp", {})["avg"] = _round(vt.value)
        except Exception as e:
            log.debug("livejson: daily mean outTemp unavailable: %s", e)

        out = {
            "version": VERSION,
            "generated": int(time.time()),
            "stop": int(stop),
            "midnight": int(day_span.start),
            # fin du jour de la station (minuit suivant, heure d'été comprise) : le navigateur
            # change de jour à cette heure-là, quel que soit son propre fuseau horaire
            "nextMidnight": int(day_span.stop),
            "hours": self.hours,
            "units": self.units,
            "series": series,
            "day": day,
            # gel en cours (température < 0 °C) : début, même au-delà de « hours » heures
            "frost": self._frost(stop, dbm),
            # dernière pluie (ligne « Sans pluie depuis … » du panneau Pluie)
            "lastRain": self._last_rain(stop, dbm),
        }
        log.debug("livejson: history generated in %.2f s", time.time() - t1)
        return out

    def _frost(self, stop, dbm):
        """Gel en cours : {"since": dernier enregistrement à 0 °C ou plus} si la dernière
        température de l'archive est négative, sinon None ; « partial » : aucune température
        positive dans la base (le gel dure au moins depuis le premier enregistrement).
        Seuil dans l'unité de chaque enregistrement (usUnits 1 = US, °F)."""
        col, table = self.col("outTemp"), dbm.table_name
        above = "((usUnits = 1 AND %s >= 32) OR (usUnits <> 1 AND %s >= 0))" % (col, col)
        try:
            last = dbm.getSql("SELECT %s, usUnits FROM %s WHERE dateTime <= ? AND %s IS NOT NULL "
                              "ORDER BY dateTime DESC LIMIT 1" % (col, table, col), (stop,))
            if not last or last[0] >= (32 if last[1] == 1 else 0):
                return None
            # parcours de l'index dateTime à rebours : rapide tant que le gel est récent
            row = dbm.getSql("SELECT dateTime FROM %s WHERE dateTime <= ? AND %s "
                             "ORDER BY dateTime DESC LIMIT 1" % (table, above), (stop,))
            if row:
                return {"since": int(row[0])}
            first = dbm.getSql("SELECT MIN(dateTime) FROM %s WHERE %s IS NOT NULL" % (table, col))
            return {"since": int(first[0]), "partial": True} if first and first[0] else None
        except Exception as e:
            log.debug("livejson: frost duration unavailable: %s", e)
            return None

    def _last_rain(self, stop, dbm):
        """Dernière pluie : {"t": dernier enregistrement d'archive avec de la pluie} ;
        « partial » : aucune pluie dans la base (sec au moins depuis le premier
        enregistrement). Le jour est trouvé par le résumé journalier (rapide même après des
        semaines sans pluie), puis l'enregistrement dans ce jour."""
        col, table = self.col("rain"), dbm.table_name
        try:
            day = dbm.getSql("SELECT MAX(dateTime) FROM %s_day_%s WHERE dateTime <= ? AND sum > 0"
                             % (table, col), (stop,))
            if day and day[0] is not None:
                # 90 000 s : journée de 25 h (changement d'heure)
                row = dbm.getSql("SELECT MAX(dateTime) FROM %s WHERE dateTime > ? AND dateTime <= ? "
                                 "AND %s > 0" % (table, col), (int(day[0]), min(int(stop), int(day[0]) + 90000)))
                if row and row[0] is not None:
                    return {"t": int(row[0])}
            first = dbm.getSql("SELECT MIN(dateTime) FROM %s WHERE %s IS NOT NULL" % (table, col))
            return {"t": int(first[0]), "partial": True} if first and first[0] else None
        except Exception as e:
            log.debug("livejson: last rain unavailable: %s", e)
            return None

    def _day_aggregates(self, day_span, dbm):
        """Extrêmes (avec l'heure) et cumuls d'une journée, d'après les résumés journaliers."""
        day = {}
        for obs, aggs in self.day_aggs.items():
            d = {}
            for agg in aggs:
                try:
                    vt = weewx.xtypes.get_aggregate(self.col(obs), day_span, agg, dbm)
                    tt = weewx.xtypes.get_aggregate(self.col(obs), day_span, agg + "time", dbm)
                except (weewx.UnknownType, weewx.UnknownAggregation):
                    continue
                except Exception as e:
                    log.debug("livejson: aggregate %s.%s unavailable: %s", obs, agg, e)
                    continue
                vt = self._conv(vt, obs)
                if vt is not None and vt.value is not None:
                    d[agg] = _round(vt.value)
                    d[agg + "Time"] = int(tt.value) if tt.value is not None else None
            if d:
                day[obs] = d
        for key in self.sum_keys:
            try:
                vt = self._conv(weewx.xtypes.get_aggregate(self.col(key), day_span, "sum", dbm), key)
                day.setdefault(key, {})["sum"] = _round(vt.value) if vt.value is not None else 0.0
            except Exception as e:
                log.debug("livejson: total %s unavailable: %s", key, e)
        return day

    # ------------------------------------------------------------------
    # Pages « jour » (SummaryByDay) : tous les panneaux pour une journée
    # ------------------------------------------------------------------
    @staticmethod
    def _day_span_of(timespan):
        return archiveDaySpan(timespan.start + 1)

    def day_data(self, timespan, db_lookup):
        """Même structure que history.json, pour la journée de « timespan » (minuit à minuit,
        ou jusqu'à la dernière archive pour le jour en cours)."""
        t1 = time.time()
        dbm = db_lookup(self.binding)
        day_span = self._day_span_of(timespan)
        stop = min(int(day_span.stop), int(timespan.stop), int(dbm.lastGoodStamp() or day_span.stop))
        series = self._raw_series(TimeSpan(day_span.start, stop), dbm)
        day = self._day_aggregates(day_span, dbm)
        # valeurs de la journée affichées en grand : moyennes du jour (température, vent,
        # humidité, pression et paramètres ajoutés hors cumuls ; la direction dominante est
        # calculée par la page, d'après la rose des vents)
        avg_keys = ["outTemp", "windSpeed", "outHumidity", "barometer"]
        avg_keys += [m["key"] for m in self.measures if not m["builtin"] and m["aggregate"] != "sum"]
        for obs in avg_keys:
            try:
                vt = self._conv(weewx.xtypes.get_aggregate(self.col(obs), day_span, "avg", dbm), obs)
                if vt is not None and vt.value is not None:
                    day.setdefault(obs, {})["avg"] = _round(vt.value)
            except Exception as e:
                log.debug("livejson: daily mean %s unavailable: %s", obs, e)
        out = {
            "version": VERSION, "generated": int(time.time()), "stop": stop,
            "midnight": int(day_span.start), "nextMidnight": int(day_span.stop),
            "units": self.units, "series": series, "day": day,
        }
        log.debug("livejson: day page generated in %.2f s", time.time() - t1)
        return out

    def span_data(self, timespan, db_lookup):
        """Pages « mois » / « année » : même structure que les pages de détail (résolution
        journalière), du début de la période à sa fin (ou à la dernière archive)."""
        t1 = time.time()
        dbm = db_lookup(self.binding)
        last = dbm.lastGoodStamp() or timespan.stop
        stop = min(int(timespan.stop), int(last))
        out = self._period_payload("span", int(timespan.start), stop, "day", dbm)
        out["end"] = int(timespan.stop)
        log.debug("livejson: archive page generated in %.2f s", time.time() - t1)
        return out

    def arch_info(self, timespan, db_lookup):
        """Titre, liens précédent / suivant et bornes du sélecteur de date des pages
        d'archives (le type de page se déduit de la durée de « timespan »)."""
        dbm = db_lookup(self.binding)
        if self._first_ts is None:                    # une requête pour toutes les pages
            self._first_ts = dbm.firstGoodStamp() or 0
        first_ts = self._first_ts or timespan.start
        gen = getattr(self.generator, "gen_ts", None) or dbm.lastGoodStamp() or time.time()
        first = datetime.date.fromtimestamp(first_ts)
        today = datetime.date.fromtimestamp(gen - 1)
        a = self.arch
        day_first = max(first, today - datetime.timedelta(days=a["days"] - 1)) if a["days"] else first
        d = datetime.date.fromtimestamp(timespan.start + 43200)
        length = timespan.stop - timespan.start

        def fname(kind, x):
            return {"day": "day-%04d-%02d-%02d.html" % (x.year, x.month, x.day),
                    "month": "month-%04d-%02d.html" % (x.year, x.month),
                    "year": "year-%04d.html" % x.year}[kind]

        info = {"first": first.isoformat(), "today": today.isoformat(), "dayFirst": day_first.isoformat(),
                "day": a["day"], "month": a["month"], "year": a["year"], "climato": a["climato"],
                "iso": d.isoformat(), "ym": "%04d-%02d" % (d.year, d.month), "y": d.year, "m": d.month,
                "years": list(range(first.year, today.year + 1))}
        if length <= 90000:                                  # journée
            prev_d, next_d = d - datetime.timedelta(days=1), d + datetime.timedelta(days=1)
            info.update(kind="day", label=self.L.date_long(d),
                        prev=fname("day", prev_d) if prev_d >= day_first else "",
                        next=fname("day", next_d) if next_d <= today else "")
        elif length <= 32 * 86400:                           # mois
            pm = datetime.date(d.year - (d.month == 1), (d.month - 2) % 12 + 1, 1)
            nm = datetime.date(d.year + (d.month == 12), d.month % 12 + 1, 1)
            has_p, has_n = pm >= first.replace(day=1), nm <= today
            info.update(kind="month", label=self.L.month_year(d),
                        prev=fname("month", pm) if has_p else "",
                        next=fname("month", nm) if has_n else "",
                        # tableau climatologique : mois précédent / suivant (AAAA-MM)
                        prevYm="%04d-%02d" % (pm.year, pm.month) if has_p else "",
                        nextYm="%04d-%02d" % (nm.year, nm.month) if has_n else "")
        else:                                                # année
            info.update(kind="year", label=self.L("Locale", "year", "Year {year}", year=d.year),
                        prevY=d.year - 1 if d.year > first.year else "",
                        nextY=d.year + 1 if d.year < today.year else "",
                        prev=fname("year", datetime.date(d.year - 1, 1, 1)) if d.year > first.year else "",
                        next=fname("year", datetime.date(d.year + 1, 1, 1)) if d.year < today.year else "")
        return info

    # ------------------------------------------------------------------
    # Tableau climatologique mensuel (archive/climato-AAAA-MM.html) : une ligne par jour
    # (températures min. / moy. / max., vent moyen et rafale max., secteur dominant, pluie,
    # humidité et pression moyennes) et une ligne de synthèse du mois.
    # ------------------------------------------------------------------
    CLIMATO_COLS = (
        # clé de sortie, mesure (unités), résumé journalier (colonne de [[parameters]] le cas
        # échéant), valeur
        ("tmin", "outTemp", "outTemp", "min"), ("tavg", "outTemp", "outTemp", "avg"),
        ("tmax", "outTemp", "outTemp", "max"), ("wind", "windSpeed", "windSpeed", "avg"),
        ("gust", "windGust", "windGust", "max"), ("rain", "rain", "rain", "sum"),
        ("hum", "outHumidity", "outHumidity", "avg"), ("baro", "barometer", "barometer", "avg"),
    )

    @staticmethod
    def _vecdir(x, y):
        """Direction (° compas) du vecteur vent moyen (xsum : est, ysum : nord, comme weewx)."""
        if x is None or y is None or (x == 0 and y == 0):
            return None
        return round((90.0 - math.degrees(math.atan2(y, x))) % 360.0)

    # ------------------------------------------------------------------
    # Journées climatologiques selon les règles horaires de l'OMM (Météo-France) :
    #   Tn du jour J : minimum de J-1 18 h UTC à J 18 h UTC ;
    #   Tx et RR du jour J : maximum et cumul de J 6 h UTC à J+1 6 h UTC ;
    #   Tm : moyenne des 8 relevés trihoraires de J (0, 3, 6 … 21 h UTC).
    # Calcul sur les enregistrements d'archive (horodatage = fin de l'intervalle) ; Tn et Tx
    # viennent des colonnes lowOutTemp / highOutTemp si la base les contient, sinon de outTemp
    # (moyenne de l'intervalle d'archive : extrêmes un peu atténués).
    # ------------------------------------------------------------------
    OMM_SYNOP_MIN = 6          # relevés trihoraires requis pour la Tm d'un jour (sur 8)
    OMM_SYNOP_TOL = 600        # s : écart toléré entre un relevé et l'heure synoptique (au
                               # moins la moitié de l'intervalle d'archive)

    def _omm_days(self, first, last, dbm):
        """{date: {"tn", "tx", "rr", "obs": [températures trihoraires]}} du jour first au jour
        last (dates civiles, inclus), en °C et mm."""
        col_t, col_r, table = self.col("outTemp"), self.col("rain"), dbm.table_name
        keys = set(getattr(dbm, "sqlkeys", ()) or ())
        lo = "lowOutTemp" if col_t == "outTemp" and "lowOutTemp" in keys else col_t
        hi = "highOutTemp" if col_t == "outTemp" and "highOutTemp" in keys else col_t

        def utc(d, h):
            return calendar.timegm((d.year, d.month, d.day, h, 0, 0))
        one = datetime.timedelta(days=1)
        t0, t1 = utc(first - one, 18), utc(last + one, 6)
        sql = ("SELECT dateTime, usUnits, `interval`, %s, %s, %s, %s FROM %s WHERE dateTime > ? AND dateTime <= ? "
               "ORDER BY dateTime" % (col_t, lo, hi, col_r, table))
        try:
            rows = list(dbm.genSql(sql, (t0, t1)))
        except Exception as e:
            log.error("livejson: WMO climatology: cannot read archive: %s", e)
            return {}

        # conversions (affines) vers °C et mm, par système d'unités des enregistrements
        lin = {}

        def to(us, obs, target):
            k = (us, obs)
            if k not in lin:
                unit, grp = weewx.units.getStandardUnitType(us, obs)
                f = lambda v: weewx.units.convert(weewx.units.ValueTuple(v, unit, grp), target)[0]
                b = f(0.0)
                lin[k] = (f(1.0) - b, b)
            a, b = lin[k]
            return lambda v: None if v is None else a * v + b

        days = {}

        def day(d):
            return days.setdefault(d, {"tn": None, "tx": None, "rr": None, "obs": []})
        ts_list, temps, tols = [], [], []
        for ts, us, iv, t, tl, th, r in rows:
            ct, cr = to(us, "outTemp", "degree_C"), to(us, "rain", "mm")
            t, tl, th, r = ct(t), ct(tl if tl is not None else t), ct(th if th is not None else t), cr(r)
            # Tn : (J-1 18 h, J 18 h] UTC ; Tx et RR : (J 6 h, J+1 6 h] UTC
            dn = datetime.datetime.fromtimestamp(ts - 1 + 21600, datetime.timezone.utc).date()
            dx = datetime.datetime.fromtimestamp(ts - 1 - 21600, datetime.timezone.utc).date()
            if tl is not None and first <= dn <= last:
                d = day(dn)
                d["tn"] = tl if d["tn"] is None else min(d["tn"], tl)
            if first <= dx <= last:
                d = day(dx)
                if th is not None:
                    d["tx"] = th if d["tx"] is None else max(d["tx"], th)
                if r is not None:
                    d["rr"] = (d["rr"] or 0.0) + r
            if t is not None:
                ts_list.append(ts)
                temps.append(t)
                tols.append(max(self.OMM_SYNOP_TOL, (iv or 0) * 30))   # interval en minutes
        # relevés trihoraires : enregistrement à l'heure synoptique, sinon le plus proche
        d = first
        while d <= last:
            for h in range(0, 24, 3):
                s = utc(d, h)
                i = bisect.bisect_left(ts_list, s)
                best = None
                for j in (i - 1, i):
                    if 0 <= j < len(ts_list) and abs(ts_list[j] - s) <= tols[j]:
                        if best is None or abs(ts_list[j] - s) < abs(ts_list[best] - s):
                            best = j
                if best is not None:
                    day(d)["obs"].append(temps[best])
            d += one
        return days

    def _omm_tm(self, o):
        """Tm d'un jour : moyenne des relevés trihoraires (au moins OMM_SYNOP_MIN sur 8)."""
        obs = o.get("obs") or []
        return sum(obs) / len(obs) if len(obs) >= self.OMM_SYNOP_MIN else None

    def _final_times(self, d):
        """Instants où les valeurs du jour d deviennent définitives : (Tn, Tx et pluie).
        omm : J 18 h UTC et J+1 6 h UTC ; civil : fin de la journée (minuit local)."""
        if self.arch["climato_method"] == "omm":
            nxt = d + datetime.timedelta(days=1)
            return (calendar.timegm((d.year, d.month, d.day, 18, 0, 0)),
                    calendar.timegm((nxt.year, nxt.month, nxt.day, 6, 0, 0)))
        end = int(time.mktime((d + datetime.timedelta(days=1)).timetuple()))
        return end, end

    def _disp(self, v, obs):
        """Valeur en °C (outTemp) ou mm (rain) -> unité affichée."""
        if v is None:
            return None
        unit, grp = ("degree_C", "group_temperature") if obs == "outTemp" else ("mm", "group_rain")
        return self._conv(weewx.units.ValueTuple(v, unit, grp), obs).value

    def climato_data(self, timespan, db_lookup):
        t1 = time.time()
        dbm = db_lookup(self.binding)
        start, end = int(timespan.start), int(timespan.stop)
        last = int(dbm.lastGoodStamp() or end)
        stop = max(start, min(end, last))
        rows = {}                                   # date -> {clé: valeur}

        def read(obs, col, sql_cols, pick):
            """Lit le résumé journalier « col » du mois ; pick(ligne, conv) -> {clé: valeur}."""
            sql = ("SELECT dateTime, %s FROM %s_day_%s WHERE dateTime >= ? AND dateTime < ? ORDER BY dateTime"
                   % (sql_cols, dbm.table_name, col))
            try:
                res = list(dbm.genSql(sql, (start, end)))
            except Exception as e:
                log.debug("livejson: daily summary %s unavailable: %s", col, e)
                return False
            unit, group = weewx.units.getStandardUnitType(dbm.std_unit_system, obs)

            def conv(v):
                if v is None:
                    return None
                return _round(self._conv(weewx.units.ValueTuple(v, unit, group), obs).value, 1)
            for r in res:
                vals = {k: v for k, v in pick(r[1:], conv).items() if v is not None}
                if vals:
                    rows.setdefault(datetime.date.fromtimestamp(r[0]), {}).update(vals)
            return True

        def avg(ws, st):
            return ws / st if ws is not None and st else None

        cols = {}
        for key, obs, col, how in self.CLIMATO_COLS:
            cols.setdefault((obs, self.col(col)), []).append((key, how))
        for (obs, col), wanted in cols.items():
            def pick(r, conv, wanted=wanted):
                mn, mx, ws, st, sm = r
                v = {"min": mn, "max": mx, "avg": avg(ws, st), "sum": sm}
                return {k: conv(v[how]) for k, how in wanted}
            ok = read(obs, col, "min, max, wsum, sumtime, sum", pick)
            if not ok and obs == "windGust":
                # pas de résumé windGust : maximum du vecteur vent (rafale)
                read("windGust", "wind", "min, max, wsum, sumtime, sum", pick)
        # secteur dominant du jour (vent vectoriel moyen)
        read("windSpeed", "wind", "xsum, ysum",
             lambda r, conv: {"dir": self._vecdir(r[0], r[1])})

        first = datetime.date.fromtimestamp(start)
        last_day = datetime.date.fromtimestamp(stop - 1) if stop > start else first
        days, d = [], first
        while d <= last_day and d < datetime.date.fromtimestamp(end):
            r = rows.get(d, {})
            r["d"] = d.day
            r["iso"] = d.isoformat()
            days.append(r)
            d += datetime.timedelta(days=1)

        # synthèse du mois (agrégats weewx sur la période)
        span = TimeSpan(start, stop)
        total = {}
        for key, obs, col, how in self.CLIMATO_COLS:
            try:
                vt = self._conv(weewx.xtypes.get_aggregate(self.col(col), span, how, dbm), obs)
                if vt is not None and vt.value is not None:
                    total[key] = _round(vt.value, 1)
            except Exception as e:
                log.debug("livejson: monthly aggregate %s.%s unavailable: %s", col, how, e)
        if "gust" not in total:
            try:
                vt = self._conv(weewx.xtypes.get_aggregate("wind", span, "max", dbm), "windGust")
                if vt is not None and vt.value is not None:
                    total["gust"] = _round(vt.value, 1)
            except Exception:
                pass
        try:
            vt = weewx.xtypes.get_aggregate("wind", span, "vecdir", dbm)
            if vt.value is not None:
                total["dir"] = round(vt.value)
        except Exception as e:
            log.debug("livejson: monthly prevailing direction unavailable: %s", e)

        method = self.arch["climato_method"]
        if method == "omm" and days:
            # températures et pluie selon les fenêtres UTC de l'OMM (le reste : journée civile)
            od = self._omm_days(first, datetime.date.fromisoformat(days[-1]["iso"]), dbm)
            obs_all, tns, txs, rrs = [], [], [], []
            for r in days:
                o = od.get(datetime.date.fromisoformat(r["iso"]), {})
                for k in ("tmin", "tavg", "tmax", "rain"):
                    r.pop(k, None)
                vals = {"tmin": (o.get("tn"), "outTemp"), "tavg": (self._omm_tm(o), "outTemp"),
                        "tmax": (o.get("tx"), "outTemp"), "rain": (o.get("rr"), "rain")}
                for k, (v, obs) in vals.items():
                    if v is not None:
                        r[k] = _round(self._disp(v, obs), 1)
                obs_all += o.get("obs") or []
                if o.get("tn") is not None:
                    tns.append(o["tn"])
                if o.get("tx") is not None:
                    txs.append(o["tx"])
                if o.get("rr") is not None:
                    rrs.append(o["rr"])
            for k in ("tmin", "tavg", "tmax", "rain"):
                total.pop(k, None)
            # mois : Tn la plus basse, Tx la plus haute, moyenne de tous les relevés trihoraires
            for k, v, obs in (("tmin", min(tns) if tns else None, "outTemp"),
                              ("tavg", sum(obs_all) / len(obs_all) if obs_all else None, "outTemp"),
                              ("tmax", max(txs) if txs else None, "outTemp"),
                              ("rain", sum(rrs) if rrs else None, "rain")):
                if v is not None:
                    total[k] = _round(self._disp(v, obs), 1)

        # valeurs provisoires : fenêtre du jour pas encore close à la dernière archive (Tn ;
        # Tx et pluie) -> {clé: instant où la valeur devient définitive} ; ligne « Mois » :
        # colonnes dont au moins un jour est provisoire
        prov_cols = set()
        for r in days:
            ftn, ftx = self._final_times(datetime.date.fromisoformat(r["iso"]))
            p = {k: f for k, f in (("tmin", ftn), ("tmax", ftx), ("rain", ftx)) if k in r and last < f}
            if p:
                r["prov"] = p
                prov_cols.update(p)
        if prov_cols:
            total["prov"] = sorted(prov_cols)

        units = {k: self.units.get(obs, "") for k, obs, _c, _h in self.CLIMATO_COLS}
        log.debug("livejson: climatological table generated in %.2f s", time.time() - t1)
        return {"version": VERSION, "generated": int(time.time()), "start": start, "end": end,
                "stop": stop, "units": units, "days": days, "total": total, "method": method}

    # Tableau climatologique annuel (archive/climato-AAAA.html) : une ligne par mois, en
    # trois tableaux (températures et nombres de jours, pluie, vent) et une ligne « Année ».
    # Seuils des nombres de jours (valeurs en °C et mm, quelles que soient les unités
    # affichées) :
    CLIMATO_ICE_C = 0.0        # jour sans dégel : max. <= 0 °C
    CLIMATO_HEAT_C = 30.0      # jour de forte chaleur : max. > 30 °C
    CLIMATO_HEAVY_MM = 10.0    # jour de forte pluie : cumul >= 10 mm

    def climato_year_data(self, timespan, db_lookup):
        t1 = time.time()
        dbm = db_lookup(self.binding)
        start, end = int(timespan.start), int(timespan.stop)

        def table(obs, col, cols):
            """Lignes [date, valeurs…] du résumé journalier de l'année + conversions
            (unités affichées, et unité de référence pour les seuils)."""
            sql = ("SELECT dateTime, %s FROM %s_day_%s WHERE dateTime >= ? AND dateTime < ? ORDER BY dateTime"
                   % (cols, dbm.table_name, col))
            try:
                res = list(dbm.genSql(sql, (start, end)))
            except Exception as e:
                log.debug("livejson: daily summary %s unavailable: %s", col, e)
                return None, None, None
            unit, group = weewx.units.getStandardUnitType(dbm.std_unit_system, obs)

            def conv(v):
                return None if v is None else self._conv(weewx.units.ValueTuple(v, unit, group), obs).value

            def ref(v, target):
                return None if v is None else weewx.units.convert(weewx.units.ValueTuple(v, unit, group), target).value
            return [(datetime.date.fromtimestamp(r[0]), r[1:]) for r in res], conv, ref

        months = [dict() for _ in range(12)]
        year = {}

        def acc(m, key, v, how):
            """Accumule v dans le mois m et dans l'année : min, max, somme, moyenne, compte."""
            for d in (months[m], year):
                if how == "min":
                    d[key] = v if d.get(key) is None else min(d[key], v)
                elif how == "max":
                    d[key] = v if d.get(key) is None else max(d[key], v)
                elif how in ("sum", "count"):
                    d[key] = d.get(key, 0) + v
                elif how == "mean":                          # moyenne simple (liste)
                    d.setdefault(key, []).append(v)
                elif how == "wavg":                          # moyenne pondérée (wsum, sumtime)
                    w, t = d.get(key, (0.0, 0.0))
                    d[key] = (w + v[0], t + v[1])

        method = self.arch["climato_method"]
        if method == "omm":
            # températures et pluie selon les fenêtres UTC de l'OMM (_omm_days) ; valeurs déjà
            # dans les unités affichées (conv, conv_r : identité)
            conv = conv_r = (lambda v: v)
            jan1 = datetime.date.fromtimestamp(start + 43200).replace(month=1, day=1)
            last_d = datetime.date.fromtimestamp(min(end, int(dbm.lastGoodStamp() or end)) - 1)
            last_d = min(last_d, jan1.replace(month=12, day=31))
            od = self._omm_days(jan1, last_d, dbm) if last_d >= jan1 else {}
            for day, o in sorted(od.items()):
                m = day.month - 1
                tn, tx, rr, obs = o["tn"], o["tx"], o["rr"], o["obs"]
                if tn is not None:
                    acc(m, "tmin", self._disp(tn, "outTemp"), "min")
                    acc(m, "tminAvg", self._disp(tn, "outTemp"), "mean")
                    acc(m, "frost", 1 if tn < FROST_C else 0, "count")
                if tx is not None:
                    acc(m, "tmax", self._disp(tx, "outTemp"), "max")
                    acc(m, "tmaxAvg", self._disp(tx, "outTemp"), "mean")
                    acc(m, "ice", 1 if tx <= self.CLIMATO_ICE_C else 0, "count")
                    acc(m, "heat", 1 if tx > self.CLIMATO_HEAT_C else 0, "count")
                if obs:
                    # moyenne de tous les relevés trihoraires du mois (et de l'année)
                    acc(m, "tavg", (sum(self._disp(v, "outTemp") for v in obs), len(obs)), "wavg")
                if rr is not None:
                    acc(m, "rain", self._disp(rr, "rain"), "sum")
                    acc(m, "rainDays", 1 if rr >= RAIN_DAY_MM - 1e-6 else 0, "count")
                    acc(m, "heavyDays", 1 if rr >= self.CLIMATO_HEAVY_MM else 0, "count")
        else:
            rows, conv, ref = table("outTemp", self.col("outTemp"), "min, max, wsum, sumtime")
            for day, (mn, mx, ws, st) in rows or ():
                m = day.month - 1
                if mn is not None:
                    acc(m, "tmin", conv(mn), "min")
                    acc(m, "tminAvg", conv(mn), "mean")
                    acc(m, "frost", 1 if ref(mn, "degree_C") < FROST_C else 0, "count")
                if mx is not None:
                    acc(m, "tmax", conv(mx), "max")
                    acc(m, "tmaxAvg", conv(mx), "mean")
                    acc(m, "ice", 1 if ref(mx, "degree_C") <= self.CLIMATO_ICE_C else 0, "count")
                    acc(m, "heat", 1 if ref(mx, "degree_C") > self.CLIMATO_HEAT_C else 0, "count")
                if ws is not None and st:
                    acc(m, "tavg", (ws, st), "wavg")
                    # moyenne affichée : convertie à la fin (température : conversion affine)
            rows, conv_r, ref_r = table("rain", self.col("rain"), "sum")
            for day, (sm,) in rows or ():
                if sm is None:
                    continue
                m = day.month - 1
                mm = ref_r(sm, "mm")
                acc(m, "rain", sm, "sum")
                acc(m, "rainDays", 1 if mm >= RAIN_DAY_MM - 1e-6 else 0, "count")
                acc(m, "heavyDays", 1 if mm >= self.CLIMATO_HEAVY_MM else 0, "count")
        rows, conv_w, _ = table("windSpeed", self.col("windSpeed"), "max, wsum, sumtime")
        for day, (mx, ws, st) in rows or ():
            m = day.month - 1
            if mx is not None:
                acc(m, "windMax", conv_w(mx), "max")
            if ws is not None and st:
                acc(m, "wind", (ws, st), "wavg")
        rows, conv_g, _ = table("windGust", self.col("windGust"), "max")
        if rows is None:                                    # pas de résumé windGust
            rows, conv_g, _ = table("windGust", "wind", "max")
        for day, (mx,) in rows or ():
            if mx is not None:
                acc(day.month - 1, "gust", conv_g(mx), "max")

        def finish(d):
            out = {}
            for k, v in d.items():
                if k in ("tavg", "wind"):
                    w, t = v
                    c = conv if k == "tavg" else conv_w
                    v = c(w / t) if t else None
                elif k in ("tminAvg", "tmaxAvg"):
                    v = sum(v) / len(v) if v else None
                elif k == "rain":
                    v = conv_r(v)
                if v is not None:
                    out[k] = _round(v, 1) if isinstance(v, float) else v
            return out

        y = datetime.date.fromtimestamp(start + 43200).year
        # mois provisoire : son dernier jour n'est pas encore définitif à la dernière archive
        # (Tx et pluie : lendemain 6 h UTC en méthode omm, minuit sinon)
        last_ts = int(dbm.lastGoodStamp() or 0)
        out_months = []
        for i, d in enumerate(months):
            row = dict(finish(d), m=i + 1, ym="%04d-%02d" % (y, i + 1))
            last_day = datetime.date(y + (i == 11), 1 if i == 11 else i + 2, 1) - datetime.timedelta(days=1)
            if len(row) > 2 and last_ts < self._final_times(last_day)[1]:
                row["prov"] = True
            out_months.append(row)
        res = {"version": VERSION, "generated": int(time.time()), "year": y,
               "units": {"temp": self.units.get("outTemp", ""), "rain": self.units.get("rain", ""),
                         "wind": self.units.get("windSpeed", ""), "gust": self.units.get("windGust", "")},
               "thresholds": {"frost": FROST_C, "ice": self.CLIMATO_ICE_C, "heat": self.CLIMATO_HEAT_C,
                              "rain": RAIN_DAY_MM, "heavy": self.CLIMATO_HEAVY_MM},
               "months": out_months,
               "total": dict(finish(year), **({"prov": True} if any(r.get("prov") for r in out_months) else {})),
               "method": method}
        log.debug("livejson: annual climatological table generated in %.2f s", time.time() - t1)
        return res

    # ------------------------------------------------------------------
    # Pages de détail
    # ------------------------------------------------------------------
    def period(self, name, stop, db_lookup):
        """Pages de détail (data/pNNN.json) : 24 h glissantes ou N jours civils (PERIODS)."""
        t1 = time.time()
        dbm = db_lookup(self.binding)
        ndays, resolution = PERIODS[name]
        if resolution == "raw":
            start = stop - 86400
        else:
            # début du jour civil, (ndays - 1) jours avant le jour de « stop »
            # (un enregistrement de 00:00 appartient à la veille, d'où stop - 1)
            d = datetime.date.fromtimestamp(stop - 1) - datetime.timedelta(days=ndays - 1)
            start = int(time.mktime(d.timetuple()))
        out = self._period_payload(name, start, stop, resolution, dbm)
        log.debug("livejson: period %s generated in %.2f s", name, time.time() - t1)
        return out

    def _period_payload(self, name, start, stop, resolution, dbm):
        """Statistiques et séries d'une période [start, stop] (pages de détail, pages
        « mois » et « année »)."""
        span = TimeSpan(start, stop)
        out = {
            "version": VERSION,
            "period": name,
            "resolution": resolution,
            "generated": int(time.time()),
            "start": int(start),
            "stop": int(stop),
            "units": self.units,
            "stats": self._period_stats(span, dbm),
        }
        if resolution in ("raw", "archive"):
            out["series"] = self._raw_series(span, dbm)
        elif resolution == "hour":
            out["series"] = self._agg_series(span, dbm, 3600)
        if resolution != "raw":
            daily = self._daily(start, stop, dbm)
            if resolution == "day":
                out["series"] = daily
                if self._has_wind:
                    # vent : direction dominante de chaque jour et rose des vents des relevés
                    vd = self._daily_vecdir(start, stop, dbm)
                    if vd:
                        daily["windDir"] = {"vecdir": vd}
                    rose = self._rose(span, dbm)
                    if rose:
                        out["rose"] = rose
            out["daily"] = {k: daily.get(k, {}).get("sum", []) for k in self.sum_keys}
            out["days"] = self._day_counts(daily)
        return out

    @property
    def _has_wind(self):
        return any(p["builtin"] and p["id"] in ("wind", "windDir") for p in self.measures)

    def _daily_vecdir(self, start, stop, dbm):
        """Direction dominante (vent vectoriel moyen) de chaque jour : [[début du jour, °], …]."""
        sql = ("SELECT dateTime, xsum, ysum FROM %s_day_wind "
               "WHERE dateTime >= ? AND dateTime < ? ORDER BY dateTime" % dbm.table_name)
        try:
            return [[int(ts), d] for ts, d in
                    ((r[0], self._vecdir(r[1], r[2])) for r in dbm.genSql(sql, (start, stop)))
                    if d is not None]
        except Exception as e:
            log.debug("livejson: daily directions unavailable: %s", e)
            return []

    # classes de vitesse de la rose des vents (km/h) et seuil du calme (comme app.js, detail.js)
    ROSE_CLASSES = (10.0, 20.0, 30.0)
    ROSE_CALM = 1.0

    def _rose(self, span, dbm):
        """Rose des vents d'après les relevés d'archive de la période : counts[secteur][classe]
        (16 secteurs, 4 classes de vitesse), sums[secteur] (somme des vitesses, km/h),
        n (relevés), calm (relevés de vent calme)."""
        sc, dc = self.col("windSpeed"), self.col("windDir")
        sql = "SELECT %s, %s FROM %s WHERE dateTime > ? AND dateTime <= ?" % (sc, dc, dbm.table_name)
        try:
            unit, group = weewx.units.getStandardUnitType(dbm.std_unit_system, sc)
            k = self._conv(weewx.units.ValueTuple(1.0, unit, group), "windSpeed").value or 1.0
            counts = [[0, 0, 0, 0] for _ in range(16)]
            sums = [0.0] * 16
            n = calm = 0
            for v, d in dbm.genSql(sql, (span.start, span.stop)):
                if v is None:
                    continue
                v *= k
                if v < self.ROSE_CALM:
                    n += 1
                    calm += 1
                    continue
                if d is None:
                    continue
                n += 1
                sec = int(round(d / 22.5)) % 16
                ci = next((i for i, m in enumerate(self.ROSE_CLASSES) if v < m), 3)
                counts[sec][ci] += 1
                sums[sec] += v
        except Exception as e:
            log.debug("livejson: wind rose unavailable: %s", e)
            return None
        if not n:
            return None
        return {"counts": counts, "sums": [round(x, 1) for x in sums], "n": n, "calm": calm}

    def _raw_series(self, span, dbm):
        series = {}
        ck = (int(span.start), int(span.stop))
        if ck in self._raw_cache:            # history.json et p24h.json (même fenêtre si hours = 24)
            return self._raw_cache[ck]
        for obs in self.raw_keys:
            try:
                _start_vt, stop_vt, data_vt = weewx.xtypes.get_series(self.col(obs), span, dbm)
            except (weewx.UnknownType, weewx.UnknownAggregation):
                continue
            except Exception as e:  # colonne absente, etc.
                log.debug("livejson: series %s unavailable: %s", obs, e)
                continue
            data_vt = self._conv(data_vt, obs)
            series[obs] = [[int(ts), _round(v)]
                           for ts, v in zip(stop_vt.value, data_vt.value) if v is not None]
        self._raw_cache = {ck: series}
        return series

    def _agg_series(self, span, dbm, interval, which=None):
        """Séries agrégées par intervalle (horodatage = début de l'intervalle) ;
        which : {mesure: agrégats} (par défaut toutes les séries utiles)."""
        series = {}
        for obs, aggs in (which or self.series_aggs).items():
            d = {}
            for agg in aggs:
                try:
                    start_vt, _stop_vt, data_vt = weewx.xtypes.get_series(
                        self.col(obs), span, dbm, aggregate_type=agg, aggregate_interval=interval)
                except Exception as e:
                    log.debug("livejson: series %s/%s unavailable: %s", obs, agg, e)
                    continue
                data_vt = self._conv(data_vt, obs)
                d[agg] = [[int(ts), _round(v)]
                          for ts, v in zip(start_vt.value, data_vt.value) if v is not None]
            if d:
                series[obs] = d
        return series

    # ------------------------------------------------------------------
    # « Ce jour et ce mois au fil des ans » : une ligne par année pour la date du
    # jour (même jour/mois) et pour le mois en cours, lues dans les résumés journaliers.
    # ------------------------------------------------------------------
    def climate(self, stop, db_lookup):
        t1 = time.time()
        dbm = db_lookup(self.binding)
        today = datetime.date.fromtimestamp(stop - 1)
        cols = {
            # observation : colonnes lues -> clés
            "outTemp": ("min", "mintime", "max", "maxtime", "wsum", "sumtime"),
            "barometer": ("min", "mintime", "max", "maxtime"),
            "rain": ("sum",),
            "windSpeed": ("wsum", "sumtime"),
            "windGust": ("max", "maxtime"),
        }
        days = {}       # date -> {obs: {col: val}}
        convs = {}      # obs -> conversion vers l'unité affichée
        for obs, cl in cols.items():
            # colonne configurée dans [[parameters]] (ex. rain -> autre pluviomètre)
            rows, conv = self._day_table(dbm, obs, cl)
            if conv is None:
                continue
            convs[obs] = conv
            for r in rows:
                d = datetime.date.fromtimestamp(r[0])
                rec = dict(zip(cl, r[1:]))
                if "wsum" in rec:
                    rec["avg"] = conv(rec["wsum"] / rec["sumtime"]) if rec["wsum"] is not None and rec["sumtime"] else None
                for k in ("min", "max", "sum"):
                    if k in rec:
                        rec[k] = conv(rec[k])
                days.setdefault(d, {})[obs] = rec
        if not days:
            return {"error": self.L("Errors", "no daily summaries")}

        def g(rec, obs, k):
            return (rec.get(obs) or {}).get(k)

        # --- même jour, chaque année ---
        day_rows = []
        for d in sorted(days):
            if (d.month, d.day) != (today.month, today.day):
                continue
            r = days[d]
            day_rows.append({
                "year": d.year,
                "tmin": _round(g(r, "outTemp", "min")), "tminTime": g(r, "outTemp", "mintime"),
                "tmax": _round(g(r, "outTemp", "max")), "tmaxTime": g(r, "outTemp", "maxtime"),
                "tavg": _round(g(r, "outTemp", "avg")),
                "pmin": _round(g(r, "barometer", "min")), "pminTime": g(r, "barometer", "mintime"),
                "pmax": _round(g(r, "barometer", "max")), "pmaxTime": g(r, "barometer", "maxtime"),
                "rain": _round(g(r, "rain", "sum")),
                "wind": _round(g(r, "windSpeed", "avg")),
                "gust": _round(g(r, "windGust", "max")), "gustTime": g(r, "windGust", "maxtime"),
            })

        # --- mois en cours, chaque année ---
        by_year = {}
        for d in sorted(days):
            if d.month == today.month:
                by_year.setdefault(d.year, []).append((d, days[d]))
        month_rows = []
        for year, lst in sorted(by_year.items()):
            def ext(obs, k, best):
                cand = [(g(r, obs, k), g(r, obs, k + "time")) for _, r in lst if g(r, obs, k) is not None]
                return best(cand, key=lambda c: c[0]) if cand else (None, None)

            def wavg(obs):
                ws = sum((g(r, obs, "wsum") or 0) for _, r in lst)
                st = sum((g(r, obs, "sumtime") or 0) for _, r in lst)
                if not st or obs not in convs:
                    return None
                return convs[obs](ws / st)

            tmin, tmint = ext("outTemp", "min", min)
            tmax, tmaxt = ext("outTemp", "max", max)
            pmin, pmint = ext("barometer", "min", min)
            pmax, pmaxt = ext("barometer", "max", max)
            davg = [(g(r, "outTemp", "avg"), int(time.mktime(d.timetuple()))) for d, r in lst
                    if g(r, "outTemp", "avg") is not None]
            rain = [g(r, "rain", "sum") for _, r in lst if g(r, "rain", "sum") is not None]
            ndays = (datetime.date(year + (today.month == 12), today.month % 12 + 1, 1)
                     - datetime.date(year, today.month, 1)).days
            month_rows.append({
                "year": year, "days": len(lst), "daysInMonth": ndays,
                "complete": len(lst) >= ndays - 1 and not (year == today.year),
                "tavg": _round(wavg("outTemp")),
                "tmin": _round(tmin), "tminTime": tmint, "tmax": _round(tmax), "tmaxTime": tmaxt,
                "pmin": _round(pmin), "pminTime": pmint, "pmax": _round(pmax), "pmaxTime": pmaxt,
                "hotDay": {"v": _round(max(davg)[0]), "t": max(davg)[1]} if davg else None,
                "coldDay": {"v": _round(min(davg)[0]), "t": min(davg)[1]} if davg else None,
                "rain": _round(sum(rain)) if rain else None,
                "wind": _round(wavg("windSpeed")),
            })

        first = min(days)
        log.debug("livejson: year-over-year statistics generated in %.2f s", time.time() - t1)
        return {
            "version": VERSION, "generated": int(time.time()),
            "since": int(time.mktime(first.timetuple())),
            "today": {"year": today.year, "month": today.month, "day": today.day},
            "day": day_rows, "month": month_rows,
        }

    # ------------------------------------------------------------------
    # Page « Climatologie globale » (climatology.html) : séries journalières de toute la
    # base (journées civiles, résumés journaliers weewx), en colonnes alignées sur le
    # premier jour : tn, tx, tm (°C), rr (mm), fr (heures sous 0 °C, somme des intervalles
    # d'archive). La page agrège elle-même par jour, mois, saison ou année.
    # ------------------------------------------------------------------
    def climatology_all(self, stop, db_lookup):
        t1 = time.time()
        dbm = db_lookup(self.binding)
        days = {}
        trows, tconv = self._day_table(dbm, "outTemp", ("min", "max", "wsum", "sumtime"))
        for ts, mn, mx, ws, st in trows:
            if mn is None and mx is None:
                continue
            days.setdefault(datetime.date.fromtimestamp(ts), {}).update(
                tn=tconv(mn), tx=tconv(mx), tm=tconv(ws / st) if ws is not None and st else None)
        rrows, rconv = self._day_table(dbm, "rain", ("sum",))
        for ts, sm in rrows:
            if sm is not None:
                days.setdefault(datetime.date.fromtimestamp(ts), {})["rr"] = rconv(sm)
        if not days:
            return {"error": self.L("Errors", "no daily summaries")}
        # durée de gel : enregistrements d'archive sous 0 °C (seuil dans l'unité de la base)
        col = self.col("outTemp")
        unit, _g = weewx.units.getStandardUnitType(dbm.std_unit_system, col)
        zero = weewx.units.convert(weewx.units.ValueTuple(0.0, "degree_C", "group_temperature"), unit).value \
            if unit else 0.0
        frost = {}
        try:
            sql = "SELECT dateTime, `interval` FROM %s WHERE %s < ?" % (dbm.table_name, col)
            for ts, iv in dbm.genSql(sql, (zero,)):
                d = datetime.date.fromtimestamp(ts - 1)
                frost[d] = frost.get(d, 0) + (iv or 5)
        except Exception as e:
            log.debug("livejson: frost duration unavailable: %s", e)
            frost = None
        first, last = min(days), max(days)
        n = (last - first).days + 1
        cols = {k: [None] * n for k in ("tn", "tx", "tm", "rr", "fr")}
        for d, r in days.items():
            i = (d - first).days
            for k in ("tn", "tx", "tm", "rr"):
                if r.get(k) is not None:
                    cols[k][i] = round(r[k], 1)
            if frost is not None and r.get("tn") is not None:
                cols["fr"][i] = round(frost.get(d, 0) / 60.0, 1)
        today = datetime.date.fromtimestamp(stop - 1)
        log.debug("livejson: overall climatology generated in %.2f s", time.time() - t1)
        return {"version": VERSION, "generated": int(time.time()), "first": first.isoformat(),
                "today": today.isoformat(),
                "thresholds": {"frost": FROST_C, "ice": self.CLIMATO_ICE_C, "heat": self.CLIMATO_HEAT_C,
                               "rain": RAIN_DAY_MM},
                "days": cols}

    # ------------------------------------------------------------------
    # « Soleil et Lune » : almanach weewx (weewx.almanac, calculs PyEphem — dépendance de
    # weewx 5). Lever / coucher / passage au méridien, durée du jour et écart avec la veille,
    # phase de la lune, hauteurs et azimuts toutes les 10 min pour le graphique. Sans
    # PyEphem : seulement lever / coucher du soleil et phase de la lune.
    # ------------------------------------------------------------------
    def astro_data(self, stop, db_lookup):
        t1 = time.time()
        if not to_bool(self.astro.get("enable", True)):
            return {"error": self.L("Errors", "disabled")}
        lat, lon = self._coords()
        if lat is None or lon is None:
            return {"error": self.L("Errors", "station coordinates unknown")}
        stn = self.generator.stn_info
        try:
            alt_m = weewx.units.convert(stn.altitude_vt, "meter")[0]
        except Exception:
            alt_m = 0.0
        # température et pression actuelles : réfraction (comme $almanac des gabarits weewx)
        temp_c, press = 15.0, 1010.0
        try:
            rec = db_lookup(self.binding).getRecord(stop, max_delta=3600)
            if rec:
                if rec.get("outTemp") is not None:
                    temp_c = weewx.units.convert(weewx.units.as_value_tuple(rec, "outTemp"), "degree_C")[0]
                if rec.get("barometer") is not None:
                    press = weewx.units.convert(weewx.units.as_value_tuple(rec, "barometer"), "mbar")[0]
        except Exception as e:
            log.debug("livejson: almanac, measurements unavailable: %s", e)

        day = archiveDaySpan(stop)                    # jour de la station (minuit à minuit)
        noon = day.start + (day.stop - day.start) // 2
        alm = weewx.almanac.Almanac(noon, lat, lon, altitude=alt_m, temperature=temp_c,
                                    pressure=press, moon_phases=self.L.moon)
        prev = alm(almanac_time=noon - 86400)

        def raw(vh):
            try:
                v = vh.raw
            except Exception:
                return None
            return int(round(v)) if v is not None else None

        out = {"version": VERSION, "generated": int(time.time()), "ephem": bool(alm.hasExtras),
               "latitude": lat, "longitude": lon, "start": int(day.start), "stop": int(day.stop)}
        try:
            if alm.hasExtras:
                sun = alm.sun
                rise, sset, transit = raw(sun.rise), raw(sun.set), raw(sun.transit)
                visible = sun.visible.raw
                prev_visible = prev.sun.visible.raw
                out["sun"] = {
                    "rise": rise, "set": sset, "transit": transit,
                    "transitAlt": _round(alm(almanac_time=transit).sun.alt, 1) if transit else None,
                    "daylight": int(round(visible)), "daylightPrev": int(round(prev_visible)),
                    "diff": int(round(visible - prev_visible)),
                }
                moon = alm.moon
                out["moon"] = {"rise": raw(moon.rise), "set": raw(moon.set), "transit": raw(moon.transit)}
                # hauteurs et azimuts toutes les 10 min (réfraction comprise)
                step = 600
                times = list(range(int(day.start), int(day.stop) + 1, step))
                curve = {"step": step, "t0": times[0], "sun": [], "sunAz": [], "moon": [], "moonAz": []}
                for t in times:
                    a = alm(almanac_time=t)
                    s_, m_ = a.sun, a.moon
                    curve["sun"].append(_round(s_.alt, 2)); curve["sunAz"].append(_round(s_.az, 1))
                    curve["moon"].append(_round(m_.alt, 2)); curve["moonAz"].append(_round(m_.az, 1))
                out["curve"] = curve
                # course du soleil au 21 juin, à l'équinoxe de mars et au 21 décembre de l'année
                # (diagramme azimut / hauteur) : [azimut, hauteur] toutes les 10 min, soleil
                # au-dessus de l'horizon
                year = datetime.date.fromtimestamp(stop).year
                # calculées une fois par an et par lieu (cache du module : les extensions sont
                # recréées à chaque rapport)
                ckey = (year, round(lat, 3), round(lon, 3))
                paths = dict(_SUN_PATHS.get(ckey) or {})
                for key, (mo, dd) in (() if paths else (("june", (6, 21)), ("equinox", (3, 20)), ("december", (12, 21)))):
                    span = archiveDaySpan(int(time.mktime(datetime.datetime(year, mo, dd, 12).timetuple())))
                    pts = []
                    for t in range(int(span.start), int(span.stop) + 1, step):
                        s_ = alm(almanac_time=t).sun
                        if s_.alt >= -0.5:
                            pts.append([_round(s_.az, 1), _round(s_.alt, 2)])
                    paths[key] = pts
                _SUN_PATHS.clear()
                _SUN_PATHS[ckey] = paths
                out["paths"] = paths
                # passage de la lune du lever au coucher : en cours à l'heure du rapport, sinon
                # le prochain (sinon le dernier), recherché sur ± 30 h (pas de 10 min)
                samples = []
                for t in range(int(stop) - 30 * 3600, int(stop) + 30 * 3600 + 1, step):
                    m_ = alm(almanac_time=t).moon
                    samples.append((t, m_.az, m_.alt))
                runs, cur = [], None
                for t, az, alt in samples:
                    if alt >= -0.5:
                        cur = cur if cur is not None else []
                        cur.append((t, az, alt))
                    elif cur:
                        runs.append(cur); cur = None
                if cur:
                    runs.append(cur)
                run = next((r for r in runs if r[0][0] <= stop <= r[-1][0]), None) \
                    or next((r for r in runs if r[0][0] > stop), None) or (runs[-1] if runs else None)
                out["moonPath"] = [[_round(az, 1), _round(alt, 2)] for _t, az, alt in run] if run else []
            else:
                rise, sset = raw(alm.sunrise), raw(alm.sunset)
                prise, pset = raw(prev.sunrise), raw(prev.sunset)
                daylight = (sset - rise) if rise and sset else None
                prev_daylight = (pset - prise) if prise and pset else None
                out["sun"] = {"rise": rise, "set": sset, "transit": None, "transitAlt": None,
                              "daylight": daylight, "daylightPrev": prev_daylight,
                              "diff": daylight - prev_daylight if daylight is not None and prev_daylight is not None else None}
                out["moon"] = {"rise": None, "set": None, "transit": None}
            # phase de la lune à l'heure du rapport
            now_alm = alm(almanac_time=stop)
            out["moon"].update({"index": int(now_alm.moon_index), "phase": self.L.moon[int(now_alm.moon_index) % 8],
                                "fullness": _round(now_alm.moon_fullness, 0)})
        except Exception as e:
            log.error("livejson: almanac unavailable: %s", e)
            return {"error": self.L("Errors", "almanac unavailable ({error})", error=e)}
        log.debug("livejson: almanac generated in %.2f s", time.time() - t1)
        return out

    # ------------------------------------------------------------------
    # Rapports NOAA (texte) : NOAA/NOAA-AAAA-MM.txt (un par mois) et NOAA/NOAA-AAAA.txt (un
    # par année), au format des rapports climatologiques NOAA (en-têtes en anglais), dans les
    # unités par défaut du site ([[units]] : température, pluie, vent). Calculés à partir des
    # résumés journaliers de weewx (journées de 0 h à 24 h).
    # ------------------------------------------------------------------
    # unité affichée ([[units]]) -> (unité weewx, libellé ASCII, décimales)
    NOAA_UNITS = {
        "temp": {"°C": ("degree_C", "C", 1), "°F": ("degree_F", "F", 1)},
        "rain": {"mm": ("mm", "mm", 1), "in": ("inch", "in", 2)},
        "wind": {"km/h": ("km_per_hour", "km/h", 1), "m/s": ("meter_per_second", "m/s", 1),
                 "mph": ("mile_per_hour", "mph", 1), "kn": ("knot", "knots", 1)},
    }

    def _noaa_units(self):
        du = self.display_units or {}
        out = {}
        for g, table in self.NOAA_UNITS.items():
            out[g] = table.get(du.get(g), next(iter(table.values())))
        return out

    def _noaa_days(self, dbm, start, end, U):
        """Valeurs journalières de start à end (résumés journaliers) : {date: {clé: valeur}},
        dans les unités U ; heures en secondes Unix."""
        rows = {}

        def read(table, cols, obs, pick):
            sql = ("SELECT dateTime, %s FROM %s_day_%s WHERE dateTime >= ? AND dateTime < ? ORDER BY dateTime"
                   % (cols, dbm.table_name, table))
            try:
                res = list(dbm.genSql(sql, (start, end)))
            except Exception as e:
                log.debug("livejson: NOAA, daily summary %s unavailable: %s", table, e)
                return
            unit, group = weewx.units.getStandardUnitType(dbm.std_unit_system, obs)
            g = {"outTemp": "temp", "rain": "rain"}.get(obs, "wind")

            def conv(v):
                if v is None:
                    return None
                return weewx.units.convert(weewx.units.ValueTuple(v, unit, group), U[g][0])[0]
            for r in res:
                vals = {k: v for k, v in pick(r[1:], conv).items() if v is not None}
                if vals:
                    rows.setdefault(datetime.date.fromtimestamp(r[0]), {}).update(vals)

        def avg(ws, st):
            return ws / st if ws is not None and st else None
        read(self.col("outTemp"), "min, mintime, max, maxtime, wsum, sumtime", "outTemp",
             lambda r, c: {"tmin": c(r[0]), "tmint": r[1], "tmax": c(r[2]), "tmaxt": r[3], "tavg": c(avg(r[4], r[5]))})
        read(self.col("rain"), "sum", "rain", lambda r, c: {"rain": c(r[0]) if r[0] is not None else None})
        # vent : vitesse moyenne, rafale maximale et son heure, vecteur moyen (direction)
        read("wind", "max, maxtime, wsum, sumtime, xsum, ysum", "windSpeed",
             lambda r, c: {"gust": c(r[0]), "gustt": r[1], "wind": c(avg(r[2], r[3])),
                           "xsum": r[4], "ysum": r[5]})
        return rows

    def _noaa_head(self, title):
        stn = self.generator.stn_info
        lat, lon = self._coords()

        def dm(v, pos, neg):
            if v is None:
                return "--"
            a = abs(v)
            return "%d-%05.2f %s" % (int(a), (a - int(a)) * 60, pos if v >= 0 else neg)
        # altitude de la station (weewx : [Station] altitude, sinon console), convertie dans
        # l'unité d'altitude du site ([[units]] altitude : m par défaut, ou ft)
        ft = (self.display_units or {}).get("alt") == "ft"
        try:
            v = weewx.units.convert(stn.altitude_vt, "foot" if ft else "meter")[0]
            elev = "%.0f %s" % (v, "ft" if ft else "m")
        except Exception:
            elev = "--"
        return [title.center(84).rstrip(), "", "",
                "NAME: %s" % self.station_label(),
                "ELEV: %s    LAT: %s    LONG: %s" % (elev, dm(lat, "N", "S"), dm(lon, "E", "W")), "", ""]

    @staticmethod
    def _noaa_table(widths, heads, rows):
        """Tableau à colonnes fixes (alignées à droite) : lignes d'en-tête, tirets, lignes."""
        def line(cells):
            return " ".join(str(c if c is not None else "").rjust(w) for c, w in zip(cells, widths)).rstrip()
        out = [line(h) for h in heads]
        out.append("-" * (sum(widths) + len(widths) - 1))
        out += [line(r) if r is not None else "-" * (sum(widths) + len(widths) - 1) for r in rows]
        return out

    def noaa_month(self, timespan, db_lookup):
        """Rapport NOAA mensuel (texte)."""
        dbm = db_lookup(self.binding)
        start, end = int(timespan.start), int(timespan.stop)
        U = self._noaa_units()
        dt, dr, dw = U["temp"][2], U["rain"][2], U["wind"][2]
        base = 18.3 if U["temp"][0] == "degree_C" else 65.0      # base des degrés-jours
        rows = self._noaa_days(dbm, start, end, U)
        first = datetime.date.fromtimestamp(start + 43200)
        f = lambda v, d: None if v is None else "%.*f" % (d, v)
        hm = lambda t: None if t is None else time.strftime("%H:%M", time.localtime(t))
        lines, days = [], []
        d = first
        while d.month == first.month:
            r = rows.get(d, {})
            ta = r.get("tavg")
            r["hdd"] = None if ta is None else max(0.0, base - ta)
            r["cdd"] = None if ta is None else max(0.0, ta - base)
            days.append((d, r))
            lines.append(["%02d" % d.day, f(ta, dt), f(r.get("tmax"), dt), hm(r.get("tmaxt")),
                          f(r.get("tmin"), dt), hm(r.get("tmint")), f(r["hdd"], 1), f(r["cdd"], 1),
                          f(r.get("rain"), dr), f(r.get("wind"), dw), f(r.get("gust"), dw), hm(r.get("gustt")),
                          self._vecdir(r.get("xsum"), r.get("ysum"))])
            d += datetime.timedelta(days=1)

        def ext(key, fn):
            vals = [(r[key], dd.day) for dd, r in days if r.get(key) is not None]
            return fn(vals, key=lambda x: x[0]) if vals else (None, None)

        def tot(key):
            vals = [r[key] for _dd, r in days if r.get(key) is not None]
            return sum(vals) if vals else None

        def mean(key):
            vals = [r[key] for _dd, r in days if r.get(key) is not None]
            return sum(vals) / len(vals) if vals else None
        hi, hid = ext("tmax", max)
        lo, lod = ext("tmin", min)
        gu, gud = ext("gust", max)
        xs, ys = tot("xsum"), tot("ysum")
        summary = ["", f(mean("tavg"), dt), f(hi, dt), hid, f(lo, dt), lod, f(tot("hdd"), 1), f(tot("cdd"), 1),
                   f(tot("rain"), dr), f(mean("wind"), dw), f(gu, dw), gud, self._vecdir(xs, ys)]
        widths = [3, 6, 6, 6, 6, 6, 6, 6, 7, 6, 6, 6, 4]
        heads = [["", "", "", "", "", "", "HEAT", "COOL", "", "AVG", "", "", ""],
                 ["", "MEAN", "", "", "", "", "DEG", "DEG", "", "WIND", "", "", "DOM"],
                 ["DAY", "TEMP", "HIGH", "TIME", "LOW", "TIME", "DAYS", "DAYS", "RAIN", "SPEED", "HIGH", "TIME", "DIR"]]
        tab = self._noaa_table(widths, heads, lines + [None])
        lab = " ".join(str(c).rjust(w) for c, w in zip(
            ["", "MEAN", "HIGH", "DAY", "LOW", "DAY", "HDD", "CDD", "TOTAL", "AVG", "HIGH", "DAY", "DIR"], widths)).rstrip()
        val = " ".join(str(c if c is not None else "").rjust(w) for c, w in zip(summary, widths)).rstrip()
        out = self._noaa_head("MONTHLY CLIMATOLOGICAL SUMMARY for %s %d" % (calendar.month_abbr[first.month], first.year))
        out += [("TEMPERATURE (%s), RAIN (%s), WIND SPEED (%s)" % (U["temp"][1], U["rain"][1], U["wind"][1])).center(84).rstrip(), ""]
        out += tab + [lab, val, "", "Degree days: base %s %s." % (f(base, 1), U["temp"][1]), ""]
        return "\n".join(out)

    def noaa_year(self, timespan, db_lookup):
        """Rapport NOAA annuel (texte) : une ligne par mois (température, pluie, vent)."""
        dbm = db_lookup(self.binding)
        start, end = int(timespan.start), int(timespan.stop)
        U = self._noaa_units()
        dt, dr, dw = U["temp"][2], U["rain"][2], U["wind"][2]
        celsius = U["temp"][0] == "degree_C"
        base = 18.3 if celsius else 65.0
        hot, frz, cold = (30.0, 0.0, -18.0) if celsius else (90.0, 32.0, 0.0)
        r1, r2, r3 = (0.2, 2.0, 20.0) if U["rain"][0] == "mm" else (0.01, 0.1, 1.0)
        rows = self._noaa_days(dbm, start, end, U)
        year = datetime.date.fromtimestamp(start + 43200).year
        f = lambda v, d: None if v is None else "%.*f" % (d, v)
        T, P, W = [], [], []
        allm = []
        for m in range(1, 13):
            md = [(d, r) for d, r in sorted(rows.items()) if d.month == m and d.year == year]
            allm.append(md)

        def stats(md):
            def vals(k):
                return [(r[k], d) for d, r in md if r.get(k) is not None]
            tx, tn, ta = vals("tmax"), vals("tmin"), vals("tavg")
            rn, gu, wi = vals("rain"), vals("gust"), vals("wind")
            avg = lambda v: sum(x for x, _ in v) / len(v) if v else None
            s = {
                "mx": avg(tx), "mn": avg(tn), "mean": avg(ta),
                "hdd": sum(max(0.0, base - x) for x, _ in ta) if ta else None,
                "cdd": sum(max(0.0, x - base) for x, _ in ta) if ta else None,
                "hi": max(tx, key=lambda x: x[0]) if tx else (None, None),
                "lo": min(tn, key=lambda x: x[0]) if tn else (None, None),
                "n_hot": sum(1 for x, _ in tx if x >= hot) if tx else None,
                "n_ice": sum(1 for x, _ in tx if x <= frz) if tx else None,
                "n_frz": sum(1 for x, _ in tn if x <= frz) if tn else None,
                "n_cold": sum(1 for x, _ in tn if x <= cold) if tn else None,
                "rain": sum(x for x, _ in rn) if rn else None,
                "rmax": max(rn, key=lambda x: x[0]) if rn else (None, None),
                "r1": sum(1 for x, _ in rn if x >= r1) if rn else None,
                "r2": sum(1 for x, _ in rn if x >= r2) if rn else None,
                "r3": sum(1 for x, _ in rn if x >= r3) if rn else None,
                "wind": avg(wi),
                "gust": max(gu, key=lambda x: x[0]) if gu else (None, None),
            }
            xs = [r["xsum"] for _d, r in md if r.get("xsum") is not None]
            ys = [r["ysum"] for _d, r in md if r.get("ysum") is not None]
            s["dir"] = self._vecdir(sum(xs), sum(ys)) if xs and ys else None
            return s

        def day_of(pair, with_month):
            v, d = pair
            if d is None:
                return None
            return "%02d-%02d" % (d.month, d.day) if with_month else "%02d" % d.day

        def rows_for(s, label, with_month):
            T.append([label, f(s["mx"], dt), f(s["mn"], dt), f(s["mean"], dt), f(s["hdd"], 1), f(s["cdd"], 1),
                      f(s["hi"][0], dt), day_of(s["hi"], with_month), f(s["lo"][0], dt), day_of(s["lo"], with_month),
                      s["n_hot"], s["n_ice"], s["n_frz"], s["n_cold"]])
            P.append([label, f(s["rain"], dr), f(s["rmax"][0], dr), day_of(s["rmax"], with_month), s["r1"], s["r2"], s["r3"]])
            W.append([label, f(s["wind"], dw), f(s["gust"][0], dw), day_of(s["gust"], with_month), s["dir"]])
        for m, md in enumerate(allm, 1):
            if md:
                rows_for(stats(md), "%d %02d" % (year, m), False)
            else:
                T.append(["%d %02d" % (year, m)]); P.append(["%d %02d" % (year, m)]); W.append(["%d %02d" % (year, m)])
        whole = [x for md in allm for x in md]
        out = self._noaa_head("ANNUAL CLIMATOLOGICAL SUMMARY for %d" % year)
        if not whole:
            return "\n".join(out + ["No data.", ""])
        T.append(None); P.append(None); W.append(None)
        rows_for(stats(whole), "", True)
        g = lambda v: ("%g" % v)
        tu = U["temp"][1]
        out += ["TEMPERATURE (%s), HEAT BASE %s, COOL BASE %s" % (tu, f(base, 1), f(base, 1)), ""]
        out += self._noaa_table(
            [7, 6, 6, 6, 6, 6, 6, 5, 6, 5, 5, 5, 5, 5],
            [["", "MEAN", "MEAN", "", "HEAT", "COOL", "", "", "", "", "MAX", "MAX", "MIN", "MIN"],
             ["", "MAX", "MIN", "", "DEG", "DEG", "", "", "", "", ">=", "<=", "<=", "<="],
             ["YR MO", "", "", "MEAN", "DAYS", "DAYS", "HI", "DAY", "LOW", "DAY", g(hot), g(frz), g(frz), g(cold)]], T)
        out += ["", "", "RAIN (%s)" % U["rain"][1], ""]
        out += self._noaa_table(
            [7, 7, 7, 5, 6, 6, 6],
            [["", "", "MAX", "", "DAYS", "DAYS", "DAYS"],
             ["", "", "OBS.", "", "RAIN", "RAIN", "RAIN"],
             ["YR MO", "TOTAL", "DAY", "DATE", ">=" + g(r1), ">=" + g(r2), ">=" + g(r3)]], P)
        out += ["", "", "WIND SPEED (%s)" % U["wind"][1], ""]
        out += self._noaa_table(
            [7, 6, 6, 5, 4],
            [["", "", "", "", "DOM"], ["YR MO", "AVG", "HIGH", "DATE", "DIR"]], W)
        out.append("")
        return "\n".join(out)

    def noaa_index(self, stop, db_lookup):
        """Période couverte par les rapports NOAA (page noaa.html) : premier et dernier mois."""
        try:
            first = self._first_ts
            if first is None:
                first = self._first_ts = db_lookup(self.binding).firstGoodStamp() or 0
        except Exception:
            first = 0
        last = datetime.date.fromtimestamp(stop - 1)
        f = datetime.date.fromtimestamp(first) if first else last
        return {"first": "%04d-%02d" % (f.year, f.month), "last": "%04d-%02d" % (last.year, last.month)}

    # ------------------------------------------------------------------
    # Page « Extrêmes » : records absolus, classements (jours, mois, averses) et plus
    # longues périodes de gel, de sécheresse et de pluie, depuis le début des données.
    # ------------------------------------------------------------------
    def _day_table(self, dbm, obs, cols):
        """Lignes du résumé journalier de « obs » (colonnes demandées) + fonction de conversion."""
        col = self.col(obs)
        sql = "SELECT dateTime, %s FROM %s_day_%s ORDER BY dateTime" % (", ".join(cols), dbm.table_name, col)
        try:
            rows = list(dbm.genSql(sql))
        except Exception as e:
            log.debug("livejson: daily summary %s unavailable: %s", obs, e)
            return [], None
        unit, group = weewx.units.getStandardUnitType(dbm.std_unit_system, col)

        def conv(v):
            if v is None:
                return None
            return self._conv(weewx.units.ValueTuple(v, unit, group), obs).value
        return rows, conv

    def extremes(self, stop, db_lookup):
        t1 = time.time()
        dbm = db_lookup(self.binding)
        top = self.ext_top
        today = datetime.date.fromtimestamp(stop - 1)
        midnight = int(time.mktime(today.timetuple()))
        r1 = lambda v: None if v is None else round(v, 1)
        out = {"version": VERSION, "generated": int(time.time()), "top": top,
               "thresholds": {"rainDay": self.ext_wet, "coverage": self.ext_cover}}

        # --- température : résumés journaliers ---
        trows, tconv = self._day_table(dbm, "outTemp", ("min", "mintime", "max", "maxtime", "wsum", "sumtime"))
        tdays = []          # (début du jour, min, mintime, max, maxtime, moyenne, couverture)
        for ts, mn, mnt, mx, mxt, ws, st in trows:
            if mn is None:
                continue
            avg = tconv(ws / st) if ws is not None and st else None
            tdays.append((int(ts), tconv(mn), mnt, tconv(mx), mxt, avg, (st or 0) / 86400.0))
        # --- pluie ---
        rrows, rconv = self._day_table(dbm, "rain", ("sum", "count", "sumtime"))
        rdays = [(int(ts), rconv(sm) or 0.0) for ts, sm, n, st in rrows if n]
        # jours suffisamment mesurés (aujourd'hui toujours admis) : seuls comptés dans les
        # mois et les périodes, pour qu'une panne ne passe pas pour un jour sec
        rok = {int(ts) for ts, sm, n, st in rrows
               if n and ((st or 0) / 86400.0 >= self.ext_cover or int(ts) >= midnight)}
        firsts = [d[0] for d in tdays[:1]] + [d[0] for d in rdays[:1]]
        out["since"] = min(firsts) if firsts else None

        # --- records absolus ---
        rec = {}
        if tdays:
            lo = min(tdays, key=lambda d: d[1])
            hi = max((d for d in tdays if d[3] is not None), key=lambda d: d[3], default=None)
            rec["tmin"] = {"v": r1(lo[1]), "t": lo[2]}
            if hi:
                rec["tmax"] = {"v": r1(hi[3]), "t": hi[4]}
        for obs, k, cols in (("barometer", "p", ("min", "mintime", "max", "maxtime")),):
            rows, conv = self._day_table(dbm, obs, cols)
            rows = [r for r in rows if r[1] is not None]
            if rows:
                lo = min(rows, key=lambda r: r[1])
                hi = max((r for r in rows if r[3] is not None), key=lambda r: r[3], default=None)
                rec[k + "min"] = {"v": r1(conv(lo[1])), "t": lo[2]}
                if hi:
                    rec[k + "max"] = {"v": r1(conv(hi[3])), "t": hi[4]}
        rows, conv = self._day_table(dbm, "windGust", ("max", "maxtime"))
        rows = [r for r in rows if r[1] is not None]
        if rows:
            hi = max(rows, key=lambda r: r[1])
            rec["gust"] = {"v": r1(conv(hi[1])), "t": hi[2]}
        if rdays:
            ts, v = max(rdays, key=lambda d: d[1])
            rec["rainDay"] = {"v": r1(v), "t": ts}
        out["records"] = rec

        # --- jours : moyenne journalière (jours complets, hors aujourd'hui) ---
        full = [d for d in tdays if d[5] is not None and d[6] >= self.ext_cover and d[0] < midnight]
        out["coldDays"] = [{"v": r1(d[5]), "t": d[0]} for d in sorted(full, key=lambda d: (d[5], -d[0]))[:top]]
        out["hotDays"] = [{"v": r1(d[5]), "t": d[0]} for d in sorted(full, key=lambda d: (-d[5], -d[0]))[:top]]
        out["wetDays"] = [{"v": r1(v), "t": ts} for ts, v in sorted(rdays, key=lambda d: (-d[1], -d[0]))[:top] if v > 0]

        # --- averses : plus forte pluie en une heure (heure d'horloge), une par jour ---
        out["showers"] = self._showers(dbm, top)

        # --- mois complets (hors mois en cours) ---
        months = {}
        for ts, ws, st in ((int(r[0]), r[5], r[6]) for r in trows):
            d = datetime.date.fromtimestamp(ts)
            m = months.setdefault((d.year, d.month), {"ws": 0.0, "st": 0.0, "tdays": 0, "rain": 0.0, "rdays": 0})
            if ws is not None and st:
                m["ws"] += ws; m["st"] += st; m["tdays"] += 1
        for ts, v in rdays:
            d = datetime.date.fromtimestamp(ts)
            m = months.setdefault((d.year, d.month), {"ws": 0.0, "st": 0.0, "tdays": 0, "rain": 0.0, "rdays": 0})
            m["rain"] += v
            m["rdays"] += ts in rok
        tm, rm = [], []
        for (y, mo), m in months.items():
            if (y, mo) >= (today.year, today.month):
                continue
            ndays = (datetime.date(y + (mo == 12), mo % 12 + 1, 1) - datetime.date(y, mo, 1)).days
            # mois complet : au plus un jour manquant, couverture globale ≥ min_day_coverage
            if m["tdays"] >= ndays - 1 and m["st"] >= ndays * 86400 * self.ext_cover:
                tm.append((tconv(m["ws"] / m["st"]), y, mo))
            if m["rdays"] >= ndays - 1:
                rm.append((m["rain"], y, mo))
        mk = lambda v, y, mo: {"v": r1(v), "y": y, "m": mo}
        out["coldMonths"] = [mk(*x) for x in sorted(tm, key=lambda x: (x[0], -x[1], -x[2]))[:top]]
        out["hotMonths"] = [mk(*x) for x in sorted(tm, key=lambda x: (-x[0], -x[1], -x[2]))[:top]]
        out["wetMonths"] = [mk(*x) for x in sorted(rm, key=lambda x: (-x[0], -x[1], -x[2]))[:top]]
        out["dryMonths"] = [mk(*x) for x in sorted(rm, key=lambda x: (x[0], -x[1], -x[2]))[:top]]

        # --- périodes : gel (enregistrements < 0 °C), sécheresse, pluie ---
        out["frost"] = self._frost_periods(dbm, tdays, top)
        out["dry"], out["wet"] = self._rain_periods(rdays, rok, top)
        log.debug("livejson: extremes generated in %.2f s", time.time() - t1)
        return out

    def _showers(self, dbm, top):
        """Plus fortes pluies sur une heure d'horloge locale (une par jour). Regroupement fait
        en Python : portable (SQLite, MySQL/MariaDB) et indépendant du fuseau horaire."""
        col = self.col("rain")
        sql = "SELECT dateTime, %s FROM %s WHERE %s > 0" % (col, dbm.table_name, col)
        hours = {}      # début de l'heure locale -> cumul (unités de la base)
        try:
            for ts, v in dbm.genSql(sql):
                t = int(ts) - 1                  # horodatage weewx = fin d'intervalle
                lt = time.localtime(t)
                h = t - lt.tm_min * 60 - lt.tm_sec
                hours[h] = hours.get(h, 0.0) + v
        except Exception as e:
            log.debug("livejson: showers unavailable: %s", e)
            return []
        unit, group = weewx.units.getStandardUnitType(dbm.std_unit_system, col)
        best = {}       # jour -> (mm, début de l'heure)
        for t, v in hours.items():
            mm = self._conv(weewx.units.ValueTuple(v, unit, group), "rain").value
            day = datetime.date.fromtimestamp(t)
            if day not in best or mm > best[day][0]:
                best[day] = (mm, t)
        lst = sorted(best.values(), key=lambda x: (-x[0], -x[1]))[:top]
        return [{"v": round(v, 1), "t": t} for v, t in lst]

    def _frost_periods(self, dbm, tdays, top):
        """Plus longues périodes continues sous 0 °C, d'après les enregistrements d'archive
        des seuls jours dont le minimum est négatif (jours consécutifs regroupés)."""
        cand = [d[0] for d in tdays if d[1] is not None and d[1] < 0.0]
        if not cand:
            return []
        ranges, cur = [], [cand[0], cand[0]]
        for ts in cand[1:]:
            if ts - cur[1] <= 90000:            # jour suivant (marge pour l'heure d'été)
                cur[1] = ts
            else:
                ranges.append(cur); cur = [ts, ts]
        ranges.append(cur)
        col = self.col("outTemp")
        unit, group = weewx.units.getStandardUnitType(dbm.std_unit_system, col)
        # 0 °C dans l'unité de la base : comparaison sans conversion, seules les valeurs
        # négatives sont converties
        zero = weewx.units.convert(weewx.units.ValueTuple(0.0, "degree_C", "group_temperature"), unit).value \
            if unit else 0.0
        conv = lambda v: self._conv(weewx.units.ValueTuple(v, unit, group), "outTemp").value
        periods = []
        for a, b in ranges:
            sql = ("SELECT dateTime, %s, interval FROM %s WHERE dateTime > ? AND dateTime <= ? "
                   "AND %s IS NOT NULL ORDER BY dateTime" % (col, dbm.table_name, col))
            try:
                rows = list(dbm.genSql(sql, (a, b + 90000)))
            except Exception as e:
                log.debug("livejson: frost periods unavailable: %s", e)
                return []
            run = None
            prev = None
            for ts, v, iv in rows:
                t = conv(v) if v < zero else None
                ivs = (iv or 5) * 60
                gap = prev is not None and ts - prev > 2 * ivs + 60
                if t is not None and not (run and gap):
                    if run is None:
                        run = {"start": ts - ivs, "end": ts, "w": 0.0, "n": 0.0, "min": t}
                    run["end"] = ts; run["w"] += t * ivs; run["n"] += ivs; run["min"] = min(run["min"], t)
                else:
                    if run:
                        periods.append(run)
                    run = None
                    if t is not None:                 # trou de données : nouvelle période
                        run = {"start": ts - ivs, "end": ts, "w": t * ivs, "n": ivs, "min": t}
                prev = ts
            if run:
                periods.append(run)
        periods.sort(key=lambda r: (-(r["end"] - r["start"]), -r["start"]))
        return [{"start": int(r["start"]), "end": int(r["end"]), "dur": int(r["end"] - r["start"]),
                 "avg": round(r["w"] / r["n"], 1) if r["n"] else None, "min": round(r["min"], 1)}
                for r in periods[:top]]

    def _rain_periods(self, rdays, rok, top):
        """Jours consécutifs sans pluie (sécheresse) et avec pluie ≥ seuil (périodes de pluie).
        Un jour sans données ou insuffisamment mesuré (absent de « rok ») interrompt la série."""
        rdays = [d for d in rdays if d[0] in rok]
        dry, wet = [], []
        cur_d = cur_w = None
        prev = None
        for ts, v in rdays:
            d = datetime.date.fromtimestamp(ts)
            cont = prev is not None and (d - prev).days == 1
            if not cont:
                if cur_d: dry.append(cur_d)
                if cur_w: wet.append(cur_w)
                cur_d = cur_w = None
            if v < 0.05:
                cur_d = [cur_d[0], ts, cur_d[2] + 1] if cur_d else [ts, ts, 1]
            elif cur_d:
                dry.append(cur_d); cur_d = None
            if v >= self.ext_wet - 1e-6:
                cur_w = [cur_w[0], ts, cur_w[2] + 1, cur_w[3] + v] if cur_w else [ts, ts, 1, v]
            elif cur_w:
                wet.append(cur_w); cur_w = None
            prev = d
        if cur_d: dry.append(cur_d)
        if cur_w: wet.append(cur_w)
        dry.sort(key=lambda x: (-x[2], -x[0]))
        wet.sort(key=lambda x: (-x[2], -x[3], -x[0]))
        return ([{"start": a, "end": b, "days": n} for a, b, n in dry[:top]],
                [{"start": a, "end": b, "days": n, "total": round(t, 1)} for a, b, n, t in wet[:top]])

    def _daily(self, start, stop, dbm):
        """Valeurs journalières lues directement dans les résumés journaliers
        (une requête par observation : rapide même sur 365 jours). Mesure sans résumé
        journalier (type dérivé xtypes…) : agrégats journaliers calculés par weewx."""
        series = {}
        for obs, aggs in self.series_aggs.items():
            table = "%s_day_%s" % (dbm.table_name, self.col(obs))
            sql = ("SELECT dateTime, min, max, wsum, sumtime, sum FROM %s "
                   "WHERE dateTime >= ? AND dateTime < ? ORDER BY dateTime" % table)
            try:
                rows = list(dbm.genSql(sql, (start, stop)))
            except Exception as e:
                log.debug("livejson: daily summary %s unavailable (%s): computed by weewx", obs, e)
                d = self._agg_series(TimeSpan(start, stop), dbm, 86400, {obs: aggs}).get(obs)
                if d:
                    series[obs] = d
                continue
            unit, group = weewx.units.getStandardUnitType(dbm.std_unit_system, self.col(obs))

            def conv(v):
                if v is None:
                    return None
                return _round(self._conv(weewx.units.ValueTuple(v, unit, group), obs).value)

            d = {agg: [] for agg in aggs}
            for ts, mn, mx, wsum, sumtime, sm in rows:
                vals = {
                    "min": mn, "max": mx, "sum": sm,
                    "avg": (wsum / sumtime) if wsum is not None and sumtime else None,
                }
                for agg in aggs:
                    v = conv(vals[agg])
                    if v is not None:
                        d[agg].append([int(ts), v])
            series[obs] = d
        return series

    @staticmethod
    def _day_counts(daily):
        t = daily.get("outTemp", {})
        rain = daily.get("rain", {}).get("sum", [])
        out = {
            "days": len(t.get("max", [])) or len(rain),
            "frostDays": sum(1 for _, v in t.get("min", []) if v < FROST_C),
            "hotDays": sum(1 for _, v in t.get("max", []) if v >= HOT_C),
            "rainDays": sum(1 for _, v in rain if v >= RAIN_DAY_MM - 1e-6),
            "thresholds": {"frost": FROST_C, "hot": HOT_C, "rain": RAIN_DAY_MM},
        }
        if rain:
            ts, v = max(rain, key=lambda p: p[1])
            out["maxDailyRain"] = {"value": v, "time": ts}
        return out

    def _period_stats(self, span, dbm):
        """Extrêmes (avec l'heure), moyennes et cumuls de la période, direction dominante."""
        stats = {}
        for obs, aggs in self.period_aggs.items():
            d = {}
            for agg in aggs:
                try:
                    vt = self._conv(weewx.xtypes.get_aggregate(self.col(obs), span, agg, dbm), obs)
                    if vt is None or vt.value is None:
                        continue
                    d[agg] = _round(vt.value)
                    if agg in ("min", "max"):
                        tt = weewx.xtypes.get_aggregate(self.col(obs), span, agg + "time", dbm)
                        d[agg + "Time"] = int(tt.value) if tt.value is not None else None
                except Exception as e:
                    log.debug("livejson: aggregate %s.%s unavailable: %s", obs, agg, e)
            if d:
                stats[obs] = d
        for key in self.sum_keys:
            try:
                vt = self._conv(weewx.xtypes.get_aggregate(self.col(key), span, "sum", dbm), key)
                stats.setdefault(key, {})["sum"] = _round(vt.value) if vt.value is not None else 0.0
            except Exception as e:
                log.debug("livejson: total %s unavailable: %s", key, e)
        try:
            vt = weewx.xtypes.get_aggregate("wind", span, "vecdir", dbm)
            if vt.value is not None:
                stats["windDir"] = {"vecdir": _round(vt.value, 0)}
        except Exception as e:
            log.debug("livejson: prevailing direction unavailable: %s", e)
        return stats


# ----------------------------------------------------------------------
# Générateur Cheetah du skin : celui de weewx, avec l'option [LiveJSON] [[archives]] pour
# les pages d'archives (sections [[SummaryByDay]], [[SummaryByMonth]], [[SummaryByYear]]) :
# désactivation par type de page (day / month / year / climato = false, d'après le nom du
# gabarit) et limite des pages « jour » aux N derniers jours (days = N ; 0 = toutes).
# ----------------------------------------------------------------------
ARCH_TEMPLATE_RE = re.compile(r"^(day|month|year|climato|NOAA)-%")


class LiveCheetahGenerator(CheetahGenerator):

    def _refresh_closed(self, section, gen_ts):
        """Méthode omm : le tableau climatologique du mois (ou de l'année) précédent a été
        produit pour la dernière fois avant que les valeurs de son dernier jour soient
        définitives (Tx et pluie : le 1er à 6 h UTC). weewx ne refait jamais la page d'une
        période passée : elle est supprimée, une seule fois après cette heure, pour être
        régénérée aussitôt avec les valeurs définitives."""
        try:
            rd = accumulateLeaves(section)
            by = rd.get("summarize_by")
            if by not in ("SummaryByMonth", "SummaryByYear"):
                return
            template, dest_dir, _enc, _binding = self._prepGen(rd)
            ref = gen_ts or time.time()
            today = datetime.date.fromtimestamp(ref - 1)
            cur = today.replace(day=1) if by == "SummaryByMonth" else today.replace(month=1, day=1)
            prev_last = cur - datetime.timedelta(days=1)
            prev = prev_last.replace(day=1) if by == "SummaryByMonth" else prev_last.replace(month=1, day=1)
            final = calendar.timegm((cur.year, cur.month, cur.day, 6, 0, 0))
            path = os.path.join(dest_dir, getFileName(template, time.mktime(prev.timetuple())))
            if ref >= final and os.path.exists(path) and os.path.getmtime(path) < final:
                os.remove(path)
                log.info("livejson: %s regenerated (values now final)", os.path.basename(path))
        except Exception as e:
            log.debug("livejson: refreshing previous climatological table: %s", e)

    def generate(self, section, section_name, gen_ts):
        a = _archive_options(self.skin_dict.get("LiveJSON", {}))
        if "template" in section:
            m = ARCH_TEMPLATE_RE.match(os.path.basename(str(section["template"])))
            if m and not a[m.group(1).lower()]:
                return 0
            if m and m.group(1) == "climato" and a["climato_method"] == "omm":
                self._refresh_closed(section, gen_ts)
        if section_name != "SummaryByDay" or not a["day"] or not a["days"]:
            return CheetahGenerator.generate(self, section, section_name, gen_ts)
        ref = gen_ts or time.time()
        # jour du rapport (un rapport de 00:00 appartient à la veille, comme dans arch_info)
        first = datetime.date.fromtimestamp(ref - 1) - datetime.timedelta(days=a["days"] - 1)
        first_ts = int(time.mktime(first.timetuple()))
        gd = CheetahGenerator.generator_dict
        orig = gd["SummaryByDay"]
        # seules les journées récentes sont produites (la fonction est rétablie ensuite)
        gd["SummaryByDay"] = lambda start_ts, stop_ts: orig(max(start_ts, first_ts), stop_ts)
        try:
            return CheetahGenerator.generate(self, section, section_name, gen_ts)
        finally:
            gd["SummaryByDay"] = orig
