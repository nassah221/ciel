import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Box, useTheme } from '@mui/material';
import { sessionActions } from '../../store';

const MODES = [
  { id: 'demo', label: 'Demo data' },
  { id: 'worst', label: 'Worst case' },
  { id: 'empty', label: 'Empty' },
];

const VEHICLE_STATES = [
  { id: 'off', label: 'ACC Off', ignition: false, speedKnots: 0, power: 12.6 },
  { id: 'idle', label: 'ACC On · Idle', ignition: true, speedKnots: 0, power: 14.1 },
  { id: 'driving', label: 'ACC On · 48 km/h', ignition: true, speedKnots: 25.92, power: 14.2 },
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
  const dispatch = useDispatch();
  const user = useSelector((state) => state.session.user);
  const positions = useSelector((state) => state.session.positions);
  const selectedDeviceId = useSelector((state) => state.devices.selectedId);
  const isDark = theme.palette.mode === 'dark';
  const [mode] = useState(readUrlMode);
  const [collapsed, setCollapsed] = useState(false);

  const activeDeviceId = selectedDeviceId ?? Object.keys(positions || {})[0];
  const activePosition = activeDeviceId != null ? positions?.[activeDeviceId] : null;
  const activeVehicleState = !activePosition
    ? null
    : !activePosition.attributes?.ignition
      ? 'off'
      : (activePosition.speed || 0) <= 0.5
        ? 'idle'
        : 'driving';

  const applyVehicleState = (preset) => {
    if (!activePosition) return;
    const nowIso = new Date().toISOString();
    dispatch(
      sessionActions.updatePositions([
        {
          ...activePosition,
          id: (activePosition.id || 100) + 1,
          speed: preset.speedKnots,
          fixTime: nowIso,
          deviceTime: nowIso,
          serverTime: nowIso,
          attributes: {
            ...(activePosition.attributes || {}),
            ignition: preset.ignition,
            power: preset.power,
            motion: preset.speedKnots > 0,
          },
        },
      ]),
    );
  };

  const toggleDarkMode = async () => {
    if (!user) return;
    const nextDark = !isDark;
    const optimisticUser = {
      ...user,
      attributes: { ...(user.attributes || {}), darkMode: nextDark },
    };
    dispatch(sessionActions.updateUser(optimisticUser));
    try {
      const response = await fetch(`api/users/${user.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(optimisticUser),
      });
      if (response.ok) {
        dispatch(sessionActions.updateUser(await response.json()));
      }
    } catch {
      // keep optimistic Redux update when mock/network offline
    }
  };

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
      sx={{
        position: 'fixed',
        top: 64,
        left: 12,
        zIndex: 1200,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: '6px',
        fontFamily: 'inherit',
        pointerEvents: 'none',
      }}
    >
      <Box
        data-testid="dev-data-mode-toggle"
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '3px',
          padding: '3px',
          borderRadius: '999px',
          backgroundColor: tok.surface.glass,
          backdropFilter: 'blur(12px)',
          boxShadow: tok.shadow.card,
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
              component="span"
              aria-hidden="true"
              sx={{
                width: '1px',
                height: 14,
                mx: '2px',
                backgroundColor: tok.hairlineStrong,
                flexShrink: 0,
              }}
            />
            <Box
              component="button"
              type="button"
              data-testid="dev-theme-toggle"
              aria-label={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
              onClick={toggleDarkMode}
              sx={{
                appearance: 'none',
                border: 'none',
                borderRadius: '999px',
                padding: '4px 9px',
                fontFamily: 'inherit',
                fontSize: '0.6875rem',
                lineHeight: '14px',
                fontWeight: 650,
                cursor: 'pointer',
                backgroundColor: tok.accent.soft,
                color: tok.accent.onGlassText,
                boxShadow: tok.shadow.badge,
                whiteSpace: 'nowrap',
              }}
            >
              {isDark ? 'Light' : 'Dark'}
            </Box>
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

      {!collapsed && activePosition && (
        <Box
          data-testid="dev-vehicle-state-toggle"
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '3px',
            padding: '3px',
            borderRadius: '999px',
            backgroundColor: tok.surface.glass,
            backdropFilter: 'blur(12px)',
            boxShadow: tok.shadow.card,
            pointerEvents: 'auto',
          }}
        >
          {VEHICLE_STATES.map((item) => {
            const active = item.id === activeVehicleState;
            const activeColor = item.id === 'off' ? tok.text.primary : tok.emerald.text;
            return (
              <Box
                key={item.id}
                component="button"
                type="button"
                data-testid={`dev-acc-${item.id}`}
                aria-pressed={active}
                onClick={() => applyVehicleState(item)}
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
                  color: active ? activeColor : tok.text.secondary,
                  boxShadow: active ? tok.shadow.button : 'none',
                  whiteSpace: 'nowrap',
                  transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}, background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                  '&:active': { transform: tok.press.button },
                }}
              >
                {item.label}
              </Box>
            );
          })}
        </Box>
      )}
    </Box>
  );
};

export default DevDataModeToggle;
