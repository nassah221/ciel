import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import dayjs from 'dayjs';
import { Box, Collapse, IconButton, Typography, useTheme } from '@mui/material';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import LinkOffRoundedIcon from '@mui/icons-material/LinkOffRounded';
import QrCode2RoundedIcon from '@mui/icons-material/QrCode2Rounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import { QRCode } from 'react-qr-code';

import CielSheet from './CielSheet';
import LiquidSegmentedBar from './LiquidSegmentedBar';
import fetchOrThrow from '../util/fetchOrThrow';
import { triggerHaptic } from '../util/haptics';
import { messagesActions } from '../../store';

const DURATION_PRESETS = [
  { key: '1h', label: '1h', amount: 1, unit: 'hour' },
  { key: '4h', label: '4h', amount: 4, unit: 'hour' },
  { key: '24h', label: '24h', amount: 24, unit: 'hour' },
  { key: '7d', label: '7d', amount: 7, unit: 'day' },
];

const DEFAULT_PRESET_KEY = '4h';
const STORAGE_PREFIX = 'ciel.liveShare.v1';

const getStorageKey = (userId, deviceId) => `${STORAGE_PREFIX}.${userId ?? 'anon'}.${deviceId}`;

const isValidPresetKey = (key) => DURATION_PRESETS.some((p) => p.key === key);

const buildShareUrl = (token) =>
  token ? `${document.baseURI}?token=${encodeURIComponent(token)}` : '';

