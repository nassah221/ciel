import * as maplibregl from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTheme } from '@mui/material';
import { makeStyles } from 'tss-react/mui';
import { map } from '../core/MapView';
import { findFonts, toMapCoordinates } from '../core/mapUtil';
import { useAttributePreference } from '../../common/util/preferences';
import { formatDistance } from '../../common/util/formatter';
import { useTranslation } from '../../common/components/LocalizationProvider';
import { Z_LAYER } from '../../common/util/viewportStage';
import { uiActions } from '../../store';

const useStyles = makeStyles()((theme) => {
  const tok = theme.tokens;
  return {
    button: {
      '&&': {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: tok.text.primary,
      },
      '& .MuiSvgIcon-root': {
        fontSize: 20,
      },
      '&.active': {
        backgroundColor: tok.accent.soft,
        color: tok.accent.text,
        borderRadius: 'inherit',
      },
    },
    hud: {
      position: 'fixed',
      top: 64,
      left: 12,
      zIndex: Z_LAYER.hud,
      display: 'flex',
      alignItems: 'center',
      gap: 4,
      minHeight: 40,
      maxWidth: 'calc(100vw - 80px)',
      padding: '4px 4px 4px 14px',
      boxSizing: 'border-box',
      borderRadius: 999,
      backgroundColor: tok.surface.navGlass,
      backdropFilter: tok.glass.chromeFilter,
      WebkitBackdropFilter: tok.glass.chromeFilter,
      boxShadow: tok.shadow.floatingNav,
      border: 'none',
      '@media (prefers-reduced-transparency: reduce)': {
        backgroundColor: tok.surface.deck,
        backdropFilter: 'none',
        WebkitBackdropFilter: 'none',
        boxShadow: tok.shadow.card,
      },
      '@media (prefers-contrast: more)': {
        backgroundColor: tok.surface.deck,
        backdropFilter: 'none',
        WebkitBackdropFilter: 'none',
        border: tok.glass.contrastBorder,
      },
      fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
      fontVariantNumeric: 'tabular-nums',
      whiteSpace: 'nowrap',
      transformOrigin: '0% 0%',
      opacity: 1,
      transform: 'translateY(0) scale(1)',
      transition: `opacity ${tok.motion.duration.base}ms ${tok.motion.easing}, transform ${tok.motion.duration.base}ms ${tok.motion.easing}`,
      '@supports (transition-timing-function: linear(0, 1))': {
        transition: `opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.spring.standardDuration}ms ${tok.motion.spring.standard}`,
      },
      '@starting-style': {
        opacity: 0,
        transform: 'translateY(-8px) scale(0.95)',
      },
      [theme.breakpoints.up('md')]: {
        top: 16,
        left: '50%',
        maxWidth: 'calc(100vw - 24px)',
        transformOrigin: '50% 0%',
        transform: 'translateX(-50%) scale(1)',
        '@starting-style': {
          opacity: 0,
          transform: 'translateX(-50%) translateY(-8px) scale(0.95)',
        },
      },
    },
    hudClosing: {
      opacity: 0,
      transform: 'translateY(-8px) scale(0.95)',
      pointerEvents: 'none',
      transition: `opacity ${tok.motion.duration.exit}ms ${tok.motion.easing}, transform ${tok.motion.duration.exit}ms ${tok.motion.easing}`,
      [theme.breakpoints.up('md')]: {
        transform: 'translateX(-50%) translateY(-8px) scale(0.95)',
      },
    },
    readout: {
      display: 'inline-flex',
      alignItems: 'baseline',
      gap: 6,
      paddingRight: 4,
    },
    hint: {
      color: tok.text.secondary,
      fontSize: '0.78rem',
      fontWeight: 600,
      paddingRight: 4,
    },
    total: {
      fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
      color: tok.text.primary,
      fontSize: '0.88rem',
      fontWeight: 800,
      letterSpacing: '-0.02em',
      fontVariantNumeric: 'tabular-nums',
    },
    count: {
      color: tok.text.secondary,
      fontSize: '0.72rem',
      fontWeight: 600,
      fontVariantNumeric: 'tabular-nums',
    },
    // Law 1 & Law 2: 32px visual height inside a 40px (12px-radius) shell -> 8px inner radius,
    // with an invisible 44×44px `::after` hit area so buttons never look bloated.
    action: {
      position: 'relative',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      height: 32,
      padding: '0 10px',
      border: 'none',
      borderRadius: 999,
      backgroundColor: 'transparent',
      color: tok.text.secondary,
      fontFamily: 'inherit',
      fontSize: '0.75rem',
      fontWeight: 700,
      cursor: 'pointer',
      touchAction: 'manipulation',
      transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
      '&::after': {
        content: '""',
        position: 'absolute',
        left: 0,
        right: 0,
        top: '50%',
        transform: 'translateY(-50%)',
        height: 'max(100%, 44px)',
      },
      '&:active': {
        backgroundColor: tok.surface.hoverSoft,
        transform: tok.press.button,
      },
      '@media (hover: hover) and (pointer: fine)': {
        '&:hover': {
          backgroundColor: tok.surface.hoverSoft,
          color: tok.text.primary,
        },
      },
    },
    primary: {
      backgroundColor: tok.accent.soft,
      color: tok.accent.text,
      boxShadow: tok.shadow.badge,
      '&:active': {
        backgroundColor: tok.accent.softHover,
        transform: tok.press.button,
      },
      '@media (hover: hover) and (pointer: fine)': {
        '&:hover': {
          backgroundColor: tok.accent.softHover,
          color: tok.accent.text,
        },
      },
    },
  };
});

