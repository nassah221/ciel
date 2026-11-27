import { createElement } from 'react';
import { switchClasses } from '@mui/material/Switch';
import { snackbarClasses } from '@mui/material/Snackbar';
import { useTheme } from '@mui/material/styles';
import Fade from '@mui/material/Fade';

const supportsLinearEasing =
  typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
    ? CSS.supports('transition-timing-function', 'linear(0, 1)')
    : false;

const isReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Trigger-anchored popover transition for MUI <Menu>.
 *
 * MUI's <Fade> overwrites `node.style.transition` inline to `'opacity ...'`,
 * which stripped scale from menus when we switched off Grow. This wrapper
 * layers `scale(0.92) -> scale(1)` onto Fade using Popover's computed
 * `transformOrigin`, keeping utility menus monotonic (M3 Standard spring)
 * and collapsing to opacity-only under `prefers-reduced-motion`.
 */
const MenuPopoverTransition = ({
  ref,
  onEnter,
  onEntering,
  onEntered,
  onExit,
  onExited,
  ...rest
}) => {
  const theme = useTheme();
  const tok = theme?.tokens;
  const ease = tok?.motion?.easing || 'cubic-bezier(0.22, 1, 0.36, 1)';
  const enterOpacityMs = tok?.motion?.duration?.fast ?? 150;
  const exitMs = tok?.motion?.duration?.exit ?? 120;
  const enterTransformSpec =
    supportsLinearEasing && tok?.motion?.spring?.standard
      ? `${tok.motion.spring.standardDuration}ms ${tok.motion.spring.standard}`
      : `${tok?.motion?.duration?.base ?? 220}ms ${ease}`;

  const handleEnter = (node, isAppearing) => {
    if (isReducedMotion()) {
      onEnter?.(node, isAppearing);
      return;
    }
    node.style.willChange = 'transform, opacity';
    node.style.transition = 'none';
    node.style.transform = 'scale(0.92)';
    void node.offsetWidth;
    node.style.transition = `opacity ${enterOpacityMs}ms ${ease}, transform ${enterTransformSpec}`;
    onEnter?.(node, isAppearing);
  };

  const handleEntering = (node, isAppearing) => {
    // Popover computes and writes `node.style.transformOrigin` inside `onEntering`.
    onEntering?.(node, isAppearing);
    if (!isReducedMotion()) {
      node.style.transform = 'scale(1)';
    }
  };

  const handleEntered = (node, isAppearing) => {
    node.style.willChange = 'auto';
    if (!isReducedMotion()) {
      node.style.transform = 'none';
    }
    onEntered?.(node, isAppearing);
  };

  const handleExit = (node) => {
    onExit?.(node);
    if (isReducedMotion()) {
      return;
    }
    node.style.willChange = 'transform, opacity';
    node.style.transition = `opacity ${exitMs}ms ${ease}, transform ${exitMs}ms ${ease}`;
    node.style.transform = 'scale(0.95)';
  };

  const handleExited = (node) => {
    node.style.willChange = 'auto';
    node.style.transform = '';
    onExited?.(node);
  };

  return createElement(Fade, {
    ...rest,
    ref,
    onEnter: handleEnter,
    onEntering: handleEntering,
    onEntered: handleEntered,
    onExit: handleExit,
    onExited: handleExited,
  });
};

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
        borderRadius: 12,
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
        transition: `transform ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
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
        // Liquid Glass floating card — 24px radius; shadow.glassSheet draws specular rim + tight drop.
        borderRadius: 24,
        backgroundColor: theme.tokens.surface.sheetGlass,
        backgroundImage: 'none',
        backdropFilter: theme.tokens.glass.sheetFilter,
        WebkitBackdropFilter: theme.tokens.glass.sheetFilter,
        '@media (prefers-reduced-transparency: reduce)': {
          backgroundColor: theme.tokens.surface.raised,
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
        boxShadow: theme.tokens.shadow.glassSheet,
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
      transitionDuration: { enter: 220, exit: 120 },
      slots: { transition: MenuPopoverTransition },
    },
    styleOverrides: {
      paper: ({ theme }) => ({
        borderRadius: 20,
        backgroundColor: theme.tokens.surface.sheetGlass,
        backgroundImage: 'none',
        backdropFilter: theme.tokens.glass.sheetFilter,
        WebkitBackdropFilter: theme.tokens.glass.sheetFilter,
        '@media (prefers-reduced-transparency: reduce)': {
          backgroundColor: theme.tokens.surface.raised,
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
        boxShadow: theme.tokens.shadow.glassSheet,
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
        // Same layer count as `shadow.cardSelected` (4). Layer 0 is the accent
        // ring at rest, invisible; layers 1-3 are `shadow.card` untouched, so
        // CSS interpolates index-for-index and only the ring fades in.
        boxShadow: `0 0 0 0px transparent, ${theme.tokens.shadow.card}`,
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
  MuiAccordionDetails: {
    styleOverrides: {
      root: {
        // Any sub-element that paints above the collapse root's top edge
        // (a floating <InputLabel>, an outset shadow ring) is clipped while
        // MuiCollapse has `overflow: hidden` and pops in on the last frame.
        // 10px clears the 9px floating-label overhang and the 1.5px ring.
        paddingTop: '10px',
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
        transition: `transform ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, color ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
        // Tab press was only defined in public/styles.css:489-491; it lives here now.
        '&:active:not(:disabled):not(.Mui-disabled)': {
          transform: theme.tokens.press.button, // scale(0.97)
        },
        '& .MuiSvgIcon-root': {
          position: 'relative',
          zIndex: 1,
          padding: '3px 0',
          boxSizing: 'content-box',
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
            bottom: `calc(${theme.dimensions.floatingNavHeight + 12}px + ${theme.dimensions.floatingNavBottomCss})`,
          },
        },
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