const readSavedLink = (userId, deviceId) => {
  if (!deviceId || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId, deviceId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.url || !parsed?.key || !parsed?.expiresAt) return null;
    if (Number(parsed.expiresAt) <= Date.now() + 60_000) {
      window.localStorage.removeItem(getStorageKey(userId, deviceId));
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

const writeSavedLink = (userId, deviceId, entry) => {
  if (!deviceId || typeof window === 'undefined') return;
  try {
    if (!entry) {
      window.localStorage.removeItem(getStorageKey(userId, deviceId));
    } else {
      window.localStorage.setItem(getStorageKey(userId, deviceId), JSON.stringify(entry));
    }
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
};

const formatExpiryLabel = (expiresAt) => {
  const target = dayjs(expiresAt);
  if (!target.isValid()) return '';
  return target.isSame(dayjs(), 'day')
    ? `Expires ${target.format('h:mm A')}`
    : `Expires ${target.format('ddd, h:mm A')}`;
};

const HIT_44 = {
  position: 'relative',
  '&::after': {
    content: '""',
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: 'translate(-50%, -50%)',
    width: 'max(100%, 44px)',
    height: 'max(100%, 44px)',
  },
};

const LiveShareSheet = ({ open, onClose, deviceId, device }) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const dark = theme.palette.mode === 'dark';
  const ease = tok.motion.easing;
  const fast = tok.motion.duration.fast;
  const dispatch = useDispatch();
  const currentUser = useSelector((state) => state.session.user);

  const [presetKey, setPresetKey] = useState(DEFAULT_PRESET_KEY);
  const [activeLink, setActiveLink] = useState(null);
  const [hydrating, setHydrating] = useState(false);
  const [busyAction, setBusyAction] = useState(''); // '' | 'create' | 'update' | 'recreate' | 'revoke'
  const [actionError, setActionError] = useState('');
  const [qrOpen, setQrOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const copiedTimerRef = useRef(null);
  const abortRef = useRef(null);
  const hydrateAbortRef = useRef(null);

  useEffect(
    () => () => {
      clearTimeout(copiedTimerRef.current);
      abortRef.current?.abort();
      hydrateAbortRef.current?.abort();
    },
    [],
  );

  // Hydrate immediately from localStorage for zero-flash open, then reconcile
  // with the server so active links sync across devices and reloads.
  useEffect(() => {
    if (!open || !deviceId) {
      abortRef.current?.abort();
      hydrateAbortRef.current?.abort();
      return;
    }

    const saved = readSavedLink(currentUser?.id, deviceId);
    setActiveLink(saved);
    setPresetKey(saved && isValidPresetKey(saved.key) ? saved.key : DEFAULT_PRESET_KEY);
    setQrOpen(false);
    setCopied(false);
    setActionError('');
    setBusyAction('');

    hydrateAbortRef.current?.abort();
    const controller = new AbortController();
    hydrateAbortRef.current = controller;
    setHydrating(true);

    fetch(`api/ciel/share/device/${deviceId}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) return null;
        return res.json();
      })
      .then((data) => {
        if (!data || controller.signal.aborted) return;
        if (!data.active) {
          setActiveLink(null);
          writeSavedLink(currentUser?.id, deviceId, null);
          return;
        }
        const resolvedKey = isValidPresetKey(data.key)
          ? data.key
          : saved?.key && isValidPresetKey(saved.key)
            ? saved.key
            : DEFAULT_PRESET_KEY;
        const url = data.token ? buildShareUrl(data.token) : saved?.url || '';
        const nextLink = {
          key: resolvedKey,
          url,
          expiresAt: data.expiresAt || saved?.expiresAt || null,
          serverActive: true,
        };
        setActiveLink(nextLink);
        setPresetKey(resolvedKey);
        if (url && nextLink.expiresAt) {
          writeSavedLink(currentUser?.id, deviceId, nextLink);
        }
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        // Sidecar unavailable (e.g., standalone Traccar) — keep localStorage state.
      })
      .finally(() => {
        if (hydrateAbortRef.current === controller) {
          setHydrating(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [open, deviceId, currentUser?.id]);

  const mintOrReplace = useCallback(
    async (key, { replace = false, action = 'create' } = {}) => {
      if (!deviceId) return;
      const preset = DURATION_PRESETS.find((p) => p.key === key) || DURATION_PRESETS[1];
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setBusyAction(action);
      setActionError('');
      try {
        const expirationDay = dayjs().add(preset.amount, preset.unit);
        const expirationTime = expirationDay.toISOString();

        let nextLink = null;

        // Primary path: Ciel share lifecycle API (supports non-admin update/recreate/revoke).
        const sidecarRes = await fetch(`api/ciel/share/device/${deviceId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            expiration: expirationTime,
            key: preset.key,
            replace,
          }),
          signal: controller.signal,
        });

        if (sidecarRes.status !== 404 && sidecarRes.status !== 502 && sidecarRes.status !== 503) {
          const payload = await sidecarRes.json().catch(() => ({}));
          if (!sidecarRes.ok) {
            throw new Error(payload?.error || `HTTP ${sidecarRes.status}`);
          }
          const url = buildShareUrl(payload?.token);
          if (!url) throw new Error('Empty share token');
          const resolvedKey = isValidPresetKey(payload?.key) ? payload.key : preset.key;
          nextLink = {
            key: resolvedKey,
            url,
            expiresAt: payload?.expiresAt || expirationDay.valueOf(),
            serverActive: true,
          };
        } else {
          // Fallback path: direct Traccar API (standalone Traccar without Ciel sidecar).
          const postShare = () =>
            fetch('api/share/device', {
              method: 'POST',
              body: new URLSearchParams({
                deviceId: String(deviceId),
                expiration: expirationTime,
              }),
              signal: controller.signal,
            });

          let response = await postShare();
          if (response.status === 409 && currentUser?.administrator) {
            const shareEmail =
              currentUser?.email && device?.uniqueId
                ? `${currentUser.email}:${device.uniqueId}`
                : null;
            const usersRes = await fetchOrThrow('api/users?excludeAttributes=true', {
              signal: controller.signal,
            });
            const users = await usersRes.json();
            const existing = Array.isArray(users)
              ? users.find(
                  (u) =>
                    u?.temporary &&
                    ((shareEmail && u.email === shareEmail) ||
                      (device?.uniqueId &&
                        typeof u.email === 'string' &&
                        u.email.endsWith(`:${device.uniqueId}`))),
                )
              : null;
            if (existing?.id != null) {
              await fetchOrThrow(`api/users/${existing.id}`, {
                method: 'DELETE',
                signal: controller.signal,
              });
              response = await postShare();
            }
          }
          if (!response.ok) {
            const text = (await response.text()).trim();
            throw new Error(
              response.status === 409
                ? 'An active share link already exists for this vehicle until it expires'
                : text || `HTTP ${response.status}`,
            );
          }
          const token = (await response.text()).trim();
          if (!token) throw new Error('Empty share token');
          nextLink = {
            key: preset.key,
            url: buildShareUrl(token),
            expiresAt: expirationDay.valueOf(),
            serverActive: true,
          };
        }

        setActiveLink(nextLink);
        setPresetKey(nextLink.key);
        writeSavedLink(currentUser?.id, deviceId, nextLink);
        setCopied(false);
        triggerHaptic('confirm');
        dispatch(
          messagesActions.push({
            message:
              action === 'update'
                ? `Updated to ${preset.label} live link`
                : action === 'recreate'
                  ? `New ${preset.label} live link ready`
                  : `${preset.label} live link ready`,
            severity: 'success',
          }),
        );
      } catch (err) {
        if (err?.name === 'AbortError') return;
        const msg = err?.message || 'Unable to update live share link';
        setActionError(msg);
        dispatch(messagesActions.push({ message: msg, severity: 'error' }));
      } finally {
        if (abortRef.current === controller) {
          setBusyAction('');
        }
      }
    },
    [
      deviceId,
      device?.uniqueId,
      currentUser?.id,
      currentUser?.email,
      currentUser?.administrator,
      dispatch,
    ],
  );

  const handleRevoke = useCallback(async () => {
    if (!deviceId) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setBusyAction('revoke');
    setActionError('');
    try {
      const res = await fetch(`api/ciel/share/device/${deviceId}`, {
        method: 'DELETE',
        signal: controller.signal,
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload?.error || `HTTP ${res.status}`);
      }
      setActiveLink(null);
      setQrOpen(false);
      setCopied(false);
      writeSavedLink(currentUser?.id, deviceId, null);
      triggerHaptic('confirm');
      dispatch(
        messagesActions.push({
          message: 'Live sharing stopped',
          severity: 'info',
        }),
      );
    } catch (err) {
      if (err?.name === 'AbortError') return;
      const msg = err?.message || 'Unable to stop live sharing';
      setActionError(msg);
      dispatch(messagesActions.push({ message: msg, severity: 'error' }));
    } finally {
      if (abortRef.current === controller) {
        setBusyAction('');
      }
    }
  }, [deviceId, currentUser?.id, dispatch]);

  const activeIndex = Math.max(
    0,
    DURATION_PRESETS.findIndex((p) => p.key === presetKey),
  );
  const selectedPreset = DURATION_PRESETS[activeIndex] || DURATION_PRESETS[1];
  const hasActiveLink = Boolean(activeLink && (activeLink.url || activeLink.serverActive));
  const hasActiveUrl = Boolean(activeLink?.url);
  const isViewingActivePreset = hasActiveUrl && activeLink.key === presetKey;
  const isChangingDuration = hasActiveLink && activeLink.key !== presetKey;
  const isOrphanServerLink = Boolean(activeLink?.serverActive && !activeLink?.url);
  const activeExpiryLabel =
    hasActiveLink && activeLink?.expiresAt ? formatExpiryLabel(activeLink.expiresAt) : '';
  const isBusy = Boolean(busyAction);

  const segmentItems = useMemo(
    () =>
      DURATION_PRESETS.map((preset) => ({
        key: preset.key,
        label: preset.label,
        testId: `share-preset-${preset.key}`,
      })),
    [],
  );

  const handleCopy = async () => {
    if (!activeLink?.url) return;
    try {
      await navigator.clipboard?.writeText(activeLink.url);
      triggerHaptic('confirm');
      setCopied(true);
      clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => setCopied(false), 1400);
      dispatch(
        messagesActions.push({
          message: `Copied ${activeLink.key} live link`,
          severity: 'success',
        }),
      );
    } catch {
      dispatch(messagesActions.push({ message: 'Clipboard unavailable', severity: 'error' }));
    }
  };

  const handlePrimaryAction = async () => {
    if (isBusy) return;
    if (isViewingActivePreset) {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          triggerHaptic('confirm');
          await navigator.share({
            title: device?.name ? `${device.name} · Live Location` : 'Live Location',
            url: activeLink.url,
          });
          return;
        } catch (err) {
          if (err?.name === 'AbortError') return;
        }
      }
      await handleCopy();
      return;
    }
    if (isOrphanServerLink) {
      await mintOrReplace(presetKey, { replace: true, action: 'recreate' });
      return;
    }
    if (isChangingDuration) {
      await mintOrReplace(presetKey, { replace: true, action: 'update' });
      return;
    }
    await mintOrReplace(presetKey, { replace: false, action: 'create' });
  };

  const primaryLabel = useMemo(() => {
    if (busyAction === 'create') return 'Creating…';
    if (busyAction === 'update') return 'Updating…';
    if (busyAction === 'recreate') return 'Refreshing…';
    if (busyAction === 'revoke') return 'Stopping…';
    if (isViewingActivePreset) return `Share ${selectedPreset.label} Link`;
    if (isOrphanServerLink) return `Create New ${selectedPreset.label} Link`;
    if (isChangingDuration) return `Update to ${selectedPreset.label}`;
    if (actionError) return 'Retry Link';
    return `Create ${selectedPreset.label} Link`;
  }, [
    busyAction,
    isViewingActivePreset,
    isOrphanServerLink,
    isChangingDuration,
    actionError,
    selectedPreset.label,
  ]);

  const showShareUtils = isViewingActivePreset && !isBusy;

  return (
    <CielSheet
      open={open}
      onClose={onClose}
      dismissible
      paperTestId="live-share-sheet"
      paperSx={{
        m: '0 16px',
        p: 0,
        width: 'min(380px, calc(100vw - 32px))',
        maxWidth: 'min(380px, calc(100vw - 32px))',
        boxSizing: 'border-box',
        fontVariantNumeric: 'tabular-nums',
        transition: `transform ${tok.motion.duration.modal}ms ${ease}`,
        '.MuiDialog-container[style*="opacity: 0"] &': {
          transform: 'scale(0.95)',
          transition: `transform ${tok.motion.duration.exit}ms ${ease}`,
        },
        '@media (prefers-reduced-motion: reduce)': {
          transition: 'none',
        },
      }}
    >
      <Box sx={{ px: 2.25, py: 2, boxSizing: 'border-box' }}>
        {/* Header */}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 1.5,
            mb: 1.75,
          }}
        >
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.85 }}>
              <Typography
                sx={{
                  fontWeight: 800,
                  fontSize: '1.05rem',
                  lineHeight: 1.2,
                  letterSpacing: '-0.02em',
                  color: tok.text.primary,
                }}
              >
                Share Live Link
              </Typography>
              {hasActiveLink && (
                <Box
                  data-testid="live-share-badge"
                  sx={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    px: '7px',
                    py: '2px',
                    borderRadius: '999px',
                    backgroundColor: tok.emerald.soft,
                    border: `1px solid ${tok.emerald.border}`,
                    color: tok.emerald.text,
                    fontSize: '0.64rem',
                    fontWeight: 800,
                    lineHeight: 1.2,
                    letterSpacing: '0.01em',
                  }}
                >
                  <Box
                    sx={{
                      width: 5,
                      height: 5,
                      borderRadius: '999px',
                      backgroundColor: 'currentColor',
                    }}
                  />
                  Live
                </Box>
              )}
            </Box>
            <Typography
              noWrap
              data-testid="live-share-subtitle"
              sx={{
                mt: 0.25,
                fontSize: '0.74rem',
                lineHeight: 1.35,
                color: tok.text.secondary,
                fontWeight: 500,
              }}
            >
              {activeExpiryLabel
                ? `${device?.name || 'Vehicle'} · ${activeExpiryLabel}`
                : hydrating
                  ? `${device?.name || 'Vehicle'} · Checking…`
                  : device?.name || 'Vehicle'}
            </Typography>
          </Box>

          <IconButton
            size="small"
            aria-label="Close"
            onClick={onClose}
            sx={{
              color: tok.text.secondary,
              mt: '-4px',
              mr: '-8px',
              position: 'relative',
              transition: `transform ${fast}ms ${ease}, color ${fast}ms ${ease}, background-color ${fast}ms ${ease}`,
              '@media (hover: hover) and (pointer: fine)': {
                '&:hover': {
                  color: tok.text.primary,
                  backgroundColor: tok.surface.hoverSoft,
                },
              },
              '&:active': { transform: tok.press.icon },
              '&::after': { content: '""', position: 'absolute', inset: -8 },
              '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
            }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Box>

        {/* Duration LiquidSegmentedBar */}
        <Box sx={{ mb: 1.5 }}>
          <LiquidSegmentedBar
            items={segmentItems}
            activeIndex={activeIndex}
            onSelect={(item) => {
              if (item?.key && !isBusy) {
                setPresetKey(item.key);
                setActionError('');
                if (item.key !== activeLink?.key) {
                  setQrOpen(false);
                }
              }
            }}
            ariaLabel="Link duration"
            testId="live-share-duration-bar"
            height={36}
            fontSize="0.78rem"
          />
        </Box>

        {/* Contextual hint when updating duration or recovering an orphan link */}
        {(isChangingDuration || isOrphanServerLink) && !actionError && (
          <Typography
            data-testid="live-share-hint"
            sx={{
              mb: 1.25,
              fontSize: '0.72rem',
              lineHeight: 1.35,
              color: tok.text.secondary,
              fontWeight: 500,
            }}
          >
            {isOrphanServerLink
              ? 'Active from another session. Create a new link to replace it, or stop sharing.'
              : `Updating replaces the current ${activeLink?.key || ''} link.`}
          </Typography>
        )}

        {/* Inline QR drawer */}
        <Collapse in={qrOpen && isViewingActivePreset} unmountOnExit>
          <Box
            data-testid="live-share-qr"
            sx={{
              display: 'flex',
              justifyContent: 'center',
              p: 1.5,
              mb: 1.5,
              borderRadius: '12px',
              backgroundColor: tok.surface.well,
            }}
          >
            <Box
              sx={{
                display: 'inline-flex',
                p: '10px',
                borderRadius: '8px',
                backgroundColor: dark ? tok.text.primary : tok.surface.deck,
              }}
            >
              <QRCode
                value={activeLink?.url || ' '}
                size={132}
                title="Live location QR code"
                bgColor="transparent"
                fgColor={dark ? tok.surface.page : tok.text.primary}
              />
            </Box>
          </Box>
        </Collapse>

        {/* Inline error */}
        {actionError && !isBusy && (
          <Typography
            data-testid="live-share-error"
            sx={{
              mb: 1.25,
              fontSize: '0.72rem',
              lineHeight: 1.35,
              color: tok.crimson.text,
              fontWeight: 600,
            }}
          >
            {actionError}
          </Typography>
        )}

        {/* Primary CTA + Copy & QR pills when viewing active link */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Box
            component="button"
            type="button"
            data-testid="live-share-cta"
            disabled={isBusy}
            onClick={handlePrimaryAction}
            sx={{
              ...HIT_44,
              appearance: 'none',
              flex: 1,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 0.75,
              height: 38,
              px: 2.25,
              borderRadius: '999px',
              border: 'none',
              backgroundColor: isBusy ? tok.control.disabledBg : tok.accent.solid,
              color: isBusy ? tok.control.disabledText : tok.accent.onSolid,
              boxShadow: isBusy ? 'none' : tok.shadow.primary,
              fontFamily: 'inherit',
              fontSize: '0.84rem',
              fontWeight: 800,
              fontVariantNumeric: 'tabular-nums',
              cursor: isBusy ? 'not-allowed' : 'pointer',
              transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, color ${fast}ms ${ease}`,
              '&:active:not(:disabled)': { transform: tok.press.button },
              '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
            }}
          >
            <ShareRoundedIcon sx={{ fontSize: 16 }} />
            <span>{primaryLabel}</span>
          </Box>

          {showShareUtils && (
            <>
              <Box
                component="button"
                type="button"
                data-testid="live-share-copy"
                aria-label="Copy live link"
                onClick={handleCopy}
                sx={{
                  ...HIT_44,
                  appearance: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 38,
                  height: 38,
                  p: 0,
                  flexShrink: 0,
                  borderRadius: '999px',
                  border: copied ? `1px solid ${tok.emerald.border}` : 'none',
                  backgroundColor: copied ? tok.emerald.soft : tok.control.fill,
                  color: copied ? tok.emerald.text : tok.text.primary,
                  boxShadow: copied ? 'none' : tok.shadow.button,
                  cursor: 'pointer',
                  transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, color ${fast}ms ${ease}`,
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover': {
                      backgroundColor: copied ? tok.emerald.softHover : tok.control.fillHover,
                    },
                  },
                  '&:active': { transform: tok.press.icon },
                  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
                }}
              >
                {copied ? (
                  <CheckRoundedIcon sx={{ fontSize: 18 }} />
                ) : (
                  <ContentCopyRoundedIcon sx={{ fontSize: 16 }} />
                )}
              </Box>

              <Box
                component="button"
                type="button"
                data-testid="live-share-qr-toggle"
                aria-label="Toggle QR code"
                aria-expanded={qrOpen}
                onClick={() => {
                  triggerHaptic('selection');
                  setQrOpen((v) => !v);
                }}
                sx={{
                  ...HIT_44,
                  appearance: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 38,
                  height: 38,
                  p: 0,
                  flexShrink: 0,
                  borderRadius: '999px',
                  border: qrOpen ? `1px solid ${tok.accent.border}` : 'none',
                  backgroundColor: qrOpen ? tok.accent.soft : tok.control.fill,
                  color: qrOpen ? tok.accent.text : tok.text.primary,
                  boxShadow: qrOpen ? 'none' : tok.shadow.button,
                  cursor: 'pointer',
                  transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, color ${fast}ms ${ease}`,
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover': {
                      backgroundColor: qrOpen ? tok.accent.softHover : tok.control.fillHover,
                    },
                  },
                  '&:active': { transform: tok.press.icon },
                  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
                }}
              >
                <QrCode2RoundedIcon sx={{ fontSize: 18 }} />
              </Box>
            </>
          )}
        </Box>

        {/* Secondary lifecycle controls when a link is active */}
        <Collapse in={hasActiveLink} unmountOnExit>
          <Box
            data-testid="live-share-manage-row"
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              mt: 1.25,
              pt: 1.25,
              borderTop: `${tok.lineWidth} solid ${tok.hairline}`,
            }}
          >
            {!isOrphanServerLink && (
              <Box
                component="button"
                type="button"
                data-testid="live-share-recreate"
                disabled={isBusy}
                onClick={() => mintOrReplace(presetKey, { replace: true, action: 'recreate' })}
                sx={{
                  ...HIT_44,
                  appearance: 'none',
                  flex: 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 0.6,
                  height: 34,
                  px: 1.5,
                  borderRadius: '999px',
                  border: `${tok.lineWidth} solid ${tok.hairline}`,
                  backgroundColor: tok.control.fill,
                  color: tok.text.primary,
                  fontFamily: 'inherit',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  cursor: isBusy ? 'not-allowed' : 'pointer',
                  opacity: isBusy ? 0.55 : 1,
                  transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, opacity ${fast}ms ${ease}`,
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover:not(:disabled)': {
                      backgroundColor: tok.control.fillHover,
                    },
                  },
                  '&:active:not(:disabled)': { transform: tok.press.button },
                  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
                }}
              >
                <RefreshRoundedIcon sx={{ fontSize: 15 }} />
                <span>New link</span>
              </Box>
            )}

            <Box
              component="button"
              type="button"
              data-testid="live-share-revoke"
              disabled={isBusy}
              onClick={handleRevoke}
              sx={{
                ...HIT_44,
                appearance: 'none',
                flex: 1,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 0.6,
                height: 34,
                px: 1.5,
                borderRadius: '999px',
                border: `1px solid ${tok.crimson.border}`,
                backgroundColor: tok.crimson.soft,
                color: tok.crimson.text,
                fontFamily: 'inherit',
                fontSize: '0.76rem',
                fontWeight: 700,
                cursor: isBusy ? 'not-allowed' : 'pointer',
                opacity: isBusy ? 0.55 : 1,
                transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, opacity ${fast}ms ${ease}`,
                '@media (hover: hover) and (pointer: fine)': {
                  '&:hover:not(:disabled)': {
                    backgroundColor: tok.crimson.softHover || tok.crimson.soft,
                  },
                },
                '&:active:not(:disabled)': { transform: tok.press.button },
                '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
              }}
            >
              <LinkOffRoundedIcon sx={{ fontSize: 15 }} />
              <span>Stop sharing</span>
            </Box>
          </Box>
        </Collapse>
      </Box>
    </CielSheet>
  );
};

export default LiveShareSheet;
