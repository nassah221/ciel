import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import dayjs from 'dayjs';
import { Box, Collapse, IconButton, Typography, useTheme } from '@mui/material';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import QrCode2RoundedIcon from '@mui/icons-material/QrCode2Rounded';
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
    window.localStorage.setItem(getStorageKey(userId, deviceId), JSON.stringify(entry));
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
  const [minting, setMinting] = useState(false);
  const [mintError, setMintError] = useState('');
  const [qrOpen, setQrOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const copiedTimerRef = useRef(null);
  const activeLinkRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(
    () => () => {
      clearTimeout(copiedTimerRef.current);
      abortRef.current?.abort();
    },
    [],
  );

  // Hydrate any still-valid link from localStorage when opening; never auto-mint
  // on open so Traccar 6.17's single-share-per-device slot is not burned early.
  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      return;
    }
    const saved = readSavedLink(currentUser?.id, deviceId);
    activeLinkRef.current = saved;
    setActiveLink(saved);
    setPresetKey(
      saved && DURATION_PRESETS.some((p) => p.key === saved.key) ? saved.key : DEFAULT_PRESET_KEY,
    );
    setQrOpen(false);
    setCopied(false);
    setMintError('');
  }, [open, deviceId, currentUser?.id]);

  const mintLink = useCallback(
    async (key) => {
      if (!deviceId) return;
      if (
        activeLinkRef.current?.key === key &&
        activeLinkRef.current?.url &&
        Number(activeLinkRef.current.expiresAt) > Date.now() + 60_000
      ) {
        setMintError('');
        return;
      }
      const preset = DURATION_PRESETS.find((p) => p.key === key) || DURATION_PRESETS[1];
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setMinting(true);
      setMintError('');
      try {
        const expirationDay = dayjs().add(preset.amount, preset.unit);
        const expirationTime = expirationDay.toISOString();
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

        // Traccar 6.17+ returns 409 Conflict when a temporary share user already
        // exists for this (user, device). Admins can replace it cleanly and retry.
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
        const url = `${document.baseURI}?token=${encodeURIComponent(token)}`;
        const nextLink = { key, url, expiresAt: expirationDay.valueOf() };
        activeLinkRef.current = nextLink;
        setActiveLink(nextLink);
        writeSavedLink(currentUser?.id, deviceId, nextLink);
        triggerHaptic('confirm');
        dispatch(
          messagesActions.push({
            message: `${preset.label} live link ready`,
            severity: 'success',
          }),
        );
      } catch (err) {
        if (err?.name === 'AbortError') return;
        const msg = err?.message || 'Unable to create live share link';
        setMintError(msg);
        dispatch(
          messagesActions.push({
            message: msg,
            severity: 'error',
          }),
        );
      } finally {
        if (abortRef.current === controller) {
          setMinting(false);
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

  const activeIndex = Math.max(
    0,
    DURATION_PRESETS.findIndex((p) => p.key === presetKey),
  );
  const activePreset = DURATION_PRESETS[activeIndex] || DURATION_PRESETS[1];
  const activeUrl = activeLink?.key === presetKey ? activeLink.url : '';
  const activeExpiryLabel =
    activeLink?.key === presetKey && activeLink?.expiresAt
      ? formatExpiryLabel(activeLink.expiresAt)
      : '';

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
    if (!activeUrl) return;
    try {
      await navigator.clipboard?.writeText(activeUrl);
      triggerHaptic('confirm');
      setCopied(true);
      clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => setCopied(false), 1200);
      dispatch(
        messagesActions.push({
          message: `Copied ${activePreset.label} live link`,
          severity: 'success',
        }),
      );
    } catch {
      dispatch(
        messagesActions.push({
          message: 'Clipboard unavailable',
          severity: 'error',
        }),
      );
    }
  };

  const handlePrimaryAction = async () => {
    if (!activeUrl) {
      await mintLink(presetKey);
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        triggerHaptic('confirm');
        await navigator.share({
          title: device?.name ? `${device.name} · Live Location` : 'Live Location',
          url: activeUrl,
        });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    await handleCopy();
  };

  const canAct = Boolean(activeUrl) && !minting;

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
        {/* Header — matches FuelLogSheet typography & spacing */}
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
            <Typography
              noWrap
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
              transition: `transform ${fast}ms ${ease}, color ${fast}ms ${ease}`,
              '@media (hover: hover) and (pointer: fine)': {
                '&:hover': {
                  color: tok.text.primary,
                  backgroundColor: tok.surface.hoverSoft,
                },
              },
              '&:active': { transform: tok.press.icon },
              '&::after': { content: '""', position: 'absolute', inset: -8 },
            }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Box>

        {/* Duration LiquidSegmentedBar — matches Garage & Trips pill bars */}
        <Box sx={{ mb: 1.75 }}>
          <LiquidSegmentedBar
            items={segmentItems}
            activeIndex={activeIndex}
            onSelect={(item) => {
              if (item?.key) {
                setPresetKey(item.key);
                setMintError('');
              }
            }}
            ariaLabel="Link duration"
            testId="live-share-duration-bar"
            height={36}
            fontSize="0.78rem"
          />
        </Box>

        {/* Optional inline QR drawer */}
        <Collapse in={qrOpen && Boolean(activeUrl)} unmountOnExit>
          <Box
            data-testid="live-share-qr"
            sx={{
              display: 'flex',
              justifyContent: 'center',
              p: 1.5,
              mb: 1.75,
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
                value={activeUrl || ' '}
                size={132}
                title="Live location QR code"
                bgColor="transparent"
                fgColor={dark ? tok.surface.page : tok.text.primary}
              />
            </Box>
          </Box>
        </Collapse>

        {/* Optional inline error reason */}
        {mintError && !minting && (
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
            {mintError}
          </Typography>
        )}

        {/* Stadium Primary CTA + Circular Copy & QR pills — matches FuelLogSheet */}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
          }}
        >
          <Box
            component="button"
            type="button"
            data-testid="live-share-cta"
            disabled={minting}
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
              backgroundColor: minting ? tok.control.disabledBg : tok.accent.solid,
              color: minting ? tok.control.disabledText : tok.accent.onSolid,
              boxShadow: minting ? 'none' : tok.shadow.primary,
              fontFamily: 'inherit',
              fontSize: '0.84rem',
              fontWeight: 800,
              fontVariantNumeric: 'tabular-nums',
              cursor: minting ? 'not-allowed' : 'pointer',
              transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, color ${fast}ms ${ease}`,
              '&:active:not(:disabled)': { transform: tok.press.button },
            }}
          >
            <ShareRoundedIcon sx={{ fontSize: 16 }} />
            <span>
              {minting
                ? 'Creating…'
                : activeUrl
                  ? `Share ${activePreset.label} Link`
                  : mintError
                    ? 'Retry Link'
                    : `Create ${activePreset.label} Link`}
            </span>
          </Box>

          <Box
            component="button"
            type="button"
            data-testid="live-share-copy"
            aria-label="Copy live link"
            disabled={!canAct}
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
              cursor: canAct ? 'pointer' : 'not-allowed',
              opacity: canAct ? 1 : 0.45,
              transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, color ${fast}ms ${ease}`,
              '@media (hover: hover) and (pointer: fine)': {
                '&:hover:not(:disabled)': {
                  backgroundColor: copied ? tok.emerald.softHover : tok.control.fillHover,
                },
              },
              '&:active:not(:disabled)': { transform: tok.press.icon },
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
            disabled={!canAct}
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
              cursor: canAct ? 'pointer' : 'not-allowed',
              opacity: canAct ? 1 : 0.45,
              transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, color ${fast}ms ${ease}`,
              '@media (hover: hover) and (pointer: fine)': {
                '&:hover:not(:disabled)': {
                  backgroundColor: qrOpen ? tok.accent.softHover : tok.control.fillHover,
                },
              },
              '&:active:not(:disabled)': { transform: tok.press.icon },
            }}
          >
            <QrCode2RoundedIcon sx={{ fontSize: 18 }} />
          </Box>
        </Box>
      </Box>
    </CielSheet>
  );
};

export default LiveShareSheet;
