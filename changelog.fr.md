# Journal des modifications — weewx-live

*English version: [changelog.md](changelog.md).*

## 1.4 Non publié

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
