import * as maplibregl from 'maplibre-gl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useTheme } from '@mui/material';
import { makeStyles } from 'tss-react/mui';
import StraightenIcon from '@mui/icons-material/StraightenRounded';
import { map } from '../core/MapView';
import { findFonts, toMapCoordinates } from '../core/mapUtil';
import { useAttributePreference } from '../../common/util/preferences';
import { formatDistance } from '../../common/util/formatter';
import { useTranslation } from '../../common/components/LocalizationProvider';

const useStyles = makeStyles()((theme) => {
  const tok = theme.tokens;
  const isRtl = theme.direction === 'rtl';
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
    // Option A — Origin-Anchored Rail Pill:
    // Sits on the exact horizontal centerline of the 44×44 Ruler button in the
    // MapLibre rail and unfurls outward from the trigger (`transformOrigin: 100% 50%`).
    // Law 1: 12px control-shell tier − 4px padding = 8px inner button radius.
    hud: {
      position: 'fixed',
      zIndex: 5,
      display: 'flex',
      alignItems: 'center',
      gap: 4,
      minHeight: 40,
      padding: '4px 4px 4px 12px',
      boxSizing: 'border-box',
      borderRadius: 12,
      backgroundColor: tok.surface.glass,
      backdropFilter: 'blur(10px)',
      boxShadow: tok.shadow.card,
      border: 'none',
      fontFamily: '"Inter", sans-serif',
      fontVariantNumeric: 'tabular-nums',
      whiteSpace: 'nowrap',
      transformOrigin: isRtl ? '0% 50%' : '100% 50%',
      opacity: 1,
      transform: 'translateX(0) scale(1)',
      transition: `opacity ${tok.motion.duration.base}ms ${tok.motion.easing}, transform ${tok.motion.duration.base}ms ${tok.motion.easing}`,
      '@supports (transition-timing-function: linear(0, 1))': {
        transition: `opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.spring.standardDuration}ms ${tok.motion.spring.standard}`,
      },
      '@starting-style': {
        opacity: 0,
        transform: `translateX(${isRtl ? -8 : 8}px) scale(0.95)`,
      },
    },
    hudClosing: {
      opacity: 0,
      transform: `translateX(${isRtl ? -8 : 8}px) scale(0.95)`,
      pointerEvents: 'none',
      transition: `opacity ${tok.motion.duration.exit}ms ${tok.motion.easing}, transform ${tok.motion.duration.exit}ms ${tok.motion.easing}`,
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
      fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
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
      borderRadius: 8,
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
  const distanceUnit = useAttributePreference('distanceUnit');
  const { classes, cx } = useStyles();
  const isRtl = theme.direction === 'rtl';

  const [active, setActive] = useState(false);
  const [closing, setClosing] = useState(false);
  const [stats, setStats] = useState({ count: 0, total: 0 });
  const [anchorPos, setAnchorPos] = useState({ top: 274, sideOffset: 56 });

  const positionsRef = useRef(positions);
  positionsRef.current = positions;

  const onActiveChangeRef = useRef(onActiveChange);
  onActiveChangeRef.current = onActiveChange;

  const pointsRef = useRef([]);
  const activeRef = useRef(false);
  const buttonRef = useRef(null);
  const closeTimerRef = useRef(null);
  const actionsRef = useRef({});

  const syncAnchorPosition = useCallback(() => {
    const btn = buttonRef.current;
    if (!btn || typeof window === 'undefined') return;
    const rect = btn.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;
    // Vertically center the 40px HUD with the 44px Ruler button
    const top = Math.max(12, Math.round(rect.top + (rect.height - 40) / 2));
    const sideOffset = isRtl
      ? Math.round(rect.right + 8)
      : Math.round(window.innerWidth - rect.left + 8);
    setAnchorPos((prev) =>
      prev.top === top && prev.sideOffset === sideOffset ? prev : { top, sideOffset },
    );
  }, [isRtl]);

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
    let button;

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
      button?.classList.remove('active');
      onActiveChangeRef.current(false);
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
        syncAnchorPosition();
        setClosing(false);
        setActive(true);
        button?.classList.add('active');
        map.on('click', onClick);
        render();
        onActiveChangeRef.current(true);
        // Choreography (Together): duck StatusCard into Mini Peek so the map canvas opens up
        window.dispatchEvent(new CustomEvent('traccar-collapse-sheet'));
      }
    };

    actionsRef.current = { undo, clear, exit };

    // The effect rebuilds on theme/locale change; keep a live measure session
    // wired to the fresh handlers and repopulate the recreated source.
    if (activeRef.current) {
      map.on('click', onClick);
      render();
    }

    let container;
    let root;
    const control = {
      onAdd: () => {
        container = document.createElement('div');
        container.className = 'maplibregl-ctrl maplibregl-ctrl-group';
        button = document.createElement('button');
        button.type = 'button';
        button.title = t('sharedDistance');
        button.setAttribute('aria-label', t('sharedDistance'));
        button.className = cx('maplibregl-ctrl-icon', classes.button);
        if (activeRef.current) {
          button.classList.add('active');
        }
        button.onclick = toggle;
        buttonRef.current = button;
        container.appendChild(button);
        root = createRoot(button);
        root.render(<StraightenIcon fontSize="small" />);
        return container;
      },
      onRemove: () => {
        buttonRef.current = null;
        queueMicrotask(() => root.unmount());
        container.remove();
      },
    };
    map.addControl(control, isRtl ? 'top-left' : 'top-right');

    return () => {
      map.off('click', onClick);
      map.removeControl(control);
      ['ruler-label', 'ruler-point', 'ruler-line'].forEach((id) => {
        if (map.getLayer(id)) {
          map.removeLayer(id);
        }
      });
      if (map.getSource('ruler')) {
        map.removeSource('ruler');
      }
    };
  }, [theme, t, distanceUnit, classes.button, cx, isRtl, syncAnchorPosition]);

  useEffect(() => {
    if (!active) {
      return undefined;
    }
    syncAnchorPosition();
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
    window.addEventListener('resize', syncAnchorPosition);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', syncAnchorPosition);
    };
  }, [active, syncAnchorPosition]);

  if (!active && !closing) {
    return null;
  }

  const posStyle = isRtl
    ? {
        top: anchorPos.top,
        left: anchorPos.sideOffset,
        maxWidth: `calc(100vw - ${anchorPos.sideOffset + 12}px)`,
      }
    : {
        top: anchorPos.top,
        right: anchorPos.sideOffset,
        maxWidth: `calc(100vw - ${anchorPos.sideOffset + 12}px)`,
      };

  return (
    <div
      className={cx(classes.hud, closing && classes.hudClosing)}
      style={posStyle}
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
