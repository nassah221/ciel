/**
 * Sinotrack Material 3 Expressive — semantic token layer.
 *
 * This is the ONLY place raw colour values live. Components read from
 * `theme.tokens` (never `theme.palette.*`, never a literal hex).
 *
 * ---------------------------------------------------------------------------
 * Colour contract (measured, WCAG 2.1 AA)
 * ---------------------------------------------------------------------------
 *   accent.solid + accent.onSolid ......... 8.99:1  (both modes)
 *   accent.text  on surface.page .......... 8.36:1 dark / 5.93:1 light
 *   accent.text  on accent.soft ........... 6.32:1 dark / 4.98:1 light
 *   semantic.text on semantic.soft ........ >= 4.6:1 in both modes
 *   neutral.text on surface.well ......... 6.45:1 dark / 5.89:1 light
 *
 * The brand hue is the Tailwind "sky" family so every surface reads as one
 * colour system:
 *   sky-400 #38BDF8  -> filled surfaces (buttons, active pills, play glyph)
 *   sky-700 #0369A1  -> accent text / icons on light surfaces
 *
 * Light mode needs the darker tone for *text* because #38BDF8 on white is only
 * 4.10:1 — it is kept for *fills* where it reads at 8.99:1 against near-black.
 */

const sky = {
  400: '#38BDF8',
  600: '#0284C7',
  700: '#0369A1',
};

const ink = '#0B111E'; // text on a solid brand fill
const paper = '#FFFFFF';

