import * as maplibregl from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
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
      left: 12,
      top: 'calc(env(safe-area-inset-top, 0px) + 70px)',
      maxWidth: 'calc(100vw - 76px)',
      zIndex: 3,
      display: 'flex',
      alignItems: 'center',
      gap: 0,
      padding: '3px 4px 3px 12px',
      borderRadius: 999,
      backgroundColor: tok.surface.deck,
      boxShadow: tok.shadow.card,
      border: `${tok.lineWidth} solid ${tok.hairline}`,
      fontFamily: '"Inter", sans-serif',
      fontVariantNumeric: 'tabular-nums',
      whiteSpace: 'nowrap',
      transition: `opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
      '@starting-style': {
        opacity: 0,
        transform: 'translateY(-6px) scale(0.97)',
      },
      [theme.breakpoints.up('md')]: {
        left: '50%',
        transform: 'translateX(-50%)',
        top: 16,
        maxWidth: 'calc(100vw - 24px)',
        '@starting-style': {
          opacity: 0,
          transform: 'translateX(-50%) translateY(-6px) scale(0.97)',
        },
      },
    },
    hint: {
      color: tok.text.secondary,
      fontSize: '0.82rem',
      fontWeight: 600,
      padding: '0 4px',
    },
    total: {
      color: tok.text.primary,
      fontSize: '0.9rem',
      fontWeight: 700,
      fontVariantNumeric: 'tabular-nums',
    },
    count: {
      color: tok.text.secondary,
      fontSize: '0.72rem',
      fontWeight: 600,
      padding: '0 2px 0 5px',
    },
    action: {
      minWidth: 44,
      minHeight: 44,
      padding: '0 8px',
      border: 'none',
      borderRadius: 999,
      backgroundColor: 'transparent',
      color: tok.text.secondary,
      fontFamily: 'inherit',
      fontSize: '0.78rem',
      fontWeight: 700,
      cursor: 'pointer',
      touchAction: 'manipulation',
      transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
      '&:active': {
        backgroundColor: tok.surface.hoverSoft,
        transform: tok.press.button,
      },
      '@media (hover: hover) and (pointer: fine)': {
        '&:hover': {
          backgroundColor: tok.surface.hoverSoft,
        },
      },
    },
    primary: {
      backgroundColor: tok.accent.soft,
      color: tok.accent.text,
      '&:active': {
        backgroundColor: tok.accent.softHover,
        transform: tok.press.button,
      },
      '@media (hover: hover) and (pointer: fine)': {
        '&:hover': {
          backgroundColor: tok.accent.softHover,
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

  const [active, setActive] = useState(false);
  const [stats, setStats] = useState({ count: 0, total: 0 });

  const positionsRef = useRef(positions);
  positionsRef.current = positions;

  const onActiveChangeRef = useRef(onActiveChange);
  onActiveChangeRef.current = onActiveChange;

  const pointsRef = useRef([]);
  const activeRef = useRef(false);
  const actionsRef = useRef({});

  useEffect(
    () => () => {
      if (activeRef.current) {
        activeRef.current = false;
        onActiveChangeRef.current(false);
      }
    },
    [],
  );

  useEffect(() => {
    const color = theme.tokens.accent.solid;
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
      points.length = 0;
      render();
      activeRef.current = false;
      setActive(false);
      map.off('click', onClick);
      button?.classList.remove('active');
      onActiveChangeRef.current(false);
    };

    const toggle = () => {
      if (activeRef.current) {
        exit();
      } else {
        activeRef.current = true;
        setActive(true);
        button?.classList.add('active');
        map.on('click', onClick);
        render();
        onActiveChangeRef.current(true);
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
        button.className = cx('maplibregl-ctrl-icon', classes.button);
        if (activeRef.current) {
          button.classList.add('active');
        }
        button.onclick = toggle;
        container.appendChild(button);
        root = createRoot(button);
        root.render(<StraightenIcon fontSize="small" />);
        return container;
      },
      onRemove: () => {
        queueMicrotask(() => root.unmount());
        container.remove();
      },
    };
    map.addControl(control, theme.direction === 'rtl' ? 'top-left' : 'top-right');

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
  }, [theme, t, distanceUnit, classes.button, cx]);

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
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active]);

  if (!active) {
    return null;
  }

  return (
    <div className={classes.hud} role="status">
      {stats.count > 1 ? (
        <>
          <span className={classes.total}>{formatDistance(stats.total, distanceUnit, t)}</span>
          <span className={classes.count}>
            {stats.count} {t('sharedRulerPoints')}
          </span>
        </>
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
