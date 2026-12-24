# weewx-live — manuel d'utilisation

*Référence complète du skin. Pour l'installer avec les réglages de base, commencez par le
guide court : [README](../README.fr.md).*

Site météo pour une station **Davis Vantage Pro 2** (ou toute station) pilotée par **weewx**,
publiable sur un hébergement web **statique** : le serveur weewx reste sur le réseau local
et n'a pas besoin d'être joignable depuis internet. Version 1.2.

**Prérequis : weewx 4.6 ou plus récent** (weewx 4.6 à 4.10, weewx 5), sous Python 3.

*English version: [manual.md](manual.md).*

- **Tableau de bord** : pour chaque paramètre configuré, valeur actuelle, minimum et maximum
  du jour (avec l'heure) et graphique sur 24 h (durée réglable : `hours`). Mise à jour **en temps réel par MQTT**, ou à
  **chaque archive weewx** si MQTT est désactivé (réglage par défaut).
  - Panneaux spécialisés : température (écarts sur 1 h et 24 h, durée du gel en cours), vent (boussole, rafales),
    direction du vent (rose des vents et graphique de la direction sur 24 h), pluie (une barre
    par enregistrement + courbe de cumul, sur une seconde échelle à droite), humidité, pression (tendance sur 3 h).
  - Paramètres supplémentaires et **panneaux groupés** (ex. particules PM1 / PM2.5 / PM10).
  - Chaque panneau peut être **réduit** (valeurs seules) ; les panneaux développés sont affichés
    en tête, les panneaux réduits regroupés en dessous, en tuiles. Choix mémorisé par panneau dans le navigateur ; « Tout réduire » /
    « Tout développer ». Au premier affichage du tableau de bord, et pour tout paramètre
    ajouté ensuite dans `skin.conf`, les panneaux sont **réduits** (pages « jour » :
    développés). Les pages « jour » ont leur propre mémoire, commune à toutes les journées et
    distincte de celle du tableau de bord.
  - **Jauges** (tableau de bord) : sur les panneaux Température, Vent, Direction du vent,
    Humidité et Pression, un petit bouton remplace le texte par une jauge (valeur, aiguille,
    triangles pour les extrêmes du jour ou la direction dominante) ; un second clic revient au
    texte. Sous la jauge de température : le minimum, la moyenne et le maximum du jour, avec l'heure du
    minimum et du maximum. Le
    point de rosée reste affiché à côté de la température, sauf s'il est masqué dans
    « Réorganiser ». Choix mémorisé par panneau dans le navigateur et enregistré dans les profils. Les
    échelles suivent les unités choisies et s'allongent si une valeur les dépasse. Échelles et
    plages de couleur : tableau `GAUGES` de `app.js`.
  - **Légendes cliquables** : sur les graphiques à plusieurs courbes (tableau de bord, pages
    de détail et d'archives, Soleil et Lune, Ensembles, Météogramme), un clic (ou Entrée) sur
    un élément de la légende masque la courbe correspondante, un second clic la réaffiche.
    L'échelle et l'infobulle s'adaptent ; tout réapparaît au rechargement de la page.
  - **Infobulles synchronisées** : sur le tableau de bord, le survol d'un graphique affiche
    aussi le réticule, à la même heure, sur les graphiques des autres panneaux développés
    visibles à l'écran, et une seule infobulle regroupe leurs valeurs, une section par
    panneau dans l'ordre de la page (comme sur la page Météogramme) ; de même pour les
    graphiques température et précipitations des prévisions heure par heure.
  - **Soleil et Lune** : lever / coucher du soleil et de la lune, durée du jour et écart avec
    la veille, phase de la lune, courbes de hauteur et position actuelle, et course du soleil
    dans le ciel (aujourd'hui, 21 juin, équinoxe, 21 décembre, et lune du lever au coucher).
  - **Prévisions Open-Meteo** (7 jours, détail heure par heure, modèle au choix parmi 5),
    **radar** et **satellite** (cartes Windy, ou RainViewer / EUMETSAT).
  - Ordre des cadres choisi par l'administrateur ; chaque visiteur peut **réorganiser** et
    **masquer** cadres et panneaux, et enregistrer ces dispositions en **profils** pour passer
    de l'une à l'autre.
  - **Ce jour et ce mois au fil des ans** : records de chaque année pour la date du jour et le
    mois en cours, comparés aux valeurs actuelles.
- **Une page par paramètre** (menu « Données » ou titre d'un panneau) : statistiques et
  graphique sur **24 h, 7 jours, 30 jours, 365 jours et 730 jours**,
  l'un sous l'autre.
- **Une page par période** (menu « Historique ») : 24 dernières heures, 7, 30 et
  365 derniers jours, avec une section par paramètre (statistiques et graphique).
- **Archives** (`archive.html?day=AAAA-MM-JJ`, `?month=AAAA-MM`, `?year=AAAA`) : une vue par
  jour (tous les panneaux du tableau de bord ; **activée par défaut**, `day = false` pour
  les désactiver), par mois et par année (une section par paramètre), avec sélecteur de date et
  navigation précédent / suivant (chaque type est désactivable). Une seule page lit les
  données de la période (`archive/day-AAAA-MM-JJ.json`…) ; les périodes passées sont produites
  en arrière-plan par un service weewx, sans retarder les rapports. Après le premier lancement du skin. La génération complète (en arrière plan) de tous les fichiers archives peut prendres quelques heures. 
- **Climatologie** (menu « Climatologie ») : tableau **mensuel** (`archive.html?climato=AAAA-MM`,
  une ligne par jour : températures, vent, secteur, pluie, humidité, pression ; lien vers
  l'archive de chaque jour) et **annuel** (`archive.html?climato=AAAA`, une ligne par
  mois : températures et nombres de jours de gel / sans dégel / forte chaleur, pluie, vent ;
  lien vers le tableau de chaque mois). Cellules colorées.
- **Météogramme** (menu « Prévisions » → « Météogramme », `meteogram.html`) : prévision
  horaire au sol et en altitude, modèle au choix (par défaut ICON, Météo-France, ECMWF, GFS
  et Met Office) : temps, température, nuages selon l'altitude, précipitations et cumul,
  neige, température et vent en altitude (isotherme 0 °C), vent et rafales.
- **Prévisions d'ensemble** (menu « Prévisions » → « Ensembles », `ensembles.html`, désactivées par défaut) : tous
  les membres des modèles d'ensemble d'Open-Meteo (ECMWF, GFS, ICON, GEM, Google…), moyenne
  groupée, pluie et probabilité par jour, comparaison des modèles, tableau jour après jour ;
  modèles et horizons configurables.
- **Vérification des prévisions** (menu « Prévisions », `verification.html`) : température min. / max.
  et pluie prévues par chaque modèle la veille et trois jours avant, comparées aux mesures de la
  station : erreur moyenne, biais, pluie annoncée et fausses alarmes ([détails](#verification)).
- **Vigilance météo** (menu « Prévisions » → « Vigilance météo », `vigilance.html`) :
  avertissements des services météorologiques nationaux par MeteoAlarm (Europe), le National
  Weather Service (États-Unis) et Environnement et Changement climatique Canada, pour un ou
  plusieurs lieux, dans un ou plusieurs pays ; pastilles des vigilances en cours (jaune, orange, rouge) en haut du
  tableau de bord, détail complet sur la page « Vigilance météo » ; mise à jour toutes les
  5 minutes.
- **Pages en français, anglais, allemand, italien ou polonais** (option `lang`, fichiers `lang/fr.conf`,
  `en.conf`, `de.conf`,`it.conf` et `pl.conf` du skin, selon les directives weewx) ; une autre langue
  s'ajoute avec un fichier de plus (voir [Langue des pages](#language)).
- **Climatologie globale** (« Climatologie » → « Climatologie globale », `climatology.html`) :
  une ligne par année pour un jour, un mois, une saison météorologique ou l'année entière
  (journées de 0 h à 24 h, résumés journaliers weewx ; durée de gel : somme des intervalles
  d'archive sous 0 °C), ligne « Moyenne » des périodes complètes, tri par colonne ; vues
  « Jour » et « Mois » : graphiques des températures et des précipitations au fil des ans.
- **Rapports NOAA** (« Climatologie » → « Rapports NOAA », `noaa.html`) : résumés
  climatologiques mensuels et annuels au format texte NOAA, pour chaque mois et chaque année
  de la base.
- **Analyse climatique** (« Climatologie » → « Analyse climatique », `reanalysis.html`) :
  l'année en cours au point de la station comparée aux normales et à toutes les années depuis
  1940 (réanalyse ERA5 d'Open-Meteo) : indicateurs et rangs, cumul de pluie et température
  quotidienne, mois par mois, anomalie annuelle, classements.
- **Page « Extrêmes »** : records absolus, classements (jours, mois, averses) et plus longues
  périodes de gel, de sécheresse et de pluie, sur toute la base de données.
- **Menu commun** : Tableau de bord, « Données » (page de détail de chaque paramètre configuré),
  « Historique » (24 dernières heures, 7, 30 et 365 jours, Archives, Extrêmes), Climatologie,
  Prévisions, Webcam, Éclairs, Réglages ; sur smartphone et écran peu large (760 px ou moins),
  un seul bouton « Menu » qui affiche le menu complet.
- Menu et page **« À propos »** facultatifs (`[[about]]`, exemple `about.html` à adapter).
- **Pied de page commun** à toutes les pages (`[[footer]]`) : station, version de weewx,
  clause de non-responsabilité, avertissement, copyright et contact.
- **Bouton « Haut de page »** sur toutes les pages : bouton rond en bas à droite, affiché
  après un défilement de 400 px ; un clic remonte en haut de la page (défilement doux, sauf
  si le système du visiteur demande de réduire les animations).
- Températures colorées selon leur valeur (bleus ≤ 0 °C, verts de 0 à 10 °C, jaune → rouge
  au-delà), thème clair / sombre automatique, affichage mobile.

Voir [DEMO](http://meteo-sciez.fr/weewx/WeewxLive/index.html)

![Tableau de bord, thèmes clair et sombre](../images/dashboard.jpg)

![Climatologie mensuelle et météogramme](../images/climatology-meteogram.jpg)

![Page de détail de la température : 24 heures, 7, 30, 365 et 730 jours](../images/detail-temperature.jpg)

**Sommaire** : [Contenu](#contents) · [1. Installer](#install) ·
[2. Envoi](#upload) · [3. MQTT](#mqtt) ·
[4. Configurer la page](#configure) ·
[5. Paramètres affichés](#parameters) ·
[6. Soleil et Lune, prévisions, cartes](#dashboard-extras) ·
[7. Au fil des ans](#over-the-years) ·
[8. Détail, archives, climatologie](#detail-pages) ·
[9. Extrêmes](#extremes) ·
[10. Ensembles](#ensembles) ·
[11. Météogramme](#meteogram) ·
[12. Couleurs](#temperature-colours) · [Notes](#notes) ·
[Caches](#caches)

<a id="contents"></a>

## Contenu

| Fichier | Rôle |
|---|---|
| `install.py` | installeur pour `weectl extension install` |
| `README.md`, `README.fr.md` | guide d'installation court (anglais, français) |
| `docs/manual.md`, `docs/manual.fr.md` | ce manuel (anglais, français) |
| `changelog.md`, `changelog.fr.md` | journal des modifications, version par version (anglais, français) |
| `bin/user/livejson.py` | extension weewx (SearchList) : calcule tous les fichiers JSON et les valeurs du gabarit |
| `skins/WeewxLive/skin.conf` | configuration du rapport : paramètres affichés, MQTT, prévisions, cartes, extrêmes |
| `skins/WeewxLive/skin.fr.conf` | copie de `skin.conf` aux commentaires en français (référence, non lue par weewx) |
| `skins/WeewxLive/lang/fr.conf`, `en.conf`, `de.conf`, `it.conf` | textes des pages en français, anglais, allemand et italien ([Langue des pages](#language)) |
| `skins/WeewxLive/i18n.js.tmpl` | textes de la langue choisie pour les scripts des pages (`i18n.js`) |
| `skins/WeewxLive/panels.inc` | panneaux des paramètres, partagés par le tableau de bord et les pages d'archives « jour » |
| `skins/WeewxLive/astro.inc`, `forecast.inc`, `maps.inc`, `climate.inc` | cadres « Soleil et Lune », « Prévisions », « Radar et satellite », « Ce jour et ce mois au fil des ans » du tableau de bord |
| `skins/WeewxLive/layout.js` | ordre et masquage des cadres et des panneaux de mesures du tableau de bord (bouton « Réorganiser ») |
| `skins/WeewxLive/archive.html.tmpl`, `archview.js` | page des archives (jour, mois, année, climatologie) : lit les données de la période dans `archive/` et les affiche |
| `skins/WeewxLive/archive/day-%Y-%m-%d.json.tmpl` | données d'une archive « jour » (un fichier par journée) |
| `skins/WeewxLive/archive/month-%Y-%m.json.tmpl`, `year-%Y.json.tmpl` | données des archives « mois » et « année » |
| `skins/WeewxLive/archive.js` | en-tête des archives : sélecteur de date, précédent / suivant |
| `skins/WeewxLive/archive/climato-%Y-%m.json.tmpl`, `climato-%Y.json.tmpl`, `skins/WeewxLive/climato.js` | tableaux climatologiques mensuel et annuel |
| `skins/WeewxLive/index.html.tmpl`, `app.js` | tableau de bord : gabarit Cheetah (un panneau par paramètre de `[[parameters]]`, configuration intégrée à la page) et script temps réel |
| `skins/WeewxLive/extras.js` | prévisions, radar et satellite du tableau de bord |
| `skins/WeewxLive/climate.js` | « Ce jour et ce mois au fil des ans » |
| `skins/WeewxLive/astro.js` | « Soleil et Lune » (affichage des données de l'almanach weewx) |
| `skins/WeewxLive/detail.html.tmpl`, `detail.js` | pages de détail par paramètre |
| `skins/WeewxLive/extremes.html.tmpl`, `extremes.js` | page « Extrêmes » |
| `skins/WeewxLive/ensembles.html.tmpl`, `ensembles.js` | page « Prévisions - Ensembles » |
| `skins/WeewxLive/verification.html.tmpl`, `verification.js` | page « Vérification des prévisions » |
| `skins/WeewxLive/reanalysis.html.tmpl`, `reanalysis.js` | page « Analyse climatique » |
| `skins/WeewxLive/meteogram.html.tmpl`, `meteogram.js` | page « Météogramme » |
| `skins/WeewxLive/wxtime.js.tmpl` | fuseau horaire de la station (les fonctions de date de toutes les pages sont dans `nav.js`) |
| `skins/WeewxLive/units.html.tmpl`, `units.js` | page « Réglages → Unités » (unités choisies par le visiteur) |
| `skins/WeewxLive/appearance.html.tmpl`, `appearance.js` | page « Réglages → Apparence » (mode clair / sombre et thème de couleurs choisis par le visiteur, [Apparence](#appearance)) |
| `skins/WeewxLive/noaa.html.tmpl`, `noaa.js`, `NOAA/*.txt.tmpl` | page « Climatologie → Rapports NOAA » et gabarits des rapports NOAA ([Rapports NOAA](#noaa)) |
| `skins/WeewxLive/theme.js.tmpl` | apparence par défaut du site, appliquée dans le `<head>` de chaque page (`theme.js`) |
| `skins/WeewxLive/webcam.html.tmpl`, `webcam.js` | page « Webcam » (images et vidéos de `[[webcam]]`) |
| `skins/WeewxLive/about.html` | exemple de page « À propos », à adapter ([Page « À propos »](#about)) |
| `skins/WeewxLive/vigilance.html.tmpl`, `warnings.js` | vigilance météo MeteoAlarm : pastilles du tableau de bord et page « Vigilance météo » ([Vigilance météo](#warnings)) |
| `skins/WeewxLive/admin.html.tmpl`, `admin.js` | page « Réglages → Admin » (entrée et sortie du [mode admin](#admin-mode)) |
| `skins/WeewxLive/wxicons.js` | codes météo WMO et pictogrammes (prévisions du tableau de bord, météogramme) |
| `skins/WeewxLive/nav.js` | heure de la station (fonctions de date), unités, mode admin, menu commun ([ajouter un menu ou une entrée](#menu)), pied de page, bouton « Haut de page » ; nom, sous-titre et logo des pages statiques |
| `skins/WeewxLive/minichart.js` | moteur de graphiques canvas + échelles de couleur des températures |
| `skins/WeewxLive/style.css` | styles des pages |
| `skins/WeewxLive/theme.css` | thèmes de couleurs, clairs et sombres (importé par `style.css`) |
| `skins/WeewxLive/data/*.json.tmpl`, `config.json.tmpl` | gabarits des fichiers JSON |
| `skins/WeewxLive/vendor/leaflet/` | bibliothèque de cartes Leaflet 1.9.4 (RainViewer / EUMETSAT) |
| `skins/WeewxLive/images/logo.png` | logo d'exemple, affiché par défaut ([Logo](#logo)) |
| `skins/WeewxLive/img/`, `vendor/mqtt.min.js` | à créer soi-même : logo ([Logo](#logo)) et copie locale de mqtt.js ([mqtt.js en local](#mqtt-js)) |

weewx produit à la racine du dossier `HTML_ROOT` du rapport (voir
[Dossier de sortie](#html-root)) :

| Fichier | Contenu | Régénération |
|---|---|---|
| `index.html` | tableau de bord | à chaque archive |
| `config.json` | configuration de la page | à chaque archive |
| `wxtime.js` | fuseau horaire de la station ([Heure de la station](#station-time)) | à chaque archive |
| `i18n.js` | textes de la langue choisie ([Langue des pages](#language)) | à chaque archive |
| `theme.js` | apparence par défaut ([Apparence](#appearance)) | à chaque archive |
| `detail.html`, `extremes.html`, `ensembles.html`, `meteogram.html`, `units.html`, `appearance.html`, `noaa.html`, `reanalysis.html`, `verification.html`, `admin.html`, `webcam.html`, `vigilance.html` | pages traduites (gabarits) | à chaque archive |
| `data/history.json` | séries 24 h, extrêmes et cumuls du jour | à chaque archive |
| `data/p24h.json` | page de détail, 24 h | à chaque archive |
| `data/p7d.json` | 7 jours | 30 min max. |
| `data/p30d.json`, `p365d.json`, `p730d.json` | 30, 365, 730 jours | 1 h max. |
| `data/climate.json` | au fil des ans | 15 min max. |
| `data/extremes.json` | records | 1 h max. |
| `data/forecast.json` | prévisions Open-Meteo de chaque modèle de la liste (cache) | à chaque archive, téléchargement 1 fois par heure et par modèle |
| `data/astro.json` | soleil et lune du jour (almanach weewx) | à chaque archive |
| `data/meteogram.json` | météogramme Open-Meteo (sol et niveaux de pression, 5 modèles) | toutes les 30 min, téléchargement au plus une fois par heure et par modèle |
| `data/ensembles.json` | prévisions d'ensemble Open-Meteo (membres) | toutes les 30 min, téléchargement au plus une fois par 3 h et par modèle |
| `data/verification.json` | vérification des prévisions : scores de chaque modèle | à chaque archive, calcul une fois par jour (`[[verification]] time`) |
| `data/reanalysis.json` | analyse climatique (réanalyse ERA5 d'Open-Meteo) | toutes les 30 min ; historique téléchargé une fois, puis les derniers jours toutes les 6 h |
| `data/warnings.json` | vigilance météo de chaque lieu (MeteoAlarm, NWS, ECCC) | à chaque archive, téléchargement au plus une fois par 5 min et par source (MeteoAlarm : par pays) |
| `archive.html` | page des archives (jour, mois, année, climatologie) | à chaque archive |
| `archive/day-…`, `month-…`, `year-…`, `climato-….json` | données des archives (`.json.gz` avec `compress = true`) | période en cours à chaque archive ; périodes passées une fois, en arrière-plan (`LiveArchiveService`) |
| `NOAA/NOAA-AAAA-MM.txt`, `NOAA-AAAA.txt` | rapports NOAA ([Rapports NOAA](#noaa)) | période en cours à chaque archive ; périodes passées une fois |
| `*.js`, `style.css`, `theme.css`, `img/`, `vendor/` | fichiers copiés | à chaque archive (le FTP n'envoie que les fichiers modifiés) |

Les données d'archives des périodes passées ne sont générées qu'une fois. La page qui les
affiche (`archive.html`) est générée à chaque archive : elle suit donc toujours la version
installée, la langue et la configuration. Pour refaire les données (après un changement de
`climato_method`, ou pour avoir les valeurs horaires des mois produits avant la version 1.44), supprimez le dossier `archive/` de `HTML_ROOT` : le service le
reproduit en arrière-plan (voir [Archives](#archives)).

Les extrêmes du jour viennent des résumés journaliers de weewx (ils incluent les pics
mesurés entre deux archives). Les unités sont converties par weewx lui-même, quel que soit
le système d'unités de la base (US, METRIC, METRICWX) : °C, km/h, mm, mm/h, hPa, W/m², %,
µg/m³, h (durées), hPa/h, cm, °C·j, Wh, lx… (groupes d'unités de `GROUP_TARGET` dans
`livejson.py` ; les autres mesures restent dans l'unité de la base).

<a id="install"></a>

## 1. Installer l'extension

**Version minimum : weewx 4.6** (Python 3). weewx 4.5 et antérieurs ne sont pas compatibles
(voir [Notes](#notes)).

```bash
# weewx 5
weectl extension install https://github.com/Jterrettaz/WeewxLive/releases/download/latest/weewx-live.zip
# weewx 4
sudo wee_extension --install https://github.com/Jterrettaz/WeewxLive/releases/download/latest/weewx-live.zip
```

L'installeur ajoute dans `weewx.conf` :

```ini
[StdReport]
    [[WeewxLive]]
        skin = WeewxLive
        enable = true
```

**Ordre des rapports** : `[[WeewxLive]]` doit être placé **avant** `[[FTP]]` / `[[RSYNC]]`,
sinon les fichiers sont envoyés avec un cycle de retard. weewx 5 le fait automatiquement ;
avec weewx 4, déplacez la section à la main.

**Mise à jour** : la réinstallation remplace `skin.conf` et les fichiers du skin (dont
`minichart.js`). Placez vos réglages dans `weewx.conf` (voir
[Conserver ses réglages](#keep-settings)).
Avant de copier le nouveau `skin.conf`, l'installeur renomme l'ancien en
`skin.conf.AAAAMMJJHHMM` (date et heure de l'installation) s'il diffère du nouveau : les
réglages précédents ne sont jamais perdus ; comparez les deux fichiers et reportez les
réglages utiles (de préférence dans `weewx.conf`). Les anciennes copies ne sont pas
supprimées, pas même par `weectl extension uninstall`, qui laisse aussi `skin.conf` dans
`skins/WeewxLive/` : supprimez-les à la main quand elles ne servent plus.

<a id="upload"></a>

## 2. Envoi vers l'hébergement web

Utilisez le rapport FTP ou RSYNC standard de weewx :

```ini
[StdReport]
    [[WeewxLive]]
        skin = WeewxLive
        enable = true
        HTML_ROOT = public_html/live   # dossier de sortie (voir ci-dessous)

    [[FTP]]
        skin = Ftp
        enable = true
        user = moncompte
        password = ********
        server = ftp.mon-hebergeur.fr
        path = /www/meteo          # avec HTML_ROOT = public_html/live : https://mon-site/meteo/live/
        secure_ftp = true
```

ou

```ini
    [[RSYNC]]
        skin = Rsync
        enable = true
        server = mon-serveur.fr
        user = meteo
        path = /var/www/meteo
        delete = false
```

`FTP`/`RSYNC` envoient tout le contenu de `HTML_ROOT` (celui de `[StdReport]`), donc le
dossier de WeewxLive avec le reste (skin Seasons, etc.).

<a id="html-root"></a>

### Dossier de sortie (`HTML_ROOT`)

Les fichiers du skin sont à la racine de `skins/WeewxLive/` : weewx génère donc les pages **à la racine du `HTML_ROOT` du
rapport**. L'installeur ne règle pas ce dossier ; choisissez-le dans `weewx.conf` :

```ini
[StdReport]
    HTML_ROOT = public_html            # dossier commun (Seasons, FTP…)
    [[WeewxLive]]
        skin = WeewxLive
        HTML_ROOT = public_html/live   # pages sous …/live/
```

- Sans `HTML_ROOT` dans `[[WeewxLive]]`, les pages sont écrites directement dans le
  `HTML_ROOT` commun : `index.html` y **remplace celui du skin Seasons** s'il est actif.
- Un chemin relatif part de `WEEWX_ROOT` ; avec le paquet Debian/Ubuntu (`HTML_ROOT =
  /var/www/html/weewx`), indiquez le chemin complet, par exemple
  `HTML_ROOT = /var/www/html/weewx/live` (page locale sur `http://serveur-weewx/weewx/live/`).
- Si le dossier choisi est dans le `HTML_ROOT` commun, le rapport FTP / RSYNC l'envoie avec
  le reste ; sinon, configurez son envoi séparément.
- Ancienne installation : les fichiers déjà générés dans `…/live/` restent en place ; avec
  `HTML_ROOT = public_html/live`, ils sont simplement mis à jour.

### Fréquence

Par défaut, un cycle à chaque archive (`archive_interval`, souvent 300 s). Pour une autre
fréquence (ex. toutes les 10 min) — à reporter aussi sur `[[FTP]]` pour rester synchronisé :

```ini
    [[WeewxLive]]
        report_timing = */10 * * * *
```

La page affiche un bandeau si `data/history.json` a plus de 30 minutes (génération ou envoi
interrompu).

<a id="mqtt"></a>

## 3. Temps réel : MQTT (facultatif)

### Avec MQTT

Les visiteurs reçoivent les mesures directement du broker, qui doit donc être joignable
depuis internet, en **WebSocket sécurisé (`wss://`)** si la page est en HTTPS. Deux options :

- **Broker hébergé** (offres gratuites de type HiveMQ Cloud, EMQX Cloud…) : WebSocket TLS
  fourni, aucun serveur à gérer ;
- **Mosquitto sur un VPS / le serveur web**, avec `listener 9001` + `protocol websockets`
  derrière un reverse proxy HTTPS (nginx `location /mqtt` avec `Upgrade`/`Connection`).

weewx se connecte au broker en **sortant**. Configuration weewx-mqtt (`weewx.conf`) :

```ini
[StdRESTful]
    [[MQTT]]
        server_url = mqtts://weewx:MOT_DE_PASSE@broker.example.org:8883/
        topic = weather
        unit_system = METRIC
        binding = loop          # indispensable pour le temps réel
        aggregation = aggregate # un message JSON par paquet -> topic weather/loop
        [[[tls]]]
            tls_version = tlsv12
```

Le mode « individual » de weewx-mqtt (un topic par mesure, `weather/outTemp_C`…) est aussi
compris (topic `weather/#`) ; ne publiez pas les deux formes sur le même topic, la pluie
serait comptée deux fois.

Les clés `<mesure>_<unité>` sont converties (`_F`, `_mph`, `_in`, `_inHg`, `_knot`, `_cm`,
`_mbar`…). Une unité inconnue est signalée dans la console du navigateur et la valeur
affichée telle quelle.

**Variations de température sur 1 h et 24 h** (panneau Température) : la page lit dans
chaque message les clés `OutTemp-1h_C` (température d'il y a une heure) et `OutTemp-24h_C`
(il y a 24 heures) ; noms réglables par `temp_1h_key` et `temp_24h_key` dans `[[mqtt]]`.
Tant qu'une clé n'est pas reçue, l'écart est estimé à partir de l'historique weewx et suivi
d'un astérisque. Avec `temp_deltas = false` dans `[[mqtt]]`, la ligne « Sur 1 h · Sur 24 h »
n'est pas affichée et ces clés ne sont pas lues.

**Point de rosée** (panneau Température) : sa valeur est affichée à droite de la
température, en plus petit, et sa courbe sur le graphique, avec celle de la température. Il
est calculé dans le navigateur à partir de la température et de l'humidité (formule de
Magnus, celle de weewx), en temps réel et sur l'historique. `dewpoint = false` dans
`[[parameters]] [[[outTemp]]]` le masque. Chaque visiteur peut aussi le masquer ou
l'afficher (valeur et courbe) avec le bouton **Point de rosée** du panneau Température dans
**Réorganiser** ; le choix est mémorisé par le navigateur, et **Par défaut** le réaffiche.

**Durée du gel en cours** (panneau Température, tableau de bord seulement) : quand la
température actuelle est inférieure à 0 °C, une ligne bleue indique le temps écoulé depuis
la dernière mesure à 0 °C ou plus (« 42 min », « 3 h 05 min », « 2 j 4 h »), mise à jour
chaque seconde. Le début du gel est cherché dans toute l'archive weewx (`frost` de
`history.json`), puis suivi par les messages MQTT ; si la base ne contient aucune mesure
positive, la durée est précédée de « plus de ».

**Durée sans pluie** (panneau Pluie, tableau de bord seulement) : quand l'intensité de pluie
est nulle, la ligne « Intensité » est remplacée par « Sans pluie depuis 42 min » (« 3 h 05 min »,
« 2 j 4 h »), le temps écoulé depuis le dernier enregistrement d'archive avec de la pluie,
actualisé chaque seconde. La dernière pluie est recherchée dans toute l'archive weewx
(`lastRain` dans `history.json`, trouvée grâce au résumé journalier de la pluie), puis suivie
par les messages MQTT ; si la base ne contient aucune pluie, la durée est précédée de « plus
de ». Dès qu'il pleut de nouveau, la ligne « Intensité » revient.

Créez deux comptes sur le broker : `weewx` (écriture sur `weather/#`) et un compte
**lecture seule** pour la page — ses identifiants sont publics puisque lus par le navigateur.

<a id="mqtt-js"></a>

### mqtt.js en local (recommandé)

Sans copie locale, la page charge `mqtt.js` depuis unpkg.com. Pour l'héberger avec la page :

```bash
mkdir -p skins/WeewxLive/vendor
curl -L -o skins/WeewxLive/vendor/mqtt.min.js https://unpkg.com/mqtt@5/dist/mqtt.min.js
```

(le dossier `vendor/` est déjà prévu dans `copy_always`).

### Sans MQTT (mise à jour à chaque archive)

C'est le réglage par défaut de `skin.conf` :

```ini
    [[mqtt]]
        enable = false
        archive_poll = 60      # secondes entre deux vérifications (15 à 3600)
```

La page affiche le dernier enregistrement d'archive (valeurs actuelles, extrêmes et cumuls du
jour, graphiques) et relit `data/history.json` toutes les `archive_poll` secondes ;
l'affichage change dès qu'une nouvelle archive a été générée et envoyée. L'indicateur d'état
affiche « Archive weewx » et l'âge du dernier enregistrement (« Pas de données » au-delà de
30 min). Les écarts de température sur 1 h / 24 h sont calculés d'après l'historique (« * »).

Ce fonctionnement sert aussi de **repli** si l'adresse du broker est vide, si mqtt.js ne peut
pas être chargé ou si la connexion ne peut pas être créée ; un bandeau l'indique.

<a id="station-time"></a>

### Heure de la station

Toutes les dates et heures des pages (horloge, heures des extrêmes, graphiques, prévisions,
météogramme, ensembles, cartes, archives) sont affichées à **l'heure de la station**, quel
que soit le fuseau horaire du visiteur. Le fuseau est celui du système qui exécute weewx
(variable `TZ`, `/etc/timezone` ou `/etc/localtime`), c'est-à-dire celui dans lequel weewx
compte ses jours, mois et années ; l'option `timezone` de `[LiveJSON]` (nom IANA, ex.
`Europe/Paris`) le remplace s'il n'est pas détecté. Il est publié dans `wxtime.js` (généré)
et les prévisions Open-Meteo sont demandées dans ce même fuseau. Si aucun nom n'est trouvé,
l'heure d'hiver ou d'été du moment est utilisée sans changement d'heure (`Etc/GMT±N`, signalé
dans le journal de weewx) : c'est le cas d'une variable `TZ` au format POSIX (ex. `CET-1CEST`) ;
indiquez alors `timezone`.

Les extrêmes et cumuls du jour suivent donc le **jour de la station** : `history.json`
publie le minuit suivant de la station et la page change de jour à ce moment-là.

<a id="configure"></a>

## 4. Configurer la page

Dans `skins/WeewxLive/skin.conf` (dossier skins de weewx, ex. `/etc/weewx/skins/` ou
`~/weewx-data/skins/`), section `[LiveJSON]` :

```ini
[LiveJSON]
    hours = 24                   # fenêtre des graphiques du tableau de bord (1 à 72 h)
    chart_fill = false           # true : aire colorée sous les courbes des graphiques
    station_name = ""            # vide = [Station] location de weewx.conf
    timezone = ""                # fuseau des heures affichées (ex. Europe/Paris ; vide = celui du système)
    page_refresh = 300           # rechargement complet du tableau de bord (s, 0 = jamais, max. 86400)
    data_binding = wx_binding    # base de données weewx lue
    pretty = false               # true : JSON indenté (débogage)
    [[mqtt]]
        enable = true
        url = wss://broker.example.org:8884/mqtt
        topic = weather/loop
        username = lecteur
        password = mot-de-passe-lecture
```

`chart_fill` affiche (`true`) ou non (`false`, par défaut) l'aire colorée sous les courbes du
tableau de bord, des pages de détail, des archives et des prévisions heure par heure. Les
bandes min. – max. et les plages de valeurs (ensembles, analyse climatique) sont toujours
affichées. Le changement s'applique à toutes les pages au rapport suivant, archives passées
comprises, sans les refaire.

`page_refresh` recharge la page entière (prise en compte d'une modification de `skin.conf`) ;
avec MQTT, cela interrompt brièvement le temps réel : mettez `0` pour ne jamais recharger,
les données étant de toute façon relues par la page.

Le sous-titre des pages est le modèle de station déclaré par weewx (`[Station]`, ex.
« Vantage · weewx »).

<a id="logo"></a>

### Logo

Un logo peut s'afficher à gauche du nom de la station (toutes les pages). Par défaut,
`skin.conf` affiche le logo d'exemple fourni avec weewx-live (`logo = images/logo.png`,
150 × 75 px). Ce fichier est remplacé à chaque mise à jour : déposez votre propre logo dans
`skins/WeewxLive/img/` (copié avec le site) et indiquez-le (`logo = ""` : pas de logo) :

```ini
    logo = img/logo.png        # ou une adresse https://…
    logo_alt = Logo de la station
    logo_height = 48           # hauteur en pixels (16 à 200)
```

<a id="footer"></a>

### Pied de page (`[[footer]]`)

Un pied de page commun à toutes les pages (tableau de bord, pages de détail, par période,
d'archives et de climatologie, prévisions, ensembles, météogramme, vigilance, webcam,
réglages) s'affiche sous le pied de page propre à chaque page : station et logiciel weewx,
clause de non-responsabilité, avertissement final, copyright et contact.

```ini
[LiveJSON]
    [[footer]]
        enable = true                      # false : pas de pied de page commun
        station = Station météo Davis Vantage Pro 2 plus   # vide : nom de la station
        software = true                    # « - logiciel WeeWX v.5.5.2 »
        disclaimer_title = Clause de non-responsabilité
        disclaimer_1 = "Les données de ce site proviennent d'une station météo amateur."
        disclaimer_2 = "Elles sont fournies à titre indicatif, sans garantie d'exactitude."
        disclaimer_3 = "Pour les prévisions et vigilances officielles, consultez le service météorologique national."
        warning = "Ne prenez aucune décision importante sur la seule base de ces informations."   # en gras
        copyright = © weewx-live
        email = webmaster@exemple.fr       # contact ("" : aucun)
        email_label = Contact :
```

- Les paragraphes `disclaimer_1`, `disclaimer_2`… (autant que nécessaire) s'affichent dans
  l'ordre de leur numéro, avec un trait après le premier ; `warning` termine la clause, en
  gras.
- Les textes sont affichés tels qu'écrits (texte simple, sans HTML), quelle que soit la langue
  des pages ; les mettre entre guillemets s'ils contiennent des virgules. Une option vide
  n'est pas affichée.
- `software` : version du weewx qui génère le site, avec un lien vers weewx.com.
- Dernière ligne, toujours présente quand le pied de page est activé : « Weewx-live V 1.31 »
  (version de l'extension, `VERSION` dans `livejson.py`), avec un lien vers la page du projet
  sur GitHub.
- L'adresse électronique est visible dans les pages et dans `config.json` (comme toute adresse
  publiée sur un site).
- Les pages d'archives générées avant cette option lisent le pied de page dans `config.json` :
  inutile de les refaire. Pour garder vos textes lors des mises à jour, placez-les dans
  `weewx.conf` (`[[WeewxLive]]` → `[[[LiveJSON]]]` → `[[[[footer]]]]`).

<a id="about"></a>

### Page « À propos » (`[[about]]`)

Un menu **« À propos »**, non affiché par défaut, ouvre une page d'information sur la station
et le site. `about.html` est un **exemple** livré avec le skin (station, matériel, position,
site, contact), à adapter selon vos besoins.

```ini
[LiveJSON]
    [[about]]
        enable = true          # défaut false : pas de menu « À propos »
        page = about.html      # page ouverte par le menu (autre page du site, ou https://…)
```

- Modifier `skins/WeewxLive/about.html` (HTML simple) : le menu, le nom de la station, le logo
  et le pied de page commun sont ajoutés par `nav.js`, comme sur les autres pages.
- Deux versions du texte : `<section data-lang="fr">` et `<section data-lang="en">` ; la page
  affiche celle de la langue du site, sinon la première. En supprimer une, ou en ajouter
  d'autres (`data-lang="de"`, `"it"`…).
- Les éléments `data-cfg="stationName"`, `"hardware"`, `"latitude"`, `"longitude"` sont remplis
  d'après la configuration du site.
- **Une réinstallation de l'extension remplace `about.html`** (comme `skin.conf`) : gardez une
  copie de votre version, ou enregistrez-la sous un autre nom dans `skins/WeewxLive/` (ex.
  `ma-page.html`), ajoutez-la à `copy_always` et indiquez `page = ma-page.html`, dans
  `weewx.conf` (`[[WeewxLive]]` → `[[[LiveJSON]]]` → `[[[[about]]]]`, et `[[[CopyGenerator]]]`
  pour `copy_always`).
- `about.html` est publiée même quand le menu est désactivé (elle n'est simplement pas liée).

<a id="menu"></a>

### Menu : ajouter un menu ou une entrée (`nav.js`)

Le menu de toutes les pages est décrit par la liste `MENU` de `skins/WeewxLive/nav.js`,
section **4.2 « Le menu »** (le fichier commence par un sommaire). Chaque élément est un
lien `{ id, label, page }` ou un menu déroulant `{ menu, id, items: [...] }`, dans l'ordre
d'affichage ; `"---"` dans `items` trace un séparateur. Les propriétés sont expliquées
au-dessus de la liste :

- `label` : clé de `[Texts] [[Menu]]` des fichiers `lang/*.conf` (texte traduit), ou texte
  affiché tel quel si la clé n'y figure pas ;
- `page` : page du site (`photos.html`, relative au dossier du site) ou adresse complète
  (`https://…`) ;
- facultatifs : `show` (lien affiché seulement si la fonction renvoie vrai), `newTab: true`
  (ouvert dans un nouvel onglet), `title` (info-bulle), `isCurrent` (reconnaît la page
  courante).

Par exemple, une entrée « Mes photos » dans le menu « Réglages » (dans ses `items`, après
« Apparence »), et un menu déroulant « Liens » avant « Réglages » :

```js
{ id: "set:photos", label: "My photos", page: "photos.html" },
```

```js
{ menu: "Links", id: "dd-links", items: [
  { id: "link:club", label: "Weather club", page: "https://example.org", newTab: true },
  { id: "link:radar", label: "Rain radar", page: "https://example.com/radar", newTab: true },
] },
```

Pour traduire les nouveaux textes, ajouter leurs clés dans `[Texts] [[Menu]]` de chaque
fichier `lang/*.conf` (ex. `"My photos" = "Mes photos"`, `"Links" = "Liens"`). `nav.js` fait
partie du skin : une mise à jour de weewx-live le remplace, garder donc une copie de ses
modifications pour les reporter.

### Vérifier

```bash
sudo systemctl restart weewx
weectl report run WeewxLive        # weewx 5 : génération immédiate, sans attendre l'archive
ls <HTML_ROOT de WeewxLive>/data/
```

Puis ouvrir la page (par exemple `https://mon-site/meteo/live/` avec l'exemple de la
section 2). Le pied de page indique l'heure de génération de l'historique ; la pastille en
haut à droite, l'état de la connexion (« En direct », « Archive weewx », « Pas de
données »…).

`?demo` à la fin de l'adresse du tableau de bord ou d'une page de détail : données simulées,
sans broker.

<a id="frame-order"></a>

### Ordre des cadres du tableau de bord

De haut en bas, par défaut : mesures de la station, prévisions, radar et satellite, Soleil
et Lune, « ce jour et ce mois au fil des ans ». L'administrateur choisit l'ordre dans
`skin.conf` (ou `weewx.conf`) :

```ini
    [[dashboard]]
        order = parameters, forecast, maps, astro, climate
```

Identifiants : `parameters` (mesures), `forecast` (prévisions), `maps` (radar et satellite),
`astro` (Soleil et Lune), `climate` (au fil des ans) ; un cadre oublié est ajouté à la fin.

Chaque **visiteur** peut ensuite réorganiser le tableau de bord : bouton **« Réorganiser »**
(en haut, à côté de « Tout réduire »). Les cadres se replient en une liste : **↑ Monter** /
**↓ Descendre** sur chaque cadre et, dans « Mesures de la station », sur chaque **panneau de
mesures** (température, vent, pluie…). Chaque panneau a aussi un bouton **« Développer »** /
**« Réduire »** (comme la flèche en haut à droite du panneau). Chaque cadre et chaque panneau
a aussi un bouton **« Masquer »** (« Afficher » pour le faire réapparaître) : un élément masqué n'est plus
affiché sur le tableau de bord (un cadre radar et satellite masqué n'est pas chargé). Puis
**« Terminer »**. Ordres et éléments masqués sont mémorisés par son navigateur et appliqués
dès le chargement ; **« Par défaut »** revient aux ordres de l'administrateur
(`[[dashboard]] order` pour les cadres, ordre de `[[parameters]]` ou option `order` pour les
panneaux) et réaffiche tout (avec `default_profile`, voir plus bas : applique ce profil). Déplacer le cadre radar et satellite recharge les cartes Windy.
Pour retirer un élément pour tous les visiteurs : `enable = false` dans `[[forecast]]`,
`[[radar]]`, `[[satellite]]`, `[[astro]]` ou dans le paramètre de `[[parameters]]` (le cadre
« au fil des ans » n'a pas d'option de désactivation).

**Profils** : pendant la réorganisation, la disposition en cours (ordres, éléments masqués,
état réduit / développé et affichage texte / jauge de chaque panneau) peut être enregistrée sous un nom : champ **« Nom du profil »**, puis **« Enregistrer le
profil »** (nom existant : **« Mettre à jour le profil »** ; **« Supprimer le profil »**
l'efface). Dès qu'un profil existe, une liste **« Profil »** apparaît en haut du tableau de
bord : choisir un profil l'applique aussitôt ; **« Disposition de la station »** revient à
celle de l'administrateur. Les profils sont mémorisés par le navigateur du visiteur ; toute
modification ultérieure de la disposition (y compris réduire ou développer un panneau, ou
passer du texte à la jauge)
désélectionne le profil (« Disposition personnalisée »).

L'administrateur peut aussi proposer des **profils de la station** à tous les visiteurs,
affichés dans la même liste (« Profils de la station », à côté de « Mes profils »), dans
`skin.conf` :

```ini
    [[dashboard]]
        order = parameters, forecast, maps, astro, climate
        [[[profiles]]]
            [[[[essentiel]]]]
                title    = Essentiel              # nom dans la liste (voir ci-dessous)
                blocks   = parameters, forecast   # cadres affichés, dans cet ordre (autres masqués)
                panels   = outTemp, wind, rain    # panneaux affichés, dans cet ordre (autres masqués)
                expanded = outTemp                # panneaux développés (autres réduits)
                gauges   = outTemp, wind          # panneaux en jauge (autres en texte)
```

`blocks` / `panels` absents : tous les éléments, dans l'ordre par défaut ; `expanded` absent :
tous les panneaux réduits ; `gauges` absent : choix texte / jauge du visiteur inchangé
(`all` : tous en jauge, `none` : tous en texte). Sans `title`, le nom vient du fichier de langue, `[Texts]
[[Profiles]]` (clé : nom de la sous-section), pour suivre la langue du site, par exemple dans
`lang/en.conf` :

```ini
    [[Profiles]]
        essentiel = "Essential"
```

**Profil par défaut** : `default_profile = <sous-section>` dans `[[dashboard]]` (au-dessus de
`[[[profiles]]]`) désigne un profil de la station appliqué aux **nouveaux visiteurs** (rien
encore mémorisé par leur navigateur), une seule fois, et par le bouton **« Par défaut »** de
« Réorganiser ». Les visiteurs qui ont déjà arrangé leur tableau de bord gardent leur
disposition ; « Disposition de la station » dans la liste revient toujours à celle de
l'administrateur. Sans `gauges` dans ce profil, « Par défaut » remet les panneaux en texte.

```ini
    [[dashboard]]
        order = parameters, forecast, maps, astro, climate
        default_profile = essentiel
```

Si ni l'un ni l'autre n'est donné, le nom de la sous-section est affiché.

**Profils d'exemple** (`editable = true` dans la sous-section du profil) : au lieu d'un profil
de la station en lecture seule, le profil est copié une fois dans les profils du visiteur
(« Mes profils »), qui peut l'appliquer, le mettre à jour ou le supprimer comme les siens. Le
navigateur retient les profils d'exemple déjà copiés : un profil supprimé ne revient pas, et un
exemple ajouté plus tard est copié une fois. Il n'est pas copié si le visiteur a déjà un profil
du même nom. Une fois copié, il ne suit plus `skin.conf` (un changement ultérieur n'atteint que
les nouveaux visiteurs), et son nom reste dans la langue du site au moment de la copie. Les identifiants inconnus sont signalés dans le journal de weewx et
ignorés.

<a id="language"></a>

### Langue des pages (`lang`)

Les textes des pages sont dans le dossier `lang/` du skin, un fichier par langue, selon les
directives de weewx : `fr.conf` (français), `en.conf` (anglais), `de.conf` (allemand) ,
`it.conf` (italien) et `pl.conf` (polonais). La langue se choisit dans
`weewx.conf`, section du rapport :

```ini
[StdReport]
    [[WeewxLive]]
        skin = WeewxLive
        lang = fr          # fr, en, de, it ou pl
```

- L'installeur ajoute `lang = fr` à cette section (aussi lors d'une mise à jour, si l'option
  manque). Ce réglage l'emporte sur `[StdReport] [[Defaults]] lang` (`en` dans le
  `weewx.conf` créé par weewx 5) et sur `lang = fr` de `skin.conf` (voir
  [Régler la langue dans skin.conf](#language-skin-conf)).
- Tout est traduit : menus, titres, panneaux, graphiques et infobulles, tableaux, messages,
  noms des jours et des mois, directions du vent (O / W pour l'ouest), phases de la lune,
  temps prévu, noms des modèles de prévision et messages d'erreur. Les nombres et les dates
  suivent la langue (`intl_locale` : `fr-FR`, `en-GB`, `de-DE`, `it-IT`).
- Titres des paramètres standard : sans option `title` dans `[[parameters]]`, ceux de la
  langue (`[Labels] [[Generic]]` du fichier : « Température » / « Temperature »…). Un
  `title` écrit dans `skin.conf` ou `weewx.conf` reste affiché tel quel, quelle que soit la
  langue ; les paramètres ajoutés sans `title` prennent aussi le titre weewx de leur colonne
  (ex. `soilTemp1` : « Température du sol 1 »).
- Traductions allemande et italienne : propositions à relire. Directions du vent
  abrégées selon la langue (allemand : O = Ost, est ; italien : O = ovest, ouest).
- **Ajouter une langue** : copier `en.conf` sous le nom `<code>.conf` (ex. `es.conf`,
  `nl.conf`), traduire les valeurs (à droite du signe `=`, sans toucher aux clés ni aux
  `{variables}`), régler `intl_locale` et `html_lang` dans `[[Locale]]`, puis `lang = es`.
  Une langue sans fichier est remplacée par l'anglais par weewx. Un texte absent du fichier
  s'affiche en anglais (clé) ; la console du navigateur en donne la liste :
  `window.WXL_MISSING`.
- Le fichier de langue est remplacé à chaque réinstallation (comme `skin.conf`) : gardez
  une copie de vos modifications.
- Les archives passent aussitôt à la nouvelle langue (leurs données ne contiennent aucun
  texte). Les fichiers `data/` actualisés moins souvent (météogramme, ensembles : noms des modèles)
  passent à la nouvelle langue à leur prochaine génération (`stale_age`, 30 min à 1 h).

<a id="language-skin-conf"></a>

#### Régler la langue dans `skin.conf`

La langue peut aussi se régler dans `skin.conf`, par l'option `lang` placée en tête du
fichier (avant `[LiveJSON]`) :

```ini
SKIN_NAME = WeewxLive
SKIN_VERSION = 1.1

lang = en          # fr, en, de ou it
```

weewx retient la **première** valeur trouvée dans cet ordre :

| Priorité | Emplacement | Valeur après installation |
|---|---|---|
| 1 | `weewx.conf`, `[StdReport]` → `[[WeewxLive]]` → `lang` | `fr` (ajouté par l'installeur) |
| 2 | `weewx.conf`, `[StdReport]` → `[[Defaults]]` → `lang` | `en` (weewx 5) |
| 3 | `skin.conf` → `lang` | `fr` |

Le `lang` de `skin.conf` n'est donc utilisé que si les deux autres sont absents :

1. dans `skin.conf`, remplacer `lang = fr` par la langue voulue (`en`, `de`, `it`) ;
2. dans `weewx.conf`, supprimer la ligne `lang = fr` de `[[WeewxLive]]` ;
3. dans `weewx.conf`, mettre en commentaire `lang = en` de `[[Defaults]]` (`#lang = en`) ;
   les autres rapports (Seasons…) prennent alors la langue de leur propre `skin.conf` ;
4. redémarrer weewx (ou `weectl report run WeewxLive`).

**Après chaque mise à jour de l'extension**, ce réglage est perdu : la réinstallation remplace
`skin.conf` (retour à `lang = fr`) et rajoute `lang = fr` dans `[[WeewxLive]]`. Il faut alors
refaire les étapes 1 et 2. C'est pourquoi le réglage recommandé reste `lang` dans
`[[WeewxLive]]` de `weewx.conf`, conservé lors des mises à jour.

<a id="units"></a>

### Unités affichées (`[[units]]`)

Les données restent en unités métriques (°C, km/h, mm, mm/h, hPa, m, cm) ; la conversion se
fait dans le navigateur, sur **toutes les pages** (valeurs, graphiques, infobulles, tableaux,
prévisions, météogramme). L'administrateur choisit les unités par défaut du site :

```ini
    [[units]]
        temperature = °F       # °C, °F
        wind = mph             # km/h, m/s, mph, kn
        rain = in              # mm, in
        rain_rate = in/h       # mm/h, in/h
        pressure = inHg        # hPa, inHg, mmHg, kPa
        altitude = ft          # m, ft (météogramme : altitudes, isotherme 0 °C)
        snow = in              # cm, in (météogramme)
```

Option absente : unité métrique. `kmh` vaut `km/h` ; les noms d'unités de weewx sont aussi acceptés (`degree_F`,
`mile_per_hour`, `inch`, `inch_per_hour`, `inHg`, `mmHg`, `foot`…) ; une valeur inconnue est
signalée dans le journal de weewx et ignorée.

Chaque **visiteur** peut choisir les siennes : menu **« Réglages → Unités »** (`units.html`),
une unité par grandeur, mémorisée par son navigateur ; **« Revenir aux unités du site »**
efface ce choix. Les paramètres ajoutés (`[[parameters]]`) dont l'unité est °C, km/h, mm,
mm/h, hPa, m ou cm sont convertis de la même façon. Les seuils (jours de gel, jours de pluie…)
et les couleurs des températures restent calculés sur les valeurs métriques.

Les 6 paramètres standard sont toujours publiés dans ces unités métriques : leur unité par
défaut se règle uniquement ici, par `[[units]]` (une option `units` sur un paramètre standard
est ignorée et signalée dans le journal).

<a id="appearance"></a>

### Apparence : mode clair / sombre et thèmes de couleurs (`[[appearance]]`)

Toutes les pages existent en version claire et sombre, dans plusieurs **thèmes de couleurs**
(`theme.css`) : `classic` (Classique, par défaut), `navy` (Léman, bleus du lac), `alpage`
(Alpage, verts des pâturages), `slate` (Ardoise, gris bleutés),`forest` (brun forêt). L'apparence par défaut du site
se règle dans `skin.conf` :

```ini
[LiveJSON]
    [[appearance]]
        mode   = auto        # auto (suit le réglage de l'appareil), light (clair), dark (sombre)
        theme  = classic     # thème de couleurs du site
        themes = classic, leman, alpage, slate, forest   # thèmes proposés aux visiteurs, dans cet ordre
```

Chaque **visiteur** peut choisir les siens : menu **« Réglages → Apparence »**
(`appearance.html`), où la case de chaque thème est dans les couleurs de ce thème (fond,
texte, bordure) et dans le mode affiché, mémorisé par son navigateur ; **« Revenir à l'apparence du site »** efface ce choix. Le choix est appliqué par
`theme.js` (généré, chargé dans le `<head>` de chaque page, avant l'affichage).

Le **nom** de chaque thème vient des fichiers de langue, `[Texts] [[Themes]]` (clé :
identifiant du thème), par exemple dans `lang/fr.conf` :

```ini
    [[Themes]]
        classic = "Classique"
        slate   = "Ardoise"
```

**Ajouter un thème** : copier le bloc d'un thème existant dans `theme.css` (trois sélecteurs :
clair, sombre automatique, sombre choisi), changer son identifiant (`[data-palette="montheme"]`)
et ses couleurs, ajouter `montheme` à `themes` et `montheme = "Mon thème"` à `[[Themes]]` de
chaque fichier de langue. Les variables sont décrites en tête de `theme.css` ; un thème peut
n'en redéfinir qu'une partie (les autres gardent les valeurs de `classic`). Attention : une
réinstallation de l'extension remplace `theme.css`, gardez une copie de vos thèmes.

### Unités des paramètres supplémentaires (`[[unit_groups]]`, `units`)

Les paramètres ajoutés sont publiés dans une unité choisie d'après leur **groupe d'unités
weewx** (rayonnement : W/m², distance : km, énergie : Wh, degrés-jours : °C·j, durées : h…).
Deux réglages permettent d'en changer, avec des **noms d'unités weewx** ; les valeurs sont
converties par weewx et le libellé affiché suit l'unité :

```ini
[LiveJSON]
    # par groupe : tous les paramètres ajoutés de ce groupe
    [[unit_groups]]
        group_distance = mile          # km, meter, mile
        group_energy = kilowatt_hour   # watt_hour, kilowatt_hour, mega_joule, watt_second
        group_degree_day = degree_F_day
        group_deltatime = minute       # durées en secondes : hour, minute, second, day
    [[parameters]]
        [[[windrun]]]
            title = Parcours du vent
            aggregate = sum
            units = km                 # par paramètre : prioritaire sur [[unit_groups]]
```

| Groupe | Unité par défaut | Autres unités possibles |
|---|---|---|
| `group_distance` | `km` | `meter`, `mile` |
| `group_energy` | `watt_hour` | `kilowatt_hour`, `mega_joule`, `watt_second` |
| `group_degree_day` | `degree_C_day` | `degree_F_day` |
| `group_interval` (durées en minutes) | `hour` | `minute`, `second`, `day` |
| `group_deltatime` (durées en secondes) | `hour` | `minute`, `second`, `day` |
| `group_pressurerate` | `mbar_per_hour` | `hPa_per_hour`, `inHg_per_hour`, `mmHg_per_hour`, `kPa_per_hour` |

- Les groupes température, vitesse, pluie, intensité de pluie, pression, altitude et longueur
  (cm) ne se règlent pas ici : ils restent métriques et suivent `[[units]]` (conversion dans
  le navigateur, au choix du visiteur).
- Rayonnement (W/m²), humidité du sol (cb), éclairement (lx), concentration (µg/m³),
  tension (V) et ppm n'ont qu'une unité dans weewx.
- Panneau groupé : `units` dans la section du groupe vaut pour toutes ses mesures ; une
  mesure peut avoir la sienne.
- L'option `unit` reste un simple **libellé** (sans conversion), prioritaire sur celui déduit
  de `units` ; pensez à ajuster `decimals` (ex. distance en miles).
- Groupe inconnu, groupe converti dans le navigateur, unité étrangère au groupe : réglage
  ignoré, message dans le journal de weewx (`livejson:`).

<a id="parameters"></a>

## 5. Paramètres affichés (`[[parameters]]`)

La liste des paramètres du tableau de bord, des pages de détail et du menu « Données » se
définit dans `[LiveJSON]` → `[[parameters]]` : une sous-section par paramètre, **dans l'ordre
d'affichage**.

```ini
    [[parameters]]
        # order = outTemp, wind, …    # facultatif, voir plus bas
        [[[outTemp]]]
            # title = Température     # titre affiché (par défaut : celui de la langue)
            column = outTemp          # colonne de la base weewx
            mqtt = outTemp            # nom MQTT (avant le suffixe d'unité : outTemp_C)
            aggregate = min-max       # min-max | max | sum
            dewpoint = true           # panneau Température : valeur et courbe du point de rosée
        …
        [[[UV]]]
            title = Indice UV
            column = UV
            mqtt = UV
            aggregate = max
            decimals = 1              # facultatif ; aussi : units, unit, hint, color (ex. --sun)
            # admin = true            # facultatif : seulement en mode admin (voir plus bas)
```

| Agrégat | Tableau de bord | Pages de détail |
|---|---|---|
| `min-max` | valeur, min. et max. du jour, courbe 24 h | min., max., moyenne ; moyenne + bande min–max |
| `max` | valeur, max. du jour, courbe 24 h | max., moyenne, moyenne des maxima ; courbe des maxima |
| `sum` | cumul du jour, cumul 24 h, barres + cumul (une barre par enregistrement si l'unité est mm, sinon par heure) | cumul, max. journalier ; barres (24 h et 7 jours : comme sur le tableau de bord ; 30 jours : par heure ; au-delà : par mois) + cumul |

- Les 6 paramètres standard (`outTemp`, `wind`, `windDir`, `rain`, `outHumidity`,
  `barometer`) gardent leur panneau spécialisé tant que leur agrégat n'est pas
  modifié ; leurs `title` (par défaut : titre de la [langue](#language)), `column`
  et `mqtt` sont modifiables. Changer leur agrégat les
  transforme en panneau générique.
- Supprimer une sous-section (ou `enable = false`) retire le paramètre partout. Sans aucune
  sous-section, les 6 paramètres standard sont affichés.
- Le rayonnement solaire n'est pas un paramètre standard : pour l'afficher,
  ajoutez-le comme paramètre supplémentaire (exemple commenté `[[[radiation]]]` dans
  `skin.conf` : `aggregate = max`, `color = --sun`).
- `color` : nom d'une variable CSS du thème (`--temp`, `--wind`, `--rain`, `--sun`, `--hum`,
  `--press`…) ; toute autre valeur est ignorée.
- Un paramètre en °C (ex. température intérieure, température du sol) a sa courbe colorée
  selon la température, avec le même code de couleur que la température extérieure. Dans un
  panneau groupé, chaque mesure en °C est colorée de même et se distingue par son trait (plein,
  tirets, pointillés), repris dans la légende.
- Le tableau de bord (`index.html`) est **généré par weewx** à partir de
  `index.html.tmpl` : panneaux, titres et ordre suivent `[[parameters]]`, et la
  configuration est intégrée à la page. Après une modification, la page est régénérée à
  l'archive suivante (ou par `weectl report run WeewxLive`).
- L'unité est déduite de la colonne weewx et convertie ; `unit = …` impose le libellé.
- Le nom MQTT est comparé sans tenir compte de la casse, avec ou sans suffixe d'unité, et
  peut contenir « _ » (`pm2_5`) ; plusieurs paramètres peuvent lire la même mesure.
- Une mesure sans résumé journalier dans la base (type calculé par weewx) est agrégée par
  weewx pour les pages 30 / 365 jours (plus lent).

<a id="admin-mode"></a>

### Mode admin (paramètres réservés)

Un paramètre (ou un panneau groupé) marqué `admin = true` n'est affiché qu'en **mode admin** :
tableau de bord (et liste « Réorganiser »), pages d'archives « jour », pages de détail, pages
par période et d'archives « mois » / « année », menu « Données ». Le mot de passe se définit
dans `[[admin]]` :

```ini
[LiveJSON]
    [[admin]]
        password = mon-mot-de-passe     # vide : mode admin désactivé
    [[parameters]]
        [[[inTemp]]]
            title = Température intérieure
            column = inTemp
            admin = true
```

- Le visiteur entre le mot de passe sur la page **« Réglages → Admin »** (`admin.html`). Le
  mode admin est mémorisé par son navigateur ; le bouton « Quitter le mode admin » de la
  même page en sort. Le menu affiche « Admin (actif) » tant qu'il est actif.
- Le mot de passe n'est pas publié : `wxtime.js` contient seulement son empreinte SHA-256,
  comparée à celle que le navigateur a mémorisée. **Changer le mot de passe fait sortir du
  mode admin** tous les navigateurs.
- Sans mot de passe, les paramètres `admin = true` ne sont affichés à personne (message dans
  le journal de weewx).
- Mot de passe contenant une virgule : l'écrire entre guillemets (`password = "a,b"`).
- Pour ne pas le perdre à la réinstallation, le placer dans `weewx.conf`
  (`[[WeewxLive]]` → `[[[LiveJSON]]]` → `[[[[admin]]]]`, voir
  [Conserver ses réglages](#keep-settings)).
- **Il s'agit d'un masquage à l'affichage, pas d'une protection** : un site statique ne peut
  pas contrôler l'accès aux fichiers. Les mesures des paramètres réservés restent lisibles
  dans les fichiers publiés (`data/*.json`, `config.json`, pages d'archives) et dans les
  messages MQTT. Un mot de passe court peut aussi être retrouvé à partir de son empreinte :
  choisissez-en un long, différent de vos autres mots de passe. Pour une vraie protection,
  utilisez celle de l'hébergeur (`.htaccess`, accès protégé par mot de passe).
- Les pages d'archives des périodes passées, générées une seule fois, gardent les réglages
  `admin` du moment de leur génération (voir [Archives](#archives)).

<a id="grouped-panels"></a>

### Panneaux groupés (plusieurs mesures dans un panneau)

Une sous-section qui contient elle-même des sous-sections `[[[[…]]]]` décrit un **groupe** :
ses mesures partagent un panneau du tableau de bord (tableau valeur / min. / max. + un
graphique 24 h avec une courbe par mesure) et une page de détail (tableau min. / max. /
moyenne par mesure et par période ; une courbe par mesure : relevés bruts sur 24 h et 7 jours,
moyennes — ou maxima pour `aggregate = max` — journalières au-delà).

```ini
        [[[particules]]]
            title = Particules fines
            aggregate = min-max       # min-max | max (commun à toutes les mesures)
            unit = µg/m³              # facultatif ; aussi decimals, hint
            [[[[pm1_0]]]]
                title = PM1
                column = pm1_0        # colonnes du schéma étendu weewx (wview_extended)
                mqtt = pm1_0
            [[[[pm2_5]]]]
                title = PM2.5
                column = pm2_5
                mqtt = pm2_5
            [[[[pm10_0]]]]
                title = PM10
                column = pm10_0
                mqtt = pm10_0         # facultatif par mesure : unit, decimals, color
```

- Le menu « Données » propose une seule page pour le groupe.
- Les identifiants (groupes et mesures) doivent être uniques dans `[[parameters]]` ; un
  doublon est signalé dans le journal de weewx et ignoré.
- Couleurs par défaut, dans l'ordre : bleu, orange, vert, jaune, violet.
- `aggregate = sum` n'est pas proposé pour un groupe.

<a id="keep-settings"></a>

### Conserver ses réglages lors des mises à jour (`weewx.conf`)

La réinstallation de l'extension écrase `skin.conf`. **Recommandé : placer dans `weewx.conf`
tout réglage qui diffère de `skin.conf`**, section `[StdReport]` → `[[WeewxLive]]` : weewx
les fusionne avec `skin.conf` et ils sont prioritaires.

En copiant une section de `skin.conf` dans `weewx.conf`, **ajouter deux niveaux de crochets**
au nom de chaque section, car elle se trouve deux niveaux plus bas (sous `[StdReport]` et
`[[WeewxLive]]`) :

| Dans `skin.conf` | Dans `weewx.conf` |
|---|---|
| `[LiveJSON]` | `[[[LiveJSON]]]` |
| `[[mqtt]]` | `[[[[mqtt]]]]` |
| `[[[outTemp]]]` (dans `[[parameters]]`) | `[[[[[outTemp]]]]]` |

Ne copier que les options modifiées, pas la section entière.

```ini
[StdReport]
    [[WeewxLive]]
        skin = WeewxLive
        enable = true
        [[[LiveJSON]]]
            station_name = Ma station
            [[[[mqtt]]]]
                url = wss://broker.example.org:8884/mqtt
                username = lecteur
                password = ********
            [[[[parameters]]]]
                order = outTemp, particules, wind, windDir, rain, outHumidity
                [[[[[barometer]]]]]
                    enable = false
                [[[[[particules]]]]]
                    title = Particules fines
                    unit = µg/m³
                    [[[[[[pm1_0]]]]]]
                        title = PM1
                    [[[[[[pm2_5]]]]]]
                        title = PM2.5
```

- Les paramètres ajoutés dans `weewx.conf` se placent après ceux de `skin.conf` ;
  `order = …` fixe l'ordre d'affichage (paramètres listés d'abord, dans cet ordre, puis
  les autres ; un identifiant inconnu est signalé dans le journal et ignoré).
- Redémarrer weewx après modification de `weewx.conf`.


<a id="dashboard-extras"></a>

## 6. Soleil et Lune, prévisions, radar et satellite (tableau de bord)

### Soleil et Lune

Un cadre du tableau de bord (après le radar et le satellite, dans l'ordre par défaut) donne
pour aujourd'hui :

- **Soleil** : heures de lever et de coucher, durée du jour, écart de durée avec la veille
  (vert quand les jours rallongent), midi solaire et hauteur maximale, position actuelle
  (hauteur et direction) ;
- **Lune** : heures de lever et de coucher (« — » s'il n'y en a pas ce jour-là), phase avec
  son dessin et pourcentage éclairé, position actuelle ;
- un **graphique** de la hauteur du soleil et de la lune de 0 h à 24 h, avec l'horizon, la
  période de jour (fond) et la position actuelle de chacun (point), actualisé chaque minute ;
- à sa droite, la **course du soleil dans le ciel** : direction (azimut, avec les points
  cardinaux) en bas et hauteur à gauche, sur un fond de ciel. Elle montre la course du jour
  (tirets blancs, avec les heures pleines), celles du 21 juin, de l'équinoxe de mars et du
  21 décembre de l'année, la lune du lever au coucher (le passage en cours, sinon le
  prochain), et la position actuelle du soleil et de la lune (dessinée avec sa phase
  actuelle) ; une note indique quand l'un
  d'eux est sous l'horizon. Le sud est au centre (le nord dans l'hémisphère sud). Sur les
  écrans étroits, les deux graphiques sont l'un sous l'autre.

Les calculs sont faits par **l'almanach de weewx** (`weewx.almanac`, le même que `$almanac`
dans les gabarits, avec PyEphem) pour la latitude, la longitude et l'altitude de la station
(`[Station]` de `weewx.conf`, ou `latitude`/`longitude` de `[[forecast]]`), en tenant compte de
la température et de la pression actuelles (réfraction). Ils sont publiés dans
`data/astro.json` à chaque archive : levers, couchers et passages au méridien, durée du jour
de la veille, phase de la lune, hauteurs et azimuts toutes les 10 minutes, courses du soleil
aux solstices et à l'équinoxe (calculées une fois par an) et passage de la lune ; la page en
déduit la position actuelle. Les journées et les heures sont celles de la station
(voir [Heure de la station](#station-time)).

PyEphem est installé avec weewx 5 (dépendance du paquet et de l'installation pip). Sans lui,
l'almanach de weewx ne fournit que le lever et le coucher du soleil et la phase de la lune :
le panneau affiche alors ces valeurs, sans lever / coucher de la lune ni graphique.
Pour masquer le panneau :

```ini
    [[astro]]
        enable = false
```

<a id="forecasts"></a>

### Prévisions, radar et satellite

| Bloc | Source | Détails |
|---|---|---|
| **Prévisions** | [Open-Meteo](https://open-meteo.com/), **modèle au choix** (liste déroulante de l'en-tête, 5 modèles au plus ; `best_match` par défaut) | temps (pictogramme), max./min., pluie et probabilité, vent dominant et rafales ; lever/coucher du soleil et UV du jour. **Un clic sur un jour ouvre le détail heure par heure** : courbe de température, barres de précipitations et bandeau des 24 heures. |
| **Radar précipitations** | [Windy.com](https://embed.windy.com/) (par défaut) ou [RainViewer](https://www.rainviewer.com/api.html) | Windy : carte officielle intégrée (iframe), couche radar, animation par le bouton ▶. RainViewer : animation automatique des 2 dernières heures. |
| **Satellite** | [Windy.com](https://embed.windy.com/) (par défaut) ou [EUMETSAT EUMETView](https://view.eumetsat.int/) (WMS) | Windy : carte intégrée, couche satellite. EUMETSAT : animation Meteosat des 2 dernières heures (infrarouge ou couleurs vraies). |

**Choix du modèle** : la liste déroulante de l'en-tête du bloc propose les modèles de
`models` (5 au plus) ; le choix est mémorisé par le navigateur, `model` est celui affiché par
défaut. Un modèle en échec de téléchargement apparaît « (indisponible) ». Si `days` dépasse
l'échéance d'un modèle (Météo-France : 4 jours), la limite indiquée par Open-Meteo est
retenue pour ce modèle. Les jours sans données (au-delà de l'échéance du modèle : Météo-France,
MeteoSuisse ICON… 4 à 5 jours) ne sont pas affichés et le titre du bloc indique le nombre de
jours disponibles (« Prévisions 4 jours ») ; tous ne fournissent pas la probabilité de précipitations ni l'indice
UV (valeurs alors absentes).

**Noms des modèles** (listes déroulantes des prévisions et du météogramme, page Ensembles) :
tout identifiant de modèle Open-Meteo peut être utilisé dans `models` (ex. `ncep_hrrr_conus`,
`kma_seamless`, `knmi_seamless`). Le nom affiché est, dans l'ordre : celui donné dans
`[[model_names]]`, celui du fichier de langue (`[Texts] [[Models]]`), celui de la
[liste ci-dessous](#models) (ex. `ncep_hrrr_conus` : « NCEP HRRR U.S. Conus »), sinon
l'identifiant lui-même.

```ini
[LiveJSON]
    [[model_names]]
        ncep_hrrr_conus = HRRR Conus     # identifiant = nom affiché
        icon_seamless = ICON (DWD)
```

<a id="models"></a>

**Modèles disponibles** pour les prévisions du tableau de bord (`[[forecast]]`), la
[vérification des prévisions](#verification) et le [météogramme](#meteogram). C'est la liste
unique des noms connus de l'extension (`OPEN_METEO_MODELS`, livejson.py) ; un autre
modèle accepté par Open-Meteo fonctionne aussi, affiché sous son identifiant ou sous le nom donné dans
`[[model_names]]`.

- **Échéance** : durée approximative des prévisions, constatée en décembre 2026 dans la
  région de chaque modèle ; elle varie selon l'heure du calcul.
- **Altitude** : « oui » si le modèle fournit la température et l'altitude des niveaux de
  pression. Sans elles (« — »), les coupes en altitude du météogramme restent vides :
  voir les [modèles utilisables pour le météogramme](#meteogram-models).
- « aucune donnée » : identifiant accepté par Open-Meteo, mais sans valeurs en décembre 2026.
  « pluie seule » et « altitude seule » : pas de température au sol. Modèles à ne pas choisir
  pour le tableau de bord.
- Un modèle **régional** est « indisponible » hors de sa zone (AROME : France et environs ; ICON-D2 :
  Europe centrale ; HRRR : États-Unis…). Les modèles `…seamless` enchaînent les modèles du même
  service, du plus fin au plus étendu. Plusieurs identifiants peuvent désigner le même modèle
  (`icon_d2` et `dwd_icon_d2`).
- Les modèles d'ensemble ont leurs propres identifiants : voir [Ensembles](#ensembles).

<details>
<summary><b>Liste complète (102 identifiants)</b>(décembre 2026)</summary>

| Identifiant (`models`) | Nom affiché | Échéance | Altitude |
|---|---|---|---|
| **Open-Meteo** | | | |
| `best_match` | Meilleur modèle (Open-Meteo best match) | 16 j | oui |
| **CEPMMT / ECMWF (Europe)** | | | |
| `ecmwf_ifs` | ECMWF IFS HRES 9km | 15 j | — |
| `ecmwf_ifs025` | ECMWF IFS | 15 j | oui |
| `ecmwf_aifs025_single` | ECMWF AIFS 0.25° Single | 15,5 j | oui |
| `ecmwf_ifs04` | ECMWF IFS 0.4° | aucune donnée | — |
| `ecmwf_aifs025` | ECMWF AIFS 0.25° | aucune donnée | — |
| **Météo-France** | | | |
| `meteofrance_seamless` | Météo-France (AROME, puis ARPEGE) | 5 j | oui |
| `meteofrance_arpege_world` | Météo-France ARPEGE World | 4,5 j | oui |
| `meteofrance_arpege_europe` | Météo-France ARPEGE | 5 j | oui |
| `meteofrance_arome_france` | Météo-France AROME | 2,5 j | oui |
| `meteofrance_arome_france_hd` | Météo-France AROME France HD | 2,5 j | — |
| `meteofrance_arpege_seamless` | Météo-France ARPEGE Seamless | 5 j | oui |
| `meteofrance_arome_seamless` | Météo-France AROME Seamless | 2,5 j | oui |
| `meteofrance_arome_france0025` | Météo-France AROME France 0.025° | 2,5 j | oui |
| `meteofrance_arpege_world025` | Météo-France ARPEGE World 0.25° | 4,5 j | oui |
| `meteofrance_arome_france_15min` | Météo-France AROME France (15 min) | aucune donnée | — |
| `meteofrance_arome_france_hd_15min` | Météo-France AROME France HD (15 min) | 1 j | — |
| `arpege_seamless` | Météo-France ARPEGE Seamless | 5 j | oui |
| `arpege_world` | Météo-France ARPEGE World | 4,5 j | oui |
| `arpege_europe` | Météo-France ARPEGE Europe | 5 j | oui |
| `arome_seamless` | Météo-France AROME Seamless | 2,5 j | oui |
| `arome_france` | Météo-France AROME France | 2,5 j | oui |
| `arome_france_hd` | Météo-France AROME France HD | 2,5 j | — |
| **DWD (Allemagne)** | | | |
| `icon_seamless` | DWD ICON (ICON-D2, puis ICON-EU, puis global) | 7,5 j | oui |
| `dwd_icon_seamless` | DWD ICON Seamless | 7,5 j | oui |
| `icon_global` | DWD ICON global | 7,5 j | oui |
| `dwd_icon_global` | DWD ICON Global | 7,5 j | oui |
| `dwd_icon_global_native` | DWD ICON Global Native | 7,5 j | oui |
| `dwd_aicon_global_native` | DWD AICON Global Native | 8 j | — |
| `dwd_icon_eu` | DWD ICON EU | 5,5 j | oui |
| `dwd_icon_eu_native` | DWD ICON EU Native | 5,5 j | oui |
| `dwd_icon_d2` | DWD ICON D2 | 2,5 j | oui |
| `dwd_icon_d2_native` | DWD ICON D2 Native | 2,5 j | oui |
| `dwd_icon_d2_ruc_native` | DWD ICON D2 RUC Native | 2 j | oui |
| `icon_eu` | DWD ICON-EU | 5,5 j | oui |
| `icon_d2` | DWD ICON-D2 | 2,5 j | oui |
| `dwd_icon` | DWD ICON | 7,5 j | oui |
| `dwd_icon_d2_15min` | DWD ICON D2 (15 min) | pluie seule | — |
| `dwd_icon_d2_ruc_native_15min` | DWD ICON D2 RUC Native (15 min) | pluie seule | — |
| `dwd_icon_d2_native_15min` | DWD ICON D2 Native (15 min) | pluie seule | — |
| **Met Office (Royaume-Uni)** | | | |
| `ukmo_seamless` | Met Office UKMO (UK 2 km, puis global 10 km) | 7 j | oui |
| `ukmo_global_deterministic_10km` | UK Met Office Global 10km | 7 j | oui |
| `ukmo_uk_deterministic_2km` | UK Met Office UK 2km | 2,5 j | oui |
| **MétéoSuisse** | | | |
| `meteoswiss_icon_seamless` | MeteoSwiss ICON Seamless | 5,5 j | — |
| `meteoswiss_icon_ch1` | MeteoSuisse ICON-CH1 | 2 j | — |
| `meteoswiss_icon_ch2` | MeteoSuisse ICON-CH2 | 5,5 j | — |
| **Autres services européens** | | | |
| `italia_meteo_arpae_icon_2i` | ItaliaMeteo ARPAE ICON 2I | 3,5 j | oui |
| `metno_seamless` | MET Norway Nordic Seamless (with ECMWF) | 15 j | oui |
| `metno_nordic` | MET Norway Nordic | 3 j | — |
| `knmi_seamless` | KNMI Seamless (with ECMWF) | 15 j | oui |
| `knmi_harmonie_arome_europe` | KNMI Harmonie AROME Europe | 3 j | oui |
| `knmi_harmonie_arome_netherlands` | KNMI Harmonie AROME Netherlands | 3 j | — |
| `dmi_seamless` | DMI Seamless (with ECMWF) | 15 j | oui |
| `dmi_harmonie_arome_europe` | DMI Harmonie AROME Europe | 3 j | — |
| `geosphere_seamless` | GeoSphere Seamless (with ECMWF) | 15 j | oui |
| `geosphere_arome_austria` | GeoSphere AROME Austria | aucune donnée | — |
| `chmi_aladin_seamless` | CHMI Aladin Seamless | 15 j | oui |
| `chmi_aladin_central_europe_2km` | CHMI Aladin Central Europe 2km | 3,5 j | oui |
| `chmi_aladin_cz_1km` | CHMI Aladin CZ 1km | 3,5 j | — |
| **NOAA / NCEP (États-Unis)** | | | |
| `gfs_seamless` | NOAA GFS | 16 j | oui |
| `ncep_gfs_seamless` | NCEP GFS Seamless | 16 j | oui |
| `ncep_gfs_global` | NCEP GFS Global 0.11°/0.25° | 16 j | oui |
| `ncep_hrrr_conus` | NCEP HRRR U.S. Conus | 2,5 j | oui |
| `ncep_nbm_conus` | NCEP NBM U.S. Conus | 11,5 j | — |
| `ncep_nam_conus` | NCEP NAM U.S. Conus | aucune donnée | — |
| `ncep_aigfs025` | NCEP AIGFS 0.25° | 16 j | oui |
| `ncep_hgefs025_ensemble_mean` | NCEP HGEFS 0.25° Ensemble Mean | 10,5 j | oui |
| `gfs_global` | NCEP GFS Global 0.11°/0.25° | 16 j | oui |
| `gfs025` | NCEP GFS 0.25° | altitude seule | oui |
| `gfs013` | NCEP GFS 0.13° | 16 j | — |
| `gfs05` | NCEP GFS 0.5° | aucune donnée | — |
| `gfs_hrrr` | NCEP HRRR U.S. Conus | 2,5 j | oui |
| `gfs_graphcast025` | NCEP GFS GraphCast 0.25° | aucune donnée | — |
| `ncep_seamless` | NCEP Seamless | 16 j | oui |
| `ncep_gfs025` | NCEP GFS 0.25° | altitude seule | oui |
| `ncep_gfs013` | NCEP GFS 0.13° | 16 j | — |
| `ncep_gfs_graphcast025` | NCEP GFS GraphCast 0.25° | aucune donnée | — |
| `ncep_hrrr_conus_15min` | NCEP HRRR U.S. Conus (15 min) | 1,5 j | — |
| `ncep_rrfs_seamless` | NCEP RRFS Seamless | 4 j | oui |
| `ncep_rrfs_conus` | NCEP RRFS U.S. Conus | 4 j | oui |
| `ncep_rrfs_north_america` | NCEP RRFS North America | 4 j | oui |
| `ncep_rrfs_conus_15min` | NCEP RRFS U.S. Conus (15 min) | 1,5 j | — |
| `ncep_aigefs025_ensemble_mean` | NCEP AIGEFS 0.25° Ensemble Mean | 16 j | oui |
| **ECCC (Canada)** | | | |
| `gem_seamless` | ECCC GEM | 10 j | oui |
| `cmc_gem_seamless` | GEM Seamless | 10 j | oui |
| `cmc_gem_gdps` | GEM Global | 10 j | oui |
| `cmc_gem_rdps` | GEM Regional | 4 j | oui |
| `cmc_gem_hrdps` | GEM HRDPS Continental | 2,5 j | oui |
| `cmc_gem_hrdps_west` | GEM HRDPS West | 2 j | — |
| `gem_global` | GEM Global | 10 j | oui |
| `gem_regional` | GEM Regional | 4 j | oui |
| `gem_hrdps_continental` | GEM HRDPS Continental | 2,5 j | oui |
| `gem_hrdps_west` | GEM HRDPS West | 2 j | — |
| **Asie et Australie** | | | |
| `cma_grapes_global` | CMA GRAPES Global | 5,5 j | oui |
| `bom_access_global` | BOM ACCESS Global | aucune donnée | — |
| `jma_seamless` | JMA Seamless | 11 j | oui |
| `jma_msm` | JMA MSM | 3,5 j | oui |
| `jma_gsm` | JMA GSM | 11 j | oui |
| `kma_seamless` | KMA Seamless | aucune donnée | — |
| `kma_ldps` | KMA LDPS | aucune donnée | — |
| `kma_gdps` | KMA GDPS | aucune donnée | — |
| `jma_msm_upper_level` | JMA MSM (upper levels) | altitude seule | oui |

</details>

**Aujourd'hui** : le panneau du jour courant donne les conditions de l'heure actuelle à la
fin du jour (« dès 14 h » sous son nom), d'après les valeurs horaires : températures max. et
min., cumul et probabilité de précipitations, vent et rafales les plus forts, direction
dominante, et le pictogramme. Les autres jours donnent les valeurs de toute la journée.

**Pictogramme du jour** : par défaut, le pictogramme et le libellé de chaque jour sont
calculés à partir des codes horaires (ceux du détail heure par heure), sur les heures de la
journée (`day_hours`, 7 à 20 h) et, pour aujourd'hui, sur toutes les heures à venir,
jusqu'à minuit (nuit comprise). Un orage ou de fortes précipitations sont toujours affichés ;
les autres pluies, neiges ou bruines seulement si elles sont significatives (au moins
`precip_mm` sur ces heures, ou `precip_hours` heures de précipitations) ; sinon la nébulosité
moyenne (ensoleillé, plutôt ensoleillé, éclaircies, couvert), ou le brouillard s'il dure plus
de la moitié des heures. `symbol = open-meteo` rétablit le code journalier d'Open-Meteo, qui
donne le temps le plus sévère de toute la journée (une seule heure de bruine la nuit suffit à
afficher « Bruine »).

**Intensité de la pluie** : dans les prévisions (jours et détail heure par heure) et sur le
météogramme, le pictogramme de pluie a 1, 2 ou 3 gouttes, avec le libellé assorti (« Pluie
faible », « Pluie », « Pluie forte »), selon la quantité prévue : seuils `rain_levels_hour`
(0,1 / 2,5 / 7,5 mm en une heure) et `rain_levels_day` (0,1 / 10 / 30 mm sur la journée). Une
heure ou un jour à code de pluie sans quantité prévue (sous le premier seuil) affiche un nuage
seul, « Couvert ».

**Cache des prévisions** (1 heure par défaut, `cache` en secondes dans `[[forecast]]`) :
weewx télécharge les prévisions de chaque modèle au plus une fois par période et les publie
toutes dans `data/forecast.json` (environ 25 Ko par modèle) ; tous les visiteurs lisent ce
fichier. Si le téléchargement échoue, la copie précédente est conservée et weewx ne
réessaie qu'après 15 minutes (le rapport n'est pas ralenti). Si le fichier est inutilisable, le navigateur interroge Open-Meteo lui-même et
garde la réponse en cache local pendant la même durée. L'heure de mise à jour est affichée
dans l'en-tête du bloc.

Le radar et le satellite sont demandés **directement par le navigateur** des visiteurs (sans
clé d'API) ; les cartes ne se chargent que lorsqu'elles deviennent visibles. Coordonnées :
celles de `[Station]` dans `weewx.conf`, ou `latitude`/`longitude` dans `[[forecast]]`.

```ini
    [[forecast]]
        enable = true
        # modèles de la liste déroulante (5 au plus) et modèle affiché par défaut
        models = best_match, icon_seamless, meteofrance_seamless, ecmwf_ifs025, gfs_seamless
        model = best_match
        days = 7                  # 1 à 16
        cache = 3600              # secondes (60 à 86400)
        symbol = hourly           # pictogramme du jour : hourly (calculé) ou open-meteo (code journalier)
        day_hours = 7, 20         # heures de la journée prises en compte pour le calcul
        precip_mm = 1.0           # précipitations affichées à partir de ce cumul sur ces heures…
        precip_hours = 3          # …ou de ce nombre d'heures de précipitations
        heavy_mm = 4              # fortes précipitations (mm en une heure) : toujours affichées
        rain_levels_hour = 0.1, 2.5, 7.5   # seuils pluie faible / pluie / pluie forte, mm par heure
        rain_levels_day = 0.1, 10, 30      # idem, mm par jour
        # timeout = 15            # délai de réponse d'Open-Meteo (s, 2 à 60)
        # latitude / longitude : par défaut celles de [Station]
    [[radar]]
        enable = true
        provider = windy          # ou rainviewer
        windy_overlay = radar     # autre couche Windy possible : satellite, rain, wind…
        windy_product = radar     # radar, satellite, ecmwf, gfs, icon…
        windy_url = ""            # ou l'adresse de l'iframe copiée depuis https://embed.windy.com
        zoom = 7                  # 1 à 12 (RainViewer : 7 au plus)
        # avec provider = rainviewer :
        frames = 13               # images de l'animation (2 à 13)
        frame_delay = 500         # ms entre deux images (100 à 5000)
    [[satellite]]
        enable = true
        provider = windy          # ou eumetsat
        windy_overlay = satellite
        windy_product = satellite
        windy_url = ""
        zoom = 5                  # 1 à 12
        # avec provider = eumetsat :
        url = https://view.eumetsat.int/geoserver/wms
        layers = "mtg_fd:ir105_hrfi|Infrarouge", "mtg_fd:rgb_truecolour|Couleurs vraies"
        frames = 12               # images de l'animation (2 à 36)
        step_minutes = 10         # minutes entre deux images (5 à 60)
        latency_minutes = 30      # délai de mise en ligne des images EUMETSAT (0 à 240)
        frame_delay = 400         # ms entre deux images (100 à 5000)
```

Conditions d'utilisation (les mentions sont déjà affichées) :

- **Open-Meteo** : gratuit pour un usage non commercial, attribution CC BY 4.0.
- **Windy** : widget d'intégration gratuit, sans clé ; pas de lancement automatique de
  l'animation, thème sombre uniquement. L'API cartographique Windy demande une clé payante.
- **RainViewer** : API gratuite pour un usage personnel ou éducatif, attribution obligatoire ;
  depuis janvier 2026 : passé seulement, une seule palette, zoom 7 max., 100 requêtes/minute
  par IP (une animation en consomme environ 52).
- **EUMETSAT** : images sous licence CC BY 4.0, mention « Contains modified EUMETSAT Meteosat data ».
- **Fond de carte** (cartes RainViewer et EUMETSAT, `[[basemap]]`, voir ci-dessous) :
  OpenStreetMap (politique d'usage des tuiles : usage raisonnable, attribution), Esri,
  OpenTopoMap (CC-BY-SA) ou CARTO (clé d'API obligatoire depuis 2026).
- **Leaflet** (BSD-2, utilisé seulement par RainViewer et EUMETSAT) est inclus dans
  `vendor/leaflet/` ; s'il manque, il est chargé depuis cdnjs.

### Fond des cartes RainViewer et EUMETSAT (`[[basemap]]`)

Depuis l'été 2026, CARTO exige une clé d'API pour ses fonds de carte (sans clé : filigrane
« API KEY REQUIRED ») ; le fond est donc configurable (sans effet sur les cartes Windy) :

```ini
    [[basemap]]
        provider = osm      # osm, esri, opentopomap ou carto
        key = ""            # clé CARTO (provider = carto uniquement)
```

| `provider` | Fond | Clé | Thème sombre |
|---|---|---|---|
| `osm` (défaut) | OpenStreetMap standard | non | fond assombri (filtre) |
| `esri` | Esri gris clair / gris foncé, noms de lieux au-dessus du satellite (rendu proche de l'ancien CARTO) | non | gris foncé |
| `opentopomap` | OpenTopoMap (relief) | non | fond assombri (filtre) |
| `carto` | CARTO clair / sombre | oui (gratuite pour un usage personnel, via [carto.com/basemaps](https://carto.com/basemaps)) | sombre |

`provider = carto` sans clé, ou une valeur inconnue, revient à `osm` (message dans le journal).

Les noms des couches EUMETView peuvent évoluer : liste à jour dans le
[GetCapabilities](https://view.eumetsat.int/geoserver/ows?service=WMS&version=1.3.0&request=GetCapabilities).

<a id="webcam"></a>

### Webcam (`[[webcam]]`)

Le menu **« Webcam »** ouvre la page `webcam.html` : images (jpg, png, gif, webp) et vidéos
(mp4, webm…) l'une sous l'autre, dans l'ordre des sous-sections de `[[webcam]]`.

```ini
[LiveJSON]
    [[webcam]]
        refresh = 60                  # images : rechargement (s) par défaut ; 0 = jamais
        [[[lac]]]
            title = Vue sur le lac
            url = https://exemple.org/webcam/lac.jpg
            caption = Orientée nord-est         # facultatif
        [[[jardin]]]
            title = Jardin
            url = img/jardin.jpg      # fichier placé dans skins/WeewxLive/img/
            admin = true              # seulement en mode admin
        [[[timelapse]]]
            title = Timelapse du jour
            url = https://exemple.org/webcam/timelapse.mp4
            autoplay = true           # lecture automatique, sans le son, en boucle
```

- `url` : adresse `https://…`, chemin absolu (`/webcam/lac.jpg`) ou relatif au site.
- `type = image | video` : facultatif, déduit de l'extension (`.mp4`, `.webm`, `.mov`… : vidéo).
- `admin = true` : élément affiché seulement en [mode admin](#admin-mode)
  (badge « admin »). Le menu « Webcam » n'apparaît que si le visiteur peut voir au moins un
  élément ; sans sous-section, pas de menu.
- Images rechargées toutes les `refresh` secondes (option de l'élément ou de `[[webcam]]`),
  sans clignotement, et aussitôt au retour sur l'onglet ; heure du dernier chargement
  affichée ; clic sur l'image : ouverture en grand dans un nouvel onglet. Fichier absent :
  « Image indisponible ».
- Vidéos : lecteur du navigateur (sans le son par défaut). Le format mp4 doit être en H.264
  pour être lu par tous les navigateurs.
- Simple masquage pour les éléments admin : leurs adresses restent lisibles dans
  `config.json`.

<a id="lightning"></a>

### Éclairs (`[[lightning]]`)

Le menu **« Éclairs »** ouvre dans un nouvel onglet la carte des éclairs en temps réel de
[Blitzortung](https://maps.blitzortung.org), centrée sur la station
(`https://maps.blitzortung.org/fr/#7/<latitude>/<longitude>`). Coordonnées : celles de
`[Station]` dans `weewx.conf`, ou `[[forecast]] latitude / longitude`.

```ini
[LiveJSON]
    [[lightning]]
        enable = true     # false : pas de menu « Éclairs »
        zoom = 7          # niveau de zoom de la carte (2 à 12)
```

<a id="warnings"></a>

### Vigilance météo (MeteoAlarm, NWS, ECCC)

[MeteoAlarm](https://meteoalarm.org) (EUMETNET) rassemble les avertissements des services
météorologiques nationaux européens (Météo-France, MétéoSuisse, DWD, Aeronautica Militare…).
weewx télécharge le flux JSON de chaque pays concerné
(`https://feeds.meteoalarm.org/api/v1/warnings/feeds-<pays>`), au plus une fois par `cache`
(5 minutes par défaut), et publie dans `data/warnings.json` les vigilances **jaunes, orange et
rouges** en cours ou à venir de chaque lieu configuré ; les pages relisent ce fichier toutes
les 5 minutes.

- **Tableau de bord** : quand une vigilance est en cours, une ligne de **pastilles** apparaît
  en haut de la page, sous le nom de la station : une pastille par niveau et par phénomène, à
  la couleur de son niveau (ex. « Orages » et « Crues » en jaune, « Avalanches » en orange).
  Quand plusieurs lieux sont configurés, chaque pastille donne les lieux concernés, regroupés
  quand ils ont la même vigilance (ex. « Orages (Sciez, Val d'Aoste) » en jaune). Infobulle :
  niveau, phénomène, fin de la vigilance pour chaque lieu. Rien n'est affiché en l'absence de
  vigilance (niveau vert).
- **Un clic sur une pastille** ouvre la page **« Vigilance météo »** (à la section du lieu si
  la pastille n'en concerne qu'un) (`vigilance.html`, aussi
  dans le menu « Prévisions ») : pour chaque lieu, niveau le plus élevé, puis chaque
  avertissement **en cours** et **à venir** : niveau et lieu (pastille en haut du cadre, ex.
  « Vigilance orange · Sciez »), phénomène, période (début et fin, à
  l'heure de la station), nom officiel, titre, description, conseils de comportement, zone,
  service émetteur, date de publication, gravité / certitude / urgence, lien vers le site du
  service météorologique. Les textes sont ceux du service, dans la langue des pages quand le
  flux la fournit, sinon en anglais. En bas de page : signification des niveaux.
- Les avertissements expirés, annulés ou remplacés par une mise à jour ne sont pas affichés.
  Si un pays ne fournit pas le type de phénomène (MétéoSuisse), il est déduit du nom de
  l'avertissement.
- Couleurs des niveaux : jaune `#f9e400`, orange `#f7a401`, rouge `#e71919` (variables
  `--wa-2`, `--wa-3`, `--wa-4` de `style.css`).

```ini
[LiveJSON]
    [[meteoalarm]]
        enable = true
        cache = 300            # s entre deux téléchargements d'un pays (60 à 3600)
        min_level = 2          # niveau minimal affiché : 2 jaune, 3 orange, 4 rouge
        # timeout = 20         # délai de réponse de MeteoAlarm (s, 5 à 120)
        [[[maison]]]
            title = Sciez
            country = france   # ou fr
            area = Haute-Savoie
        [[[geneve]]]
            title = Genève
            country = switzerland
            latitude = 46.20
            longitude = 6.15
        [[[aoste]]]
            title = Val d'Aoste
            country = it
            region = IT004
```

| Option du lieu | Rôle |
|---|---|
| `title` | nom affiché (pastilles, page) |
| `country` | pays du flux : nom anglais (`france`, `switzerland`, `italy`, `germany`, `austria`, `united-kingdom`…) ou code ISO (`fr`, `ch`, `it`, `de`, `at`, `gb`…) |
| `region` | code(s) de zone CAP du flux, séparés par des virgules : NUTS3 pour la France (ex. `FR825` pour le Var), `EMMA_ID` dans la plupart des autres pays (ex. `IT004`) |
| `area` | nom(s) de zone du flux (`areaDesc`, ex. `Haute-Savoie`, `Valle d'Aosta`), sans tenir compte des majuscules |
| `latitude`, `longitude` | point situé dans les polygones des zones : pour les pays dont les avertissements n'ont que des polygones (Suisse) |

- Sans `region`, `area` ni `latitude` / `longitude`, les coordonnées de la station sont
  utilisées (zones décrites par des polygones seulement).
- Codes et noms de zones : ceux du flux du pays (ouvrir
  `https://feeds.meteoalarm.org/api/v1/warnings/feeds-france` dans le navigateur et chercher
  `areaDesc`), ou la carte de [meteoalarm.org](https://meteoalarm.org).
- Sans aucun lieu : pas de téléchargement, pas de pastilles, pas d'entrée de menu.
- Échec du téléchargement : la copie précédente est conservée (message sur la page), nouvel
  essai après `cache` secondes ; message dans le journal de weewx (`livejson:`).
- La mise à jour suit la génération du rapport : à chaque archive weewx (toutes les 5 minutes
  avec `archive_interval = 300`) ; avec un intervalle plus long, la vigilance est actualisée
  au même rythme.
- Conditions d'utilisation : données MeteoAlarm / services météorologiques nationaux, source
  mentionnée sur la page ; usage non commercial.

#### États-Unis (NWS) et Canada (ECCC)

Un lieu peut utiliser une autre source que MeteoAlarm avec l'option `source` ; les pastilles,
la page « Vigilance météo » et les niveaux fonctionnent de la même façon, et des lieux de
sources différentes peuvent être mélangés.

```ini
    [[meteoalarm]]
        [[[minneapolis]]]
            title = Minneapolis
            source = nws          # National Weather Service (États-Unis)
            latitude = 44.98
            longitude = -93.27
        [[[montreal]]]
            title = Montréal
            source = eccc         # Environnement et Changement climatique Canada
            latitude = 45.50
            longitude = -73.57
```

| `source` | Service | Lieu | Niveaux |
|---|---|---|---|
| `meteoalarm` (défaut) | [MeteoAlarm](https://meteoalarm.org), Europe | `country` + `region` / `area` / `latitude`, `longitude` | `awareness_level` de l'avertissement (jaune, orange, rouge) |
| `nws` | [National Weather Service](https://www.weather.gov/documentation/services-web-API) (`api.weather.gov/alerts/active`) | `latitude`, `longitude` (requête par point), ou `region` = codes de zone ou de comté NWS (ex. `MNZ060`, `MNC053`) | Advisory, Watch : jaune ; Warning : orange ; Emergency ou gravité `Extreme` : rouge (les « statements » ne sont pas affichés) |
| `eccc` | [Environnement et Changement climatique Canada](https://api.weather.gc.ca/collections/weather-alerts) (MSC GeoMet, `weather-alerts`) | `latitude`, `longitude` (point situé dans les régions d'alerte) | couleur de risque de l'alerte (jaune, orange, rouge ; les bulletins ne sont pas affichés) |

- Sans `latitude` / `longitude` (et, pour le NWS, sans `region`), les coordonnées de la station
  sont utilisées. `country` ne sert pas à ces deux sources.
- NWS : textes en anglais (événement, titre, description, conseils) ; une requête par lieu et
  par `cache`, avec un User-Agent identifiant weewx-live, comme l'exige le NWS.
- ECCC : textes en français quand les pages sont en français, sinon en anglais ; « Gravité » et
  « Certitude » donnent l'impact et la confiance indiqués par ECCC ; lien vers meteo.gc.ca /
  weather.gc.ca.
- Phénomène déduit du nom de l'avertissement (ex. « Winter Storm Warning » : neige-verglas ;
  « Wind Chill Advisory » : grand froid). Deux types n'existent que pour ces sources :
  tornade et cyclone tropical (ouragan, tempête tropicale).

<a id="over-the-years"></a>

## 7. Ce jour et ce mois au fil des ans

En bas du tableau de bord, deux panneaux pour la date du jour et le mois en cours : records
de chaque année depuis le début des données (moyenne la plus chaude / froide, températures et
pressions extrêmes, jour le plus chaud / froid du mois, le plus pluvieux / sec, le plus
venteux), la valeur actuelle en regard (mise en évidence si elle bat le record, « provisoire »
pour une moyenne en cours), et des graphiques par année (barres Hi-Low colorées selon la
moyenne, précipitations). Données : `data/climate.json` (résumés journaliers) ; les valeurs
du jour sont complétées par les mesures en cours.

<a id="detail-pages"></a>

## 8. Pages de détail

`detail.html?p=<paramètre>` (ou l'identifiant d'un groupe). La page présente les périodes
l'une sous l'autre (statistiques puis graphique) ; ancres : `#p24h`, `#p7d`, `#p30d`,
`#p365d`, `#p730d`.

| Période | Fenêtre | Graphique |
|---|---|---|
| 24 h | 24 h glissantes | relevés d'archive (pluie : une barre par enregistrement weewx) |
| 7 jours | 7 jours civils, aujourd'hui inclus | relevés d'archive (chaque enregistrement weewx), avec **zoom sur le temps** |
| 30 jours | 30 jours civils | valeurs horaires : moyenne + min–max, rafale max., direction dominante, cumul de pluie de chaque heure |
| 365 jours | 365 jours civils | moyennes + min–max journaliers (température : barres Hi-Low) ; pluie : cumuls mensuels |
| 730 jours | 730 jours civils (2 ans) | idem (pluie : cumuls mensuels) |

| Paramètre | Statistiques |
|---|---|
| Température | minimum, maximum (date et heure), moyenne, amplitude ; jours de gel (min. < 0 °C) et jours chauds (max. ≥ 25 °C) à partir de 7 jours |
| Humidité | minimum, maximum, moyenne |
| Pression | minimum, maximum, moyenne, écart |
| Vent | vent moyen, vent max., rafale max., direction dominante (vecteur moyen) |
| Pluie | cumul, intensité max. ; jours de pluie (≥ 0,2 mm) et maximum journalier à partir de 7 jours, max. en 1 h et heures de pluie sur 24 h |
| Groupe | tableau min. / max. / moyenne par mesure |

**Zoom sur les graphiques 7 jours** (pages de détail et page « 7 derniers jours ») : glisser à
la souris sur un graphique pour zoomer sur cette période ; les boutons en haut à droite du
graphique zooment en avant (+) et en arrière (−), passent à la période précédente ou suivante
(◀ ▶) et reviennent à toute la semaine (⟲, ou double-clic). Les boutons s'utilisent aussi au
doigt et au clavier. L'échelle verticale et les graduations de temps s'adaptent à la période
affichée (jusqu'à 30 minutes). La pluie est affichée avec une barre par enregistrement
weewx, et la courbe de cumul est calculée à partir de chacun d'eux. Le fichier `data/p7d.json` est plus volumineux qu'avant
(environ 2 000 relevés par mesure avec une archive toutes les 5 minutes).

Les extrêmes et moyennes viennent des résumés journaliers de weewx ; les séries journalières,
et les séries horaires des graphiques 30 jours (calculées à partir des enregistrements d'archive),
sont lues en une requête par mesure, rapide même sur un Raspberry Pi. Fréquences de
régénération : `stale_age` dans `skin.conf` ; seuils (gel, chaleur, pluie) en tête de
`bin/user/livejson.py`.

### Pages par période (tous les paramètres)

`detail.html?period=24h` (ou `7d`, `30d`, `365d`), dans le menu « Historique » : une section par paramètre, identique à celle de la page de détail pour cette
période (statistiques puis graphique), avec des liens rapides vers chaque section en haut de
page. Le titre de chaque section mène à la page de détail du paramètre. Les données viennent
des mêmes fichiers `data/p24h.json`… (un seul fichier lu par page).

<a id="archives"></a>

### Archives (jour, mois, année)

Une seule page, `archive.html`, affiche les archives d'après des fichiers de données générés
dans `archive/` (sections `[[SummaryByDay]]`, `[[SummaryByMonth]]` et `[[SummaryByYear]]` de
`skin.conf`). Elle est accessible par l'entrée **« Archives »** du menu « Historique » (jour
en cours, ou mois / année si les archives « jour » sont désactivées) :

| Adresse | Données (gabarit) | Contenu |
|---|---|---|
| `archive.html?day=AAAA-MM-JJ` | `archive/day-AAAA-MM-JJ.json` (`archive/day-%Y-%m-%d.json.tmpl`) | tous les panneaux du tableau de bord pour ce jour : min. et max. avec l'heure, cumuls, graphique de 0 h à 24 h, rose des vents ; grandes valeurs : moyennes du jour (température, vent, humidité, pression, paramètres ajoutés comme le rayonnement), vent dominant du jour (direction la plus fréquente, hors calme), cumuls du jour ; ni écarts sur 1 h / 24 h, ni rafale ou intensité de pluie instantanées, ni tendance de pression |
| `archive.html?month=AAAA-MM` | `archive/month-AAAA-MM.json` (`archive/month-%Y-%m.json.tmpl`) | une section par paramètre (statistiques puis graphique des valeurs horaires), comme la page « 30 derniers jours » ; mois produits avant la version 1.44 : valeurs journalières, tant que leur fichier n'est pas supprimé (voir plus bas) |
| `archive.html?year=AAAA` | `archive/year-AAAA.json` (`archive/year-%Y.json.tmpl`) | idem, sur l'année, en valeurs journalières (pluie : cumuls mensuels) |

`archive.html` sans paramètre ouvre le jour (ou le mois) en cours. Dans les archives, les titres des panneaux et des sections ne sont pas des liens vers les pages de
détail (`detail.html`), qui montrent la période en cours et non la date archivée ; le menu
commun reste disponible.

En haut de chaque page : **« Historique de la station — choix de la date »** (calendrier dans la
langue du site, utilisable au clavier : flèches, Page préc. / Page suiv., Début / Fin, Échap) et
boutons **Jour / Mois / Année** qui ouvrent la page du jour, du mois ou de l'année contenant
la date choisie (Entrée : même type de page que la page affichée). Le sélecteur est limité à
la période couverte par la base ; une date sans archive « jour » (antérieure à la limite
`days`) affiche un message proposant « Mois » ou « Année », et une période sans données le
signale. Puis liens précédent / suivant. Pas de temps réel, ni « Soleil et Lune », ni
prévisions, ni cartes.

**Génération.** Les données de la période en cours sont générées par le rapport à chaque
archive ; celles des périodes passées une seule fois (si le fichier n'existe pas déjà). Elles
ne contiennent aucun texte (seulement des nombres et des unités) : la page les affiche
toujours dans la langue en cours et avec la version installée du skin.

**Service en arrière-plan.** L'installeur ajoute `user.livejson.LiveArchiveService` à
`report_services` de `weewx.conf` (`[Engine]` → `[[Services]]`). Avec ce service, le rapport ne
produit que la période en cours, et un fil d'exécution séparé de weewx produit les périodes
passées manquantes (archives et rapports NOAA), les plus récentes d'abord : il démarre
2 minutes après weewx, se met en pause pendant l'exécution d'un rapport et entre deux fichiers
(`fill_pause`), puis vérifie de nouveau une fois par jour. Une première installation sur une
base de nombreuses années ne retarde donc plus les rapports : les archives apparaissent peu à
peu (journal : `livejson: N archive file(s) to produce in the background`, puis avancement
toutes les 10 minutes). Sans le service (ligne retirée de `weewx.conf`), le rapport produit
lui-même tous les fichiers manquants, comme avant.

Les **gabarits personnalisés** ajoutés aux sections `[[SummaryByDay]]`, `[[SummaryByMonth]]` ou
`[[SummaryByYear]]` de `[CheetahGenerator]` sont eux aussi produits pour les périodes passées,
évalués comme dans le rapport : même liste de recherche (`$day`, `$month`, extensions du skin),
même locale (option `lang`, sinon celle du système), `#include` relatifs depuis le dossier du
skin. `days` limite aussi les gabarits personnalisés par jour ; `compress` ne s'applique
qu'aux données des archives. Exemple :

```ini
[CheetahGenerator]
    [[SummaryByDay]]
        [[[mon_resume]]]
            template = perso/resume-%Y-%m-%d.txt.tmpl
```

```ini
    [[archives]]
        compress = true   # données compressées (archive/*.json.gz, défaut) ; false : .json en clair
        fill_pause = 1    # secondes entre deux fichiers produits par le service (0 à 60)
```

**Valeurs horaires des mois passés** (version 1.44) : les fichiers « mois » déjà produits gardent
leurs valeurs journalières et s'affichent toujours. Pour les refaire, supprimez les fichiers
`archive/month-*` de `HTML_ROOT` : le service les reproduit en arrière-plan.

**Compression** (`compress = true` par défaut) : chaque fichier de données est écrit compressé
(`archive/….json.gz`, environ 4 fois plus petit) au lieu du fichier `.json` : le générateur ne
reproduit pas une période passée dont le `.json.gz` existe (pour en refaire une, supprimer son
`.json.gz`). Le navigateur le décompresse (navigateurs récents ; un navigateur trop ancien
affiche un message). Revenir à `compress = false` rétablit les fichiers `.json` au rapport
suivant et supprime les `.gz`. En FTP, les `.gz` sont envoyés une fois.

**Mise à jour depuis la 1.42 ou avant :** les anciennes pages `archive/day-….html`,
`month-….html`, `year-….html` et `climato-….html` ne sont plus produites (l'installeur retire
leurs gabarits). Celles déjà présentes sur le serveur fonctionnent encore et mènent à la
nouvelle page, mais peuvent être supprimées. Les fichiers JSON des périodes passées sont
produits par le service en arrière-plan. Pour rediriger les anciennes adresses (favoris,
moteurs de recherche) sur un serveur Apache, par exemple, dans le `.htaccess` de `HTML_ROOT` :

```apache
RewriteEngine On
RewriteRule ^archive/(day|month|year|climato)-([0-9-]+)\.html$ archive.html?$1=$2 [R=301,L]
```

```ini
    [[archives]]
        day = true        # archives « jour » (activées par défaut ; false pour les désactiver)
        month = true      # pages « mois » (toutes, depuis le début de la base)
        year = true       # pages « année » (toutes)
        climato = true    # tableaux climatologiques mensuels et annuels (tous)
        noaa = true       # rapports NOAA mensuels et annuels (tous), voir « Rapports NOAA »
        climato_method = civil   # civil (0 h à 24 h) ou omm (fenêtres UTC de l'OMM), voir ci-dessous
        days = 0          # archives « jour » produites en remontant depuis aujourd'hui (0 = toutes, défaut)
        compress = true   # données compressées (archive/*.json.gz), voir plus haut
        fill_pause = 1    # pause du service en arrière-plan entre deux fichiers (s)
```

**Pages « jour » activées par défaut**. Si `day = false`, l'entrée
« Archives » ouvre la page du mois en cours, le sélecteur de date propose « Mois » et
« Année », et l'icône des jours du tableau climatologique mensuel n'apparaît pas. Pour les
désactiver, mettre `day = false` dans `[[archives]]`, de préférence dans `weewx.conf`
(`[[WeewxLive]]` → `[[[LiveJSON]]]` → `[[[[archives]]]]`, voir
[Conserver ses réglages](#keep-settings)), sinon
la prochaine mise à jour les activera de nouveau. Les pages « jour » déjà générées restent
dans `HTML_ROOT` et sur le serveur.

Avec `day = true` et `days = 0`, un fichier est produit pour chaque journée de la base
(plusieurs milliers sur une base de plusieurs années, quelques dizaines de Ko chacun, environ
4 fois moins compressé) : le service en arrière-plan les produit peu à peu, et les premiers envois FTP seront
volumineux ; ensuite seul le fichier du jour est produit. Pour limiter, par exemple, aux 365 derniers jours : `days = 365`. Ces
options sont appliquées par le générateur du skin (`user.livejson.LiveCheetahGenerator`, le
générateur Cheetah de weewx avec ces options), déclaré dans `[Generators]` de `skin.conf`.

**Sans le service en arrière-plan : générer les archives passées une fois à la main.** Si
`LiveArchiveService` n'est pas déclaré, le rapport produit tous les fichiers manquants pendant
son cycle normal. Vous pouvez à la place arrêter weewx et lancer le skin seul, puis
redémarrer weewx :

```bash
sudo systemctl stop weewx
sudo weectl report run WeewxLive     # weewx 5 ; peut être long, le laisser se terminer
sudo systemctl start weewx
```

- Pendant l'arrêt, weewx n'enregistre aucune nouvelle donnée. Une station qui a sa propre
  mémoire (enregistreur de données Davis Vantage, par exemple) est relue au redémarrage et
  rien n'est perdu ; avec les autres stations, les mesures de cette période manquent.
- `weectl report run WeewxLive` ne fait que générer les fichiers : ils sont envoyés par le
  rapport FTP / RSYNC au premier cycle normal après le redémarrage (un envoi volumineux).
- Si `weewx.conf` n'est pas à l'emplacement par défaut, ajouter
  `--config=/chemin/vers/weewx.conf`.
- weewx 4 : `sudo wee_reports` lance **tous** les rapports (FTP et RSYNC compris) une fois,
  avec le même effet.
- Ensuite, chaque cycle ne produit que les fichiers de la période en cours.

### Climatologie mensuelle

`archive.html?climato=AAAA-MM` (données `archive/climato-AAAA-MM.json`, gabarit
`archive/climato-%Y-%m.json.tmpl`, section
`[[SummaryByMonth]]`, option `climato` de `[[archives]]`), menu **« Climatologie »** →
**« Climatologie mensuelle »** (mois en cours). Un tableau par mois, une ligne par jour
(de 0 h à 24 h) :

| Colonne | Valeur | Couleur |
|---|---|---|
| Jour | numéro ; l'icône ouvre la page d'archives du jour (si elle existe) | — |
| Température min. / moy. / max. | résumés journaliers de weewx | paliers de 3 °C du site (`TEMP_STEPS`) |
| Vent moyen (rafale max.) | vitesse moyenne du jour, plus forte rafale | gris, d'autant plus foncé que le vent est fort (relatif au mois) |
| Secteur | direction du vent vectoriel moyen (8 secteurs) | — |
| Pluie | cumul du jour | vert pâle → bleu → violet |
| Humidité, Pression | moyennes du jour | jaune → vert → cyan ; cyan (basse) → vert → jaune (haute) |

En gras : température la plus basse, la plus haute et rafale la plus forte du mois. Dernière
ligne « Mois » : minimum, moyenne et maximum, vent moyen (rafale max.), secteur dominant,
cumul de pluie, humidité et pression moyennes. Une colonne sans données (pas de baromètre…)
est masquée. En haut : choix du mois et de l'année (« Afficher »), mois précédent / suivant,
liens vers les graphiques du mois et le tableau climatologique de l'année. Les pages
« mois » des archives ont un lien « Tableau climatologique du mois ». Sur petit écran, le tableau défile
horizontalement (colonne « Jour » fixe).

Les couleurs de la pression supposent des hPa (conversion automatique depuis inHg, mmHg,
kPa) ; celles de la pluie, des mm (conversion depuis in et cm).

### Méthode de calcul des tableaux climatologiques (`climato_method`)

Option `climato_method` de `[[archives]]` (s'applique aux tableaux mensuels et annuels) :

| Valeur | Journée climatologique |
|---|---|
| `civil` (défaut) | de 0 h à 24 h, heure de la station, pour toutes les colonnes, d'après les résumés journaliers de weewx |
| `omm` | règles horaires de l'OMM (pratique de Météo-France) pour la température et la pluie, en heures UTC : **Tn** du jour J = minimum de J-1 18 h à J 18 h ; **Tx** et **pluie (RR)** du jour J = maximum et cumul de J 6 h à J+1 6 h ; **température moyenne** = moyenne des 8 relevés trihoraires (0, 3, 6 … 21 h) — par jour (au moins 6 relevés sur 8) et, pour le mois et l'année, moyenne de tous les relevés. Vent, humidité et pression restent calculés de 0 h à 24 h. |

Avec `omm`, les valeurs sont calculées sur les **enregistrements d'archive** (les résumés
journaliers de weewx sont découpés de minuit à minuit) : Tn et Tx viennent des colonnes
`lowOutTemp` / `highOutTemp` si la base les contient, sinon de `outTemp`, moyenne de chaque
intervalle d'archive (5 min en général) : les extrêmes peuvent alors être un peu moins marqués
que ceux de la méthode `civil`, qui utilise les extrêmes instantanés. Un relevé trihoraire est
l'enregistrement le plus proche de l'heure synoptique (à 10 min près, ou une demi-durée
d'intervalle d'archive). Dans les tableaux annuels, jours de gel, sans dégel, de forte chaleur
et de pluie se comptent sur ces mêmes Tn, Tx et RR. La méthode utilisée est rappelée sous
chaque tableau.

**Valeurs provisoires** : tant que la fenêtre d'un jour n'est pas close à la dernière archive,
ses Tn, Tx et pluie sont affichés *en italique avec un astérisque* (infobulle : heure à
laquelle la valeur deviendra définitive). Méthode `omm` : Tn définitive le jour même à 18 h
UTC, Tx et pluie le lendemain à 6 h UTC ; méthode `civil` : à minuit. La ligne « Mois » est
marquée de même pour les colonnes concernées. Dans le tableau annuel, la ligne du mois en
cours (et la ligne « Année ») reste provisoire jusqu'à ce que le dernier jour du mois soit
définitif. Avec `omm`, le tableau du mois (ou de l'année) qui vient de se terminer est
régénéré une fois, après le 1er à 6 h UTC, pour y inscrire les valeurs définitives de son
dernier jour (weewx ne refait jamais d'elle-même la page d'une période passée).

Les données des mois et années passés ne sont générées qu'une fois : après un changement de
méthode, supprimez les fichiers `archive/climato-*` de `HTML_ROOT` ; le service les refait en
arrière-plan.

### Climatologie annuelle

`archive.html?climato=AAAA` (données `archive/climato-AAAA.json`, gabarit
`archive/climato-%Y.json.tmpl`, section
`[[SummaryByYear]]`, même option `climato`), menu **« Climatologie »** → **« Climatologie
année »** (année en cours). Trois tableaux, une ligne par mois (les mois sans données
affichent « — ») et une ligne « Année » ; l'icône à gauche du mois ouvre le tableau mensuel :

| Tableau | Colonnes |
|---|---|
| Température | moyenne, moyenne des minima, minimum, moyenne des maxima, maximum (couleurs `TEMP_STEPS`) ; jours sans dégel (max. ≤ 0 °C), jours de gel (min. < 0 °C), jours de forte chaleur (max. > 30 °C) |
| Pluie | cumul (vert pâle → bleu → violet), jours de pluie (≥ 0,2 mm), jours ≥ 10 mm |
| Vent | vent moyen, plus forte vitesse moyenne sur un intervalle d'archive (« vent 10 min » si `archive_interval = 600`), rafale maximum (gris relatif à l'année) |

En gras : extrêmes de l'année. En haut : choix de l'année, année précédente / suivante, lien
vers les graphiques de l'année ; la page « année » des archives a un lien « Tableau
climatologique de l'année ». Les seuils sont dans `livejson.py` (`CLIMATO_ICE_C`,
`CLIMATO_HEAT_C`, `CLIMATO_HEAVY_MM`, `FROST_C`, `RAIN_DAY_MM`) et s'appliquent en °C et
en mm quelles que soient les unités affichées.

<a id="noaa"></a>

### Rapports NOAA

Rapports texte au format des résumés climatologiques de la NOAA, **pour tous les mois et
toutes les années** de la base : `NOAA/NOAA-AAAA-MM.txt` et `NOAA/NOAA-AAAA.txt` (gabarits
`NOAA/NOAA-%Y-%m.txt.tmpl` et `NOAA/NOAA-%Y.txt.tmpl`, sections `[[SummaryByMonth]]` et
`[[SummaryByYear]]`). Ils sont affichés par la page **« Climatologie » → « Rapports NOAA »**
(`noaa.html`) : choix de l'année et d'un mois (ou de l'année entière), et lien de
téléchargement. `noaa.html#2026-11` ou `noaa.html#2026` ouvre un rapport donné.

- **Rapport mensuel** : une ligne par jour : température moyenne, maximale et minimale avec
  leurs heures, degrés-jours de chauffage et de climatisation, pluie, vitesse moyenne du vent,
  rafale maximale avec son heure, direction dominante du vent (degrés) ; puis la synthèse du
  mois.
- **Rapport annuel** : une ligne par mois et une ligne de total, en trois tableaux :
  - température : moyennes des maximales et des minimales, moyenne, degrés-jours, plus haute
    et plus basse avec leur jour, nombre de jours avec max. ≥ 30 °C (90 °F), max. ≤ 0 °C
    (32 °F), min. ≤ 0 °C (32 °F) et min. ≤ −18 °C (0 °F) ;
  - pluie : total, jour le plus pluvieux, nombre de jours avec au moins 0,2, 2 et 20 mm
    (0,01, 0,1 et 1 in) ;
  - vent : vitesse moyenne, rafale maximale avec sa date, direction dominante.
- Unités : les unités par défaut du site (`[[units]]` : température, pluie, vitesse du vent,
  et altitude pour celle de la station dans l'en-tête), métriques si elles ne sont pas
  réglées. Degrés-jours sur une base de 18,3 °C (65 °F).
- Journées de 0 h à 24 h (heure de la station), calculées à partir des résumés journaliers
  de weewx. Les intitulés des colonnes restent en anglais, comme dans le format NOAA.
- La première génération produit les rapports de tous les mois et années passés (petits
  fichiers) ; ensuite, seuls le mois et l'année en cours sont regénérés, à chaque archive.
- Pour les désactiver : `noaa = false` dans `[[archives]]`. L'entrée du menu disparaît alors.

### Analyse climatique (`reanalysis.html`)
![Climate analysis](../images/Climate-analysis.jpg)

**Analyse climatique désactivée par défaut**. Pour l'activer, mettre `enable = true` dans `[[reanalysis]]`, 
de préférence dans `weewx.conf`
(`[[WeewxLive]]` → `[[[LiveJSON]]]` → `[[[[reanalysis]]]]`, voir
[Conserver ses réglages](#keep-settings)) sinon la prochaine mise à jour les désactive de nouveau.

Menu **« Climatologie » → « Analyse climatique »** (dernière entrée) : le climat de l'année en
cours au point de la station, comparé aux normales et à toutes les années depuis 1940, à
partir des valeurs journalières (température moyenne, précipitations) de la **réanalyse ERA5**
de l'[API d'archives d'Open-Meteo](https://open-meteo.com/en/docs/historical-weather-api)
(maille d'environ 30 km, environ 5 jours de retard). Une réanalyse ne correspond pas exactement
aux mesures de la station (ERA5 surestime souvent la pluie près du relief), mais elle est
homogène sur toute la période et remonte bien avant la station.

- **Indicateurs** : pluie et température moyenne du mois en cours (du 1er au dernier jour
  disponible) et depuis le 1er janvier ; écart à la normale de la même période ; rang parmi
  toutes les années (« 2e le plus sec », « 1er le plus chaud »…), mis en évidence pour les 3
  premiers rangs.
- **Cumul de pluie** et **température moyenne quotidienne** de l'année, avec la normale, la
  plage minimum – maximum de chaque jour sur toutes les années (fond gris) et les années
  extrêmes (plus sèche / plus pluvieuse, plus froide / plus chaude).
- **Mois par mois** : pluie et température moyenne de l'année et normales (mois en cours en
  pâle, provisoire).
- **Anomalie thermique annuelle** : écart entre la moyenne de chaque année et la normale
  (année en cours : depuis le 1er janvier, comparée à la normale de la même période).
- **Classements** (10 premiers, puis le rang de l'année en cours) : la même période du mois
  (ex. « 1–12 octobre ») et « à ce jour » (1er janvier → même jour), les plus secs,
  pluvieux, chauds et froids.

weewx fait tous les calculs et publie `data/reanalysis.json` (environ 30 Ko). Options
(`skin.conf`, ou `weewx.conf` `[StdReport] [[WeewxLive]] [[[reanalysis]]]`) :

```ini
    [[reanalysis]]
        enable = true           # false : ni page, ni entrée de menu, ni téléchargement
        model = era5            # era5 (0,25°, depuis 1940) ou era5_seamless (voir plus bas)
        start_year = 1940       # première année téléchargée
        normal_start = 1991     # période de référence des normales
        normal_end = 2020
        cache = 21600           # secondes (6 h) entre deux rafraîchissements
        refresh_days = 400      # jours relus à chaque rafraîchissement
        # timeout = 120         # délai de réponse d'Open-Meteo (s)
        # cache_dir = /var/lib/weewx
        # latitude / longitude : par défaut celles de [[forecast]] ou de [Station]
```

**Choix de la réanalyse** (`model`) :

| `model` | Température | Précipitations | Depuis |
|---|---|---|---|
| `era5` (défaut) | ERA5, 0,25° (environ 25 km) | ERA5, 0,25° | 1940 |
| `era5_seamless` | ERA5-Land, 0,1° (environ 10 km) | ERA5, 0,25° | 1950 |

ERA5-Land décrit mieux la température près du relief et des lacs. Sur Open-Meteo, elle n'a pas
de précipitations : `era5_land` est donc remplacé par `era5_seamless` (message dans le journal),
dont la pluie est celle d'ERA5. Avant 1950, `era5_seamless` n'a que la température d'ERA5 : la
série commence en 1950 pour ne pas mélanger les deux mailles. Changer `model` (ou `start_year`)
crée un nouveau fichier de cache et télécharge de nouveau tout l'historique.

L'historique complet est téléchargé **une seule fois** et gardé sur disque
(`weewx-live-reanalysis-….json` dans `cache_dir`, sinon le dossier de la base weewx), puis
**toutes les 6 heures** (`cache`) seulement les `refresh_days` derniers jours. Quota gratuit
d'Open-Meteo : une requête de N jours compte pour environ N / 14 appels, soit environ 2 300
appels pour l'historique (une fois) et environ 30 par rafraîchissement. Téléchargement en
échec : données précédentes conservées (message sur la page), nouvel essai après 15 minutes ;
la raison est écrite dans le journal de weewx. Changer `model`, `start_year` ou les
coordonnées crée un nouveau fichier de cache.

<a id="extremes"></a>

## 9. Page « Extrêmes » (records de la station)

**Historique → Extrêmes** (`extremes.html`) : calculs faits par weewx sur **toute la base**
(`data/extremes.json`, au plus une fois par heure).

- **Records absolus** : température la plus basse / la plus haute, pression la plus basse /
  la plus haute, rafale la plus forte (date et heure), plus forte pluie en un jour (date).
- **Jours** : les jours les plus froids et les plus chauds (température moyenne, jours mesurés
  à au moins `min_day_coverage`, aujourd'hui exclu), les plus pluvieux, et les averses les
  plus fortes (plus forte pluie sur une heure d'horloge locale, une par jour).
- **Mois** (complets, mois en cours exclu) : les plus froids, chauds, pluvieux, secs.
- **Périodes** :
  - gel : température continuellement < 0 °C d'après les enregistrements d'archive (durée,
    début, fin, moyenne, minimum) ; un trou dans les données coupe la période ;
  - sécheresse : jours consécutifs sans pluie mesurée ;
  - pluie : jours consécutifs avec au moins `rain_day_threshold` mm, pluie totale.
  Un jour sans données, ou mesuré sur moins de `min_day_coverage`, interrompt la série.

```ini
    [[extremes]]
        top = 10                    # lignes par classement (3 à 50)
        rain_day_threshold = 0.2    # mm (valeur incluse) : jour d'une période de pluie
        min_day_coverage = 0.75     # fraction du jour mesurée (0 à 1 ; « 75 » = 75 %)
```

<a id="ensembles"></a>

## 10. Prévisions d'ensemble (`ensembles.html`)
![Ensembles](../images/Ensembles.jpg)

La page est **désactivée par défaut** (`enable = false` dans `skin.conf` : pas d'entrée
« Ensembles » dans le menu ni de téléchargement) ; `enable = true` l'active :

```ini
    [[ensembles]]
        enable = true
        models = ecmwf_ifs025, gfs_seamless, icon_seamless_eps, gem_global, google_weathernext2_ensemble
        days = 16                 # échéance téléchargée (1 à 35, limitée par chaque modèle)
        horizons = 3, 7, 10, 16   # boutons d'horizon (jours, 1 à 35)
        default_horizon = 10      # horizon affiché d'abord (sinon le premier bouton)
        step = 1                  # heures entre deux points des courbes (1, 2, 3, 4 ou 6)
        cache = 10800             # secondes (1800 à 86400)
        rain_threshold = 0.2      # mm : pluie « mesurable » (risque de pluie)
        # timeout = 30            # délai de réponse d'Open-Meteo (s, 5 à 120)
        # latitude / longitude : par défaut celles de [[forecast]] ou de [Station]
```

Menu **« Prévisions » → « Ensembles »**. Une prévision d'ensemble est calculée plusieurs fois
(les « membres ») avec des conditions de départ légèrement différentes : leur dispersion
mesure l'incertitude. La page regroupe les membres de plusieurs modèles de l'
[API Ensemble d'Open-Meteo](https://open-meteo.com/en/docs/ensemble-api) (présentation
inspirée de la page « Prévisions Open-Meteo » de Météo Sciez et des scripts de
digitalurban) :

- **boutons des modèles** (cliquer pour retirer / remettre un modèle ; au moins un reste
  affiché) et **horizon** (3, 7, 10, 16 jours) ; le choix est mémorisé par le navigateur ;
- **Température à 2 m, à 850 hPa et à 500 hPa, Vent moyen, Pression — chaque membre** : une
  courbe fine par membre, à la couleur de son modèle, la **moyenne groupée** (tous les membres
  des modèles affichés) et la bande **10–90 %** ; l'infobulle donne aussi la moyenne de chaque
  modèle. Les trois températures sont l'une sous l'autre à gauche, pluie, vent et pression à
  droite (une seule colonne sur les écrans étroits). Les températures en altitude (niveaux de
  pression) ne sont pas fournies par tous les modèles : un modèle qui ne les fournit pas est
  absent de ces graphiques et de leur légende, et un graphique est masqué quand aucun des
  modèles affichés ne le fournit ;
- **Pluie — total du jour et probabilité** : moyenne groupée (barre bleue), 90e centile
  (barre grise), moyenne de chaque modèle (points), et pourcentage des membres prévoyant au
  moins `rain_threshold` mm ;
- **Comparaison des modèles** sur l'horizon (moyennes des max. / min., pluie, vent, pression,
  le plus chaud / le plus frais) et **jour après jour** (moyenne, intervalle 10–90 % et
  extrêmes, risque de pluie, confiance température et pluie, vent, pression ; « 3/5 » quand
  certains modèles ne vont pas jusqu'à ce jour).

weewx télécharge chaque modèle au plus une fois par `cache` (3 h ; les modèles sont recalculés
toutes les 6 à 12 h) et publie dans `data/ensembles.json` les membres de température (2 m, 850 hPa,
500 hPa), vent et pression (un point toutes les `step` heures) et les valeurs journalières de chaque membre
(max., min., pluie, vent max., pression moyenne, jour local de la station) : environ 1,7 Mo
pour les 5 modèles par défaut (207 membres) avec `step = 1`, 650 Ko avec `step = 3`
(estimations). Le
navigateur fait tous les calculs, selon les modèles cochés et l'horizon.



Modèles disponibles (identifiant, membres, échéance) : `ecmwf_ifs025` (ECMWF ENS, 51, 15 j),
`ecmwf_aifs025_ensemble` (ECMWF AIFS, IA, 51, 15 j), `gfs_seamless` (NOAA GEFS, 31, 16 j et
plus), `icon_seamless_eps` (DWD ICON EPS, 40, 7,5 j), `icon_eu_eps` (40, 5 j), `icon_d2_eps`
(20, 2 j), `gem_global` (ECCC GEPS, 21, 16 j), `google_weathernext2_ensemble` (Google
WeatherNext 2, IA, 64, 15 j), `ukmo_global_ensemble_20km` (Met Office, 18, 8 j),
`ukmo_uk_ensemble_2km` (5 j), `bom_access_global_ensemble` (BOM, 18, 10 j), `ncep_gefs025`,
`ncep_gefs05`, `ncep_aigefs025`, `ecmwf_ifs_europe_ensemble`, `meteoswiss_icon_ch1`,
`meteoswiss_icon_ch2`… (liste complète dans la documentation d'Open-Meteo). Un modèle inconnu de l'extension est accepté et affiché sous son
identifiant. Plus de modèles = plus de membres à dessiner et un
`ensembles.json` plus gros.

Chaque modèle est demandé au plus jusqu'à sa propre échéance (`days` est limité pour
chacun) ; si Open-Meteo refuse quand même l'échéance (erreur 400), l'extension retient la
limite indiquée dans la réponse et refait la demande ; de même, une variable refusée pour
un modèle (pression, par exemple) est retirée pour ce modèle. Le bas de la page indique la
version de l'extension qui a calculé `data/ensembles.json` (après une mise à jour,
redémarrer weewx ; le fichier est recalculé au plus toutes les 30 minutes). La raison des
erreurs renvoyée par Open-Meteo est écrite dans le journal de weewx.

Usage gratuit de l'API d'Open-Meteo réservé aux usages non commerciaux (une requête par
modèle et par période de cache). Pour les modèles au pas de 6 h, les min. / max. journaliers
sont calculés sur 4 valeurs et sont donc moins précis.

<a id="verification"></a>

### Vérification des prévisions (`verification.html`)

En bas du menu **« Prévisions »**. La page compare aux mesures de la station les prévisions
faites **la veille (J-1)** et **trois jours avant (J-3)** par les modèles de
`[[forecast]] models` :

| Tableaux | Colonnes |
|---|---|
| Température min., température max., pluie (J-1 et J-3) | erreur moyenne (écart sans le signe), biais (prévu moins mesuré), nombre de jours ; modèles classés par erreur croissante |
| Annonce de la pluie (J-1 et J-3) | % des jours de pluie mesurée qui étaient annoncés, % des annonces de pluie restées sans pluie (fausses alarmes), nombre de jours ; modèles classés selon le total « % de pluie non annoncée + % de fausses alarmes », croissant |

Le chiffre devant chaque modèle est son rang dans le tableau : même rang en cas d'égalité, aucun
rang tant que le modèle n'a pas de résultat.

Pour la pluie, seuls comptent les jours où la valeur prévue **ou** mesurée dépasse
`rain_threshold` (0,2 mm).

```ini
    [[verification]]
        enable = true             # false : ni archivage des prévisions, ni page
        admin = false             # true : page visible seulement en mode admin
        days = 90                 # scores sur les … derniers jours (7 à 390)
        time = 23:30              # archivage et calcul, une fois par jour, avant minuit
        rain_threshold = 0.2      # mm
        # cache_dir = /chemin     # dossier de l'historique (par défaut : celui de la base)
```

- **Chaque soir à `time`**, le premier rapport archive les prévisions du jour pour J+1 et J+3,
  puis recalcule les tableaux. Un modèle en échec à ce moment est réessayé jusqu'à minuit. Si
  weewx est arrêté de `time` à minuit, ces prévisions manquent : elles ne se retrouvent pas.
- **Les tableaux se remplissent peu à peu** : premier résultat J-1 le lendemain du premier
  archivage, J-3 trois jours après, 90 jours au bout de trois mois. Le haut de la page
  indique la période réellement comparée (premier et dernier jour, nombre de jours).
- **Historique** : `weewx-live-verification.json`, dans le dossier de la base SQLite (400 jours
  au plus). À sauvegarder avec la base ; l'effacer remet les tableaux à zéro.
- Les journées mesurées à moins de 80 % sont ignorées. La journée en cours est comprise dans
  le calcul du soir avec ses valeurs de `time`, corrigées au calcul du lendemain.
- J-3 demande `[[forecast]] days = 4` au moins (7 par défaut), et un modèle qui va jusque-là.
- `[[forecast]] enable = false` désactive aussi la vérification.
- `admin = true` : page et entrée de menu affichées seulement en [mode admin](#admin-mode). Les
  données restent lisibles dans `data/verification.json` : seul l'affichage est masqué.

<a id="meteogram"></a>

## 11. Météogramme (`meteogram.html`)

Menu **« Prévisions » → « Météogramme »** : prévision horaire d'un modèle de l'API de
prévision d'Open-Meteo, du moment présent jusqu'à `days` jours, en panneaux alignés sur le
même axe du temps (un réticule et une infobulle communs). Une **liste déroulante** en haut
de la page permet de choisir le modèle parmi ceux de `models` (5 au plus) ; le choix est
mémorisé par le navigateur (lien direct possible : `meteogram.html?model=gfs_seamless`). Un
modèle en échec de téléchargement apparaît « (indisponible) » dans la liste.

| Panneau | Contenu |
|---|---|
| Pictogrammes | temps prévu (codes WMO), toutes les 1 à 6 h selon la largeur |
| Température à 2 m | courbe colorée selon la température (paliers de 3 °C), min. et max. de chaque jour |
| Couverture nuageuse selon l'altitude | nuages (gris, plus foncé = plus couvert), altitude de l'isotherme 0 °C (tirets), jusqu'à `top_clouds` m |
| Précipitations | quantité par heure (barres), dont averses ; **courbe du cumul** depuis le début de la prévision (échelle de droite, en mm) ; total de la période dans le titre |
| Neige | chute de neige par heure et épaisseur au sol (sinon « pas de neige prévue ») |
| Température et vent en altitude | température (bleus sous 0 °C, du jaune au rouge au-dessus), isothermes tous les 2 °C, isotherme 0 °C en trait épais, flèches de vent (vers où il souffle, longueur selon la force), jusqu'à `top_temperature` m |
| Vent à 10 m | vent moyen, rafales (plus forte rafale de chaque jour), direction |

Les coupes en altitude sont interpolées, heure par heure, entre la valeur au sol et les
niveaux de pression du modèle (1000 à 200 hPa, altitude géopotentielle) ; dans ces panneaux,
l'infobulle donne aussi la température, la nébulosité et le vent à l'altitude
pointée. Sur petit écran, le météogramme défile horizontalement.

```ini
    [[meteogram]]
        enable = true
        # modèles de la liste déroulante (5 au plus) et modèle affiché par défaut
        models = icon_seamless, meteofrance_seamless, ecmwf_ifs025, gfs_seamless, ukmo_seamless
        model = icon_seamless     # ICON-D2 (2 j), puis ICON-EU (5 j), puis ICON global
        days = 4                  # 1 à 16 jours (limité par l'échéance de chaque modèle)
        cache = 3600              # secondes (600 à 86400)
        top_clouds = 12000        # m, sommet du panneau des nuages (3000 à 16000)
        top_temperature = 4500    # m, sommet du panneau température / vent (1500 à 12000)
        # timeout = 30            # délai de réponse d'Open-Meteo (s, 5 à 120)
        # latitude / longitude : par défaut celles de [[forecast]] ou de [Station]
```

Si `days` dépasse l'échéance d'un modèle, la limite indiquée par Open-Meteo est retenue pour
ce modèle.

<a id="meteogram-models"></a>

**Modèles utilisables pour le météogramme** : ceux qui fournissent à la fois les valeurs au
sol et, par niveau de pression, l'altitude, la température, la nébulosité et le vent. Les
autres modèles de la [liste générale](#models) donnent des coupes en altitude vides
(ou, pour trois d'entre eux, n'ont pas de valeurs au sol).

- **Choix courants** : `icon_seamless`, `meteofrance_seamless`, `ecmwf_ifs025`,
  `gfs_seamless`, `ukmo_seamless` (les cinq par défaut), `best_match`, `gem_seamless`.
- **Niveaux** : nombre de niveaux de pression fournis, sur les 14 demandés (1000 à 200 hPa).
  Moins il y en a, moins les coupes sont détaillées. Le dernier niveau est 200 hPa (12 km
  environ), sauf `italia_meteo_arpae_icon_2i` (250 hPa) et `knmi_harmonie_arome_europe`
  (300 hPa, 9 km environ) : la zone au-dessus reste vide. JMA : nébulosité absente sur deux
  de ces niveaux.
- **Valeurs absentes** : la courbe correspondante n'est pas tracée (« isotherme 0 °C » : ligne
  en tirets du panneau des nuages), le reste du météogramme s'affiche.
- Un modèle régional n'est disponible que dans sa zone. Relevé fait en décembre 2026 : Open-Meteo
  peut ajouter ou retirer des données.

<details>
<summary><b>Liste des modèles utilisables (65 identifiants)</b></summary>

| Identifiant (`models`) | Nom affiché | Échéance | Niveaux | Valeurs absentes |
|---|---|---|---|---|
| **Open-Meteo** | | | | |
| `best_match` | Meilleur modèle (Open-Meteo best match) | 16 j | 14 | — |
| **CEPMMT / ECMWF (Europe)** | | | | |
| `ecmwf_ifs025` | ECMWF IFS | 15 j | 10 | isotherme 0 °C |
| `ecmwf_aifs025_single` | ECMWF AIFS 0.25° Single | 15,5 j | 10 | rafales, isotherme 0 °C |
| **Météo-France** | | | | |
| `meteofrance_seamless` | Météo-France (AROME, puis ARPEGE) | 5 j | 13 | isotherme 0 °C |
| `meteofrance_arpege_world` | Météo-France ARPEGE World | 4,5 j | 13 | isotherme 0 °C |
| `meteofrance_arpege_europe` | Météo-France ARPEGE | 5 j | 13 | isotherme 0 °C |
| `meteofrance_arome_france` | Météo-France AROME | 2,5 j | 13 | isotherme 0 °C |
| `meteofrance_arpege_seamless` | Météo-France ARPEGE Seamless | 5 j | 13 | isotherme 0 °C |
| `meteofrance_arome_seamless` | Météo-France AROME Seamless | 2,5 j | 13 | isotherme 0 °C |
| `meteofrance_arome_france0025` | Météo-France AROME France 0.025° | 2,5 j | 13 | isotherme 0 °C |
| `meteofrance_arpege_world025` | Météo-France ARPEGE World 0.25° | 4,5 j | 13 | isotherme 0 °C |
| `arpege_seamless` | Météo-France ARPEGE Seamless | 5 j | 13 | isotherme 0 °C |
| `arpege_world` | Météo-France ARPEGE World | 4,5 j | 13 | isotherme 0 °C |
| `arpege_europe` | Météo-France ARPEGE Europe | 5 j | 13 | isotherme 0 °C |
| `arome_seamless` | Météo-France AROME Seamless | 2,5 j | 13 | isotherme 0 °C |
| `arome_france` | Météo-France AROME France | 2,5 j | 13 | isotherme 0 °C |
| **DWD (Allemagne)** | | | | |
| `icon_seamless` | DWD ICON (ICON-D2, puis ICON-EU, puis global) | 7,5 j | 14 | — |
| `dwd_icon_seamless` | DWD ICON Seamless | 7,5 j | 14 | — |
| `icon_global` | DWD ICON global | 7,5 j | 14 | — |
| `dwd_icon_global` | DWD ICON Global | 7,5 j | 14 | — |
| `dwd_icon_global_native` | DWD ICON Global Native | 7,5 j | 14 | — |
| `dwd_icon_eu` | DWD ICON EU | 5,5 j | 14 | — |
| `dwd_icon_eu_native` | DWD ICON EU Native | 5,5 j | 14 | — |
| `dwd_icon_d2` | DWD ICON D2 | 2,5 j | 14 | — |
| `dwd_icon_d2_native` | DWD ICON D2 Native | 2,5 j | 14 | — |
| `dwd_icon_d2_ruc_native` | DWD ICON D2 RUC Native | 2 j | 14 | — |
| `icon_eu` | DWD ICON-EU | 5,5 j | 14 | — |
| `icon_d2` | DWD ICON-D2 | 2,5 j | 14 | — |
| `dwd_icon` | DWD ICON | 7,5 j | 14 | — |
| **Met Office (Royaume-Uni)** | | | | |
| `ukmo_seamless` | Met Office UKMO (UK 2 km, puis global 10 km) | 7 j | 14 | — |
| `ukmo_global_deterministic_10km` | UK Met Office Global 10km | 7 j | 14 | isotherme 0 °C |
| `ukmo_uk_deterministic_2km` | UK Met Office UK 2km | 2,5 j | 14 | — |
| **Autres services européens** | | | | |
| `italia_meteo_arpae_icon_2i` | ItaliaMeteo ARPAE ICON 2I | 3,5 j | 6 | — |
| `metno_seamless` | MET Norway Nordic Seamless (with ECMWF) | 15 j | 10 | isotherme 0 °C |
| `knmi_seamless` | KNMI Seamless (with ECMWF) | 15 j | 10 | isotherme 0 °C |
| `knmi_harmonie_arome_europe` | KNMI Harmonie AROME Europe | 3 j | 6 | isotherme 0 °C |
| `dmi_seamless` | DMI Seamless (with ECMWF) | 15 j | 10 | — |
| `geosphere_seamless` | GeoSphere Seamless (with ECMWF) | 15 j | 13 | isotherme 0 °C |
| `chmi_aladin_seamless` | CHMI Aladin Seamless | 15 j | 12 | isotherme 0 °C |
| `chmi_aladin_central_europe_2km` | CHMI Aladin Central Europe 2km | 3,5 j | 12 | isotherme 0 °C |
| **NOAA / NCEP (États-Unis)** | | | | |
| `gfs_seamless` | NOAA GFS | 16 j | 14 | — |
| `ncep_gfs_seamless` | NCEP GFS Seamless | 16 j | 14 | — |
| `ncep_gfs_global` | NCEP GFS Global 0.11°/0.25° | 16 j | 14 | — |
| `ncep_hrrr_conus` | NCEP HRRR U.S. Conus | 2,5 j | 14 | — |
| `ncep_aigfs025` | NCEP AIGFS 0.25° | 16 j | 10 | humidité, rafales, isotherme 0 °C |
| `ncep_hgefs025_ensemble_mean` | NCEP HGEFS 0.25° Ensemble Mean | 10,5 j | 10 | humidité, rafales, isotherme 0 °C |
| `gfs_global` | NCEP GFS Global 0.11°/0.25° | 16 j | 14 | — |
| `gfs_hrrr` | NCEP HRRR U.S. Conus | 2,5 j | 14 | — |
| `ncep_seamless` | NCEP Seamless | 16 j | 14 | — |
| `ncep_rrfs_seamless` | NCEP RRFS Seamless | 4 j | 14 | — |
| `ncep_rrfs_conus` | NCEP RRFS U.S. Conus | 4 j | 14 | — |
| `ncep_rrfs_north_america` | NCEP RRFS North America | 4 j | 14 | — |
| `ncep_aigefs025_ensemble_mean` | NCEP AIGEFS 0.25° Ensemble Mean | 16 j | 10 | humidité, rafales, isotherme 0 °C |
| **ECCC (Canada)** | | | | |
| `gem_seamless` | ECCC GEM | 10 j | 13 | isotherme 0 °C |
| `cmc_gem_seamless` | GEM Seamless | 10 j | 13 | isotherme 0 °C |
| `cmc_gem_gdps` | GEM Global | 10 j | 13 | isotherme 0 °C |
| `cmc_gem_rdps` | GEM Regional | 4 j | 13 | isotherme 0 °C |
| `cmc_gem_hrdps` | GEM HRDPS Continental | 2,5 j | 13 | isotherme 0 °C |
| `gem_global` | GEM Global | 10 j | 13 | isotherme 0 °C |
| `gem_regional` | GEM Regional | 4 j | 13 | isotherme 0 °C |
| `gem_hrdps_continental` | GEM HRDPS Continental | 2,5 j | 13 | isotherme 0 °C |
| **Asie et Australie** | | | | |
| `cma_grapes_global` | CMA GRAPES Global | 5,5 j | 14 | isotherme 0 °C |
| `jma_seamless` | JMA Seamless | 11 j | 14 | rafales, isotherme 0 °C |
| `jma_msm` | JMA MSM | 3,5 j | 14 | rafales, isotherme 0 °C |
| `jma_gsm` | JMA GSM | 11 j | 10 | rafales, isotherme 0 °C |

</details>

Quota : chaque modèle est téléchargé au plus une fois par `cache` ; une requête compte pour
huit appels environ dans le quota gratuit d'Open-Meteo (environ 80 variables), soit environ
1 000 appels par jour pour 5 modèles avec le cache d'une heure (limite gratuite : 10 000 par
jour). `data/meteogram.json` pèse environ 150 Ko pour 5 modèles sur 4 jours.

<a id="temperature-colours"></a>

## 12. Couleurs des températures

Les échelles sont définies une seule fois dans **`minichart.js`** (`window.TempScale`) :

| Échelle | Utilisée par |
|---|---|
| `TEMP_STOPS` (continue) | barres Hi-Low des pages de détail (30 / 365 / 730 j) et « au fil des ans », légende `legend()` |
| `TEMP_STEPS` (paliers de 3 °C) | courbes de température (tableau de bord, détail 24 h / 7 j, prévisions heure par heure, paramètres en °C), chiffres du panneau Température, des prévisions et de la page Extrêmes, légende `stepLegend()` |

```js
const TEMP_STOPS = {
  light: [[-10, "#0b2a7a"], [-5, "#1a4fc4"], [0, "#5b9be8"],                 // ≤ 0 °C : bleus
          [0, "#2e8b57"], [10, "#7cb342"],                                    // 0 – 10 °C : verts
          [10, "#e6b800"], [20, "#f28c1e"], [27, "#e8501a"], [33, "#c81e1e"], [40, "#7a0a0a"]],  // jaune → rouge
  dark:  [ … mêmes paliers, teintes éclaircies … ],
};
const TEMP_STEPS = {
  // [borne supérieure incluse, couleur]
  light: [[-9, "#0b2a7a"], [-6, "#1640a8"], [-3, "#2463d0"], [0, "#5b9be8"],        // ≤ 0 °C : bleus
          [3, "#2e8b57"], [6, "#4f9e48"], [10, "#7cb342"],                           // 0 – 10 °C : verts
          [13, "#e6c200"], [16, "#e6a800"], [19, "#f29400"], [22, "#f27f1e"], [25, "#ec6a1a"],
          [28, "#e5531a"], [31, "#d9381a"], [34, "#c81e1e"], [37, "#a51212"], [40, "#7a0a0a"]],  // jaune → rouge
  dark:  [ … mêmes tranches, teintes éclaircies … ],
};
```

- `TEMP_STOPS` : `[température, couleur]` par ordre croissant, couleur interpolée entre deux
  paliers ; deux paliers à la même température (0 et 10 °C) créent une rupture nette.
- `TEMP_STEPS` : une valeur prend la couleur de la première tranche dont la borne est ≥ à
  elle (0 °C bleu, 0,1 °C vert, 10 °C vert, 10,1 °C jaune ; au-delà de 40 °C, dernière
  couleur). La tranche 6 – 10 °C fait 4 °C pour que les verts s'arrêtent à 10 °C.
- La couleur d'un chiffre est calculée sur la valeur arrondie affichée.
- Chiffres et courbes gardent 95 % de la couleur de la tranche, mélangée à 5 % de la couleur
  du texte (`TempScale.textColor`, `TempScale.lineColor`).
- Modifier les jeux `light` et `dark` ensemble ; si les bornes changent, adapter aussi les
  graduations des légendes (`legend()`, `stepLegend()`).
- Une réinstallation de l'extension remplace `minichart.js` : noter ses modifications.

<a id="notes"></a>

## Notes

- Versions de weewx : **weewx 4.6.0 au minimum**, sous Python 3. weewx 4.5 et antérieurs ne conviennent pas
  (générateur Cheetah d'une autre forme, pas de fichiers de langue `lang/`). Avec weewx 4,
  placer `[[WeewxLive]]` avant `[[FTP]]` / `[[RSYNC]]` à la main (voir section 1).
- Capteur absent (pas de capteur solaire, etc.) : la carte correspondante reste à « -- ».
- Accessibilité : graphiques annoncés comme images avec une description, menu utilisable au
  clavier (flèches, Début / Fin, Échap ; bouton « Menu » des petits écrans fermé par Échap), bandeaux annoncés aux lecteurs d'écran.
- Les valeurs de configuration hors limites sont ramenées dans leurs bornes (ex. `top`,
  `zoom`, `frame_delay`) ; les erreurs de configuration sont écrites dans le journal de weewx
  (`livejson:`).

<a id="caches"></a>

## Caches et fréquences de mise à jour (récapitulatif)

Récapitulatif de tous les caches et rafraîchissements programmés. Les durées sont les valeurs par
défaut ; l'option qui les modifie est indiquée entre parenthèses.

### Côté weewx : téléchargements (`livejson.py`)

Les caches en mémoire vivent dans le processus weewxd : ils sont perdus au redémarrage de
weewx (premier rapport après un redémarrage : nouveau téléchargement). Après un
téléchargement en échec, aucun nouvel essai pendant 15 minutes (`FORECAST_RETRY` = 900 s,
borné par la durée du cache) ; la copie précédente, s'il y en a une, est conservée et
signalée comme ancienne.

| Données | Source | Cache | Conservé dans | Nouvel essai après un échec |
|---|---|---|---|---|
| Prévisions du tableau de bord (`data/forecast.json`) | API de prévision d'Open-Meteo, une requête par modèle | 1 h (`[[forecast]] cache`, 60 à 86 400 s) | mémoire | 15 min (ou la durée du cache si elle est plus courte) |
| Météogramme (`data/meteogram.json`) | Open-Meteo, une requête par modèle | 1 h (`[[meteogram]] cache`, 600 à 86 400 s) | mémoire | 15 min (ou la durée du cache si elle est plus courte) |
| Ensembles (`data/ensembles.json`) | API Ensemble d'Open-Meteo, une requête par modèle | 3 h (`[[ensembles]] cache`, 1 800 à 86 400 s) | mémoire | 15 min |
| Vigilance météo (`data/warnings.json`) | MeteoAlarm (une requête par pays), NWS, ECCC | 5 min (`[[meteoalarm]] cache`, 60 à 3 600 s) | mémoire | après la durée du cache |
| Analyse climatique (`data/reanalysis.json`) | API d'archives d'Open-Meteo (ERA5) | historique une seule fois, puis les 400 derniers jours (`refresh_days`) toutes les 6 h (`[[reanalysis]] cache`, 3 600 s à 30 jours) | disque (`weewx-live-reanalysis-….json` dans `cache_dir`, sinon le dossier de la base weewx) et mémoire | 15 min |
| Vérification des prévisions (`data/verification.json`) | prévisions du tableau de bord et résumés journaliers de weewx | archivage et calcul une fois par jour (`[[verification]] time`, 23:30) | disque : historique de 400 jours, `weewx-live-verification.json` dans `cache_dir`, sinon le dossier de la base weewx (**à sauvegarder** : il ne peut pas être reconstitué) | au rapport suivant, jusqu'à minuit |
| Courses du soleil (21 juin, équinoxe, 21 décembre) de `data/astro.json` | almanach de weewx | calculées une fois par an et par lieu | mémoire | — |
| Séries d'archive de `data/history.json` et `data/p24h.json` | base weewx | lues une fois par rapport (communes aux deux fichiers) | mémoire | — |

Les erreurs d'Open-Meteo qui donnent une échéance maximale (erreur 400) sont retenues en
mémoire par modèle : les requêtes suivantes sont envoyées directement avec l'échéance
acceptée (prévisions, météogramme, ensembles) ; de même pour les variables refusées par un
modèle d'ensemble.

### Côté weewx : génération des fichiers (`skin.conf`)

Un fichier dont le gabarit a un `stale_age` n'est régénéré que s'il est plus ancien que
cette durée ; les autres sont générés à chaque période d'archive.

| Fichiers | Générés |
|---|---|
| Pages (`index.html`, `detail.html`, `extremes.html`, `ensembles.html`, `meteogram.html`, `climatology.html`, `reanalysis.html`, `verification.html`, `noaa.html`, `units.html`, `appearance.html`, `admin.html`, `webcam.html`, `vigilance.html`), `config.json`, `wxtime.js`, `i18n.js`, `theme.js` | à chaque archive |
| `data/history.json`, `data/p24h.json`, `data/astro.json`, `data/forecast.json`, `data/warnings.json`, `data/verification.json` | à chaque archive (téléchargements et calcul limités par les caches ci-dessus) |
| `data/climate.json` | 15 min (`stale_age = 900`) |
| `data/p7d.json`, `data/meteogram.json`, `data/ensembles.json`, `data/reanalysis.json` | 30 min (`stale_age = 1800`) |
| `data/extremes.json`, `data/climatology.json`, `data/p30d.json`, `data/p365d.json`, `data/p730d.json` | 1 h (`stale_age = 3600`) |
| `archive/day-…`, `month-…`, `year-…`, `climato-….json`, `NOAA/NOAA-….txt` | période en cours à chaque archive ; périodes passées une seule fois, en arrière-plan (`LiveArchiveService`, pause `fill_pause` entre deux fichiers, puis nouvelle vérification une fois par jour) |
| `*.js`, `style.css`, `theme.css`, `img/`, `vendor/` | copiés à chaque archive (`copy_always`) |

### Côté navigateur (scripts des pages)

Les fichiers JSON sont lus avec `cache: "no-store"` et un paramètre anti-cache dans
l'adresse (`?_=` qui change chaque minute, toutes les 5 minutes pour les rapports NOAA,
toutes les 10 minutes pour le météogramme, les ensembles et l'analyse climatique, toutes les
heures pour `p730d.json` sur les pages d'archives), pour que ni le navigateur ni un proxy ne
servent une ancienne copie.

| Page / bloc | Données relues | Toutes les |
|---|---|---|
| Tableau de bord avec MQTT | `data/history.json` | 5 min (valeurs en direct à chaque message MQTT, graphiques et cumuls redessinés toutes les 30 s) |
| Tableau de bord sans MQTT (mode archive) | `data/history.json` | 60 s (`[[mqtt]] archive_poll`, 15 à 3 600 s) |
| Tableau de bord : « Soleil et Lune » | `data/astro.json` | 5 min (position actuelle recalculée chaque minute) |
| Tableau de bord : « Ce jour et ce mois au fil des ans » | `data/climate.json` | 15 min (valeurs du jour mises à jour chaque minute) |
| Tableau de bord : prévisions | `data/forecast.json` | le cache des prévisions, au plus 15 min (entre 1 et 15 min) |
| Tableau de bord : prévisions lues directement chez Open-Meteo (si `data/forecast.json` manque, démo) | API de prévision d'Open-Meteo | gardées dans le navigateur (`localStorage`, clé `weewx-live:forecast`) pendant la durée du cache des prévisions (1 h) ; ancienne copie affichée si la requête échoue |
| Tableau de bord : radar (RainViewer) | liste des images RainViewer | 10 min |
| Tableau de bord : satellite (EUMETSAT) | heures des images | toutes les `step` minutes (10), `latency` des images 30 min |
| Vigilance météo (pastilles du tableau de bord et page) | `data/warnings.json` | le cache de la vigilance (5 min, au moins 60 s), pas quand l'onglet est masqué |
| Pages de détail et « 24 dernières heures / 7 / 30 / 365 derniers jours » | `data/p….json` | 5 min (pages d'archives : pas de rafraîchissement) |
| « Extrêmes » | `data/extremes.json` | 30 min |
| « Climatologie globale » | `data/climatology.json` | 30 min |
| Météogramme | `data/meteogram.json` | 30 min |
| Ensembles | `data/ensembles.json` | 30 min |
| Analyse climatique | `data/reanalysis.json` | 1 h |
| Vérification des prévisions | `data/verification.json` | 1 h |
| Webcam | images | `refresh` de chaque source (`[[webcam]]`, 60 s), pas quand l'onglet est masqué |
| Toutes les pages | `config.json` | à chaque chargement de page (et après connexion / déconnexion du mode admin) |

Les choix du visiteur (unités, apparence, disposition et profils du tableau de bord, point
de rosée, modèle de prévision, modèles et horizon des ensembles) sont aussi gardés dans
`localStorage` ; ce sont des réglages, pas des caches de données, et ils n'expirent pas.
