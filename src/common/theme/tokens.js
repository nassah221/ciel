/**
 * Fleet Tracker Material 3 Expressive × Tactile Design — semantic token layer.
 *
 * This is the ONLY place raw colour and shadow values live. Components read
 * from `theme.tokens` (never `theme.palette.*`, never a literal hex).
 *
 * ---------------------------------------------------------------------------
 * Colour & Tactile Contract (measured, WCAG 2.1 AA)
 * ---------------------------------------------------------------------------
 *   accent.solid + accent.onSolid ......... 8.99:1  (both modes)
 *   accent.text  on surface.page .......... 8.36:1 dark / 5.93:1 light
 *   accent.text  on accent.soft ........... 6.32:1 dark / 4.98:1 light
 *   semantic.text on semantic.soft ........ >= 4.6:1 in both modes
 *   neutral.text on surface.well .......... 6.45:1 dark / 5.82:1 light
 *   text.secondary on control.fill ........ 5.56:1 dark / 6.45:1 light
 *
 * Tactile surface hierarchy (kosta4a/tactile-design × M3 Expressive):
 *   - Controls rise: white + 1px shadow-ink ring + 1px drop in light;
 *     parent + 2 steps (#1E293B) + solid 0.5px outline + tight black drop in dark.
 *   - Fields sink into `surface.input` (deepening to `surface.inputFocus` on
 *     focus) but keep a `hairline` rim: MUI's floating label is a legend cut
 *     into that rim, so a borderless field leaves the label unstaked.
 *   - Instrument wells sink with no rim and no shadow (`surface.well`).
 *   - Crisp negative-spread shadows only: never hazy blurs, never lit top edges,
 *     never coloured glows in dark mode.
 */

const sky = {
  400: '#38BDF8',
  600: '#0284C7',
  700: '#0369A1',
  800: '#075985',
};

const ink = '#0B111E'; // text on a solid brand fill & light shadow-ink
const shadowInk = '11, 17, 30'; // RGB of `ink` — every light shadow uses this
const paper = '#FFFFFF';

