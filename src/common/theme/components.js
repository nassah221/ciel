import { switchClasses } from '@mui/material/Switch';
import { snackbarClasses } from '@mui/material/Snackbar';

/**
 * Hero-surface & tactile motion helpers.
 *
 * The legacy curve (`tokens.motion.easing`) is always declared FIRST and the
 * M3 Expressive spring SECOND on the same property, so a browser without CSS
 * `linear()` support simply drops the second declaration and keeps the legacy
 * curve. Never hand-roll another spring in a component — extend
 * `tokens.motion.spring`.
 */
const heroSpring = (theme, property = 'transform') => [
  `${property} ${theme.tokens.motion.duration.modal}ms ${theme.tokens.motion.easing}`,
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
      root: ({ theme }) => ({
        transition: `transform ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, background-color ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, border-color ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, box-shadow ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, color ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, filter ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
        '&:active:not(:disabled):not(.Mui-disabled)': {
          transform: theme.tokens.press.icon,
        },
        '&.Mui-disabled': {
          opacity: 0.4,
        },
        // Law 7 — on touch, a latched `:hover` must fall back to the element's
        // own resting fill. `--omp-btn-rest-bg` lets an icon button that sits
        // on a well / glass fill keep that fill instead of going see-through.
        '@media (hover: none)': {
          '&:hover': {
            backgroundColor: 'var(--omp-btn-rest-bg, transparent)',
          },
        },
      }),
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
        transition: `transform ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, background-color ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, color ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
        '@media (hover: hover) and (pointer: fine)': {
          '&:hover': {
            backgroundColor: theme.tokens.surface.hover,
          },
        },
        '&:active:not(:disabled):not(.Mui-disabled)': {
          transform: theme.tokens.press.card,
        },
        '&.Mui-selected': {
          backgroundColor: theme.tokens.accent.soft,
          color: theme.tokens.accent.text,
          fontWeight: 700,
          '@media (hover: hover) and (pointer: fine)': {
            '&:hover': {
              backgroundColor: theme.tokens.accent.softHover,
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
  MuiInputLabel: {
    styleOverrides: {
      // The floated label sits on the well fill and inside the notch gap, so it
      // reads on both surfaces. Focus is already carried by the 2px ring, so the
      // label only steps up to primary ink instead of adding a third accent.
      root: ({ theme }) => ({
        color: theme.tokens.text.secondary,
        transition: `color ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
        '&.Mui-focused': {
          color: theme.tokens.text.primary,
        },
        '&.Mui-error': {
          color: theme.tokens.crimson.text,
        },
        '&.Mui-disabled': {
          color: theme.tokens.control.disabledText,
        },
      }),
    },
  },
  MuiOutlinedInput: {
    styleOverrides: {
      root: ({ theme }) => ({
        // Tactile field well (Law 1 12px control shell): the fill is the
        // affordance, so the rim stays a hairline. It cannot go transparent —
        // MUI's floating label is a legend cut into that rim, and with no rim
        // the shrunk label floats unstaked over the well's top edge while the
        // focus and error rings draw straight through the text.
        borderRadius: 12,
        backgroundColor: theme.tokens.surface.input,
        transition: `background-color ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, box-shadow ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
        '& .MuiOutlinedInput-notchedOutline': {
          borderColor: theme.tokens.hairline,
          borderWidth: '1px',
          transition: `border-color ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
        },
        '@media (hover: hover) and (pointer: fine)': {
          '&:hover:not(.Mui-disabled):not(.Mui-focused) .MuiOutlinedInput-notchedOutline': {
            borderColor: theme.tokens.hairlineStrong,
          },
        },
        '&.Mui-focused': {
          backgroundColor: theme.tokens.surface.inputFocus,
          '& .MuiOutlinedInput-notchedOutline': {
            borderColor: theme.tokens.focusRing,
            borderWidth: '2px',
          },
        },
        '&.Mui-error': {
          '& .MuiOutlinedInput-notchedOutline': {
            borderColor: theme.tokens.crimson.text,
          },
        },
        '&.Mui-error.Mui-focused': {
          '& .MuiOutlinedInput-notchedOutline': {
            borderColor: theme.tokens.crimson.text,
            borderWidth: '2px',
          },
        },
        '&.Mui-disabled': {
          opacity: 0.6,
        },
        // Native mobile rule: 16px floor on coarse pointers stops iOS Safari auto-zoom.
        '@media (pointer: coarse)': {
          '& .MuiOutlinedInput-input': {
            fontSize: '16px',
          },
        },
      }),
    },
  },
  MuiSelect: {
    styleOverrides: {
      // Tactile dropdown trigger: raised surface + crisp ring/drop, chevron flips 180deg while open.
      icon: ({ theme }) => ({
        color: theme.tokens.text.secondary,
        transition: `transform ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
      }),
      iconOpen: {
        transform: 'rotate(180deg)',
      },
    },
  },
  MuiButton: {
    defaultProps: {
      disableRipple: true,
    },
    styleOverrides: {
      root: ({ theme }) => ({
        borderRadius: 999,
        textTransform: 'none',
        fontWeight: 600,
        letterSpacing: '-0.01em',
        transition: `transform ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, background-color ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, border-color ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, box-shadow ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, color ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, filter ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
        '&:active:not(:disabled):not(.Mui-disabled)': {
          transform: theme.tokens.press.button,
        },
        '&.Mui-disabled': {
          opacity: 0.6,
        },
      }),
      sizeMedium: {
        // 44px = 44px minimum touch target (WCAG 2.5.5 / Material a11y).
        height: '44px',
      },
      // Tactile secondary buttons: white + ring/drop in light, raised + 0.5px rim + black drop in dark.
      outlined: ({ theme, ownerState }) => {
        const isError = ownerState.color === 'error';
        return {
          backgroundColor: theme.tokens.control.fill,
          color: isError ? theme.tokens.crimson.text : theme.tokens.text.primary,
          border: 'none',
          boxShadow: theme.tokens.shadow.button,
          '@media (hover: hover) and (pointer: fine)': {
            '&:hover': {
              border: 'none',
              backgroundColor: isError ? theme.tokens.crimson.soft : theme.tokens.control.fillHover,
              boxShadow: theme.tokens.shadow.button,
            },
          },
        };
      },
      // Every filled button in the app uses the brand fill + near-black label (8.99:1)
      // with a crisp ring + tight 1px drop; disabled dark primaries go solid (never glowing).
      contained: ({ theme, ownerState }) => {
        const isError = ownerState.color === 'error';
        const tone = isError ? theme.tokens.crimson : theme.tokens.accent;
        const isDark = theme.palette?.mode === 'dark';
        return {
          backgroundColor: tone.solid,
          color: tone.onSolid,
          boxShadow: isError ? theme.tokens.shadow.button : theme.tokens.shadow.primary,
          '@media (hover: hover) and (pointer: fine)': {
            '&:hover:not(:disabled):not(.Mui-disabled)': {
              backgroundColor: tone.solid,
              boxShadow: isError ? theme.tokens.shadow.button : theme.tokens.shadow.primary,
              filter: 'brightness(1.06)',
            },
          },
          '&:active:not(:disabled):not(.Mui-disabled)': {
            backgroundColor: tone.solid,
            boxShadow: isError ? theme.tokens.shadow.button : theme.tokens.shadow.primary,
            filter: 'brightness(0.95)',
          },
          ...(isDark
            ? {
                '&.Mui-disabled': {
                  opacity: 1,
                  backgroundColor: theme.tokens.control.disabledBg,
                  color: theme.tokens.control.disabledText,
                  boxShadow: 'none',
                },
              }
            : {}),
        };
      },
    },
  },
  MuiSwitch: {
    styleOverrides: {
      // Tactile switch: knob stays pure white in BOTH light and dark with a crisp
      // ring + 1px drop (a grey knob in dark reads as a hole in the track), and
      // travels with the fast expressive spring so overshoot stays inside the 3px inset.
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
        [`& .${switchClasses.switchBase}.Mui-disabled`]: {
          opacity: 0.6,
        },
        [`& .${switchClasses.switchBase}.Mui-disabled + .${switchClasses.track}`]: {
          opacity: 0.5,
        },
      }),
      switchBase: ({ theme }) => ({
        padding: 3,
        color: theme.tokens.control.thumb,
        transition: [
          `transform ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
          `transform ${theme.tokens.motion.spring.expressiveFastDuration}ms ${theme.tokens.motion.spring.expressiveFast}`,
        ],
        [`&.${switchClasses.checked}`]: {
          transform: 'translateX(20px)',
          color: theme.tokens.control.thumb,
        },
        [`&.${switchClasses.checked} .${switchClasses.thumb}`]: {
          backgroundColor: theme.tokens.control.thumb,
          color: theme.tokens.control.thumb,
        },
      }),
      thumb: ({ theme }) => ({
        width: 20,
        height: 20,
        backgroundColor: theme.tokens.control.thumb,
        boxShadow: theme.tokens.shadow.control,
      }),
      track: ({ theme }) => ({
        borderRadius: 999,
        backgroundColor: theme.tokens.control.track,
        opacity: 1,
        transition: `background-color ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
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
      root: ({ theme }) => ({
        color: theme.tokens.neutral.text,
        '&:active:not(.Mui-disabled)': {
          transform: theme.tokens.press.icon,
        },
        '&.Mui-checked, &.MuiCheckbox-indeterminate': {
          color: theme.tokens.accent.control,
        },
        '&.Mui-disabled': {
          opacity: 0.6,
        },
      }),
    },
  },
  MuiBackdrop: {
    styleOverrides: {
      root: ({ theme }) => ({
        backgroundColor: theme.tokens.surface.scrim,
        backdropFilter: 'blur(2px)',
        '&.MuiBackdrop-invisible': {
          backgroundColor: 'transparent',
          backdropFilter: 'none',
        },
      }),
    },
  },
  MuiDialog: {
    defaultProps: {
      transitionDuration: { enter: 240, exit: 140 },
    },
    styleOverrides: {
      paper: ({ theme }) => ({
        // Law 1 — dialog tier 16px; shadow.modal draws the 1px/0.5px ring + tight drop (no double border).
        borderRadius: 16,
        backgroundColor: theme.tokens.surface.raised,
        border: 'none',
        boxShadow: theme.tokens.shadow.modal,
        transform: 'scale(1)',
        transition: heroSpring(theme, 'transform'),
        '@starting-style': {
          transform: 'scale(0.95)',
        },
        '.MuiDialog-container[style*="opacity: 0"] &': {
          transform: 'scale(0.95)',
          transition: `transform 140ms ${theme.tokens.motion.easing}`,
        },
      }),
    },
  },
  MuiMenu: {
    defaultProps: {
      transitionDuration: { enter: 150, exit: 120 },
    },
    styleOverrides: {
      paper: ({ theme }) => ({
        borderRadius: 16,
        backgroundColor: theme.tokens.surface.raised,
        border: 'none',
        boxShadow: theme.tokens.shadow.menu,
        transition: `transform ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, opacity ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
        '@starting-style': {
          opacity: 0,
          transform: 'scale(0.95)',
        },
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
        boxShadow: theme.tokens.shadow.modal,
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
        border: 'none',
        boxShadow: theme.tokens.shadow.card,
        backgroundColor: theme.tokens.surface.deck,
        transition: `box-shadow ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
        margin: '0 !important',
        '&.Mui-expanded': {
          margin: '0 !important',
          boxShadow: theme.tokens.shadow.cardSelected,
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
        borderTop: `${theme.tokens.lineWidth} solid ${theme.tokens.hairline}`,
      }),
    },
  },
  MuiBottomNavigationAction: {
    defaultProps: {
      disableRipple: true,
    },
    styleOverrides: {
      root: ({ theme }) => ({
        position: 'relative',
        fontWeight: 600,
        '&::before': {
          content: '""',
          position: 'absolute',
          top: 6,
          left: '50%',
          width: 54,
          height: 28,
          borderRadius: 999,
          backgroundColor: theme.tokens.accent.soft,
          transform: 'translateX(-50%) scaleX(0.55)',
          opacity: 0,
          pointerEvents: 'none',
          transition: `transform ${theme.tokens.motion.duration.base}ms ${theme.tokens.motion.easing}, opacity ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
        },
        '& .MuiSvgIcon-root': {
          position: 'relative',
          zIndex: 1,
          padding: '3px 0',
          boxSizing: 'content-box',
        },
        '&.Mui-selected::before': {
          transform: 'translateX(-50%) scaleX(1)',
          opacity: 1,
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
      root: ({ theme }) => ({
        [`&.${snackbarClasses.anchorOriginBottomCenter}`]: {
          [theme.breakpoints.down('md')]: {
            bottom: `${theme.dimensions.bottomBarHeight + 12}px`,
          },
        },
        transition: standardSpring(theme, 'transform'),
      }),
    },
  },
  MuiTooltip: {
    defaultProps: {
      // Tactile & Shneiderman Rule 2/3: zero-delay tooltips name icon-only actions immediately.
      enterDelay: 0,
      enterNextDelay: 0,
    },
    styleOverrides: {
      tooltip: ({ theme }) => ({
        backgroundColor: theme.tokens.surface.raised,
        color: theme.tokens.text.primary,
        boxShadow: theme.tokens.shadow.menu,
        borderRadius: 8,
        padding: '5px 10px',
        fontSize: '0.75rem',
        lineHeight: '16px',
        fontWeight: 600,
      }),
    },
  },
  MuiTableCell: {
    styleOverrides: {
      root: ({ theme }) => ({
        borderBottom: `${theme.tokens.lineWidth} solid ${theme.tokens.hairline}`,
        '@media print': {
          color: theme.palette.alwaysDark.main,
        },
      }),
    },
  },
};
