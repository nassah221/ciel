import { switchClasses } from '@mui/material/Switch';

export default {
  MuiUseMediaQuery: {
    defaultProps: {
      noSsr: true,
    },
  },
  MuiButtonBase: {
    defaultProps: {
      disableRipple: true,
      disableTouchRipple: true,
    },
  },
  MuiIconButton: {
    defaultProps: {
      disableRipple: true,
    },
  },
  MuiTab: {
    defaultProps: {
      disableRipple: true,
    },
  },
  MuiMenuItem: {
    defaultProps: {
      disableRipple: true,
    },
  },
  MuiPaper: {
    styleOverrides: {
      root: {
        backgroundImage: 'none',
      },
    },
  },
  MuiOutlinedInput: {
    styleOverrides: {
      root: ({ theme }) => ({
        borderRadius: 14,
        backgroundColor:
          theme.palette.mode === 'dark'
            ? 'rgba(255, 255, 255, 0.04)'
            : 'rgba(15, 23, 42, 0.035)',
        '& .MuiOutlinedInput-notchedOutline': {
          borderColor:
            theme.palette.mode === 'dark'
              ? 'rgba(148, 163, 184, 0.16)'
              : 'rgba(15, 23, 42, 0.12)',
        },
      }),
    },
  },
  MuiButton: {
    defaultProps: {
      disableRipple: true,
    },
    styleOverrides: {
      root: {
        borderRadius: 999,
        textTransform: 'none',
        fontWeight: 600,
        letterSpacing: '-0.01em',
      },
      sizeMedium: {
        height: '40px',
      },
      // Every filled button in the app uses the brand fill + near-black label
      // (8.99:1) so custom buttons and stock MUI buttons are visually identical.
      contained: ({ theme }) => ({
        backgroundColor: theme.tokens.accent.solid,
        color: theme.tokens.accent.onSolid,
        '&:hover': {
          backgroundColor: theme.tokens.accent.solid,
          filter: 'brightness(1.08)',
        },
        '&:active': {
          backgroundColor: theme.tokens.accent.solid,
          filter: 'brightness(0.94)',
        },
      }),
    },
  },
  MuiSwitch: {
    styleOverrides: {
      // Stateful control tone: a deeper step of the brand hue so the white
      // thumb stays legible in both modes (4.10:1 dark / 5.93:1 light).
      root: ({ theme }) => ({
        [`&.${switchClasses.checked}`]: {
          color: theme.tokens.accent.onControl,
          [`& .${switchClasses.thumb}`]: {
            color: theme.tokens.accent.onControl,
          },
          [`& .${switchClasses.track}`]: {
            backgroundColor: theme.tokens.accent.control,
            opacity: 1,
          },
        },
      }),
    },
  },
  MuiDialog: {
    styleOverrides: {
      paper: ({ theme }) => ({
        borderRadius: 24,
        border: `1px solid ${theme.palette.divider}`,
        boxShadow:
          theme.palette.mode === 'dark'
            ? '0 24px 48px -12px rgba(0, 0, 0, 0.65)'
            : '0 20px 40px -12px rgba(15, 23, 42, 0.18)',
      }),
    },
  },
  MuiMenu: {
    styleOverrides: {
      paper: ({ theme }) => ({
        borderRadius: 18,
        border: `1px solid ${theme.palette.divider}`,
        boxShadow:
          theme.palette.mode === 'dark'
            ? '0 16px 36px -8px rgba(0, 0, 0, 0.6)'
            : '0 12px 28px -6px rgba(15, 23, 42, 0.15)',
      }),
    },
  },
  MuiBottomNavigation: {
    styleOverrides: {
      root: ({ theme }) => ({
        backgroundColor: theme.palette.background.paper,
        borderTop: `1px solid ${theme.palette.divider}`,
      }),
    },
  },
  MuiBottomNavigationAction: {
    defaultProps: {
      disableRipple: true,
    },
    styleOverrides: {
      root: ({ theme }) => ({
        fontWeight: 600,
        '&.Mui-selected .MuiSvgIcon-root': {
          backgroundColor: theme.tokens.accent.soft,
          borderRadius: 999,
          padding: '3px 16px',
          boxSizing: 'content-box',
          transition: 'background-color 200ms ease, padding 200ms ease',
        },
      }),
    },
  },
  MuiFormControl: {
    defaultProps: {
      size: 'small',
    },
  },
  MuiSnackbar: {
    defaultProps: {
      anchorOrigin: {
        vertical: 'bottom',
        horizontal: 'center',
      },
    },
  },
  MuiTooltip: {
    defaultProps: {
      enterDelay: 500,
      enterNextDelay: 500,
    },
  },
  MuiTableCell: {
    styleOverrides: {
      root: ({ theme }) => ({
        '@media print': {
          color: theme.palette.alwaysDark.main,
        },
      }),
    },
  },
};
