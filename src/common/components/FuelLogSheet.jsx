import { useEffect, useMemo, useState } from 'react';
import { useDispatch } from 'react-redux';
import dayjs from 'dayjs';
import { Box, Collapse, Dialog, IconButton, Switch, Typography, useTheme } from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';

import { devicesActions, messagesActions } from '../../store';
import {
  computeDistanceSinceLastFillKm,
  getDeviceGpsOdometerKm,
  getFuelLedger,
  saveRefuelEntry,
} from '../util/fuelLedger';

const QUICK_AMOUNTS = [1000, 2000, 3000, 5000];

const sanitizeDecimal = (raw) => {
  const cleaned = String(raw || '').replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  return parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
};

/**
 * 5-second At-the-Pump "Log Refuel" dialog.
 *
 * Crafted with tactile press feedback (`scale(0.97)`), zero native spinner
 * arrows, clean external micro-labels, 1-tap quick PKR presets, and
 * progressive disclosure for optional dashboard odometer entry.
 */
const FuelLogSheet = ({ open, onClose, device, position, pendingItem = null }) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const ease = tok.motion.easing;
  const fast = tok.motion.duration.fast;
  const dispatch = useDispatch();

  const ledger = useMemo(() => getFuelLedger(device), [device]);
  const currentGpsOdo = useMemo(() => getDeviceGpsOdometerKm(position), [position]);
  const distanceSinceLastKm = useMemo(
    () => computeDistanceSinceLastFillKm(ledger, currentGpsOdo, pendingItem),
    [ledger, currentGpsOdo, pendingItem],
  );

  const [stationName, setStationName] = useState('');
  const [totalPkr, setTotalPkr] = useState('');
  const [liters, setLiters] = useState('');
  const [ratePerLiter, setRatePerLiter] = useState(String(ledger.lastPricePerLiter));
  const [editingRate, setEditingRate] = useState(false);
  const [fullTank, setFullTank] = useState(true);
  const [showOdo, setShowOdo] = useState(false);
  const [dashOdo, setDashOdo] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStationName(pendingItem?.stationName || '');
    setTotalPkr('');
    setLiters('');
    setRatePerLiter(String(ledger.lastPricePerLiter));
    setEditingRate(false);
    setFullTank(true);
    setShowOdo(false);
    setDashOdo('');
    setSaving(false);
  }, [open, pendingItem, ledger.lastPricePerLiter]);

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

  const liveKmPerLiter =
    fullTank &&
    Number.isFinite(distanceSinceLastKm) &&
    distanceSinceLastKm > 0 &&
    Number.isFinite(numericLiters) &&
    numericLiters > 0
      ? (distanceSinceLastKm / numericLiters).toFixed(1)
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
      const updated = await saveRefuelEntry({
        device,
        position,
        pendingItem,
        stationName: stationName || pendingItem?.stationName || 'Fuel Refill',
        totalPkr: numericPkr,
        liters: numericLiters,
        pricePerLiter: Number.isFinite(numericRate) && numericRate > 0 ? numericRate : undefined,
        fullTank,
        dashOdometerKm: dashOdo.trim() !== '' ? Number(dashOdo) : null,
      });
      dispatch(devicesActions.update([updated]));
      dispatch(
        messagesActions.push({
          message: liveKmPerLiter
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
    pendingItem?.detectedAt ? dayjs(pendingItem.detectedAt).format('h:mm A') : null,
    distanceSinceLastKm !== null ? `${distanceSinceLastKm.toFixed(1)} km since last fill` : null,
  ].filter(Boolean);

  const inputShellSx = {
    display: 'flex',
    alignItems: 'center',
    height: 48,
    px: 1.5,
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
    fontSize: '1.125rem',
    fontWeight: 700,
    fontVariantNumeric: 'tabular-nums',
    letterSpacing: '-0.01em',
  };

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      fullWidth
      maxWidth="xs"
      transitionDuration={{ enter: tok.motion.duration.modal, exit: tok.motion.duration.exit }}
      slotProps={{
        paper: {
          'data-testid': 'fuel-log-sheet',
          sx: {
            borderRadius: '24px',
            backgroundColor: tok.surface.sheetGlass,
            backgroundImage: 'none',
            backdropFilter: tok.glass.sheetFilter,
            WebkitBackdropFilter: tok.glass.sheetFilter,
            '@media (prefers-reduced-transparency: reduce)': {
              backgroundColor: tok.surface.deck,
              backdropFilter: 'none',
              WebkitBackdropFilter: 'none',
            },
            '@media (prefers-contrast: more)': {
              backgroundColor: tok.surface.deck,
              backdropFilter: 'none',
              WebkitBackdropFilter: 'none',
              border: tok.glass.contrastBorder,
            },
            boxShadow: tok.shadow.modal,
            border: 'none',
            m: 2,
            p: 0,
            width: 'min(400px, calc(100vw - 32px))',
            maxWidth: 'min(400px, calc(100vw - 32px))',
            overflow: 'hidden',
            boxSizing: 'border-box',
            fontVariantNumeric: 'tabular-nums',
          },
        },
      }}
    >
      <Box sx={{ p: 2.5, boxSizing: 'border-box', overflow: 'hidden' }}>
        {/* Header: Clean Title + Full Unclipped Subtitle */}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 1.5,
            mb: 2.25,
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography
              sx={{
                fontWeight: 800,
                fontSize: '1.125rem',
                lineHeight: 1.25,
                letterSpacing: '-0.02em',
                color: tok.text.primary,
              }}
            >
              Log Refuel
            </Typography>
            <Typography
              sx={{
                mt: 0.4,
                fontSize: '0.78rem',
                lineHeight: 1.4,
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
              mt: '-4.5px',
              mr: '-10px',
              position: 'relative',
              transition: `transform ${fast}ms ${ease}, color ${fast}ms ${ease}`,
              '&:active': { transform: 'scale(0.94)' },
              '&::after': { content: '""', position: 'absolute', inset: -8 },
            }}
          >
            <CloseRoundedIcon fontSize="small" />
          </IconButton>
        </Box>

        {/* Station Name (Manual mode only) */}
        {!pendingItem && (
          <Box sx={{ mb: 1.75 }}>
            <Typography
              component="label"
              htmlFor="fuel-station-input"
              sx={{
                display: 'block',
                mb: 0.6,
                fontSize: '0.7rem',
                fontWeight: 700,
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                color: tok.text.secondary,
              }}
            >
              Station
            </Typography>
            <Box sx={{ ...inputShellSx, height: 42 }}>
              <Box
                id="fuel-station-input"
                component="input"
                type="text"
                placeholder="e.g. Tauheed Commercial Station, PSO Clifton"
                value={stationName}
                onChange={(e) => setStationName(e.target.value)}
                sx={{ ...rawInputSx, fontSize: '0.88rem', fontWeight: 600 }}
              />
            </Box>
          </Box>
        )}

        {/* Primary 2-Column Instrument Inputs (No OS Spinner Arrows) */}
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
            gap: 1.5,
            mb: 1.25,
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography
              component="label"
              htmlFor="fuel-pkr-field"
              sx={{
                display: 'block',
                mb: 0.6,
                fontSize: '0.7rem',
                fontWeight: 700,
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                color: tok.text.secondary,
              }}
            >
              Total
            </Typography>
            <Box sx={inputShellSx}>
              <Typography
                sx={{
                  fontSize: '0.82rem',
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
                component="input"
                autoFocus
                size={1}
                type="text"
                inputMode="decimal"
                placeholder="5,000"
                data-testid="fuel-pkr-input"
                value={totalPkr}
                onChange={(e) => handlePkrChange(e.target.value)}
                sx={rawInputSx}
              />
            </Box>
          </Box>

          <Box sx={{ minWidth: 0 }}>
            <Typography
              component="label"
              htmlFor="fuel-liters-field"
              sx={{
                display: 'block',
                mb: 0.6,
                fontSize: '0.7rem',
                fontWeight: 700,
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                color: tok.text.secondary,
              }}
            >
              Volume
            </Typography>
            <Box sx={inputShellSx}>
              <Box
                id="fuel-liters-field"
                component="input"
                size={1}
                type="text"
                inputMode="decimal"
                placeholder="18.18"
                data-testid="fuel-liters-input"
                value={liters}
                onChange={(e) => handleLitersChange(e.target.value)}
                sx={rawInputSx}
              />
              <Typography
                sx={{
                  fontSize: '0.82rem',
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
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 0.85, mb: 1.5 }}>
          {QUICK_AMOUNTS.map((amt) => {
            const selected = numericPkr === amt;
            return (
              <Box
                key={amt}
                component="button"
                type="button"
                onClick={() => handlePkrChange(String(amt))}
                sx={{
                  position: 'relative',
                  height: 30,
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
                  '&:active': { transform: 'scale(0.96)' },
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
            mb: 2,
            minHeight: 28,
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
                value={ratePerLiter}
                onChange={(e) => handleRateChange(e.target.value)}
                onBlur={() => setEditingRate(false)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') setEditingRate(false);
                }}
                sx={{ ...rawInputSx, fontSize: '0.8rem' }}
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
                fontSize: '0.76rem',
                color: tok.text.secondary,
                transition: `opacity ${fast}ms ${ease}`,
                '&:hover': { opacity: 0.85 },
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
                py: 0.3,
                borderRadius: '8px',
                backgroundColor: tok.emerald.soft,
                color: tok.emerald.text,
                fontSize: '0.76rem',
                fontWeight: 800,
              }}
            >
              {liveKmPerLiter} km/L
            </Box>
          )}
        </Box>

        {/* Full Tank Row + Progressive Disclosure for Optional Odometer */}
        <Box
          sx={{
            borderRadius: '12px',
            backgroundColor: tok.surface.well,
            px: 1.5,
            py: 1,
            mb: 1.25,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
          }}
        >
          <Box>
            <Typography sx={{ fontSize: '0.84rem', fontWeight: 700, color: tok.text.primary }}>
              Full tank
            </Typography>
            <Typography sx={{ fontSize: '0.7rem', color: tok.text.secondary }}>
              Calculates exact km/L from last fill
            </Typography>
          </Box>
          <Switch
            checked={fullTank}
            onChange={(e) => setFullTank(e.target.checked)}
            slotProps={{ input: { 'aria-label': 'Full tank' } }}
          />
        </Box>

        {!showOdo ? (
          <Box sx={{ mb: 2.25 }}>
            <Box
              component="button"
              type="button"
              onClick={() => setShowOdo(true)}
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.5,
                border: 'none',
                background: 'transparent',
                p: 0,
                cursor: 'pointer',
                fontFamily: 'inherit',
                fontSize: '0.76rem',
                fontWeight: 600,
                color: tok.text.secondary,
                transition: `color ${fast}ms ${ease}`,
                '&:hover': { color: tok.text.primary },
              }}
            >
              <AddRoundedIcon sx={{ fontSize: 15, ml: '-3px' }} />
              Add dashboard odometer / Trip A
            </Box>
          </Box>
        ) : (
          <Collapse in={showOdo}>
            <Box sx={{ mb: 2.25 }}>
              <Typography
                component="label"
                htmlFor="fuel-odo-field"
                sx={{
                  display: 'block',
                  mb: 0.6,
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  color: tok.text.secondary,
                }}
              >
                Dashboard Odo / Trip A
              </Typography>
              <Box sx={{ ...inputShellSx, height: 42 }}>
                <Box
                  id="fuel-odo-field"
                  component="input"
                  type="text"
                  inputMode="decimal"
                  placeholder="e.g. 64,820"
                  value={dashOdo}
                  onChange={(e) => setDashOdo(sanitizeDecimal(e.target.value))}
                  sx={{ ...rawInputSx, fontSize: '0.92rem' }}
                />
                <Typography sx={{ fontSize: '0.76rem', color: tok.text.secondary, ml: 0.75 }}>
                  km
                </Typography>
              </Box>
            </Box>
          </Collapse>
        )}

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
              minWidth: 100,
              height: 40,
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
              '&:active:not(:disabled)': { transform: 'scale(0.97)' },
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
              height: 40,
              px: 2.5,
              borderRadius: '999px',
              border: 'none',
              backgroundColor: canSave ? tok.accent.solid : tok.control.disabledBg,
              color: canSave ? tok.accent.onSolid : tok.control.disabledText,
              boxShadow: canSave ? tok.shadow.primary : 'none',
              fontFamily: 'inherit',
              fontSize: '0.85rem',
              fontWeight: 800,
              cursor: canSave ? 'pointer' : 'not-allowed',
              transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, color ${fast}ms ${ease}`,
              '&:active:not(:disabled)': { transform: 'scale(0.97)' },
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
            {saving ? 'Saving…' : 'Save Refuel'}
          </Box>
        </Box>
      </Box>
    </Dialog>
  );
};

export default FuelLogSheet;