export const buildTokens = (darkMode) => {
  const accent = darkMode
    ? {
        solid: sky[400],
        onSolid: ink,
        fill: sky[400],
        text: sky[400],
        onGlassText: sky[400],
        control: sky[600],
        onControl: paper,
        soft: 'rgba(56, 189, 248, 0.15)',
        softHover: 'rgba(56, 189, 248, 0.22)',
        border: 'rgba(56, 189, 248, 0.45)',
      }
    : {
        solid: sky[400],
        onSolid: ink,
        fill: sky[600],
        text: sky[700],
        onGlassText: sky[800],
        control: sky[700],
        onControl: paper,
        soft: 'rgba(2, 132, 199, 0.10)',
        softHover: 'rgba(2, 132, 199, 0.18)',
        border: 'rgba(2, 132, 199, 0.35)',
      };

  const emerald = darkMode
    ? {
        solid: '#34D399',
        onSolid: '#06281C',
        fill: '#34D399',
        text: '#34D399',
        soft: 'rgba(52, 211, 153, 0.15)',
        softHover: 'rgba(52, 211, 153, 0.24)',
        border: 'rgba(52, 211, 153, 0.40)',
      }
    : {
        solid: '#059669',
        onSolid: paper,
        fill: '#059669',
        text: '#046B4F',
        soft: 'rgba(5, 150, 105, 0.10)',
        softHover: 'rgba(5, 150, 105, 0.18)',
        border: 'rgba(5, 150, 105, 0.32)',
      };

  const amber = darkMode
    ? {
        solid: '#FBBF24',
        onSolid: '#3B2600',
        fill: '#FBBF24',
        text: '#FBBF24',
        soft: 'rgba(251, 191, 36, 0.15)',
        softHover: 'rgba(251, 191, 36, 0.24)',
        border: 'rgba(251, 191, 36, 0.38)',
      }
    : {
        solid: '#D97706',
        onSolid: paper,
        fill: '#D97706',
        text: '#92400E',
        soft: 'rgba(217, 119, 6, 0.10)',
        softHover: 'rgba(217, 119, 6, 0.18)',
        border: 'rgba(217, 119, 6, 0.32)',
      };

  const crimson = darkMode
    ? {
        solid: '#FB7185',
        onSolid: '#3D0713',
        fill: '#FB7185',
        text: '#FB7185',
        soft: 'rgba(251, 113, 133, 0.16)',
        softHover: 'rgba(251, 113, 133, 0.25)',
        border: 'rgba(251, 113, 133, 0.40)',
      }
    : {
        solid: '#E11D48',
        onSolid: paper,
        fill: '#E11D48',
        text: '#BE123C',
        soft: 'rgba(225, 29, 72, 0.10)',
        softHover: 'rgba(225, 29, 72, 0.18)',
        border: 'rgba(225, 29, 72, 0.32)',
      };

  const neutral = darkMode
    ? {
        solid: '#94A3B8',
        onSolid: ink,
        text: '#94A3B8',
        soft: 'rgba(148, 163, 184, 0.14)',
        softHover: 'rgba(148, 163, 184, 0.22)',
        border: 'rgba(148, 163, 184, 0.26)',
      }
    : {
        solid: '#64748B',
        onSolid: paper,
        text: '#526075',
        soft: 'rgba(100, 116, 139, 0.12)',
        softHover: 'rgba(100, 116, 139, 0.20)',
        border: 'rgba(100, 116, 139, 0.28)',
      };

  const shadowButton = darkMode
    ? '0 0 0 0.5px #384963, 0 1px 2px 0 rgba(0, 0, 0, 0.52)'
    : `0 0 0 1px rgba(${shadowInk}, 0.08), 0 1px 2px 0 rgba(${shadowInk}, 0.12)`;

  const shadowPrimary = darkMode
    ? 'inset 0 1px 0 0 rgba(255, 255, 255, 0.40), 0 1px 2px 0 rgba(0, 0, 0, 0.52)'
    : `inset 0 1px 0 0 rgba(255, 255, 255, 0.55), 0 1px 2px 0 rgba(${shadowInk}, 0.14)`;

  const shadowCard = darkMode
    ? '0 0 0 0.5px #283548, 0 1px 2px 0 rgba(0, 0, 0, 0.52), 0 3px 4px -2px rgba(0, 0, 0, 0.42)'
    : `0 0 0 1px rgba(${shadowInk}, 0.07), 0 1px 2px 0 rgba(${shadowInk}, 0.11), 0 3px 4px -2px rgba(${shadowInk}, 0.08)`;

  const shadowCardSelected = darkMode
    ? 'inset 0 1px 0 0 rgba(255, 255, 255, 0.20), 0 0 0 0.5px rgba(255, 255, 255, 0.22), 0 6px 18px -4px rgba(0, 0, 0, 0.58), 0 2px 6px 0 rgba(0, 0, 0, 0.36)'
    : `inset 0 1px 0 0 rgba(255, 255, 255, 0.96), 0 0 0 1px rgba(${shadowInk}, 0.16), 0 6px 18px -4px rgba(${shadowInk}, 0.14), 0 2px 6px 0 rgba(${shadowInk}, 0.08)`;

  const shadowMenu = darkMode
    ? '0 0 0 0.5px #384963, 0 1px 2px 0 rgba(0, 0, 0, 0.55), 0 4px 8px -4px rgba(0, 0, 0, 0.50)'
    : `0 0 0 1px rgba(${shadowInk}, 0.08), 0 1px 2px 0 rgba(${shadowInk}, 0.12), 0 4px 8px -4px rgba(${shadowInk}, 0.16)`;

  const shadowModal = darkMode
    ? '0 0 0 0.5px #384963, 0 1px 2px 0 rgba(0, 0, 0, 0.55), 0 6px 8px -4px rgba(0, 0, 0, 0.50)'
    : `0 0 0 1px rgba(${shadowInk}, 0.07), 0 1px 2px 0 rgba(${shadowInk}, 0.14), 0 6px 8px -4px rgba(${shadowInk}, 0.14)`;

  const shadowBadge = darkMode
    ? 'inset 0 1px 0 0 rgba(255, 255, 255, 0.14), inset 0 0 0 0.5px rgba(255, 255, 255, 0.08)'
    : `inset 0 1px 0 0 rgba(255, 255, 255, 0.85), 0 0 0 1px rgba(${shadowInk}, 0.06)`;

  const shadowUpwardSheet = darkMode
    ? '0 0 0 0.5px #283548, 0 -4px 10px -4px rgba(0, 0, 0, 0.52)'
    : `0 0 0 1px rgba(${shadowInk}, 0.08), 0 -4px 10px -4px rgba(${shadowInk}, 0.12)`;
  const shadowUpwardSheetSelected = darkMode
    ? 'inset 0 1px 0 0 rgba(255, 255, 255, 0.20), 0 0 0 0.5px rgba(255, 255, 255, 0.20), 0 -6px 16px -4px rgba(0, 0, 0, 0.56)'
    : `inset 0 1px 0 0 rgba(255, 255, 255, 0.95), 0 0 0 1px rgba(${shadowInk}, 0.14), 0 -6px 16px -4px rgba(${shadowInk}, 0.14)`;

  return {
    accent,
    emerald,
    amber,
    crimson,
    red: crimson,
    neutral,

    /**
     * Tactile control surfaces:
     * - `fill` / `fillHover`: raised secondary buttons, resting pills, triggers
     *   (white in light so secondary buttons never look disabled; deck + 2 steps in dark).
     * - `thumb`: switch knob stays pure white in both themes so it never reads as a hole.
     * - `disabledBg` / `disabledText`: solid non-glowing disabled primary in dark.
     */
    control: {
      track: darkMode ? '#273449' : 'rgba(15, 23, 42, 0.20)',
      thumb: paper,
      fill: darkMode ? '#1E293B' : paper,
      fillHover: darkMode ? '#263449' : '#F4F6FA',
      disabledBg: darkMode ? '#182130' : '#E2E8F0',
      disabledText: darkMode ? '#94A3B8' : '#526075',
    },

    surface: {
      page: darkMode ? '#0B0F17' : '#F4F6FB',
      deck: darkMode ? '#111722' : paper,
      well: darkMode ? '#161F2E' : '#EFF3F8',
      raised: darkMode ? '#182234' : paper,
      control: darkMode ? '#1E293B' : paper,
      hover: darkMode ? '#1A2436' : '#EEF2F7',
      hoverSoft: darkMode ? 'rgba(255, 255, 255, 0.06)' : '#EEF2F7',
      selected: darkMode ? '#223047' : '#E5EBF3',
      subtle: darkMode ? 'rgba(255, 255, 255, 0.03)' : '#F8FAFC',
      input: darkMode ? '#151E2D' : '#EFF3F8',
      inputFocus: darkMode ? '#1B2638' : '#E6ECF4',
      glass: darkMode ? 'rgba(17, 23, 34, 0.95)' : 'rgba(255, 255, 255, 0.96)',
      navGlass: darkMode ? 'rgba(15, 22, 35, 0.64)' : 'rgba(255, 255, 255, 0.72)',
      navPill: darkMode ? 'rgba(255, 255, 255, 0.11)' : 'rgba(11, 17, 30, 0.075)',
      sheetGlass: darkMode ? 'rgba(15, 22, 35, 0.68)' : 'rgba(255, 255, 255, 0.74)',
      glassWell: darkMode ? 'rgba(255, 255, 255, 0.065)' : 'rgba(11, 17, 30, 0.055)',
      glassControl: darkMode ? 'rgba(255, 255, 255, 0.10)' : 'rgba(255, 255, 255, 0.64)',
      glassControlHover: darkMode ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.82)',
      glassDivider: darkMode ? 'rgba(255, 255, 255, 0.11)' : 'rgba(11, 17, 30, 0.09)',
      headerGlass: darkMode ? 'rgba(11, 15, 23, 0.72)' : 'rgba(244, 246, 251, 0.78)',
      headerEdgeFade: darkMode
        ? 'linear-gradient(to bottom, rgba(11, 15, 23, 0.72) 0%, rgba(11, 15, 23, 0.24) 55%, transparent 100%)'
        : 'linear-gradient(to bottom, rgba(244, 246, 251, 0.78) 0%, rgba(244, 246, 251, 0.26) 55%, transparent 100%)',
      edgeFade: darkMode
        ? 'linear-gradient(to top, rgba(11, 15, 23, 0.72) 0%, rgba(11, 15, 23, 0.28) 55%, transparent 100%)'
        : 'linear-gradient(to top, rgba(244, 246, 251, 0.78) 0%, rgba(244, 246, 251, 0.30) 55%, transparent 100%)',
      overlay: 'rgba(17, 23, 34, 0.85)',
      onOverlay: paper,
      scrim: darkMode ? 'rgba(2, 6, 23, 0.76)' : `rgba(${shadowInk}, 0.32)`,
      handle: darkMode ? 'rgba(226, 232, 240, 0.48)' : `rgba(${shadowInk}, 0.22)`,
    },

    // Tactile hairline rule: 0.5px in dark (one shade darker so structural lines
    // never glow), 1px shadow-ink alpha in light. Ring outlines live in `shadow.*`
    // as box-shadows so layout dimensions never shift a subpixel between themes.
    lineWidth: darkMode ? '0.5px' : '1px',
    hairline: darkMode ? '#243042' : `rgba(${shadowInk}, 0.09)`,
    hairlineStrong: darkMode ? '#33435C' : `rgba(${shadowInk}, 0.14)`,
    focusRing: darkMode ? 'rgba(255, 255, 255, 0.42)' : `rgba(${shadowInk}, 0.42)`,

    text: {
      primary: darkMode ? '#F8FAFC' : ink,
      secondary: darkMode ? '#94A3B8' : '#526075',
      onGlassSecondary: darkMode ? '#CBD5E1' : '#334155',
      onBrand: ink,
    },

    // Print-only ink: a table cell printed on white paper must stay dark
    // regardless of the on-screen mode.
    print: {
      ink: '#212121',
    },

    // Crisp tactile shadow ladder: ring + 1px drop + at most one tight negative-spread drop.
    shadow: {
      button: shadowButton,
      toggle: shadowButton,
      primary: shadowPrimary,
      badge: shadowBadge,
      card: shadowCard,
      cardSelected: shadowCardSelected,
      deck: shadowCard,
      menu: shadowMenu,
      popover: shadowMenu,
      modal: shadowModal,
      raised: shadowModal,
      upwardSheet: shadowUpwardSheet,
      upwardSheetSelected: shadowUpwardSheetSelected,
      floatingNav: darkMode
        ? 'inset 0 1px 0 0 rgba(255, 255, 255, 0.18), inset 0 0 0 0.5px rgba(255, 255, 255, 0.10), 0 10px 28px -6px rgba(0, 0, 0, 0.58), 0 2px 6px 0 rgba(0, 0, 0, 0.32)'
        : `inset 0 1px 0 0 rgba(255, 255, 255, 0.95), inset 0 0 0 1px rgba(255, 255, 255, 0.60), 0 0 0 0.5px rgba(${shadowInk}, 0.07), 0 12px 30px -6px rgba(${shadowInk}, 0.15), 0 2px 6px 0 rgba(${shadowInk}, 0.06)`,
      navPill: darkMode
        ? 'inset 0 1px 0 0 rgba(255, 255, 255, 0.16)'
        : 'inset 0 1px 0 0 rgba(255, 255, 255, 0.75)',
      glassSheet: darkMode
        ? 'inset 0 1px 0 0 rgba(255, 255, 255, 0.22), inset 0 0 0 0.5px rgba(255, 255, 255, 0.13), 0 14px 34px -8px rgba(0, 0, 0, 0.62), 0 2px 6px 0 rgba(0, 0, 0, 0.34)'
        : `inset 0 1px 0 0 rgba(255, 255, 255, 0.98), inset 0 0 0 1px rgba(255, 255, 255, 0.65), 0 0 0 0.5px rgba(${shadowInk}, 0.08), 0 14px 34px -8px rgba(${shadowInk}, 0.16), 0 2px 6px 0 rgba(${shadowInk}, 0.06)`,
      glassWell: darkMode
        ? 'inset 0 0 0 0.5px rgba(255, 255, 255, 0.10)'
        : `inset 0 0 0 1px rgba(${shadowInk}, 0.06)`,
      glassControl: darkMode
        ? 'inset 0 1px 0 0 rgba(255, 255, 255, 0.18), inset 0 0 0 0.5px rgba(255, 255, 255, 0.11)'
        : `inset 0 1px 0 0 rgba(255, 255, 255, 0.92), 0 0 0 1px rgba(${shadowInk}, 0.07), 0 1px 2px 0 rgba(${shadowInk}, 0.05)`,
      // Switch thumb & compact tactile marks — crisp ring + tight neutral drop.
      control: darkMode
        ? '0 0 0 0.5px rgba(15, 23, 42, 0.28), 0 1px 2px 0 rgba(0, 0, 0, 0.52)'
        : `0 0 0 1px rgba(${shadowInk}, 0.08), 0 1px 2px 0 rgba(${shadowInk}, 0.16)`,
    },

    // Floating-overlay elevation aliases.
    elevation: {
      card: shadowCard,
      menu: shadowMenu,
      sheet: shadowModal,
    },

    // Target-proportional tactile press squeeze (smaller targets squeeze deeper).
    press: {
      card: 'scale(0.99)',
      button: 'scale(0.97)',
      icon: 'scale(0.94)',
    },

    glass: {
      sheetFilter: 'blur(18px) saturate(185%)',
      chromeFilter: 'blur(18px) saturate(180%)',
      contrastBorder: darkMode
        ? '1px solid rgba(255, 255, 255, 0.34)'
        : '1px solid rgba(11, 17, 30, 0.30)',
    },

    layout: {
      pageMaxWidth: 680,
      cardGap: '12px',
      cardRadius: '16px',
    },

    /**
     * Motion scheme (M3 Expressive × Tactile Design).
     *
     * `easing` is the app's ONE legacy curve and fallback everywhere.
     * Exits run faster than entrances (`exit: 120ms` vs `fast: 150ms` / `modal: 240ms`).
     * Never hand-roll a second spring in a component — extend `spring`.
     */
    motion: {
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      duration: {
        exit: 120, // menu / popover / quick exit
        fast: 150, // press squeeze, hover colour, menu open
        swap: 200, // content swap, modal/sheet exit
        dismiss: 160, // swipe-thrown card leaves screen faster than sheet exit
        base: 220, // default surface transition
        modal: 240, // dialog / side-drawer entrance
        slow: 280, // grid-template-rows 0fr <-> 1fr disclosure
      },
      spring: {
        // ponytail: M3 Expressive default spatial — damping 0.8, stiffness 380.
        expressive:
          'linear(0.000, 0.035, 0.121, 0.232, 0.353, 0.472, 0.582, 0.678, 0.761, 0.828, 0.882, 0.924, 0.955, 0.978, 0.994, 1.004, 1.011, 1.014, 1.015, 1.015, 1.014, 1.012, 1.010, 1.008, 1.007, 1.005, 1.004, 1.003, 1.000)',
        expressiveDuration: 412,
        // ponytail: M3 Expressive fast spatial — damping 0.6, stiffness 800 (switch knob, hero micro).
        expressiveFast:
          'linear(0.000, 0.053, 0.183, 0.349, 0.523, 0.685, 0.823, 0.931, 1.008, 1.058, 1.085, 1.095, 1.091, 1.080, 1.064, 1.048, 1.032, 1.019, 1.008, 1.000, 0.995, 0.992, 0.991, 0.991, 0.992, 0.994, 0.995, 0.997, 1.000)',
        expressiveFastDuration: 348,
        // ponytail: M3 Standard default spatial — damping 0.9, stiffness 700 (tabs, toasts, selection).
        standard:
          'linear(0.000, 0.019, 0.067, 0.134, 0.211, 0.293, 0.374, 0.452, 0.526, 0.594, 0.655, 0.709, 0.757, 0.799, 0.835, 0.865, 0.891, 0.913, 0.931, 0.946, 0.958, 0.968, 0.976, 0.982, 0.987, 0.991, 0.994, 0.996, 1.000)',
        standardDuration: 220,
      },
    },
  };
};

export default buildTokens;
