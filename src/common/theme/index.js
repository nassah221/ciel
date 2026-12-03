import { useMemo } from 'react';
import { createTheme } from '@mui/material/styles';
import palette from './palette';
import dimensions from './dimensions';
import components from './components';
import { buildTokens } from './tokens';

export default (server, darkMode, direction) =>
  useMemo(() => {
    if (typeof document !== 'undefined' && document.body) {
      document.body.dataset.theme = darkMode ? 'dark' : 'light';
    }
    const tokens = buildTokens(darkMode);
    return createTheme({
      // Pass 9 — one easing curve app-wide. MUI ships four curves of its own
      // (`cubic-bezier(0.4, 0, 0.2, 1)` etc.) and uses them for every built-in
      // enter/exit transition, which would be a second curve behind the
      // app's `tokens.motion.easing`. Point all four at the one design-system
      // curve so a Dialog, Menu, Snackbar and Drawer all move the same way.
      transitions: {
        easing: {
          easeInOut: tokens.motion.easing,
          easeOut: tokens.motion.easing,
          easeIn: tokens.motion.easing,
          sharp: tokens.motion.easing,
        },
      },
      typography: {
        fontFamily:
          '"Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
        h5: {
          fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
          fontWeight: 700,
          letterSpacing: '-0.02em',
          fontOpticalSizing: 'auto',
        },
        h6: {
          fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
          fontWeight: 700,
          letterSpacing: '-0.02em',
          fontOpticalSizing: 'auto',
        },
        subtitle1: {
          fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
          fontWeight: 700,
          letterSpacing: '-0.015em',
          fontOpticalSizing: 'auto',
        },
        subtitle2: {
          fontWeight: 600,
          letterSpacing: '-0.01em',
        },
      },
      palette: palette(server, darkMode),
      direction,
      dimensions,
      components: {
        ...components,
        /* Native widgets (number spinners, time pickers, scrollbars) follow the
           document color-scheme, not our CSS. Without this they render light-mode
           glyphs on dark wells and read as incoherent smudges. */
        MuiCssBaseline: {
          styleOverrides: {
            html: { colorScheme: darkMode ? 'dark' : 'light' },
            body: {
              // Pass 5 — figures align on the digit app-wide. `font-variant-numeric`
              // and `text-transform` are inherited CSS properties, so setting them
              // on the body reaches every readout without a per-call-site opt-in.
              fontVariantNumeric: 'tabular-nums',
              fontOpticalSizing: 'auto',
              // Pass 5 — sentence case everywhere; never auto-uppercased labels.
              textTransform: 'none',
            },
          },
        },
      },
      tokens,
    });
  }, [server, darkMode, direction]);
