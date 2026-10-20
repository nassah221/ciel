import { grey } from '@mui/material/colors';
import { buildTokens } from './tokens';

const validatedColor = (color) => (/^#([0-9A-Fa-f]{3}){1,2}$/.test(color) ? color : null);

export default (server, darkMode) => {
  const t = buildTokens(darkMode);
  const brandPrimary = validatedColor(server?.attributes?.colorPrimary);
  const brandSecondary = validatedColor(server?.attributes?.colorSecondary);

  return {
    mode: darkMode ? 'dark' : 'light',
    background: {
      default: t.surface.page,
      paper: t.surface.deck,
    },
    primary: {
      main: brandPrimary || t.accent.text,
      contrastText: t.accent.onSolid,
    },
    secondary: {
      main: brandSecondary || t.emerald.text,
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
