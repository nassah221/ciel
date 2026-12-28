import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import dayjs from 'dayjs';
import { Box, IconButton, Switch, Typography, useTheme } from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';

import CielSheet from './CielSheet';
import { devicesActions, messagesActions } from '../../store';
import {
  computeDistanceSinceLastFillKm,
  getDeviceGpsOdometerKm,
  getFuelLedger,
  saveRefuelEntry,
  updateRefuelEntry,
} from '../util/fuelLedger';

const QUICK_AMOUNTS = [1000, 2000, 3000, 5000];
const ODO_MODE_STORAGE_KEY = 'ciel.fuelOdoMode';

const readSavedOdoMode = () => {
  try {
    return window.localStorage.getItem(ODO_MODE_STORAGE_KEY) === 'trip' ? 'trip' : 'total';
  } catch {
    return 'total';
  }
};

const sanitizeDecimal = (raw) => {
  const cleaned = String(raw || '').replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  return parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
};

const blurActiveInput = () => {
  if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
    const tag = document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') {
      document.activeElement.blur();
    }
  }
};

/**
 * 5-second At-the-Pump "Log Refuel" dialog.
 *
 * Compact, zero-scroll mobile layout that focuses the Total field on open with
 * `preventScroll: true` (opening the decimal keypad without scroll-jump), tracks
 * `window.visualViewport` via compositor-only `translate3d` so the dialog glides
 * smoothly above the IME, and keeps 1-tap quick PKR presets plus an inline
 * odometer disclosure inside one recessed well.
 */
