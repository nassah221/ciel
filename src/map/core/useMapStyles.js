import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useTheme } from '@mui/material';
import { useTranslation } from '../../common/components/LocalizationProvider';
import { useAttributePreference } from '../../common/util/preferences';

// Server-side Google Maps Night Mode style rules (vt `apistyle` protocol).
// Google's tile server natively renders dark land (#111722), dark water (#090d16),
// slate road casings (#283548 / #33445c), and crisp white-on-dark labels with
// un-inverted POI pins — zero client-side CSS or shader inversion.
const GOOGLE_NIGHT_APISTYLE = encodeURIComponent(
  [
    's.e:g|p.c:#ff131924',
    's.e:l.t.f|p.c:#ff94a3b8',
    's.e:l.t.s|p.c:#ff0b0f17',
    's.t:5|s.e:g|p.c:#ff111722',
    's.t:2|s.e:g|p.c:#ff182130',
    's.t:2|s.e:l.t.f|p.c:#ff8496ad',
    's.t:2|s.e:l.t.s|p.c:#ff0b0f17',
    's.t:3|s.e:g.f|p.c:#ff283548',
    's.t:3|s.e:g.s|p.c:#ff161f2e',
    's.t:3|s.e:l.t.f|p.c:#ffe2e8f0',
    's.t:3|s.e:l.t.s|p.c:#ff0b0f17',
    's.t:49|s.e:g.f|p.c:#ff33445c',
    's.t:49|s.e:g.s|p.c:#ff1c2838',
    's.t:4|s.e:g|p.c:#ff1e293b',
    's.t:6|s.e:g|p.c:#ff090d16',
    's.t:6|s.e:l.t.f|p.c:#ff475569',
  ].join(','),
);
const styleCustom = ({ tiles, minZoom, maxZoom, attribution, scheme }) => {
  const source = {
    type: 'raster',
    tiles,
    attribution,
    tileSize: 256,
    minzoom: minZoom,
    maxzoom: maxZoom,
    scheme,
  };
  Object.keys(source).forEach((key) => source[key] === undefined && delete source[key]);
  return {
    version: 8,
    sources: {
      custom: source,
    },
    glyphs: 'https://cdn.traccar.com/map/fonts/{fontstack}/{range}.pbf',
    layers: [
      {
        id: 'custom',
        type: 'raster',
        source: 'custom',
      },
    ],
  };
};

/**
 * The dark counterpart of a light map style.
 *
 * A bright Google/OSM road map inside a dark app is a flashbang — it is the single
 * loudest thing on screen and it breaks the tonal system the rest of the UI holds.
 *
 * A dark map is never faked by filtering someone else's light tiles. Inverting a
 * raster basemap (CSS `invert(1)`, or the raster shader's
 * `raster-brightness-min > max` trick) yields an X-ray negative: muddy land,
 * inverted POI icons and fuzzy label halos crawling on a dark background. The
 * only dark map we ship is a basemap that was *authored* dark.
 *
 * So: anything that is not natively dark resolves to `locationIqDark`, a true
 * native dark vector style — dark land, dark water, dark roads and crisp vector
 * text, all drawn as vectors. It is included in the style list by default, so
 * the raster sources (Google Road, OSM, OpenTopoMap, Bing, HERE…) are simply
 * replaced by it while the theme is dark; markers, route lines and map controls
 * are untouched because nothing paints over them.
 *
 * Satellite and hybrid imagery is already dark by nature and is left alone.
 */
export const DARK_MAP_STYLE_ID = 'locationIqDark';

/** Imagery that is already dark and is used as-is in dark mode. */
const NATURALLY_DARK = new Set([
  'googleRoad',
  'googleSatellite',
  'googleHybrid',
  'googleTerrain',
  'bingAerial',
  'mapboxSatellite',
]);

/**
 * Resolve the style to use in dark mode.
 * @param styleId the user's chosen (light) style
 * @returns {{ styleId: string, inverted: boolean }}
 */
export const resolveDarkStyle = (styleId) => ({
  styleId:
    NATURALLY_DARK.has(styleId) || styleId === DARK_MAP_STYLE_ID ? styleId : DARK_MAP_STYLE_ID,
  inverted: false,
});

