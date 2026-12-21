/**
 * Publish design-system CSS custom properties onto `:root` from the active MUI
 * theme (`theme.tokens` + `theme.dimensions`) so static stylesheets (e.g.
 * `public/styles.css` for MapLibre controls) and React/MUI components share one
 * synchronized token spine across dark, light, reduced-transparency, and high-contrast modes.
 */
export const syncThemeCssVars = (theme) => {
  if (typeof document === 'undefined' || !theme?.tokens) return;
  const tok = theme.tokens;
  const dims = theme.dimensions || {};
  const isDark = theme.palette?.mode === 'dark';
  const root = document.documentElement.style;

  root.setProperty('--ciel-page-bg', tok.surface.page);
  root.setProperty('--ciel-deck-bg', tok.surface.deck);
  root.setProperty('--ciel-raised-bg', tok.surface.raised);

  root.setProperty('--ciel-glass-sheet-bg', tok.surface.sheetGlass);
  root.setProperty('--ciel-glass-nav-bg', tok.surface.navGlass);
  root.setProperty('--ciel-glass-header-bg', tok.surface.headerGlass);
  root.setProperty('--ciel-glass-sheen', tok.surface.glassSheen);
  root.setProperty('--ciel-glass-blur-sheet', tok.glass.sheetFilter);
  root.setProperty('--ciel-glass-blur-chrome', tok.glass.chromeFilter);
  root.setProperty('--ciel-glass-shadow-sheet', tok.shadow.glassSheet);
  root.setProperty('--ciel-glass-shadow-nav', tok.shadow.floatingNav);
  root.setProperty('--ciel-glass-shadow-modal', tok.shadow.modal);
  root.setProperty('--ciel-glass-contrast-border', tok.glass.contrastBorder);

  root.setProperty('--ciel-line-width', tok.lineWidth);
  root.setProperty('--ciel-hairline', tok.hairline);
  root.setProperty('--ciel-text-primary', tok.text.primary);
  root.setProperty('--ciel-text-secondary', tok.text.secondary);
  root.setProperty('--ciel-text-on-glass-secondary', tok.text.onGlassSecondary);

  if (dims.mapControlSize) root.setProperty('--ciel-ctrl-size', dims.mapControlSize);
  if (dims.mapControlRadius) root.setProperty('--ciel-ctrl-radius', dims.mapControlRadius);
  if (dims.mapControlPillRadius) {
    root.setProperty('--ciel-ctrl-pill-radius', dims.mapControlPillRadius);
  }
  root.setProperty('--ciel-ctrl-bg', tok.surface.navGlass);
  root.setProperty(
    '--ciel-ctrl-hover-bg',
    isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(11, 17, 30, 0.05)',
  );
  root.setProperty(
    '--ciel-ctrl-divider',
    `${tok.lineWidth} solid ${isDark ? 'rgba(255, 255, 255, 0.11)' : 'rgba(11, 17, 30, 0.09)'}`,
  );
  root.setProperty('--ciel-ctrl-shadow', tok.shadow.floatingNav);
  root.setProperty('--ciel-ctrl-icon-color', tok.text.primary);
  root.setProperty('--ciel-ctrl-reduced-bg', tok.surface.deck);
  root.setProperty('--ciel-ctrl-reduced-shadow', tok.shadow.card);

  root.setProperty('--ciel-motion-ease', tok.motion.easing);
  root.setProperty('--ciel-motion-fast', `${tok.motion.duration.fast}ms`);
  root.setProperty('--ciel-press-icon', tok.press.icon);

  root.setProperty('--page-max-width', `${tok.layout.pageMaxWidth}px`);
  root.setProperty('--card-gap', tok.layout.cardGap);
  root.setProperty('--card-radius', tok.layout.cardRadius);
};

export default syncThemeCssVars;