const FuelLogSheet = ({
  open,
  onClose,
  device,
  position,
  pendingItem = null,
  editEntry = null,
}) => {
  const isEditing = Boolean(editEntry);
  const theme = useTheme();
  const tok = theme.tokens;
  const ease = tok.motion.easing;
  const imeEase = 'cubic-bezier(0.32, 0.72, 0, 1)';
  const fast = tok.motion.duration.fast;
  const baseMs = tok.motion.duration.base;
  const dispatch = useDispatch();

  const ledger = useMemo(() => getFuelLedger(device), [device]);
  const currentGpsOdo = useMemo(() => getDeviceGpsOdometerKm(position), [position]);
  const distanceSinceLastKm = useMemo(
    () =>
      editEntry
        ? Number.isFinite(Number(editEntry.distanceKm)) && Number(editEntry.distanceKm) > 0
          ? Number(editEntry.distanceKm)
          : null
        : computeDistanceSinceLastFillKm(ledger, currentGpsOdo, pendingItem),
    [editEntry, ledger, currentGpsOdo, pendingItem],
  );

  const [stationName, setStationName] = useState('');
  const [entryDate, setEntryDate] = useState('');
  const [totalPkr, setTotalPkr] = useState('');
  const [liters, setLiters] = useState('');
  const [ratePerLiter, setRatePerLiter] = useState(String(ledger.lastPricePerLiter));
  const [editingRate, setEditingRate] = useState(false);
  const [fullTank, setFullTank] = useState(true);
  const [showOdo, setShowOdo] = useState(false);
  const [odoMode, setOdoMode] = useState(readSavedOdoMode);
  const [dashOdo, setDashOdo] = useState('');
  const [saving, setSaving] = useState(false);
  const paperRef = useRef(null);
  const pkrInputRef = useRef(null);
  const openRef = useRef(open);
  openRef.current = open;

  const attachPkrInput = useCallback((node) => {
    pkrInputRef.current = node;
    if (node && openRef.current && document.activeElement !== node) {
      node.focus({ preventScroll: true });
    }
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    if (pkrInputRef.current && document.activeElement !== pkrInputRef.current) {
      pkrInputRef.current.focus({ preventScroll: true });
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (editEntry) {
      setStationName(editEntry.stationName || '');
      setEntryDate(editEntry.loggedAt ? dayjs(editEntry.loggedAt).format('YYYY-MM-DD') : '');
      setTotalPkr(editEntry.totalPkr != null ? String(editEntry.totalPkr) : '');
      setLiters(editEntry.liters != null ? String(editEntry.liters) : '');
      setRatePerLiter(
        editEntry.pricePerLiter != null
          ? String(editEntry.pricePerLiter)
          : String(ledger.lastPricePerLiter),
      );
      setEditingRate(false);
      setFullTank(editEntry.fullTank !== false);
      const isTrip =
        editEntry.distanceSource === 'trip' &&
        editEntry.distanceKm != null &&
        Number(editEntry.distanceKm) > 0;
      const hasDash = editEntry.dashOdometerKm != null && editEntry.dashOdometerKm !== '';
      setOdoMode(isTrip ? 'trip' : hasDash ? 'total' : readSavedOdoMode());
      setShowOdo(isTrip || hasDash);
      setDashOdo(
        isTrip ? String(editEntry.distanceKm) : hasDash ? String(editEntry.dashOdometerKm) : '',
      );
      setSaving(false);
      return;
    }
    setStationName(pendingItem?.stationName || '');
    setEntryDate('');
    setTotalPkr('');
    setLiters('');
    setRatePerLiter(String(ledger.lastPricePerLiter));
    setEditingRate(false);
    setFullTank(true);
    setOdoMode(readSavedOdoMode());
    setShowOdo(false);
    setDashOdo('');
    setSaving(false);
  }, [open, pendingItem, editEntry, ledger.lastPricePerLiter]);

  const numericPkr = parseFloat(totalPkr);
  const numericLiters = parseFloat(liters);
  const numericRate = parseFloat(ratePerLiter);

  const handlePkrChange = (raw) => {
    const val = sanitizeDecimal(raw);
    setTotalPkr(val);
    const pkr = parseFloat(val);
    const rate = parseFloat(ratePerLiter);
    if (Number.isFinite(pkr) && pkr > 0 && Number.isFinite(rate) && rate > 0) {
      setLiters((pkr / rate).toFixed(2));
    } else if (!val) {
      setLiters('');
    }
  };

  const handleLitersChange = (raw) => {
    const val = sanitizeDecimal(raw);
    setLiters(val);
    const lit = parseFloat(val);
    const pkr = parseFloat(totalPkr);
    const rate = parseFloat(ratePerLiter);
    if (Number.isFinite(lit) && lit > 0 && Number.isFinite(pkr) && pkr > 0) {
      setRatePerLiter((pkr / lit).toFixed(1));
    } else if (Number.isFinite(lit) && lit > 0 && Number.isFinite(rate) && rate > 0 && !totalPkr) {
      setTotalPkr(String(Math.round(lit * rate)));
    }
  };

  const handleRateChange = (raw) => {
    const val = sanitizeDecimal(raw);
    setRatePerLiter(val);
    const rate = parseFloat(val);
    const pkr = parseFloat(totalPkr);
    if (Number.isFinite(rate) && rate > 0 && Number.isFinite(pkr) && pkr > 0) {
      setLiters((pkr / rate).toFixed(2));
    }
  };

  const handleBlurOnEnter = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.currentTarget.blur();
    }
  };

  const handleOdoModeChange = (nextMode) => {
    setOdoMode(nextMode);
    setDashOdo('');
    try {
      window.localStorage.setItem(ODO_MODE_STORAGE_KEY, nextMode);
    } catch {
      // Ignore storage errors (private mode / quota).
    }
  };

  const numericOdo = parseFloat(dashOdo);
  const effectiveDistanceKm =
    showOdo && odoMode === 'trip' && Number.isFinite(numericOdo) && numericOdo > 0
      ? numericOdo
      : distanceSinceLastKm;

  const liveKmPerLiter =
    fullTank &&
    Number.isFinite(effectiveDistanceKm) &&
    effectiveDistanceKm > 0 &&
    Number.isFinite(numericLiters) &&
    numericLiters > 0
      ? (effectiveDistanceKm / numericLiters).toFixed(1)
      : null;

  const canSave =
    !saving &&
    Boolean(device) &&
    Number.isFinite(numericPkr) &&
    numericPkr > 0 &&
    Number.isFinite(numericLiters) &&
    numericLiters > 0;

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      let updated;
      const hasOdoInput =
        showOdo && dashOdo.trim() !== '' && Number.isFinite(numericOdo) && numericOdo > 0;
      const odoPayload =
        hasOdoInput && odoMode === 'trip'
          ? { dashOdometerKm: null, distanceKmOverride: numericOdo, distanceSource: 'trip' }
          : {
              dashOdometerKm: hasOdoInput ? numericOdo : null,
              distanceKmOverride: null,
              distanceSource: null,
            };
      if (isEditing) {
        // Preserve original time-of-day when user changes only the calendar date.
        let nextLoggedAt = editEntry.loggedAt;
        if (entryDate && dayjs(entryDate, 'YYYY-MM-DD').isValid()) {
          const orig = editEntry.loggedAt ? dayjs(editEntry.loggedAt) : dayjs();
          const picked = dayjs(entryDate);
          nextLoggedAt = picked
            .hour(orig.hour())
            .minute(orig.minute())
            .second(orig.second())
            .toISOString();
        }
        updated = await updateRefuelEntry({
          device,
          entryId: editEntry.id,
          stationName: stationName || editEntry.stationName || 'Fuel Refill',
          totalPkr: numericPkr,
          liters: numericLiters,
          pricePerLiter: Number.isFinite(numericRate) && numericRate > 0 ? numericRate : undefined,
          fullTank,
          ...odoPayload,
          loggedAt: nextLoggedAt,
        });
      } else {
        updated = await saveRefuelEntry({
          device,
          position,
          pendingItem,
          stationName: stationName || pendingItem?.stationName || 'Fuel Refill',
          totalPkr: numericPkr,
          liters: numericLiters,
          pricePerLiter: Number.isFinite(numericRate) && numericRate > 0 ? numericRate : undefined,
          fullTank,
          ...odoPayload,
        });
      }
      dispatch(devicesActions.update([updated]));
      dispatch(
        messagesActions.push({
          message: isEditing
            ? liveKmPerLiter
              ? `Refuel updated · ${liveKmPerLiter} km/L`
              : 'Refuel entry updated'
            : liveKmPerLiter
              ? `Refuel saved · ${liveKmPerLiter} km/L`
              : 'Refuel saved to Garage',
          severity: 'success',
        }),
      );
      onClose?.();
    } catch (err) {
      dispatch(
        messagesActions.push({
          message: err?.message || 'Failed to save refuel',
          severity: 'error',
        }),
      );
      setSaving(false);
    }
  };

  const subtitleParts = [
    pendingItem ? pendingItem.stationName || 'Fuel Stop' : device?.name || 'Vehicle',
    isEditing && editEntry?.loggedAt
      ? dayjs(editEntry.loggedAt).format('MMM D, h:mm A')
      : pendingItem?.detectedAt
        ? dayjs(pendingItem.detectedAt).format('h:mm A')
        : null,
    distanceSinceLastKm !== null ? `${distanceSinceLastKm.toFixed(1)} km` : null,
  ].filter(Boolean);

  const inputShellSx = {
    display: 'flex',
    alignItems: 'center',
    height: 44,
    px: 1.35,
    borderRadius: '12px',
    backgroundColor: tok.surface.input,
    border: `1px solid ${tok.hairline}`,
    transition: `border-color ${fast}ms ${ease}, background-color ${fast}ms ${ease}`,
    '&:focus-within': {
      backgroundColor: tok.surface.inputFocus,
      borderColor: tok.focusRing,
    },
  };

  const rawInputSx = {
    width: '100%',
    minWidth: 0,
    flex: 1,
    border: 'none',
    outline: 'none',
    background: 'transparent',
    color: tok.text.primary,
    fontFamily: 'inherit',
    fontSize: '1.0625rem',
    fontWeight: 700,
    fontVariantNumeric: 'tabular-nums',
    letterSpacing: '-0.01em',
  };

  const labelSx = {
    display: 'block',
    mb: 0.45,
    fontSize: '0.68rem',
    fontWeight: 600,
    color: tok.text.secondary,
  };

  return (
    <CielSheet
      open={open}
      onClose={saving ? undefined : onClose}
      paperRef={paperRef}
      imeSafe
      imeResetKey={showOdo}
      paperTestId="fuel-log-sheet"
      containerSx={{
        display: 'flex',
        alignItems: { xs: 'flex-start', sm: 'center' },
        justifyContent: 'center',
        height: '100%',
        pt: { xs: 'max(20px, calc(var(--safe-top, 0px) + 14px))', sm: '16px' },
        pb: '12px',
        boxSizing: 'border-box',
        overflow: 'hidden',
      }}
      paperSx={{
        m: '0 16px',
        p: 0,
        width: 'min(400px, calc(100vw - 32px))',
        maxWidth: 'min(400px, calc(100vw - 32px))',
        maxHeight: 'calc(100% - 8px)',
        overflowY: 'auto',
        overscrollBehavior: 'contain',
        boxSizing: 'border-box',
        fontVariantNumeric: 'tabular-nums',
        translate: '0px 0px',
        willChange: 'transform, translate',
        transition: `transform ${tok.motion.duration.modal}ms ${ease}, translate 260ms ${imeEase}`,
        '.MuiDialog-container[style*="opacity: 0"] &': {
          transform: 'scale(0.95)',
          transition: `transform ${tok.motion.duration.exit}ms ${ease}, translate 200ms ${imeEase}`,
        },
        '@media (prefers-reduced-motion: reduce)': {
          transition: 'none',
        },
      }}
    >
      <Box sx={{ px: 2.25, py: 2, boxSizing: 'border-box' }}>
        {/* Header: Clean Title + Single-Line Subtitle */}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 1.5,
            mb: 1.5,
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
              {isEditing ? 'Edit Refuel' : 'Log Refuel'}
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
              {subtitleParts.join(' · ')}
            </Typography>
          </Box>

          <IconButton
            size="small"
            aria-label="Close"
            onClick={onClose}
            disabled={saving}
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

        {/* Station Name (+ Date in Edit mode) */}
        {!pendingItem && (
          <Box
            sx={{
              display: isEditing ? 'grid' : 'block',
              gridTemplateColumns: isEditing ? 'minmax(0, 1fr) 134px' : undefined,
              gap: isEditing ? 1 : 0,
              mb: 1.25,
            }}
          >
            <Box sx={{ minWidth: 0 }}>
              <Typography component="label" htmlFor="fuel-station-input" sx={labelSx}>
                Station
              </Typography>
              <Box sx={{ ...inputShellSx, height: 40 }}>
                <Box
                  id="fuel-station-input"
                  data-testid="fuel-station-input"
                  component="input"
                  type="text"
                  enterKeyHint="done"
                  placeholder="e.g. Tauheed Commercial Station, PSO Clifton"
                  value={stationName}
                  onChange={(e) => setStationName(e.target.value)}
                  onKeyDown={handleBlurOnEnter}
                  sx={{ ...rawInputSx, fontSize: '1rem', fontWeight: 600 }}
                />
              </Box>
            </Box>
            {isEditing && (
              <Box sx={{ minWidth: 0 }}>
                <Typography component="label" htmlFor="fuel-date-input" sx={labelSx}>
                  Date
                </Typography>
                <Box sx={{ ...inputShellSx, height: 40, px: 1 }}>
                  <Box
                    id="fuel-date-input"
                    data-testid="fuel-date-input"
                    component="input"
                    type="date"
                    max={dayjs().format('YYYY-MM-DD')}
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    sx={{
                      ...rawInputSx,
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      colorScheme: theme.palette.mode,
                    }}
                  />
                </Box>
              </Box>
            )}
          </Box>
        )}

        {/* Primary 2-Column Instrument Inputs (Default focus without scroll-jump) */}
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
            gap: 1.25,
            mb: 1,
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography component="label" htmlFor="fuel-pkr-field" sx={labelSx}>
              Total
            </Typography>
            <Box sx={inputShellSx}>
              <Typography
                sx={{
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: tok.text.secondary,
                  mr: 0.75,
                  userSelect: 'none',
                }}
              >
                Rs
              </Typography>
              <Box
                id="fuel-pkr-field"
                ref={attachPkrInput}
                component="input"
                size={1}
                type="text"
                inputMode="decimal"
                enterKeyHint="done"
                placeholder="5,000"
                data-testid="fuel-pkr-input"
                value={totalPkr}
                onChange={(e) => handlePkrChange(e.target.value)}
                onKeyDown={handleBlurOnEnter}
                sx={rawInputSx}
              />
            </Box>
          </Box>

          <Box sx={{ minWidth: 0 }}>
            <Typography component="label" htmlFor="fuel-liters-field" sx={labelSx}>
              Volume
            </Typography>
            <Box sx={inputShellSx}>
              <Box
                id="fuel-liters-field"
                component="input"
                size={1}
                type="text"
                inputMode="decimal"
                enterKeyHint="done"
                placeholder="18.18"
                data-testid="fuel-liters-input"
                value={liters}
                onChange={(e) => handleLitersChange(e.target.value)}
                onKeyDown={handleBlurOnEnter}
                sx={rawInputSx}
              />
              <Typography
                sx={{
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: tok.text.secondary,
                  ml: 0.75,
                  userSelect: 'none',
                }}
              >
                L
              </Typography>
            </Box>
          </Box>
        </Box>

        {/* 1-Tap Quick PKR Presets */}
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 0.85, mb: 1.25 }}>
          {QUICK_AMOUNTS.map((amt) => {
            const selected = numericPkr === amt;
            return (
              <Box
                key={amt}
                component="button"
                type="button"
                onClick={() => {
                  handlePkrChange(String(amt));
                  blurActiveInput();
                }}
                sx={{
                  position: 'relative',
                  height: 32,
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: selected ? tok.accent.soft : tok.surface.well,
                  color: selected ? tok.accent.text : tok.text.secondary,
                  boxShadow: selected ? tok.shadow.badge : 'none',
                  fontFamily: 'inherit',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, color ${fast}ms ${ease}`,
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover': {
                      backgroundColor: selected ? tok.accent.softHover : tok.surface.hover,
                    },
                  },
                  '&:active': { transform: tok.press.button },
                  '&::after': {
                    content: '""',
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    height: 'max(100%, 44px)',
                  },
                }}
              >
                Rs {amt / 1000}k
              </Box>
            );
          })}
        </Box>

        {/* Rate Readback + Live Efficiency Preview */}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
            mb: 1.25,
            minHeight: 26,
          }}
        >
          {editingRate ? (
            <Box sx={{ ...inputShellSx, height: 32, width: 136, px: 1 }}>
              <Typography sx={{ fontSize: '0.72rem', color: tok.text.secondary, mr: 0.5 }}>
                Rs
              </Typography>
              <Box
                component="input"
                autoFocus
                type="text"
                inputMode="decimal"
                enterKeyHint="done"
                value={ratePerLiter}
                onChange={(e) => handleRateChange(e.target.value)}
                onBlur={() => setEditingRate(false)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') setEditingRate(false);
                }}
                sx={{ ...rawInputSx, fontSize: '0.84rem' }}
              />
              <Typography sx={{ fontSize: '0.72rem', color: tok.text.secondary, ml: 0.4 }}>
                /L
              </Typography>
            </Box>
          ) : (
            <Box
              component="button"
              type="button"
              onClick={() => setEditingRate(true)}
              sx={{
                border: 'none',
                background: 'transparent',
                p: 0,
                cursor: 'pointer',
                fontFamily: 'inherit',
                fontSize: '0.75rem',
                color: tok.text.secondary,
                transition: `opacity ${fast}ms ${ease}`,
                '@media (hover: hover) and (pointer: fine)': {
                  '&:hover': { opacity: 0.85 },
                },
              }}
            >
              Rs.{' '}
              <Box component="span" sx={{ color: tok.text.primary, fontWeight: 700 }}>
                {Number.isFinite(numericRate) ? numericRate.toFixed(1) : '—'}
              </Box>{' '}
              / L ·{' '}
              <Box component="span" sx={{ color: tok.accent.text, fontWeight: 600 }}>
                Change
              </Box>
            </Box>
          )}

          {liveKmPerLiter && (
            <Box
              data-testid="fuel-live-efficiency"
              sx={{
                px: 1,
                py: 0.25,
                borderRadius: '8px',
                backgroundColor: tok.emerald.soft,
                color: tok.emerald.text,
                fontSize: '0.74rem',
                fontWeight: 800,
              }}
            >
              {liveKmPerLiter} km/L
            </Box>
          )}
        </Box>

        {/* Single Compact Well: Full Tank + Inline Odometer Disclosure */}
        <Box
          sx={{
            borderRadius: '12px',
            backgroundColor: tok.surface.well,
            px: 1.5,
            py: 0.85,
            mb: 1.75,
          }}
        >
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0 }}>
              <Typography sx={{ fontSize: '0.82rem', fontWeight: 700, color: tok.text.primary }}>
                Full tank
              </Typography>
              <Box
                component="button"
                type="button"
                data-testid="fuel-odo-toggle"
                onClick={() => setShowOdo((prev) => !prev)}
                sx={{
                  position: 'relative',
                  border: 'none',
                  background: 'transparent',
                  p: 0,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  fontSize: '0.74rem',
                  fontWeight: 600,
                  color: tok.accent.text,
                  transition: `opacity ${fast}ms ${ease}`,
                  '&::after': {
                    content: '""',
                    position: 'absolute',
                    left: -6,
                    right: -6,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    height: 44,
                  },
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover': { opacity: 0.82 },
                  },
                  '&:active': { transform: tok.press.button },
                }}
              >
                {showOdo ? '− Odometer' : '+ Odometer'}
              </Box>
            </Box>
            <Switch
              size="small"
              checked={fullTank}
              onChange={(e) => setFullTank(e.target.checked)}
              slotProps={{ input: { 'aria-label': 'Full tank' } }}
            />
          </Box>

          <Box
            sx={{
              display: 'grid',
              gridTemplateRows: showOdo ? '1fr' : '0fr',
              transition: `grid-template-rows ${baseMs}ms ${ease}`,
            }}
          >
            <Box sx={{ overflow: 'hidden', minHeight: 0 }}>
              <Box sx={{ pt: 1 }}>
                <Box
                  role="tablist"
                  aria-label="Odometer input mode"
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 0.5,
                    p: 0.35,
                    mb: 0.85,
                    borderRadius: '10px',
                    backgroundColor: tok.surface.input,
                  }}
                >
                  {[
                    { id: 'trip', label: 'Trip A' },
                    { id: 'total', label: 'Total ODO' },
                  ].map((opt) => {
                    const active = odoMode === opt.id;
                    return (
                      <Box
                        key={opt.id}
                        component="button"
                        type="button"
                        role="tab"
                        aria-selected={active}
                        data-testid={`fuel-odo-mode-${opt.id}`}
                        onClick={() => handleOdoModeChange(opt.id)}
                        sx={{
                          height: 28,
                          borderRadius: '7px',
                          border: 'none',
                          backgroundColor: active ? tok.accent.soft : 'transparent',
                          color: active ? tok.accent.text : tok.text.secondary,
                          boxShadow: active ? tok.shadow.badge : 'none',
                          fontFamily: 'inherit',
                          fontSize: '0.73rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          transition: `background-color ${fast}ms ${ease}, color ${fast}ms ${ease}`,
                        }}
                      >
                        {opt.label}
                      </Box>
                    );
                  })}
                </Box>
                <Box sx={{ ...inputShellSx, height: 38 }}>
                  <Box
                    id="fuel-odo-field"
                    component="input"
                    type="text"
                    inputMode="decimal"
                    enterKeyHint="done"
                    placeholder={
                      odoMode === 'trip'
                        ? 'Distance since last fill'
                        : 'Total odometer (e.g. 48535)'
                    }
                    value={dashOdo}
                    onChange={(e) => setDashOdo(sanitizeDecimal(e.target.value))}
                    onKeyDown={handleBlurOnEnter}
                    sx={{ ...rawInputSx, fontSize: '1rem', fontWeight: 600 }}
                  />
                  <Typography sx={{ fontSize: '0.74rem', color: tok.text.secondary, ml: 0.75 }}>
                    km
                  </Typography>
                </Box>
              </Box>
            </Box>
          </Box>
        </Box>

        {/* Footer Actions */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
          <Box
            component="button"
            type="button"
            data-testid="fuel-cancel-btn"
            disabled={saving}
            onClick={onClose}
            sx={{
              position: 'relative',
              flex: '0 0 auto',
              minWidth: 96,
              height: 38,
              px: 2,
              borderRadius: '999px',
              border: 'none',
              backgroundColor: tok.control.fill,
              color: tok.text.secondary,
              boxShadow: tok.shadow.button,
              fontFamily: 'inherit',
              fontSize: '0.82rem',
              fontWeight: 700,
              cursor: 'pointer',
              transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}`,
              '@media (hover: hover) and (pointer: fine)': {
                '&:hover:not(:disabled)': {
                  backgroundColor: tok.control.fillHover,
                },
              },
              '&:active:not(:disabled)': { transform: tok.press.button },
              '&::after': {
                content: '""',
                position: 'absolute',
                left: 0,
                right: 0,
                top: '50%',
                transform: 'translateY(-50%)',
                height: 'max(100%, 44px)',
              },
            }}
          >
            Cancel
          </Box>

          <Box
            component="button"
            type="button"
            data-testid="fuel-save-btn"
            disabled={!canSave}
            onClick={handleSave}
            sx={{
              position: 'relative',
              flex: 1,
              height: 38,
              px: 2.5,
              borderRadius: '999px',
              border: 'none',
              backgroundColor: canSave ? tok.accent.solid : tok.control.disabledBg,
              color: canSave ? tok.accent.onSolid : tok.control.disabledText,
              boxShadow: canSave ? tok.shadow.primary : 'none',
              fontFamily: 'inherit',
              fontSize: '0.84rem',
              fontWeight: 800,
              cursor: canSave ? 'pointer' : 'not-allowed',
              transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, color ${fast}ms ${ease}`,
              '&:active:not(:disabled)': { transform: tok.press.button },
              '&::after': {
                content: '""',
                position: 'absolute',
                left: 0,
                right: 0,
                top: '50%',
                transform: 'translateY(-50%)',
                height: 'max(100%, 44px)',
              },
            }}
          >
            {saving ? 'Saving…' : isEditing ? 'Update Refuel' : 'Save Refuel'}
          </Box>
        </Box>
      </Box>
    </CielSheet>
  );
};

export default FuelLogSheet;
