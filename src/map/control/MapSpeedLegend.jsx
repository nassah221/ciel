import { useEffect } from 'react';
import { useTheme } from '@mui/material';
import { makeStyles } from 'tss-react/mui';
import { map } from '../core/MapView';
import { interpolateSpeed } from '../../common/util/colors';
import { speedFromKnots, speedUnitString } from '../../common/util/converter';
import { useTranslation } from '../../common/components/LocalizationProvider';
import { useAttributePreference } from '../../common/util/preferences';

const gradientStops = Array.from({ length: 10 }, (_, i) => {
  const [r, g, b] = interpolateSpeed(i / 9);
  return `rgb(${r}, ${g}, ${b})`;
}).join(', ');

const useStyles = makeStyles()((theme) => ({
  // MapLibre ships `.maplibregl-ctrl-scale` with a hardcoded #333 border and a
  // translucent white fill; the token system owns both.
  container: {
    backgroundColor: theme.tokens.surface.navGlass,
    backdropFilter: theme.tokens.glass.chromeFilter,
    WebkitBackdropFilter: theme.tokens.glass.chromeFilter,
    '@media (prefers-reduced-transparency: reduce)': {
      backgroundColor: theme.tokens.surface.deck,
      backdropFilter: 'none',
      WebkitBackdropFilter: 'none',
    },
    '@media (prefers-contrast: more)': {
      backgroundColor: theme.tokens.surface.deck,
      backdropFilter: 'none',
      WebkitBackdropFilter: 'none',
      border: theme.tokens.glass.contrastBorder,
    },
    border: 'none',
    boxShadow: theme.tokens.shadow.floatingNav,
    borderRadius: '16px',
    padding: '6px 10px',
    color: theme.tokens.text.onGlassSecondary,
    fontSize: '0.68rem',
  },
  colorBar: {
    background: `linear-gradient(to right, ${gradientStops})`,
    height: 8,
    borderRadius: '4px',
  },
  label: {
    display: 'block',
    marginTop: 2,
    color: theme.tokens.text.onGlassSecondary,
    fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
    fontSize: '0.68rem',
    fontWeight: 600,
    fontVariantNumeric: 'tabular-nums',
  },
}));

const MapSpeedLegend = ({ positions }) => {
  const theme = useTheme();
  const t = useTranslation();
  const speedUnit = useAttributePreference('speedUnit');
  const { classes } = useStyles();

  useEffect(() => {
    if (!positions.length) return undefined;
    const maxSpeed = positions.reduce((a, p) => Math.max(a, p.speed), -Infinity);
    const minSpeed = positions.reduce((a, p) => Math.min(a, p.speed), Infinity);
    if (!maxSpeed) return undefined;

    let container;
    const control = {
      onAdd: () => {
        container = document.createElement('div');
        container.className = `maplibregl-ctrl maplibregl-ctrl-scale ${classes.container}`;
        const colorBar = document.createElement('div');
        colorBar.className = classes.colorBar;
        const label = document.createElement('span');
        label.className = classes.label;
        const min = Math.round(speedFromKnots(minSpeed, speedUnit));
        const max = Math.round(speedFromKnots(maxSpeed, speedUnit));
        label.textContent = `${min} - ${max} ${speedUnitString(speedUnit, t)}`;
        container.appendChild(colorBar);
        container.appendChild(label);
        return container;
      },
      onRemove: () => container?.remove(),
    };
    map.addControl(control, theme.direction === 'rtl' ? 'bottom-right' : 'bottom-left');
    return () => map.removeControl(control);
  }, [
    positions,
    speedUnit,
    t,
    theme.direction,
    classes.colorBar,
    classes.label,
    classes.container,
  ]);

  return null;
};

export default MapSpeedLegend;
