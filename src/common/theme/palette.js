import { grey } from '@mui/material/colors';
import { buildTokens } from './tokens';

/**
 * The accent is owned by the design system, not by a server attribute.
 *
 * `colorPrimary` / `colorSecondary` used to override the palette here. That was
 * the original route for indigo into the app, and it cannot coexist with the
 * token contract: a single server hex cannot express the two tones the accent
 * needs (a bright fill that reads at 8.99:1, and a deeper text tone that
 * clears AA on white). A server-set brand colour would therefore silently
 * break the contrast guarantees.
 *
 * The server's colour still themes the browser chrome, so a deployment can
 * still brand the tab bar / installed PWA.
 */
export default (server, darkMode) => {
  const t = buildTokens(darkMode);

  return {
    mode: darkMode ? 'dark' : 'light',
    background: {
      default: t.surface.page,
      paper: t.surface.deck,
    },
    primary: {
      main: t.accent.text,
      contrastText: t.accent.onSolid,
    },
    secondary: {
      main: t.emerald.text,
      contrastText: t.emerald.onSolid,
    },
    info: {
      main: t.accent.text,
    },
    success: {
      main: t.emerald.text,
    },
    warning: {
      main: t.amber.text,
    },
    error: {
      main: t.crimson.text,
    },
    neutral: {
      main: t.neutral.text,
    },
    geometry: {
      main: t.accent.solid,
    },
    alwaysDark: {
      main: grey[900],
    },
    divider: t.hairline,
  };
};
