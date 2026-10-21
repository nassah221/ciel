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
    return createTheme({
      typography: {
        fontFamily:
          '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
        h5: {
          fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
          fontWeight: 700,
          letterSpacing: '-0.02em',
        },
        h6: {
          fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
          fontWeight: 700,
          letterSpacing: '-0.02em',
        },
        subtitle1: {
          fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
          fontWeight: 700,
          letterSpacing: '-0.015em',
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
          },
        },
      },
      tokens: buildTokens(darkMode),
    });
  }, [server, darkMode, direction]);
