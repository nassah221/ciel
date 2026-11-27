import { useState } from 'react';
import { Box, useTheme } from '@mui/material';

const MODES = [
  { id: 'demo', label: 'Demo data' },
  { id: 'worst', label: 'Worst case' },
  { id: 'empty', label: 'Empty' },
];

const readUrlMode = () => {
  if (typeof window === 'undefined') return 'demo';
  const param = new URLSearchParams(window.location.search).get('data');
  return MODES.some((m) => m.id === param) ? param : 'demo';
};

/**
 * Dev-only `/break-ui` fixture switcher rendered exclusively when `VITE_MOCK_API=1`.
 * Switches `?data=demo|worst|empty` + mock backend dataset cleanly across reloads.
 */
const DevDataModeToggle = () => {
  const theme = useTheme();
  const tok = theme.tokens;
  const [mode] = useState(readUrlMode);
  const [collapsed, setCollapsed] = useState(false);

  const selectMode = async (nextMode) => {
    if (nextMode === mode) return;
    try {
      await fetch('api/__mock_mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: nextMode }),
      });
    } catch {
      // query param still switches mode via Referer on reload
    }
    const url = new URL(window.location.href);
    if (nextMode === 'demo') {
      url.searchParams.delete('data');
    } else {
      url.searchParams.set('data', nextMode);
    }
    window.location.href = url.toString();
  };

  return (
    <Box
      data-testid="dev-data-mode-toggle"
      sx={{
        position: 'fixed',
        top: 64,
        left: 12,
        zIndex: 1200,
        display: 'inline-flex',
        alignItems: 'center',
        gap: '3px',
        padding: '3px',
        borderRadius: '999px',
        backgroundColor: tok.surface.glass,
        backdropFilter: 'blur(12px)',
        boxShadow: tok.shadow.card,
        fontFamily: 'inherit',
        pointerEvents: 'auto',
      }}
    >
      {collapsed ? (
        <Box
          component="button"
          type="button"
          onClick={() => setCollapsed(false)}
          sx={{
            appearance: 'none',
            border: 'none',
            background: 'transparent',
            color: tok.text.secondary,
            fontFamily: 'inherit',
            fontSize: '0.6875rem',
            fontWeight: 700,
            padding: '4px 10px',
            borderRadius: '999px',
            cursor: 'pointer',
          }}
        >
          {`QA: ${MODES.find((m) => m.id === mode)?.label || 'Demo data'}`}
        </Box>
      ) : (
        <>
          {MODES.map((item) => {
            const active = item.id === mode;
            return (
              <Box
                key={item.id}
                component="button"
                type="button"
                data-testid={`dev-data-mode-${item.id}`}
                aria-pressed={active}
                onClick={() => selectMode(item.id)}
                sx={{
                  appearance: 'none',
                  border: 'none',
                  borderRadius: '999px',
                  padding: '4px 9px',
                  fontFamily: 'inherit',
                  fontSize: '0.6875rem',
                  lineHeight: '14px',
                  fontWeight: active ? 700 : 500,
                  cursor: 'pointer',
                  backgroundColor: active ? tok.surface.raised : 'transparent',
                  color: active ? tok.text.primary : tok.text.secondary,
                  boxShadow: active ? tok.shadow.button : 'none',
                  whiteSpace: 'nowrap',
                }}
              >
                {item.label}
              </Box>
            );
          })}
          <Box
            component="button"
            type="button"
            aria-label="Minimize data mode toggle"
            onClick={() => setCollapsed(true)}
            sx={{
              appearance: 'none',
              border: 'none',
              background: 'transparent',
              color: tok.text.secondary,
              fontFamily: 'inherit',
              fontSize: '0.6875rem',
              fontWeight: 700,
              padding: '4px 6px',
              borderRadius: '999px',
              cursor: 'pointer',
            }}
          >
            –
          </Box>
        </>
      )}
    </Box>
  );
};

export default DevDataModeToggle;
