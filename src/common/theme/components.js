import { switchClasses } from '@mui/material/Switch';
import { snackbarClasses } from '@mui/material/Snackbar';

/**
 * Hero-surface motion.
 *
 * The legacy curve (`tokens.motion.easing`) is always declared FIRST and the
 * M3 Expressive spring SECOND on the same property, so a browser without CSS
 * `linear()` support simply drops the second declaration and keeps the legacy
 * curve. Never hand-roll another spring in a component — extend
 * `tokens.motion.spring`.
 *
 * expressive = hero interactions (dialog / menu / snackbar / drawer enter).
 * standard   = utilitarian / recurring (hover, focus, selection).
 */
const heroSpring = (theme, property = 'transform') => [
  `${property} ${theme.tokens.motion.duration.base}ms ${theme.tokens.motion.easing}`,
  `${property} ${theme.tokens.motion.spring.expressiveDuration}ms ${theme.tokens.motion.spring.expressive}`,
];

const standardSpring = (theme, property = 'transform') => [
  `${property} ${theme.tokens.motion.duration.base}ms ${theme.tokens.motion.easing}`,
  `${property} ${theme.tokens.motion.spring.standardDuration}ms ${theme.tokens.motion.spring.standard}`,
];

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
        // Law 7 — on touch, a latched `:hover` must fall back to the element's
        // own resting fill. `--omp-btn-rest-bg` lets an icon button that sits
        // on a well / glass fill keep that fill instead of going see-through.
        '@media (hover: none)': {
          '&:hover': {
            backgroundColor: 'var(--omp-btn-rest-bg, transparent)',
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
          // Law 7 — hover paint only where a pointer can actually hover, so a
          // tap never latches a sticky selection fill.
          '@media (hover: hover)': {
            '&:hover': {
              backgroundColor: theme.tokens.accent.soft,
            },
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
        backgroundColor: theme.tokens.surface.input,
        '& .MuiOutlinedInput-notchedOutline': {
          borderColor: theme.tokens.hairline,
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
      thumb: ({ theme }) => ({
        width: 20,
        height: 20,
        // The thumb inherits `currentColor` from the switchBase (neutral when
        // off, `accent.onControl` when on) — no raw colour here.
        boxShadow: theme.tokens.shadow.control,
      }),
      track: ({ theme }) => ({
        borderRadius: 999,
        backgroundColor: theme.tokens.control.track,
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
  MuiCheckbox: {
    styleOverrides: {
      // Stateful control tone — the same deeper brand step the Switch uses, so
      // a checkbox and a switch read as one control family. The unchecked box
      // stays neutral; only the checked state carries the brand.
      root: ({ theme }) => ({
        color: theme.tokens.neutral.text,
        '&.Mui-checked, &.MuiCheckbox-indeterminate': {
          color: theme.tokens.accent.control,
        },
      }),
    },
  },
  MuiDialog: {
    styleOverrides: {
      paper: ({ theme }) => ({
        // Law 1 — dialog tier of the radius ladder (card / sheet / dialog 16px).
        borderRadius: 16,
        border: `1px solid ${theme.tokens.hairlineStrong}`,
        boxShadow: theme.tokens.elevation.sheet,
        // Hero surface: the legacy curve first, the M3 Expressive spring second.
        // A browser without `linear()` support drops the second declaration.
        transition: heroSpring(theme, 'transform'),
      }),
    },
  },
  MuiMenu: {
    styleOverrides: {
      paper: ({ theme }) => ({
        borderRadius: 16,
        border: `1px solid ${theme.tokens.hairlineStrong}`,
        boxShadow: theme.tokens.elevation.card,
        transition: heroSpring(theme, 'transform'),
      }),
      list: {
        padding: '6px',
      },
    },
  },
  MuiDrawer: {
    styleOverrides: {
      paper: ({ theme }) => ({
        backgroundColor: theme.tokens.surface.deck,
        boxShadow: theme.tokens.elevation.card,
        // Hero surface — a drawer unfolds, so it earns the expressive spring.
        transition: heroSpring(theme, 'transform'),
      }),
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
        backgroundColor: theme.tokens.surface.deck,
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
        backgroundColor: theme.tokens.surface.deck,
        borderTop: `1px solid ${theme.tokens.hairline}`,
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
          // Named properties only — never `transition: all`.
          transition: `background-color ${theme.tokens.motion.duration.base}ms ${theme.tokens.motion.easing}, padding ${theme.tokens.motion.duration.base}ms ${theme.tokens.motion.easing}`,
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
        // A toast is a utilitarian, recurring surface — the M3 Standard spring,
        // with the legacy curve declared first as the fallback.
        transition: standardSpring(theme, 'transform'),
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
