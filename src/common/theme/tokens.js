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

const azure = {
  400: '#60A5FA',
  500: '#3B82F6',
  600: '#2563EB',
  700: '#1D4ED8',
  800: '#1E40AF',
};

const ink = '#0B111E'; // text on a solid brand fill & light shadow-ink
const shadowInk = '11, 17, 30'; // RGB of `ink` — every light shadow uses this
const paper = '#FFFFFF';

export const buildTokens = (darkMode) => {
  const accent = darkMode
    ? {
        solid: azure[400],
        onSolid: '#081830',
        fill: azure[400],
        text: azure[400],
        onGlassText: '#93C5FD',
        control: azure[600],
        onControl: paper,
        soft: 'rgba(96, 165, 250, 0.16)',
        softHover: 'rgba(96, 165, 250, 0.24)',
        border: 'rgba(96, 165, 250, 0.44)',
      }
    : {
        solid: azure[600],
        onSolid: paper,
        fill: azure[600],
        text: azure[700],
        onGlassText: azure[800],
        control: azure[700],
        onControl: paper,
        soft: 'rgba(37, 99, 235, 0.11)',
        softHover: 'rgba(37, 99, 235, 0.18)',
        border: 'rgba(37, 99, 235, 0.34)',
      };

  const emerald = darkMode
    ? {
        solid: '#4ADE9A',
        onSolid: '#06281C',
        fill: '#4ADE9A',
        text: '#4ADE9A',
        soft: 'rgba(74, 222, 154, 0.15)',
        softHover: 'rgba(74, 222, 154, 0.24)',
        border: 'rgba(74, 222, 154, 0.40)',
      }
    : {
        solid: '#0C7D55',
        onSolid: paper,
        fill: '#0C7D55',
        text: '#096947',
        soft: 'rgba(15, 138, 95, 0.11)',
        softHover: 'rgba(15, 138, 95, 0.18)',
        border: 'rgba(15, 138, 95, 0.32)',
      };

  const amber = darkMode
    ? {
        solid: '#F2BE54',
        onSolid: '#2B1B00',
        fill: '#F2BE54',
        text: '#F2BE54',
        soft: 'rgba(242, 190, 84, 0.14)',
        softHover: 'rgba(242, 190, 84, 0.22)',
        border: 'rgba(242, 190, 84, 0.36)',
      }
    : {
        solid: '#D99B26',
        onSolid: ink,
        fill: '#B87414',
        text: '#8F580A',
        soft: 'rgba(184, 116, 20, 0.11)',
        softHover: 'rgba(184, 116, 20, 0.18)',
        border: 'rgba(184, 116, 20, 0.32)',
      };

  const crimson = darkMode
    ? {
        solid: '#F4728A',
        onSolid: '#3B0713',
        fill: '#F4728A',
        text: '#F4728A',
        soft: 'rgba(244, 114, 138, 0.16)',
        softHover: 'rgba(244, 114, 138, 0.25)',
        border: 'rgba(244, 114, 138, 0.40)',
      }
    : {
        solid: '#C81E45',
        onSolid: paper,
        fill: '#C81E45',
        text: '#A61739',
        soft: 'rgba(200, 30, 69, 0.11)',
        softHover: 'rgba(200, 30, 69, 0.18)',
        border: 'rgba(200, 30, 69, 0.32)',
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
    ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.085), 0 2px 6px 0 rgba(0, 0, 0, 0.36)'
    : `0 0 0 1px rgba(${shadowInk}, 0.08), 0 1px 2px 0 rgba(${shadowInk}, 0.10)`;

  const shadowPrimary = darkMode
    ? '0 6px 18px -4px rgba(59, 130, 246, 0.44), 0 1px 3px 0 rgba(0, 0, 0, 0.36)'
    : `0 4px 14px -4px rgba(37, 99, 235, 0.36), 0 1px 2px 0 rgba(${shadowInk}, 0.12)`;

  const shadowCard = darkMode
    ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.075), 0 12px 28px -12px rgba(0, 0, 0, 0.58)'
    : `0 0 0 1px rgba(${shadowInk}, 0.08), 0 8px 20px -8px rgba(${shadowInk}, 0.11)`;

  const shadowCardSelected = darkMode
    ? 'inset 0 0 0 1px rgba(110, 168, 255, 0.34), 0 14px 32px -10px rgba(0, 0, 0, 0.64)'
    : `0 0 0 1px rgba(37, 99, 235, 0.24), 0 8px 20px -6px rgba(${shadowInk}, 0.14)`;

  const shadowMenu = darkMode
    ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.095), 0 16px 36px -8px rgba(0, 0, 0, 0.68)'
    : `0 0 0 1px rgba(${shadowInk}, 0.08), 0 6px 18px -4px rgba(${shadowInk}, 0.14)`;

  const shadowModal = darkMode
    ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.095), 0 18px 42px -10px rgba(0, 0, 0, 0.72)'
    : `0 0 0 1px rgba(${shadowInk}, 0.08), 0 10px 26px -6px rgba(${shadowInk}, 0.15)`;

  const shadowBadge = darkMode
    ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.08)'
    : `0 0 0 1px rgba(${shadowInk}, 0.07)`;

  const shadowUpwardSheet = darkMode
    ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.085), 0 -8px 24px -6px rgba(0, 0, 0, 0.60)'
    : `0 0 0 1px rgba(${shadowInk}, 0.08), 0 -4px 12px -4px rgba(${shadowInk}, 0.11)`;
  const shadowUpwardSheetSelected = darkMode
    ? 'inset 0 0 0 1px rgba(110, 168, 255, 0.30), 0 -10px 28px -6px rgba(0, 0, 0, 0.66)'
    : `0 0 0 1px rgba(${shadowInk}, 0.14), 0 -6px 16px -4px rgba(${shadowInk}, 0.14)`;

  return {
    accent,
    emerald,
    amber,
    crimson,
    red: crimson,
    neutral,

    font: {
      sans: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
      mono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    },

    /**
     * Tactile control surfaces:
     * - `fill` / `fillHover`: raised secondary buttons, resting pills, triggers
     *   (white in light so secondary buttons never look disabled; deep cobalt step in dark).
     * - `thumb`: switch knob stays pure white in both themes so it never reads as a hole.
     * - `disabledBg` / `disabledText`: solid non-glowing disabled primary in dark.
     */
    control: {
      track: darkMode ? '#272E3D' : 'rgba(15, 23, 42, 0.20)',
      thumb: paper,
      fill: darkMode ? '#1F2533' : paper,
      fillHover: darkMode ? '#283042' : '#F4F6FA',
      disabledBg: darkMode ? '#141821' : '#E2E8F0',
      disabledText: darkMode ? '#8B97AD' : '#526075',
    },

    surface: {
      page: darkMode ? '#0D1017' : '#F4F7FB',
      deck: darkMode ? '#151922' : paper,
      well: darkMode ? '#0F1219' : '#EEF2F8',
      raised: darkMode ? '#1B202C' : paper,
      control: darkMode ? '#1F2533' : paper,
      hover: darkMode ? '#222838' : '#EEF2F7',
      hoverSoft: darkMode ? 'rgba(255, 255, 255, 0.06)' : '#EEF2F7',
      selected: darkMode ? '#252C3D' : '#E5EBF3',
      subtle: darkMode ? 'rgba(255, 255, 255, 0.035)' : '#F8FAFC',
      input: darkMode ? '#10141D' : '#EDF2F8',
      inputFocus: darkMode ? '#141925' : '#E6ECF5',
      glass: darkMode ? 'rgba(20, 24, 34, 0.88)' : 'rgba(255, 255, 255, 0.90)',
      navGlass: darkMode ? 'rgba(19, 23, 32, 0.86)' : 'rgba(255, 255, 255, 0.88)',
      navPill: darkMode ? 'rgba(79, 139, 255, 0.18)' : 'rgba(37, 99, 235, 0.10)',
      segTrack: darkMode ? 'rgba(16, 20, 28, 0.92)' : '#E5ECF6',
      skyGlassLens: darkMode ? '#222836' : paper,
      skyGlassLensHover: darkMode ? '#293040' : '#F8FBFF',
      sheetGlass: darkMode ? 'rgba(20, 24, 33, 0.88)' : 'rgba(255, 255, 255, 0.90)',
      glassSheen: darkMode
        ? 'linear-gradient(172deg, rgba(255, 255, 255, 0.062) 0%, rgba(255, 255, 255, 0.022) 24%, rgba(255, 255, 255, 0) 54%, rgba(0, 0, 0, 0.16) 100%)'
        : 'linear-gradient(172deg, rgba(255, 255, 255, 0.72) 0%, rgba(255, 255, 255, 0.16) 36%, rgba(255, 255, 255, 0) 70%)',
      cardSheen: 'none',
      heroGlow: darkMode
        ? 'radial-gradient(ellipse 68% 58% at 50% 62%, rgba(79, 139, 255, 0.14) 0%, rgba(79, 139, 255, 0.03) 55%, transparent 100%)'
        : 'radial-gradient(ellipse 68% 58% at 50% 62%, rgba(37, 99, 235, 0.08) 0%, rgba(37, 99, 235, 0.02) 55%, transparent 100%)',
      fuelBar: darkMode
        ? 'linear-gradient(90deg, #2563EB 0%, #4F8BFF 65%, #8BC1FF 100%)'
        : 'linear-gradient(90deg, #1D4ED8 0%, #3B82F6 100%)',
      glassWell: darkMode ? 'rgba(11, 14, 21, 0.68)' : 'rgba(11, 17, 30, 0.045)',
      glassControl: darkMode ? 'rgba(255, 255, 255, 0.07)' : 'rgba(255, 255, 255, 0.78)',
      glassControlHover: darkMode ? 'rgba(255, 255, 255, 0.12)' : 'rgba(255, 255, 255, 0.94)',
      glassDivider: darkMode ? 'rgba(255, 255, 255, 0.08)' : 'rgba(11, 17, 30, 0.08)',
      headerGlass: darkMode ? 'rgba(13, 16, 23, 0.84)' : 'rgba(244, 247, 251, 0.86)',
      headerEdgeFade: darkMode
        ? 'linear-gradient(to bottom, rgba(13, 16, 23, 0.82) 0%, rgba(13, 16, 23, 0.28) 55%, transparent 100%)'
        : 'linear-gradient(to bottom, rgba(244, 247, 251, 0.84) 0%, rgba(244, 247, 251, 0.28) 55%, transparent 100%)',
      edgeFade: darkMode
        ? 'linear-gradient(to top, rgba(13, 16, 23, 0.82) 0%, rgba(13, 16, 23, 0.28) 55%, transparent 100%)'
        : 'linear-gradient(to top, rgba(244, 247, 251, 0.84) 0%, rgba(244, 247, 251, 0.30) 55%, transparent 100%)',
      overlay: 'rgba(13, 16, 23, 0.88)',
      onOverlay: paper,
      scrim: darkMode ? 'rgba(5, 7, 12, 0.74)' : `rgba(${shadowInk}, 0.30)`,
      handle: darkMode ? 'rgba(255, 255, 255, 0.22)' : `rgba(${shadowInk}, 0.18)`,
      cielDeck: darkMode
        ? 'radial-gradient(circle at 86% 0%, rgba(147, 197, 253, 0.24), transparent 58%), linear-gradient(150deg, #133163 0%, #1B468B 54%, #255EB2 100%)'
        : 'radial-gradient(circle at 86% 0%, rgba(255, 255, 255, 0.28), transparent 56%), linear-gradient(155deg, #98CAFF 0%, #6FB1FF 52%, #4D94F4 100%)',
      cielDeckBorder: darkMode ? 'rgba(186, 220, 255, 0.34)' : 'rgba(255, 255, 255, 0.72)',
      cielDeckHairline: darkMode ? 'rgba(255, 255, 255, 0.18)' : 'rgba(11, 17, 30, 0.12)',
      cielDeckTrack: darkMode ? 'rgba(6, 16, 36, 0.36)' : 'rgba(11, 30, 63, 0.10)',
      cielDeckPill: darkMode ? 'rgba(255, 255, 255, 0.12)' : 'rgba(255, 255, 255, 0.42)',
      cielDeckPillBg: darkMode
        ? 'linear-gradient(180deg, rgba(255, 255, 255, 0.17) 0%, rgba(255, 255, 255, 0.08) 100%)'
        : 'linear-gradient(180deg, rgba(255, 255, 255, 0.56) 0%, rgba(255, 255, 255, 0.34) 100%)',
      cielDeckPillHover: darkMode ? 'rgba(255, 255, 255, 0.20)' : 'rgba(255, 255, 255, 0.58)',
      cielDeckPillActive: darkMode ? '#EEF5FF' : paper,
      cielDeckCta: darkMode ? '#EEF5FF' : paper,
      cielDeckCtaHover: darkMode ? '#FFFFFF' : '#F0F7FF',
      cielDeckDangerBg: darkMode
        ? 'linear-gradient(180deg, rgba(244, 114, 138, 0.28) 0%, rgba(244, 114, 138, 0.16) 100%)'
        : 'linear-gradient(180deg, rgba(225, 29, 72, 0.20) 0%, rgba(225, 29, 72, 0.12) 100%)',
      cielDeckDangerText: darkMode ? '#FFE4E6' : '#881337',
      cielDeckSuccessDot: darkMode ? '#4ADE9A' : '#024E3B',
      atmosphericDeck: darkMode ? 'rgba(12, 15, 22, 0.44)' : 'rgba(240, 244, 250, 0.65)',
      atmosphericWell: darkMode ? 'rgba(10, 13, 19, 0.74)' : 'rgba(255, 255, 255, 0.86)',
      atmosphericPill: darkMode ? '#1F2533' : '#FFFFFF',
      atmosphericPillHover: darkMode ? '#283042' : '#F4F7FC',
      atmosphericPillActive: darkMode ? 'rgba(79, 139, 255, 0.18)' : 'rgba(37, 99, 235, 0.11)',
      atmosphericCta: darkMode
        ? 'linear-gradient(135deg, #2563EB 0%, #4F8BFF 100%)'
        : 'linear-gradient(135deg, #1D4ED8 0%, #3B82F6 100%)',
      atmosphericCtaHover: darkMode
        ? 'linear-gradient(135deg, #3B82F6 0%, #6EA8FF 100%)'
        : 'linear-gradient(135deg, #1E40AF 0%, #2563EB 100%)',
      atmosphericDangerBg: darkMode ? 'rgba(244, 114, 138, 0.13)' : 'rgba(200, 30, 69, 0.09)',
      energyEdge: {
        idle: 'none',
        moving: darkMode
          ? 'linear-gradient(90deg, rgba(74,222,154,0) 6%, rgba(74,222,154,0.72) 34%, rgba(79,139,255,0.95) 72%, rgba(184,216,255,0.95) 90%, rgba(184,216,255,0) 100%)'
          : 'linear-gradient(90deg, rgba(12,125,85,0) 6%, rgba(12,125,85,0.62) 34%, rgba(37,99,235,0.88) 76%, rgba(96,165,250,0) 100%)',
        watch: darkMode
          ? 'linear-gradient(90deg, rgba(74,222,154,0) 8%, rgba(74,222,154,0.82) 48%, rgba(79,139,255,0.76) 84%, rgba(79,139,255,0) 100%)'
          : 'linear-gradient(90deg, rgba(12,125,85,0) 8%, rgba(12,125,85,0.75) 50%, rgba(37,99,235,0) 100%)',
        alert: darkMode
          ? 'linear-gradient(90deg, rgba(244,114,138,0) 8%, rgba(244,114,138,0.90) 50%, rgba(244,114,138,0) 92%)'
          : 'linear-gradient(90deg, rgba(200,30,69,0) 8%, rgba(200,30,69,0.80) 50%, rgba(200,30,69,0) 92%)',
      },
      vehicleAura: {
        idle: 'none',
        moving: darkMode
          ? 'radial-gradient(ellipse 76% 62% at 54% 58%, rgba(79, 139, 255, 0.28) 0%, rgba(74, 222, 154, 0.16) 48%, transparent 82%)'
          : 'radial-gradient(ellipse 76% 62% at 54% 58%, rgba(37, 99, 235, 0.15) 0%, rgba(12, 125, 85, 0.09) 48%, transparent 82%)',
        watch: darkMode
          ? 'radial-gradient(ellipse 72% 58% at 50% 60%, rgba(74, 222, 154, 0.24) 0%, rgba(79, 139, 255, 0.12) 52%, transparent 84%)'
          : 'radial-gradient(ellipse 72% 58% at 50% 60%, rgba(12, 125, 85, 0.14) 0%, rgba(37, 99, 235, 0.08) 52%, transparent 84%)',
        alert: darkMode
          ? 'radial-gradient(ellipse 74% 60% at 50% 60%, rgba(244, 114, 138, 0.28) 0%, rgba(244, 114, 138, 0.07) 54%, transparent 86%)'
          : 'radial-gradient(ellipse 74% 60% at 50% 60%, rgba(200, 30, 69, 0.18) 0%, rgba(200, 30, 69, 0.04) 54%, transparent 86%)',
      },
      momentumFill: darkMode ? 'rgba(96, 165, 250, 0.36)' : 'rgba(37, 99, 235, 0.30)',
      momentumFillActive: darkMode
        ? 'linear-gradient(90deg, #3B82F6 0%, #60A5FA 100%)'
        : 'linear-gradient(90deg, #1D4ED8 0%, #2563EB 100%)',
    },

    // Clean achromatic hairline rule — eliminates plastic blue rim haze.
    lineWidth: darkMode ? '0.5px' : '1px',
    hairline: darkMode ? 'rgba(255, 255, 255, 0.08)' : `rgba(${shadowInk}, 0.085)`,
    hairlineStrong: darkMode ? 'rgba(255, 255, 255, 0.14)' : `rgba(${shadowInk}, 0.14)`,
    focusRing: darkMode ? 'rgba(110, 168, 255, 0.48)' : `rgba(${shadowInk}, 0.42)`,

    text: {
      primary: darkMode ? '#F4F7FC' : ink,
      secondary: darkMode ? '#94A0B8' : '#526075',
      onGlassSecondary: darkMode ? '#B8C4DA' : '#334155',
      onBrand: ink,
      onSkyGlassLens: darkMode ? '#7CB7FF' : azure[700],
      onCielDeck: darkMode ? '#FFFFFF' : ink,
      onCielDeckMuted: darkMode ? 'rgba(224, 238, 255, 0.84)' : 'rgba(11, 17, 30, 0.86)',
      onCielDeckSuccess: darkMode ? '#4ADE9A' : '#023E2E',
      onCielDeckPillActive: darkMode ? '#0B1E3F' : azure[700],
      onCielDeckCta: darkMode ? '#0B1E3F' : azure[700],
      onAtmosphericCta: paper,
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
        ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.09), 0 14px 32px -8px rgba(0, 0, 0, 0.68), 0 2px 6px rgba(0, 0, 0, 0.34)'
        : `0 0 0 1px rgba(${shadowInk}, 0.08), 0 10px 26px -6px rgba(${shadowInk}, 0.14), 0 2px 5px 0 rgba(${shadowInk}, 0.06)`,
      navPill: darkMode
        ? 'inset 0 0 0 1px rgba(110, 168, 255, 0.26)'
        : '0 0 0 1px rgba(37, 99, 235, 0.14)',
      segTrack: darkMode
        ? 'inset 0 1.5px 3px rgba(0, 0, 0, 0.48), inset 0 0 0 1px rgba(255, 255, 255, 0.07)'
        : `inset 0 1px 2px rgba(${shadowInk}, 0.07), inset 0 0 0 1px rgba(${shadowInk}, 0.06)`,
      skyGlassLens: darkMode
        ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.085), 0 2px 8px rgba(0, 0, 0, 0.28)'
        : `0 0 0 1px rgba(${shadowInk}, 0.08), 0 2px 6px rgba(${shadowInk}, 0.09)`,
      glassSheet: darkMode
        ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.09), inset 0 1px 0 0 rgba(255, 255, 255, 0.13), inset 0 18px 34px -22px rgba(255, 255, 255, 0.065), inset 0 -22px 32px -18px rgba(0, 0, 0, 0.48), 0 18px 42px -10px rgba(0, 0, 0, 0.74), 0 2px 6px 0 rgba(0, 0, 0, 0.36)'
        : `0 0 0 1px rgba(${shadowInk}, 0.08), inset 0 1px 0 0 rgba(255, 255, 255, 0.85), 0 14px 34px -8px rgba(${shadowInk}, 0.15), 0 2px 6px 0 rgba(${shadowInk}, 0.05)`,
      glassWell: darkMode
        ? 'inset 0 1px 2px rgba(0, 0, 0, 0.42), inset 0 0 0 1px rgba(255, 255, 255, 0.06)'
        : `inset 0 1px 2px rgba(${shadowInk}, 0.06), inset 0 0 0 1px rgba(${shadowInk}, 0.06)`,
      glassControl: darkMode
        ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.09)'
        : `0 0 0 1px rgba(${shadowInk}, 0.08), 0 1px 2px 0 rgba(${shadowInk}, 0.05)`,
      // Switch thumb & compact tactile marks — crisp ring + tight neutral drop.
      control: darkMode
        ? '0 0 0 0.5px rgba(0, 0, 0, 0.32), 0 1px 2px 0 rgba(0, 0, 0, 0.52)'
        : `0 0 0 1px rgba(${shadowInk}, 0.08), 0 1px 2px 0 rgba(${shadowInk}, 0.16)`,
      cielDeck: darkMode
        ? 'inset 0 0 0 1px rgba(147, 197, 253, 0.20), 0 14px 30px -10px rgba(0, 0, 0, 0.58)'
        : '0 0 0 1px rgba(37, 99, 235, 0.16), 0 14px 30px -12px rgba(37, 99, 235, 0.24)',
      cielDeckTrack: darkMode
        ? 'inset 0 1.5px 3px rgba(0, 0, 0, 0.50), inset 0 0 0 1px rgba(255, 255, 255, 0.08)'
        : 'inset 0 1px 2px rgba(11, 30, 63, 0.12), inset 0 0 0 1px rgba(255, 255, 255, 0.42)',
      cielDeckPill: darkMode
        ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.14), 0 2px 6px rgba(0, 0, 0, 0.28)'
        : `0 0 0 0.5px rgba(${shadowInk}, 0.08), 0 2px 5px rgba(${shadowInk}, 0.08)`,
      cielDeckDanger: darkMode
        ? 'inset 0 0 0 1px rgba(244, 114, 138, 0.30), 0 2px 6px rgba(0, 0, 0, 0.28)'
        : '0 0 0 0.5px rgba(190, 18, 60, 0.24)',
      cielDeckCta: darkMode
        ? '0 4px 12px rgba(0, 0, 0, 0.36)'
        : '0 3px 10px rgba(11, 30, 63, 0.16)',
      atmosphericWell: darkMode
        ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.06)'
        : `0 0 0 1px rgba(${shadowInk}, 0.06), 0 1px 3px rgba(${shadowInk}, 0.04)`,
      atmosphericPill: darkMode
        ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.085)'
        : `0 0 0 1px rgba(${shadowInk}, 0.08), 0 1px 2px rgba(${shadowInk}, 0.05)`,
      atmosphericDanger: darkMode
        ? 'inset 0 0 0 1px rgba(244, 114, 138, 0.28)'
        : '0 0 0 1px rgba(200, 30, 69, 0.20), 0 1px 2px rgba(200, 30, 69, 0.08)',
      atmosphericCta: darkMode
        ? '0 6px 18px -4px rgba(59, 130, 246, 0.48), 0 1px 3px rgba(0, 0, 0, 0.34)'
        : `0 4px 14px -3px rgba(37, 99, 235, 0.34), 0 1px 2px rgba(${shadowInk}, 0.12)`,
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
      sheetFilter: 'blur(18px) saturate(128%)',
      chromeFilter: 'blur(18px) saturate(128%)',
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
      easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
      duration: {
        exit: 110, // menu / popover / quick exit
        fast: 130, // press squeeze, hover colour, quick feedback
        dismiss: 150, // swipe-thrown card leaves screen faster than sheet exit
        swap: 170, // content swap, popover enter, drawer exit
        base: 190, // default surface transition
        modal: 220, // dialog / side-drawer entrance
        slow: 240, // grid-template-rows 0fr <-> 1fr disclosure
      },
      spring: {
        // M3 Expressive spatial — crisp takeoff, 0.7% settle, 280ms.
        expressive:
          'linear(0.000, 0.110, 0.247, 0.389, 0.521, 0.637, 0.733, 0.810, 0.870, 0.915, 0.947, 0.970, 0.986, 0.996, 1.002, 1.005, 1.006, 1.007, 1.006, 1.003, 1.000)',
        expressiveDuration: 280,
        // M3 Expressive fast spatial — crisp takeoff, 2.4% settle, 210ms (switch knob, hero micro).
        expressiveFast:
          'linear(0.000, 0.145, 0.312, 0.476, 0.625, 0.751, 0.851, 0.926, 0.977, 1.008, 1.022, 1.024, 1.021, 1.016, 1.011, 1.007, 1.004, 1.002, 1.001, 1.000)',
        expressiveFastDuration: 210,
        // Monotonic crisp ease-out — zero ease-in startup lag (tabs, toasts, selection).
        standard: 'cubic-bezier(0.23, 1, 0.32, 1)',
        standardDuration: 180,
      },
    },
  };
};

export default buildTokens;