export default (options = {}) => {
  const theme = useTheme();
  const t = useTranslation();
  const traffic = Boolean(options?.traffic);

  const mapDarkEnabled = useAttributePreference('mapDark', true);
  const useGoogleNight = theme.palette.mode === 'dark' && mapDarkEnabled;
  const googleKey = useAttributePreference('googleKey');
  const mapTilerKey = useAttributePreference('mapTilerKey');
  const userLocationIqKey = useAttributePreference('locationIqKey');
  const locationIqKey = userLocationIqKey || 'pk.0f147952a41c555a5b70614039fd148b';
  const bingMapsKey = useAttributePreference('bingMapsKey');
  const tomTomKey = useAttributePreference('tomTomKey');
  const hereKey = useAttributePreference('hereKey');
  const mapboxAccessToken = useAttributePreference('mapboxAccessToken');
  const ordnanceSurveyKey =
    useAttributePreference('ordnanceSurveyKey') || 'EAZ8p83u72FTGiLjLC2MsTAl1ko6XQHC';
  const customMapUrl = useSelector((state) => state.session.server.mapUrl);

  return useMemo(
    () => [
      {
        id: 'openFreeMap',
        title: t('mapOpenFreeMap'),
        style: 'https://tiles.openfreemap.org/styles/liberty',
        available: true,
      },
      {
        id: 'locationIqStreets',
        title: t('mapLocationIqStreets'),
        style: `https://tiles.locationiq.com/v3/streets/vector.json?key=${locationIqKey}`,
        available: true,
      },
      {
        id: 'locationIqDark',
        title: t('mapLocationIqDark'),
        style: userLocationIqKey
          ? `https://tiles.locationiq.com/v3/dark/vector.json?key=${userLocationIqKey}`
          : 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
        available: true,
      },
      {
        id: 'osm',
        title: t('mapOsm'),
        style: styleCustom({
          tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
          maxZoom: 19,
          attribution:
            '© <a target="_top" rel="noopener" href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }),
        available: true,
      },
      {
        id: 'openTopoMap',
        title: t('mapOpenTopoMap'),
        style: styleCustom({
          tiles: ['a', 'b', 'c'].map((i) => `https://${i}.tile.opentopomap.org/{z}/{x}/{y}.png`),
          maxZoom: 17,
        }),
        available: true,
      },
      {
        id: 'googleRoad',
        title: t('mapGoogleRoad'),
        style: styleCustom({
          tiles:
            googleKey && !useGoogleNight && !traffic
              ? [`google://roadmap/{z}/{x}/{y}?key=${googleKey}`]
              : [0, 1, 2, 3].map(
                  (i) =>
                    `https://mt${i}.google.com/vt/lyrs=${
                      traffic ? 'm,traffic' : 'm'
                    }&hl=en&x={x}&y={y}&z={z}&scale=2&s=Ga${
                      useGoogleNight ? `&apistyle=${GOOGLE_NIGHT_APISTYLE}` : ''
                    }`,
                ),
          maxZoom: 20,
          attribution: '© Google',
        }),
        available: true,
        attribute: 'googleKey',
      },
      {
        id: 'googleSatellite',
        title: t('mapGoogleSatellite'),
        style: styleCustom({
          tiles: googleKey
            ? [`google://satellite/{z}/{x}/{y}?key=${googleKey}`]
            : [0, 1, 2, 3].map(
                (i) => `https://mt${i}.google.com/vt/lyrs=s&hl=en&x={x}&y={y}&z={z}&s=Ga`,
              ),
          maxZoom: 20,
          attribution: '© Google',
        }),
        available: true,
        attribute: 'googleKey',
      },
      {
        id: 'googleHybrid',
        title: t('mapGoogleHybrid'),
        style: styleCustom({
          tiles:
            googleKey && !traffic
              ? [`google://satellite/{z}/{x}/{y}?key=${googleKey}&layerType=layerRoadmap`]
              : [0, 1, 2, 3].map(
                  (i) =>
                    `https://mt${i}.google.com/vt/lyrs=${
                      traffic ? 'y,traffic' : 'y'
                    }&hl=en&x={x}&y={y}&z={z}&s=Ga`,
                ),
          maxZoom: 20,
          attribution: '© Google',
        }),
        available: true,
        attribute: 'googleKey',
      },
      {
        id: 'googleTerrain',
        title: 'Terrain',
        style: styleCustom({
          tiles: [0, 1, 2, 3].map(
            (i) =>
              `https://mt${i}.google.com/vt/lyrs=${
                traffic ? 'p,traffic' : 'p'
              }&hl=en&x={x}&y={y}&z={z}&scale=2&s=Ga${
                useGoogleNight ? `&apistyle=${GOOGLE_NIGHT_APISTYLE}` : ''
              }`,
          ),
          maxZoom: 20,
          attribution: '© Google',
        }),
        available: true,
      },
      {
        id: 'mapTilerBasic',
        title: t('mapMapTilerBasic'),
        style: `https://api.maptiler.com/maps/basic/style.json?key=${mapTilerKey}`,
        available: Boolean(mapTilerKey),
        attribute: 'mapTilerKey',
      },
      {
        id: 'mapTilerHybrid',
        title: t('mapMapTilerHybrid'),
        style: `https://api.maptiler.com/maps/hybrid/style.json?key=${mapTilerKey}`,
        available: Boolean(mapTilerKey),
        attribute: 'mapTilerKey',
      },
      {
        id: 'bingRoad',
        title: t('mapBingRoad'),
        style: styleCustom({
          tiles: [0, 1, 2, 3].map(
            (i) =>
              `https://t${i}.ssl.ak.dynamic.tiles.virtualearth.net/comp/ch/{quadkey}?mkt=en-US&it=G,L&shading=hill&og=1885&n=z`,
          ),
          maxZoom: 21,
        }),
        available: Boolean(bingMapsKey),
        attribute: 'bingMapsKey',
      },
      {
        id: 'bingAerial',
        title: t('mapBingAerial'),
        style: styleCustom({
          tiles: [0, 1, 2, 3].map(
            (i) => `https://ecn.t${i}.tiles.virtualearth.net/tiles/a{quadkey}.jpeg?g=12327`,
          ),
          maxZoom: 19,
        }),
        available: Boolean(bingMapsKey),
        attribute: 'bingMapsKey',
      },
      {
        id: 'bingHybrid',
        title: t('mapBingHybrid'),
        style: styleCustom({
          tiles: [0, 1, 2, 3].map(
            (i) =>
              `https://t${i}.ssl.ak.dynamic.tiles.virtualearth.net/comp/ch/{quadkey}?mkt=en-US&it=A,G,L&og=1885&n=z`,
          ),
          maxZoom: 19,
        }),
        available: Boolean(bingMapsKey),
        attribute: 'bingMapsKey',
      },
      {
        id: 'tomTomBasic',
        title: t('mapTomTomBasic'),
        style: `https://api.tomtom.com/map/1/style/20.0.0-8/basic_main.json?key=${tomTomKey}`,
        available: Boolean(tomTomKey),
        attribute: 'tomTomKey',
      },
      {
        id: 'hereBasic',
        title: t('mapHereBasic'),
        style: styleCustom({
          tiles: [
            `https://maps.hereapi.com/v3/base/mc/{z}/{x}/{y}/png8?apiKey=${hereKey}&size=512`,
          ],
          maxZoom: 20,
          attribution: '© HERE',
        }),
        available: Boolean(hereKey),
        attribute: 'hereKey',
      },
      {
        id: 'hereHybrid',
        title: t('mapHereHybrid'),
        style: styleCustom({
          tiles: [
            `https://maps.hereapi.com/v3/base/mc/{z}/{x}/{y}/jpeg?style=explore.satellite.day&apiKey=${hereKey}&size=512`,
          ],
          maxZoom: 20,
          attribution: '© HERE',
        }),
        available: Boolean(hereKey),
        attribute: 'hereKey',
      },
      {
        id: 'hereSatellite',
        title: t('mapHereSatellite'),
        style: styleCustom({
          tiles: [
            `https://maps.hereapi.com/v3/base/mc/{z}/{x}/{y}/jpeg?style=satellite.day&apiKey=${hereKey}&size=512`,
          ],
          maxZoom: 20,
          attribution: '© HERE',
        }),
        available: Boolean(hereKey),
        attribute: 'hereKey',
      },
      {
        id: 'yandexMap',
        title: t('mapYandexMap'),
        style: styleCustom({
          tiles: [
            'https://core-renderer-tiles.maps.yandex.net/tiles?l=map&x={x}&y={y}&z={z}&projection=web_mercator',
          ],
          maxZoom: 19,
        }),
        available: true,
      },
      {
        id: 'autoNavi',
        title: t('mapAutoNavi'),
        style: styleCustom({
          tiles: [1, 2, 3, 4].map(
            (i) =>
              `https://webrd0${i}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}`,
          ),
          minZoom: 3,
          maxZoom: 18,
        }),
        coordinateSystem: 'gcj02',
        available: true,
      },
      {
        id: 'autoNaviSatellite',
        title: t('mapAutoNaviSatellite'),
        style: styleCustom({
          tiles: [1, 2, 3, 4].map(
            (i) => `https://webst0${i}.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}`,
          ),
          minZoom: 3,
          maxZoom: 18,
        }),
        coordinateSystem: 'gcj02',
        available: true,
      },
      {
        id: 'tencentMap',
        title: t('mapTencentMap'),
        style: styleCustom({
          tiles: [0, 1, 2, 3].map(
            (i) => `https://rt${i}.map.gtimg.com/tile?z={z}&x={x}&y={y}&type=vector&styleid=3`,
          ),
          scheme: 'tms',
          minZoom: 4,
          maxZoom: 18,
        }),
        coordinateSystem: 'gcj02',
        available: true,
      },
      {
        id: 'ordnanceSurvey',
        title: t('mapOrdnanceSurvey'),
        style: `https://api.os.uk/maps/vector/v1/vts/resources/styles?key=${ordnanceSurveyKey}`,
        transformRequest: (url) => ({
          url: `${url}&srs=3857`,
        }),
        available: true,
      },
      {
        id: 'mapboxStreets',
        title: t('mapMapboxStreets'),
        style: styleCustom({
          tiles: [
            `https://api.mapbox.com/styles/v1/mapbox/streets-v11/tiles/{z}/{x}/{y}?access_token=${mapboxAccessToken}`,
          ],
          maxZoom: 22,
        }),
        available: Boolean(mapboxAccessToken),
        attribute: 'mapboxAccessToken',
      },
      {
        id: 'mapboxStreetsDark',
        title: t('mapMapboxStreetsDark'),
        style: styleCustom({
          tiles: [
            `https://api.mapbox.com/styles/v1/mapbox/dark-v11/tiles/{z}/{x}/{y}?access_token=${mapboxAccessToken}`,
          ],
          maxZoom: 22,
        }),
        available: Boolean(mapboxAccessToken),
        attribute: 'mapboxAccessToken',
      },
      {
        id: 'mapboxOutdoors',
        title: t('mapMapboxOutdoors'),
        style: styleCustom({
          tiles: [
            `https://api.mapbox.com/styles/v1/mapbox/outdoors-v11/tiles/{z}/{x}/{y}?access_token=${mapboxAccessToken}`,
          ],
          maxZoom: 22,
        }),
        available: Boolean(mapboxAccessToken),
        attribute: 'mapboxAccessToken',
      },
      {
        id: 'mapboxSatelliteStreet',
        title: t('mapMapboxSatellite'),
        style: styleCustom({
          tiles: [
            `https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v11/tiles/{z}/{x}/{y}?access_token=${mapboxAccessToken}`,
          ],
          maxZoom: 22,
        }),
        available: Boolean(mapboxAccessToken),
        attribute: 'mapboxAccessToken',
      },
      {
        id: 'custom',
        title: t('mapCustom'),
        style:
          !customMapUrl?.includes('{z}') && !customMapUrl?.includes('{quadkey}')
            ? customMapUrl
            : styleCustom({
                tiles: [customMapUrl],
              }),
        available: Boolean(customMapUrl),
      },
    ],
    [
      t,
      mapTilerKey,
      locationIqKey,
      userLocationIqKey,
      bingMapsKey,
      tomTomKey,
      hereKey,
      mapboxAccessToken,
      ordnanceSurveyKey,
      customMapUrl,
      googleKey,
      useGoogleNight,
      traffic,
    ],
  );
};
