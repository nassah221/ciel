import { switchClasses } from '@mui/material/Switch';
import { snackbarClasses } from '@mui/material/Snackbar';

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
    styleOverrides: {
      root: {
        '@media (hover: none)': {
          '&:hover': {
            backgroundColor: 'transparent',
          },
        },
      },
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
    styleOverrides: {
      root: ({ theme }) => ({
        borderRadius: 10,
        minHeight: 38,
        padding: '6px 12px',
        margin: '2px 0',
        gap: 10,
        fontSize: '0.82rem',
        fontWeight: 600,
        '&.Mui-selected': {
          backgroundColor: theme.tokens.accent.soft,
          color: theme.tokens.accent.text,
          fontWeight: 700,
          '&:hover': {
            backgroundColor: theme.tokens.accent.soft,
          },
        },
      }),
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
        // Ladder tier "control shell" (see docs/ui-design-system.md §1.1 Law 1):
        // 12px, so a 3px-padded + 1px-bordered nested well lands on 8px, and a
        // field sits on the same arc as the 12px shells around it. Do not raise
        // this back to 16: a 16px field inside a 16px card (14px padding) makes
        // the two corner arcs cross.
        borderRadius: 12,
        backgroundColor:
          theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : 'rgba(15, 23, 42, 0.035)',
        '& .MuiOutlinedInput-notchedOutline': {
          borderColor:
            theme.palette.mode === 'dark' ? 'rgba(148, 163, 184, 0.16)' : 'rgba(15, 23, 42, 0.12)',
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
        // 44px = 44px minimum touch target (WCAG 2.5.5 / Material a11y).
        height: '44px',
      },
      // Every filled button in the app uses the brand fill + near-black label
      // (8.99:1) so custom buttons and stock MUI buttons are visually identical.
      contained: ({ theme, ownerState }) => {
        const tone = ownerState.color === 'error' ? theme.tokens.crimson : theme.tokens.accent;
        return {
          backgroundColor: tone.solid,
          color: tone.onSolid,
          '@media (hover: hover)': {
            '&:hover': {
              backgroundColor: tone.solid,
              filter: 'brightness(1.08)',
            },
          },
          '&:active': {
            backgroundColor: tone.solid,
            filter: 'brightness(0.94)',
          },
        };
      },
    },
  },
  MuiSwitch: {
    styleOverrides: {
      // Stateful control tone: a deeper step of the brand hue so the white thumb
      // stays legible in both modes (4.10:1 dark / 5.93:1 light).
      //
      // MUI v9 DOM shape:
      //   span.MuiSwitch-root
      //     span.MuiSwitch-switchBase.Mui-checked   <- the thumb wrapper
      //       span.MuiSwitch-thumb                  <- the visible circle
      //     span.MuiSwitch-track                    <- sibling of the switchBase
      // The `checked` class lives on the switchBase, NOT on the root, and the
      // track is a sibling of it — so both rules have to be anchored there.
      root: ({ theme }) => ({
        width: 46,
        height: 26,
        padding: 0,
        display: 'inline-flex',
        [`& .${switchClasses.switchBase}.${switchClasses.checked} + .${switchClasses.track}`]: {
          backgroundColor: theme.tokens.accent.control,
          borderColor: theme.tokens.accent.control,
          opacity: 1,
        },
      }),
      switchBase: ({ theme }) => ({
        padding: 3,
        [`&.${switchClasses.checked}`]: {
          transform: 'translateX(20px)',
          color: theme.tokens.accent.onControl,
        },
        [`&.${switchClasses.checked} .${switchClasses.thumb}`]: {
          backgroundColor: theme.tokens.accent.onControl,
          color: theme.tokens.accent.onControl,
        },
      }),
      thumb: {
        width: 20,
        height: 20,
        boxShadow: '0 1px 3px rgba(0, 0, 0, 0.3)',
      },
      track: ({ theme }) => ({
        borderRadius: 999,
        backgroundColor:
          theme.palette.mode === 'dark' ? 'rgba(148, 163, 184, 0.28)' : 'rgba(15, 23, 42, 0.22)',
        opacity: 1,
      }),
      sizeSmall: {
        width: 38,
        height: 22,
        padding: 0,
        [`& .${switchClasses.switchBase}`]: {
          padding: 3,
          [`&.${switchClasses.checked}`]: {
            transform: 'translateX(16px)',
          },
        },
        [`& .${switchClasses.thumb}`]: {
          width: 16,
          height: 16,
        },
      },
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
        borderRadius: 16,
        border: `1px solid ${theme.palette.divider}`,
        boxShadow:
          theme.palette.mode === 'dark'
            ? '0 16px 36px -8px rgba(0, 0, 0, 0.6)'
            : '0 12px 28px -6px rgba(15, 23, 42, 0.15)',
      }),
      list: {
        padding: '6px',
      },
    },
  },
  MuiAccordion: {
    defaultProps: {
      disableGutters: true,
      elevation: 0,
    },
    styleOverrides: {
      root: ({ theme }) => ({
        borderRadius: '16px !important',
        border: `1px solid ${theme.tokens.hairline}`,
        backgroundColor: theme.palette.background.paper,
        margin: '0 !important',
        '&.Mui-expanded': {
          margin: '0 !important',
        },
        overflow: 'hidden',
        '&::before': {
          display: 'none',
        },
      }),
    },
  },
  MuiAccordionSummary: {
    styleOverrides: {
      root: {
        minHeight: 52,
        padding: '0 16px',
        '& .MuiTypography-root': {
          fontWeight: 700,
        },
      },
      content: {
        margin: '12px 0',
      },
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
    styleOverrides: {
      // On mobile the bottom navigation is `dimensions.bottomBarHeight` tall and
      // sits flush with the viewport bottom, so a bottom-anchored snackbar ends
      // up *behind* the nav bar. Lift the whole snackbar root by the nav height
      // on small screens; from `md` up there is no bottom nav, so MUI's default
      // offset (24px from `sm`) is kept.
      // Scoped to the bottom anchor class so a future top-anchored snackbar
      // does not get both `top` and `bottom` set (which would stretch it).
      root: ({ theme }) => ({
        [`&.${snackbarClasses.anchorOriginBottomCenter}`]: {
          [theme.breakpoints.down('md')]: {
            bottom: `${theme.dimensions.bottomBarHeight + 12}px`,
          },
        },
      }),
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
