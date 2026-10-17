import { grey } from '@mui/material/colors';

const validatedColor = (color) => (/^#([0-9A-Fa-f]{3}){1,2}$/.test(color) ? color : null);

export default (server, darkMode) => ({
  mode: darkMode ? 'dark' : 'light',
  background: {
    default: darkMode ? '#0B0F17' : '#F4F6FB',
    paper: darkMode ? '#131924' : '#FFFFFF',
  },
  primary: {
    main: validatedColor(server?.attributes?.colorPrimary) || (darkMode ? '#818CF8' : '#4F46E5'),
  },
  secondary: {
    main: validatedColor(server?.attributes?.colorSecondary) || (darkMode ? '#34D399' : '#059669'),
  },
  info: {
    main: darkMode ? '#38BDF8' : '#0284C7',
  },
  success: {
    main: darkMode ? '#34D399' : '#059669',
  },
  warning: {
    main: darkMode ? '#FBBF24' : '#D97706',
  },
  error: {
    main: darkMode ? '#FB7185' : '#E11D48',
  },
  neutral: {
    main: darkMode ? '#94A3B8' : '#64748B',
  },
  geometry: {
    main: '#38BDF8',
  },
  alwaysDark: {
    main: grey[900],
  },
  divider: darkMode ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)',
});
