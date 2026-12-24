# Journal des modifications — weewx-live

*English version: [changelog.md](changelog.md).*

## 1.44

- Nouvelle page « Vérification des prévisions » (`verification.html`), en bas du menu « Prévisions » : températures min. / max. et pluie prévues par chaque modèle la veille (J-1) et trois jours avant (J-3), comparées aux mesures de la station (erreur moyenne, biais, pluie annoncée, fausses alarmes). Les prévisions sont archivées une fois par jour, à 23 h 30 : les tableaux se remplissent à partir du lendemain de l'installation. Options dans la nouvelle section `[[verification]]` (`enable = true`, `admin = false`, `days`, `time`, `rain_threshold`). L'historique `weewx-live-verification.json`, dans le dossier de la base weewx, est à sauvegarder avec elle.
- Prévisions, détail heure par heure d'une journée : le graphique des précipitations affiche aussi le cumul du jour (courbe, échelle à droite), ainsi que la pluie prévue entre 23 h et minuit, qui manquait ; dans l'infobulle commune avec le graphique de température, chaque valeur a sa propre heure (heure pour la température, tranche d'une heure pour la pluie)
- Si des gabarits personnalisés sont ajoutés aux sections [[SummaryByDay]], [[SummaryByMonth]] ou [[SummaryByYear]] de [CheetahGenerator], ils sont eux aussi produits en arrière plan pour les périodes passées, mais ne sont pas compressés, même si `[[archives]] compress = true` .
- Noms des modèles de prévision : une seule liste dans livejson.py pour les prévisions du tableau de bord, la vérification et le météogramme (noms affichés inchangés ; modèles ARPAE COSMO retirés, supprimés par Open-Meteo). Le manuel contient la liste complète des modèles disponibles, avec leur échéance et la présence de données en altitude, et celle des modèles utilisables pour le météogramme.
- Graphiques : l'aire sous les courbes n'est plus colorée. Nouvelle option `chart_fill` de `[LiveJSON]` (`false` par défaut) : `chart_fill = true` l'affiche de nouveau, comme dans les versions précédentes.
- Graphiques de pluie sur 24 h (tableau de bord, archives « jour », pages de détail) et 7 jours : une barre par enregistrement d'archive weewx au lieu des cumuls horaires (aussi pour les paramètres `sum` ajoutés en mm).
- Graphiques 30 jours, tous les paramètres : valeurs horaires au lieu des valeurs journalières (moyenne et min.–max., rafales, direction dominante du vent, cumuls). `data/p30d.json` est plus volumineux (environ 200 Ko).
- Archives « mois » : valeurs horaires aussi. Les mois déjà produits gardent leurs valeurs journalières ; pour les refaire, supprimer les fichiers `archive/month-*` de `HTML_ROOT` (reproduits en arrière-plan).

## 1.43
- Analyse climatique : nouvelle option era5_seamless avec les températures de ERA5-Land (0.1°, grille plus fine d'envion 10 km) et la pluie de ERA5 (0.25°C, grille d'environ 25 km), depuis 1950.
- Nouveau service weewx `user.livejson.LiveArchiveService` (ajouté à `report_services` par l'installeur) : le rapport ne produit que la période en cours, et les périodes passées manquantes (archives et rapports NOAA) sont produites en arrière-plan par un fil d'exécution séparé, les plus récentes d'abord, avec une pause pendant l'exécution d'un rapport et entre deux fichiers (option `fill_pause` de `[[archives]]`). Une première installation sur une base importante ne retarde plus les rapports. **Par défaut, la génération des fichiers archives jour est activée** :  `[[archives]]` `day = true` dans skin.conf.
- Nouvelle option `compress` de `[[archives]]` : par défaut, les données sont écrites compressées (`archive/*.json.gz` au lieu de `.json`), décompressées par le navigateur ; `compress = false` rétablit les fichiers `.json`. Une période passée dont le `.json.gz` existe n'est pas reproduite.
- Archives (jour, mois, année) : un paramètre sans aucune donnée sur la période (capteur pas encore installé…) n'a plus de panneau, de section ni de lien rapide. Les cumuls (pluie…) sont masqués sans aucun relevé (jour) ou avec un cumul nul (mois, année). Fonctionne aussi avec les archives déjà produites.
- Mise à jour : les anciennes pages `archive/*.html` ne sont plus produites (l'installeur retire leurs gabarits) ; celles déjà sur le serveur fonctionnent encore et peuvent être supprimées (voir le manuel, « Archives », pour une redirection `.htaccess`).

## 1.42
- Nouvelle page « Analyse climatique » (menu « Climatologie », `reanalysis.html`, `data/reanalysis.json`) : l'année en cours au point de la station comparée aux normales (1991–2020) et à toutes les années depuis 1940, à partir de la réanalyse ERA5 d'Open-Meteo (API d'archives) — indicateurs du mois en cours et de l'année avec leur rang, graphiques du cumul de pluie et de la température moyenne quotidienne (normale, plage min. – max. de toutes les années, années extrêmes), mois par mois, anomalie thermique annuelle, classements des années les plus sèches, pluvieuses, chaudes et froides ; historique téléchargé une seule fois et gardé sur disque, puis les derniers jours toutes les 6 heures ; section `[[reanalysis]]` (**désactivée par défaut**).
- Tableau de bord : **jauges** pour les panneaux Température, Vent, Direction du vent, Humidité et Pression. Un petit bouton du panneau remplace le texte par une jauge (valeur, aiguille, extrêmes du jour ; cadran avec la direction dominante pour la direction du vent), avec des échelles dans les unités choisies. Choix mémorisé par panneau dans le navigateur et enregistré dans les profils (profils enregistrés auparavant : choix texte / jauge inchangé), et « Par défaut » remet les panneaux en texte. Profils de la station dans skin.conf `[[dashboard]]` `[[[profiles]]]` : nouvelle option `gauges` (liste de panneaux, `all` ou `none`).
- Tableau de bord : nouvelle option `default_profile` de `[[dashboard]]` : profil de la station appliqué aux nouveaux visiteurs (une fois) et par le bouton « Par défaut » de « Réorganiser ».


## 1.41
- `nav.js` restructuré pour être plus lisible et facile à modifier : sommaire, sections numérotées, et menu décrit par une seule liste `MENU` (liens et menus déroulants, expliquée avec des exemples) pour ajouter à la main un menu ou une entrée ; voir le manuel, « Menu : ajouter un menu ou une entrée ». Menu identique, sauf un séparateur désormais entre « Climatologie globale » et « Rapports NOAA » en l'absence de tableaux climatologiques.
- Toutes les pages : bouton rond « Haut de page » en bas à droite (foncé en thème clair, clair en thème sombre), affiché après un défilement de 400 px ; un clic remonte en haut de la page (défilement doux, sauf « réduire les animations »).
- Tableau de bord : infobulles synchronisées — le survol d'un graphique affiche le réticule à la même heure sur les graphiques des autres panneaux développés, avec une seule infobulle qui regroupe leurs valeurs, une section par panneau (comme sur la page Météogramme), et entre les deux graphiques des prévisions heure par heure (option `sync` de MiniChart).
- Prévisions du tableau de bord : le panneau du jour courant donne les conditions de l'heure actuelle à la fin du jour (« dès 14 h ») : pictogramme, températures, précipitations, vent et rafales calculés à partir des valeurs horaires.
- Panneau Température : valeur du point de rosée à droite de la température et courbe du point de rosée sur le graphique, calculés à partir de la température et de l'humidité ; option `dewpoint` de `[[parameters]] [[[outTemp]]]` (affiché par défaut) ; chaque visiteur peut le masquer ou l'afficher avec le bouton « Point de rosée » du panneau Température dans « Réorganiser ».
- Prévisions du tableau de bord : le pictogramme de chaque jour est calculé à partir des codes horaires, sur les heures de la journée (7 à 20 h) et, pour aujourd'hui, sur toutes les heures à venir jusqu'à minuit : un orage ou de fortes précipitations sont toujours affichés, les autres précipitations seulement si elles sont significatives (au moins 1 mm ou 3 heures), sinon la nébulosité dominante ou le brouillard. Nouvelles options `symbol`, `day_hours`, `precip_mm`, `precip_hours` et `heavy_mm` de `[[forecast]]` ; `symbol = open-meteo` conserve le code journalier d'Open-Meteo.
- Prévisions et météogramme : pictogramme de pluie à 1, 2 ou 3 gouttes et libellé assorti (« Pluie faible », « Pluie », « Pluie forte ») selon la quantité prévue, avec des seuils réglables par heure (`rain_levels_hour`, 0,1 / 2,5 / 7,5 mm) et par jour (`rain_levels_day`, 0,1 / 10 / 30 mm) dans `[[forecast]]` ; heure ou jour à code de pluie mais 0 mm : nuage seul, « Couvert ».

## 1.4

- Nouvelle page « Climatologie globale » (menu « Climatologie », `climatology.html`, `data/climatology.json`) : une ligne par année de l'historique de la station pour un jour, un mois, une saison météorologique (hiver déc. – févr., printemps, été, automne) ou l'année entière — températures moyenne, minimales et maximales (moyennes et absolues), jours de gel, sans dégel et > 30 °C, durée de gel, cumul de précipitations, jours de pluie et maximum journalier — avec une ligne « Moyenne » (périodes complètes) et un tri sur chaque colonne. Vues « Jour » et « Mois » : graphiques des températures (min. – max., moyenne) et des précipitations au fil des ans.
- Graphiques 7 jours (pages de détail et « 7 derniers jours ») : chaque relevé d'archive au lieu de valeurs horaires, avec zoom sur le temps (glisser à la souris, boutons, double-clic).
- Vent (page de détail, pages « 24 dernières heures / 7 / 30 / 365 derniers jours », archives mensuelles et annuelles) : les tuiles de statistiques et une rose des vents sur une même ligne, puis le graphique de la vitesse et, en dessous, un graphique de la direction du vent (chaque relevé sur 24 h et 7 jours, direction dominante de chaque jour sur les périodes plus longues). Les fichiers 30, 365 et 730 jours contiennent désormais la direction dominante journalière et la rose des vents de la période ; les pages d'archives mensuelles et annuelles déjà générées prennent la nouvelle disposition sans être régénérées (directions journalières lues dans `data/p730d.json` pour les deux dernières années).
- Page « Ensembles » : graphiques de la température à 850 hPa et à 500 hPa, sous la température à 2 m (modèles qui les fournissent).

## 1.31

- Panneau Pluie : quand l'intensité est nulle, « Sans pluie depuis … » (temps écoulé depuis la dernière pluie) remplace la ligne « Intensité ».
- Nouveau fichier language en grec (gr.conf) - Merci à Stefanos Kalaitzis pour la traduction

## 1.3

- Rapports NOAA (texte) pour chaque mois et chaque année (`NOAA/NOAA-AAAA-MM.txt`, `NOAA-AAAA.txt`), affichés par la nouvelle page « Climatologie » → « Rapports NOAA » ; option `noaa` de `[[archives]]`.
- Documentation : guide d'installation court dans `README.md` / `README.fr.md` ; la documentation complète passe dans `docs/manual.md` / `docs/manual.fr.md`.


## 1.2

- « Soleil et Lune » : course du soleil dans le ciel (direction / hauteur) à droite du graphique des hauteurs : aujourd'hui, 21 juin, équinoxe, 21 décembre, lune du lever au coucher.
- « Réorganiser » : bouton « Développer » / « Réduire » sur chaque panneau de mesures.
- Profils du tableau de bord : pendant la réorganisation, la disposition (ordre et affichage des
  cadres et panneaux, état réduit / développé de chaque panneau) peut être enregistrée sous un
  nom ; une liste « Profil » en haut du tableau de bord applique un profil enregistré.
  L'administrateur peut proposer des profils de la station à tous les visiteurs
  (`[[dashboard]] [[[profiles]]]`).
- Thèmes de couleurs (`theme.css` : Classique, Léman, Alpage, Ardoise, Forêt) et page « Réglages →
  Apparence » : chaque visiteur choisit le mode clair / sombre et le thème de couleurs (mémorisé
  par son navigateur). Défaut du site : `[LiveJSON] [[appearance]]` ; noms des thèmes :
  `[Texts] [[Themes]]` des fichiers de langue.

## 1.0

- Version finale.