const isEditable = (element) =>
  element?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(element?.tagName);

const MapRuler = ({ positions, onActiveChange }) => {
  const theme = useTheme();
  const t = useTranslation();
  const dispatch = useDispatch();
  const rulerToggleSeq = useSelector((state) => state.ui.rulerToggleSeq);
  const distanceUnit = useAttributePreference('distanceUnit');
  const { classes, cx } = useStyles();

  const [active, setActive] = useState(false);
  const [closing, setClosing] = useState(false);
  const [stats, setStats] = useState({ count: 0, total: 0 });

  const positionsRef = useRef(positions);
  positionsRef.current = positions;

  const onActiveChangeRef = useRef(onActiveChange);
  onActiveChangeRef.current = onActiveChange;

  const pointsRef = useRef([]);
  const activeRef = useRef(false);
  const closeTimerRef = useRef(null);
  const actionsRef = useRef({});

  useEffect(
    () => () => {
      clearTimeout(closeTimerRef.current);
      if (activeRef.current) {
        activeRef.current = false;
        onActiveChangeRef.current(false);
      }
    },
    [],
  );

  useEffect(() => {
    const color = theme.tokens.accent.solid;
    const exitDuration = theme.tokens.motion.duration.exit;
    const points = pointsRef.current;

    map.addSource('ruler', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
    map.addLayer({
      id: 'ruler-line',
      type: 'line',
      source: 'ruler',
      filter: ['==', '$type', 'LineString'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': color, 'line-width': 3 },
    });
    map.addLayer({
      id: 'ruler-point',
      type: 'circle',
      source: 'ruler',
      filter: ['==', '$type', 'Point'],
      paint: {
        'circle-radius': 6,
        'circle-color': color,
        'circle-stroke-width': 2,
        'circle-stroke-color': theme.tokens.surface.deck,
      },
    });
    map.addLayer({
      id: 'ruler-label',
      type: 'symbol',
      source: 'ruler',
      filter: ['has', 'label'],
      layout: {
        'text-field': ['get', 'label'],
        'text-font': findFonts(map),
        'text-size': 12,
        'text-allow-overlap': true,
        'text-anchor': 'bottom',
        'text-offset': [0, -0.8],
      },
      paint: {
        'text-color': theme.tokens.text.primary,
        'text-halo-color': theme.tokens.surface.deck,
        'text-halo-width': 1.5,
      },
    });

    const snap = (lngLat, pixel) => {
      for (const p of positionsRef.current) {
        const mapped = toMapCoordinates(p.longitude, p.latitude);
        if (map.project(mapped).dist(pixel) < 15) {
          return mapped;
        }
      }
      return [lngLat.lng, lngLat.lat];
    };

    const render = () => {
      let total = 0;
      for (let i = 1; i < points.length; i += 1) {
        total += new maplibregl.LngLat(...points[i - 1]).distanceTo(
          new maplibregl.LngLat(...points[i]),
        );
      }
      const features = points.map((coord, i) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coord },
        properties:
          i === points.length - 1 && points.length > 1
            ? { label: formatDistance(total, distanceUnit, t) }
            : {},
      }));
      if (points.length > 1) {
        features.push({
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: points },
        });
      }
      map.getSource('ruler')?.setData({ type: 'FeatureCollection', features });
      setStats({ count: points.length, total });
    };

    const onClick = (event) => {
      points.push(snap(event.lngLat, event.point));
      render();
    };

    const undo = () => {
      if (points.length) {
        points.pop();
        render();
      }
    };

    const clear = () => {
      points.length = 0;
      render();
    };

    const exit = () => {
      clearTimeout(closeTimerRef.current);
      points.length = 0;
      render();
      activeRef.current = false;
      map.off('click', onClick);
      onActiveChangeRef.current(false);
      dispatch(uiActions.setRulerActive(false));
      setClosing(true);
      closeTimerRef.current = setTimeout(() => {
        setActive(false);
        setClosing(false);
      }, exitDuration);
    };

    const toggle = () => {
      if (activeRef.current) {
        exit();
      } else {
        clearTimeout(closeTimerRef.current);
        activeRef.current = true;
        setClosing(false);
        setActive(true);
        map.on('click', onClick);
        render();
        onActiveChangeRef.current(true);
        dispatch(uiActions.setRulerActive(true));
        // Choreography (Together): duck StatusCard into Mini Peek so the map canvas opens up
        dispatch(uiActions.requestCollapseSheet());
      }
    };

    actionsRef.current = { undo, clear, exit, toggle };

    // The effect rebuilds on theme/locale change; keep a live measure session
    // wired to the fresh handlers and repopulate the recreated source.
    if (activeRef.current) {
      map.on('click', onClick);
      render();
    }

    return () => {
      map.off('click', onClick);
      ['ruler-label', 'ruler-point', 'ruler-line'].forEach((id) => {
        if (map.getLayer(id)) {
          map.removeLayer(id);
        }
      });
      if (map.getSource('ruler')) {
        map.removeSource('ruler');
      }
    };
  }, [theme, t, distanceUnit, dispatch]);

  useEffect(() => {
    if (rulerToggleSeq > 0) {
      actionsRef.current.toggle?.();
    }
  }, [rulerToggleSeq]);

  useEffect(() => {
    if (!active) {
      return undefined;
    }
    const onKeyDown = (event) => {
      if (isEditable(event.target)) {
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        actionsRef.current.exit?.();
      } else if (
        event.key === 'Backspace' ||
        ((event.metaKey || event.ctrlKey) && event.key === 'z')
      ) {
        event.preventDefault();
        actionsRef.current.undo?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [active]);

  if (!active && !closing) {
    return null;
  }

  return (
    <div
      className={cx(classes.hud, closing && classes.hudClosing)}
      role="status"
      data-testid="map-ruler-hud"
    >
      {stats.count > 1 ? (
        <span className={classes.readout}>
          <span className={classes.total}>{formatDistance(stats.total, distanceUnit, t)}</span>
          <span className={classes.count}>
            {stats.count} {t('sharedRulerPoints')}
          </span>
        </span>
      ) : (
        <span className={classes.hint}>
          {stats.count ? t('sharedRulerNext') : t('sharedRulerStart')}
        </span>
      )}
      {stats.count > 0 && (
        <button type="button" className={classes.action} onClick={() => actionsRef.current.undo()}>
          {t('sharedUndo')}
        </button>
      )}
      {stats.count > 1 && (
        <button type="button" className={classes.action} onClick={() => actionsRef.current.clear()}>
          {t('reportClear')}
        </button>
      )}
      <button
        type="button"
        className={cx(classes.action, classes.primary)}
        onClick={() => actionsRef.current.exit()}
      >
        {t('sharedDone')}
      </button>
    </div>
  );
};

export default MapRuler;
