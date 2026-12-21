/**
 * Shared frosted glass surface style helper (`sheet` | `chrome` | `bar` | `card`),
 * centralizing translucent fills, specular sheen, backdrop blur, reduced-transparency
 * solid fallback, and high-contrast borders so individual components never duplicate
 * 18-line media-query blocks.
 */
export const glassSurfaceSx = (
  tok,
  tier = 'sheet',
  {
    sheen = tier !== 'bar',
    shadow,
    reducedBg,
    reducedShadow,
    contrastBorder = tok.glass.contrastBorder,
    borderColor = null,
    useSheetBlur = tier === 'sheet',
  } = {},
) => {
  const fillByTier = {
    sheet: tok.surface.sheetGlass,
    chrome: tok.surface.navGlass,
    bar: tok.surface.headerGlass,
    card: tok.surface.sheetGlass,
  };
  const shadowByTier = {
    sheet: tok.shadow.glassSheet,
    chrome: tok.shadow.floatingNav,
    bar: undefined,
    card: tok.shadow.glassSheet,
  };
  const fallbackBgByTier = {
    sheet: tok.surface.deck,
    chrome: tok.surface.deck,
    bar: tok.surface.page,
    card: tok.surface.deck,
  };

  const resolvedFill = fillByTier[tier] || tok.surface.sheetGlass;
  const resolvedBlur = useSheetBlur ? tok.glass.sheetFilter : tok.glass.chromeFilter;
  const resolvedShadow = shadow !== undefined ? shadow : shadowByTier[tier];
  const resolvedReducedBg = reducedBg || fallbackBgByTier[tier] || tok.surface.deck;

  return {
    backgroundColor: resolvedFill,
    ...(sheen ? { backgroundImage: tok.surface.glassSheen } : { backgroundImage: 'none' }),
    backdropFilter: resolvedBlur,
    WebkitBackdropFilter: resolvedBlur,
    ...(resolvedShadow !== undefined ? { boxShadow: resolvedShadow } : {}),
    ...(borderColor ? { border: `${tok.lineWidth} solid ${borderColor}` } : { border: 'none' }),
    '@media (prefers-reduced-transparency: reduce)': {
      backgroundColor: resolvedReducedBg,
      backgroundImage: 'none',
      backdropFilter: 'none',
      WebkitBackdropFilter: 'none',
      ...(reducedShadow !== undefined ? { boxShadow: reducedShadow } : {}),
    },
    '@media (prefers-contrast: more)': {
      backgroundColor: tier === 'bar' ? tok.surface.page : tok.surface.deck,
      backgroundImage: 'none',
      backdropFilter: 'none',
      WebkitBackdropFilter: 'none',
      border: contrastBorder,
    },
  };
};

export default glassSurfaceSx;
