import { useEffect } from 'react';
import { useSelector } from 'react-redux';
import { ThemeProvider, useMediaQuery } from '@mui/material';
import { CacheProvider } from '@emotion/react';
import createCache from '@emotion/cache';
import { prefixer } from 'stylis';
import rtlPlugin from 'stylis-plugin-rtl';
import theme from './common/theme';
import { useLocalization } from './common/components/LocalizationProvider';
import { useAttributePreference } from './common/util/preferences';
import { syncViewportStageTokens } from './common/util/viewportStage';
import { syncThemeCssVars } from './common/theme/cssVars';

const cache = {
  ltr: createCache({
    key: 'muiltr',
    stylisPlugins: [prefixer],
  }),
  rtl: createCache({
    key: 'muirtl',
    stylisPlugins: [prefixer, rtlPlugin],
  }),
};

const AppThemeProvider = ({ children }) => {
  const server = useSelector((state) => state.session.server);
  const { direction } = useLocalization();

  const preferDarkMode = useMediaQuery('(prefers-color-scheme: dark)');
  const darkMode = useAttributePreference('darkMode', preferDarkMode);

  const themeInstance = theme(server, darkMode, direction);
  const pageColor = themeInstance.tokens.surface.page;

  // Keep the browser/PWA chrome (status bar, address bar) on the page surface.
  useEffect(() => {
    const metas = Array.from(document.querySelectorAll('meta[name="theme-color"]'));
    let primaryMeta = metas[0];
    if (!primaryMeta) {
      primaryMeta = document.createElement('meta');
      primaryMeta.setAttribute('name', 'theme-color');
      document.head.appendChild(primaryMeta);
    }
    metas.slice(1).forEach((el) => el.remove());
    primaryMeta.removeAttribute('media');
    primaryMeta.setAttribute('content', pageColor);

    document.documentElement.style.backgroundColor = pageColor;
    document.body.style.backgroundColor = pageColor;
    syncViewportStageTokens(themeInstance);
    syncThemeCssVars(themeInstance);

    // Android WebView/Chrome already insets the viewport below the status bar
    // while still exposing env(safe-area-inset-top), causing double top spacing.
    if (typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)) {
      document.documentElement.style.setProperty('--safe-top', '0px');
    } else {
      document.documentElement.style.removeProperty('--safe-top');
    }
  }, [pageColor, themeInstance]);

  return (
    <CacheProvider value={cache[direction]}>
      <ThemeProvider theme={themeInstance}>{children}</ThemeProvider>
    </CacheProvider>
  );
};

export default AppThemeProvider;