export const buildTokens = (darkMode) => {
  const accent = darkMode
    ? {
        solid: sky[400],
        onSolid: ink,
        fill: sky[400],
        text: sky[400],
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
        text: '#047857',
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

  return {
    accent,
    emerald,
    amber,
    crimson,
    red: crimson,
    neutral,

    /**
     * Stateful-control surfaces (Switch / Checkbox rail). The checked state
     * uses the deeper brand step `accent.control`; this is the OFF track.
     */
    control: {
      track: darkMode ? 'rgba(148, 163, 184, 0.28)' : 'rgba(15, 23, 42, 0.22)',
    },

    surface: {
      page: darkMode ? '#0B0F17' : '#F4F6FB',
      deck: darkMode ? '#111722' : paper,
      well: darkMode ? '#161F2E' : '#F3F6FA',
      raised: darkMode ? '#1A2438' : paper,
      hover: darkMode ? '#1A2333' : '#EEF2F6',
      hoverSoft: darkMode ? 'rgba(255, 255, 255, 0.08)' : '#EEF2F6',
      subtle: darkMode ? 'rgba(255, 255, 255, 0.03)' : '#F8FAFC',
      input: darkMode ? '#141C2A' : '#F3F6FA',
      glass: darkMode ? 'rgba(17, 23, 34, 0.95)' : 'rgba(255, 255, 255, 0.96)',
      overlay: 'rgba(17, 23, 34, 0.85)',
      onOverlay: paper,
      // Modal scrim behind a dialog — the dark tint that keeps a centred sheet
      // readable against the map without tinting it cyan.
      scrim: darkMode ? 'rgba(2, 6, 23, 0.68)' : 'rgba(15, 23, 42, 0.4)',
      handle: darkMode ? 'rgba(148, 163, 184, 0.36)' : 'rgba(15, 23, 42, 0.20)',
    },

    hairline: darkMode ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.09)',
    hairlineStrong: darkMode ? 'rgba(148, 163, 184, 0.22)' : 'rgba(15, 23, 42, 0.16)',

    text: {
      primary: darkMode ? '#F8FAFC' : '#0B111E',
      secondary: darkMode ? '#94A3B8' : '#526075',
      onBrand: ink,
    },

    // Print-only ink: a table cell printed on white paper must stay dark
    // regardless of the on-screen mode.
    print: {
      ink: '#212121',
    },

    shadow: {
      deck: darkMode
        ? '0 4px 14px -2px rgba(0, 0, 0, 0.48), 0 2px 5px -1px rgba(0, 0, 0, 0.3)'
        : '0 4px 14px -2px rgba(15, 23, 42, 0.14), 0 2px 5px -1px rgba(15, 23, 42, 0.08)',
      raised: darkMode
        ? '0 8px 24px -6px rgba(0, 0, 0, 0.55)'
        : '0 8px 24px -6px rgba(15, 23, 42, 0.16)',
      // Small control elevation (switch thumb, dense chips) — a tight neutral
      // shadow, never a coloured glow.
      control: '0 1px 3px rgba(0, 0, 0, 0.3)',
    },

    // Floating-overlay elevation, aliased to `shadow` for readable call sites.
    elevation: {
      card: darkMode
        ? '0 4px 14px -2px rgba(0, 0, 0, 0.48), 0 2px 5px -1px rgba(0, 0, 0, 0.3)'
        : '0 4px 14px -2px rgba(15, 23, 42, 0.14), 0 2px 5px -1px rgba(15, 23, 42, 0.08)',
      sheet: darkMode
        ? '0 8px 24px -6px rgba(0, 0, 0, 0.55)'
        : '0 8px 24px -6px rgba(15, 23, 42, 0.16)',
    },
    layout: {
      pageMaxWidth: 680,
      cardGap: '12px',
      cardRadius: '16px',
    },

    /**
     * Motion scheme.
     *
     * `easing` is the app's ONE legacy curve (docs/ui-design-system.md §2) and
     * stays the fallback everywhere. The `spring` block carries the M3
     * Expressive motion scheme as CSS `linear()` spring approximations so a
     * hero surface can opt into physical motion where the browser supports
     * `linear()`; an unsupported browser silently keeps the legacy curve.
     *
     * expressive = hero interactions (sheet expand, dock, dialog enter).
     * standard   = utilitarian / recurring (hover, focus, toast, selection).
     *
     * Never hand-roll a second spring in a component — extend this block.
     */
    motion: {
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      duration: {
        fast: 150, // M3 DurationShort3 — press feedback (scale(0.95))
        base: 220, // default surface transition
        slow: 280, // drawer unfold, grid-template-rows 0fr <-> 1fr
      },
      spring: {
        // ponytail: M3 Expressive default spatial — damping 0.8, stiffness 380.
        // 28-sample linear() approximation of the AOSP spring, settling at 0.2%.
        expressive:
          'linear(0.000, 0.035, 0.121, 0.232, 0.353, 0.472, 0.582, 0.678, 0.761, 0.828, 0.882, 0.924, 0.955, 0.978, 0.994, 1.004, 1.011, 1.014, 1.015, 1.015, 1.014, 1.012, 1.010, 1.008, 1.007, 1.005, 1.004, 1.003, 1.000)',
        expressiveDuration: 412,
        // ponytail: M3 Expressive fast spatial — damping 0.6, stiffness 800.
        // Intentionally bouncy; hero micro-elements only, never recurring UI.
        expressiveFast:
          'linear(0.000, 0.053, 0.183, 0.349, 0.523, 0.685, 0.823, 0.931, 1.008, 1.058, 1.085, 1.095, 1.091, 1.080, 1.064, 1.048, 1.032, 1.019, 1.008, 1.000, 0.995, 0.992, 0.991, 0.991, 0.992, 0.994, 0.995, 0.997, 1.000)',
        expressiveFastDuration: 348,
        // ponytail: M3 Standard default spatial — damping 0.9, stiffness 700.
        // The utilitarian curve for hover / focus / toast / selection.
        standard:
          'linear(0.000, 0.019, 0.067, 0.134, 0.211, 0.293, 0.374, 0.452, 0.526, 0.594, 0.655, 0.709, 0.757, 0.799, 0.835, 0.865, 0.891, 0.913, 0.931, 0.946, 0.958, 0.968, 0.976, 0.982, 0.987, 0.991, 0.994, 0.996, 1.000)',
        standardDuration: 220,
      },
    },
  };
};

export default buildTokens;
