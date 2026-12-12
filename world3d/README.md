# WATCHTOWER / World Database 3D — v0.1

**Une base de géométries permanente sur disque, pré-calculée une seule fois.**
Watchtower conserve CesiumJS : aucune migration du moteur graphique, aucun
abonnement, aucune API 3D payante, aucune nouvelle dépendance.

## Ce qui est livré

- `public/world3d/index.json` : catalogue de régions géographiques versionnées.
- `public/world3d/regions/frontignan-ign-v1/` : **4 444 bâtiments réels IGN**
  dont 884 affichés au niveau de vue simplifiée, 26 tuiles GLB détaillées,
  27 hauteurs estimées à 6 m et 15 altitudes de sol estimées à 0 m avant
  correction géoïde. Aucun fichier n'est généré pendant le zoom.
- `world3d/source/frontignan-ign-20261212.geojson.gz` : source IGN compacte
  permettant de reconstruire le même patrimoine ; seules les géométries et
  attributs publics utiles sont gardés, sans propriétaires/adresses/personnes.
- `public/world3d/assets/catalog.json` : 9 modèles GLB civils originaux, en
  mètres et Y-up (voiture, utilitaire, bus, camion, arbre, lampadaire, banc,
  feu statique, borne). Ils sont prêts à être réutilisés, pas encore instanciés
  automatiquement avec le trafic.
- `src/world3d/` : chargeur Cesium automatique, profil de détail et
  panneau WORLD 3D dans le dock VUES.

## Utiliser dans Watchtower

1. Démarrer normalement `npm run dev`, choisir MODE GRATUIT.
2. Ouvrir **WORLD 3D** dans le dock VUES, cliquer **Aller à la zone**.
3. Dézoomer et rapprocher : Cesium choisit le LOD (grands volumes puis
   toutes les tuiles visibles), en fonction de l'erreur à l'écran.
4. Le mode Économie privilégie la fluidité, le mode Détail affine plus tôt.
   La base est active par défaut et peut être désactivée.
5. Le panneau peut télécharger les GLB pour les autres modules.

La base locale est masquée si le globe photoréaliste Google est actif ou
si le bâti OSM manuel/historique est visible : pas de doubles géométries.
Le bâti OSM existant reste disponible hors couverture. Le chargeur garde
jusqu'à 3 régions Cesium ; les fichiers restent sur disque même après
redémarrage ou éviction mémoire. Les tuiles locales ne nécessitent pas de
connexion externe, mais les fonds, le relief et les autres flux actuels de
Watchtower peuvent en avoir besoin.

## Provenance de la zone pilote

- Source IGN [BD TOPO®](https://www.data.gouv.fr/datasets/bd-topo-r),
  service WFS Géoplateforme, couche `BDTOPO_V3:batiment`.
- Acquisition : 12 décembre 2026, bbox WGS84 (ouest/sud/est/nord)
  `3.746,43.441,3.763,43.453` (extrait du centre de Frontignan,
  **pas la commune entière**). 4 444 résultats renvoyés et importés.
- Attribution : © IGN — BD TOPO®, Licence Ouverte 2.0. Géométries
  extrudées/modifiées par Watchtower ; la licence des données est distincte
  de celle du code. Voir [licence](https://www.etalab.gouv.fr/licence-ouverte-open-licence/).
- Altitudes : hauteurs terrain IGN orthométriques + géoïde EGM96
  approximatif (déjà dans Watchtower) pour le placement WGS84 ellipsoïdal.
  Ce n'est pas une conversion géodésique de précision NGF. Si le globe
  retombe en mode plat sans terrain, les volumes peuvent flotter.
- Ce ne sont **pas** des meshes photoréalistes : volumes dérivés des emprises,
  toits plats, couleurs par usage, pas de façades relevées ni de texture.

## Importer une autre zone (hors ligne)

Le générateur Node utilise **Cesium déjà installé** et produit de vrais 3D
Tiles 1.1 avec contenu GLB. Il accepte Polygon et MultiPolygon WGS84 et les
trous. Entrée attendue : un fichier GeoJSON BD TOPO ou dérivé (éventuellement
gzip), propriétés `hauteur`, `altitude_minimale_sol`, `usage_1`.
Ne pas passer de couches contenant des personnes.

Exemple, nouvelle version isolée à partir de la source locale :

```bash
node scripts/world3d/build.mjs --input=world3d/source/frontignan-ign-20261212.geojson.gz --id=frontignan-ign-v2 --label="Frontignan IGN v2" --coverage=3.746,43.441,3.763,43.453 --acquiredAt=2026-12-12 --sourceUrl=https://www.data.gouv.fr/datasets/bd-topo-r
```

Les fichiers de l'ancienne version sont conservés ; un nouvel identifiant
est obligatoire. L'index remplace la version active à couverture et source
identiques. Pour les zones qui se chevauchent partiellement, établir le
découpage non chevauchant matériellement avant de les publier.

Pour acquérir une zone autorisée, télécharger la BD TOPO IGN ou exporter
la couche bâtiment de QGIS en GeoJSON WGS84. Le convertisseur ne réalise
aucune requête réseau. Pour obtenir l'extrait d'origine de la zone pilote,
voici la requête WFS documentée :

```bash
curl -G --fail 'https://data.geopf.fr/wfs/ows' \
  --data-urlencode 'SERVICE=WFS' --data-urlencode 'VERSION=2.0.0' \
  --data-urlencode 'REQUEST=GetFeature' --data-urlencode 'TYPENAMES=BDTOPO_V3:batiment' \
  --data-urlencode 'OUTPUTFORMAT=application/json' --data-urlencode 'SRSNAME=EPSG:4326' \
  --data-urlencode 'BBOX=3.746,43.441,3.763,43.453,EPSG:4326' \
  --data-urlencode 'COUNT=10000' -o frontignan.geojson
```

Vérifier `numberMatched` / `numberReturned` avant tout import : une réponse
incomplète doit être paginée ou découpée. Les tuiles d'une nouvelle zone
doivent être générées avant le build Vite. Pour les volumes importants,
héberger le répertoire statique sur un serveur local de tuiles au lieu de
gonfler Git (la zone pilote pèse environ 8 Mo).

## Tests

```bash
node --test src/world3d/world3d.test.mjs
node scripts/world3d/build-assets.mjs
npm run build
```

## Suite (non réalisée dans v0.1)

- Étendre progressivement au bassin de Thau puis au département : préparer
  des tuiles, pas télécharger toute la France à chaque zoom.
- Ajouter des données de relief persistantes IGN RGE ALTI (pré-tiling), une
  stratégie de datum précise, des textures et géométries de toitures.
- Raccorder les GLB aux instances 3D du trafic routier déjà simulé dans
  Watchtower ; vérifier budgets GPU et interpolation. Les 9 modèles actuels
  sont statiques ; aucun véhicule fictif ne doit être présenté comme réel.
- Importer d'autres modèles GLB produits une fois (Sculta ou Pascal) avec
  leurs licences, unités et provenance. Le code actuel ne les instancie pas.
