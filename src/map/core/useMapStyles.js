import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useTranslation } from '../../common/components/LocalizationProvider';
import { useAttributePreference } from '../../common/util/preferences';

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
 * There are two ways to get a dark map, and the right one depends on the source:
 *
 * 1. **Raster tiles (Google Road, OSM, OpenTopoMap) — invert them.** Google does
 *    not publish a dark raster tile set, but its own dark mode is exactly a
 *    client-side treatment of the standard tiles: invert the pixels, then rotate
 *    the hue back by 180°. That flips lightness while *preserving hue*, so a
 *    green route stays green, a red POI stays red, and the road labels turn
 *    light-on-dark exactly like Google Maps' night theme. It is applied to the
 *    MapLibre canvas, so DOM markers and map controls are untouched.
 *
 * 2. **Vector tiles (LocationIQ Streets, OpenFreeMap) — swap the style.** A CSS
 *    inversion would wreck vector POI colours, so these fall back to
 *    `locationIqDark`, a true dark vector style (it needs no key of our own —
 *    `useMapStyles` ships a public default).
 *
 * Satellite and hybrid imagery is already dark by nature and is left alone.
 */
export const DARK_MAP_STYLE_ID = 'locationIqDark';

/**
 * The CSS filter that turns a light raster basemap into its dark counterpart.
 * `invert(1)` flips lightness, `hue-rotate(180deg)` puts the hue back where it
 * was, then brightness/contrast/saturation are tuned to match Google Maps' night
 * theme rather than a naive inversion.
 */
export const DARK_RASTER_FILTER =
  'invert(1) hue-rotate(180deg) brightness(0.88) contrast(1.05) saturate(0.75)';

/** Raster styles whose tiles can be inverted into a believable dark map. */
const INVERTIBLE_RASTER = new Set(['googleRoad', 'osm', 'openTopoMap']);

/** Imagery that is already dark and must not be inverted. */
const NATURALLY_DARK = new Set([
  'googleSatellite',
  'googleHybrid',
  'bingAerial',
  'mapboxSatellite',
]);

/**
 * Resolve the style to use in dark mode.
 * @param styleId the user's chosen (light) style
 * @param styles the available style list, so we can tell raster from vector
 * @returns {{ styleId: string, inverted: boolean }}
 */
export const resolveDarkStyle = (styleId, styles) => {
  if (NATURALLY_DARK.has(styleId)) {
    return { styleId, inverted: false };
  }
  const style = styles?.find((s) => s.id === styleId);
  // Raster styles are built by styleCustom() and carry a `custom` source.
  const isRaster = Boolean(style?.style?.sources?.custom);
  if (isRaster && INVERTIBLE_RASTER.has(styleId)) {
    return { styleId, inverted: true };
  }
  if (styleId === DARK_MAP_STYLE_ID) {
    return { styleId, inverted: false };
  }
  return { styleId: DARK_MAP_STYLE_ID, inverted: false };
};

export default () => {
  const t = useTranslation();

  const googleKey = useAttributePreference('googleKey');
  const mapTilerKey = useAttributePreference('mapTilerKey');
  const locationIqKey =
    useAttributePreference('locationIqKey') || 'pk.0f147952a41c555a5b70614039fd148b';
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
        style: `https://tiles.locationiq.com/v3/dark/vector.json?key=${locationIqKey}`,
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
          tiles: googleKey
            ? [`google://roadmap/{z}/{x}/{y}?key=${googleKey}`]
            : [0, 1, 2, 3].map(
                (i) => `https://mt${i}.google.com/vt/lyrs=m&hl=en&x={x}&y={y}&z={z}&s=Ga`,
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
          tiles: googleKey
            ? [`google://satellite/{z}/{x}/{y}?key=${googleKey}&layerType=layerRoadmap`]
            : [0, 1, 2, 3].map(
                (i) => `https://mt${i}.google.com/vt/lyrs=y&hl=en&x={x}&y={y}&z={z}&s=Ga`,
              ),
          maxZoom: 20,
          attribution: '© Google',
        }),
        available: true,
        attribute: 'googleKey',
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
      bingMapsKey,
      tomTomKey,
      hereKey,
      mapboxAccessToken,
      ordnanceSurveyKey,
      customMapUrl,
      googleKey,
    ],
  );
};
