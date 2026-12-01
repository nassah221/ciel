import { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import { Box, IconButton, Typography, useTheme } from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import LocalGasStationRoundedIcon from '@mui/icons-material/LocalGasStationRounded';

import { devicesActions, messagesActions } from '../../store';
import FuelLogSheet from '../../common/components/FuelLogSheet';
import TelemetryNumber from '../../common/components/TelemetryNumber';
import {
  computeFuelStats,
  deleteRefuelEntry,
  dismissPendingRefuel,
  formatPkrCompact,
  getFuelLedger,
} from '../../common/util/fuelLedger';

const formatPendingTime = (iso) => {
  if (!iso) return '';
  const d = dayjs(iso);
  if (d.isSame(dayjs(), 'day')) return `Today · ${d.format('h:mm A')}`;
  if (d.isSame(dayjs().subtract(1, 'day'), 'day')) return `Yesterday · ${d.format('h:mm A')}`;
  return d.format('MMM D · h:mm A');
};

const GarageTab = ({ device, position }) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const dispatch = useDispatch();

  const ledger = useMemo(() => getFuelLedger(device), [device]);
  const stats = useMemo(() => computeFuelStats(ledger.entries), [ledger.entries]);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [activePending, setActivePending] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [searchParams] = useSearchParams();
  const deepLinkHandledRef = useRef(false);

  // Support notification deep-link `?tab=garage&logRefuel=1` (or `logRefuel=<pendingId>`)
  useEffect(() => {
    if (deepLinkHandledRef.current || !device) return;
    const param = searchParams.get('logRefuel');
    if (!param) return;
    deepLinkHandledRef.current = true;
    const match = ledger.pending.find((p) => p.id === param) || ledger.pending[0] || null;
    setActivePending(match);
    setSheetOpen(true);
  }, [searchParams, device, ledger.pending]);

  const openManualSheet = () => {
    setActivePending(null);
    setSheetOpen(true);
  };

  const openPendingSheet = (item) => {
    setActivePending(item);
    setSheetOpen(true);
  };

  const handleSkipPending = async (item) => {
    if (!device || busyId) return;
    setBusyId(item.id);
    try {
      const updated = await dismissPendingRefuel(device, item);
      dispatch(devicesActions.update([updated]));
    } catch (err) {
      dispatch(
        messagesActions.push({
          message: err?.message || 'Could not skip pending item',
          severity: 'error',
        }),
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteEntry = async (entryId) => {
    if (!device || busyId) return;
    setBusyId(entryId);
    try {
      const updated = await deleteRefuelEntry(device, entryId);
      dispatch(devicesActions.update([updated]));
      dispatch(messagesActions.push({ message: 'Refuel entry removed', severity: 'info' }));
    } catch (err) {
      dispatch(
        messagesActions.push({
          message: err?.message || 'Could not delete entry',
          severity: 'error',
        }),
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Box
      data-testid="garage-tab-panel"
      sx={{ display: 'flex', flexDirection: 'column', gap: 2, fontVariantNumeric: 'tabular-nums' }}
    >
      {/* Top Action Bar */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
        <Box>
          <Typography
            sx={{
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              color: tok.text.secondary,
            }}
          >
            Fuel Ledger
          </Typography>
          <Typography sx={{ fontSize: '0.82rem', color: tok.text.secondary }}>
            {device?.name || 'Vehicle'} · {ledger.entries.length}{' '}
            {ledger.entries.length === 1 ? 'refuel' : 'refuels'} logged
          </Typography>
        </Box>
        <Box
          component="button"
          type="button"
          data-testid="garage-log-refuel-btn"
          onClick={openManualSheet}
          disabled={!device}
          sx={{
            position: 'relative',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.6,
            height: 34,
            px: 1.75,
            borderRadius: '999px',
            border: 'none',
            backgroundColor: tok.accent.solid,
            color: tok.accent.onSolid,
            boxShadow: tok.shadow.primary,
            fontFamily: 'inherit',
            fontSize: '0.78rem',
            fontWeight: 800,
            cursor: device ? 'pointer' : 'not-allowed',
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
          <AddRoundedIcon sx={{ fontSize: 17 }} />
          Log Refuel
        </Box>
      </Box>

      {/* Pending Queue (always visible here until logged or skipped) */}
      {ledger.pending.length > 0 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <Typography
            data-testid="garage-pending-heading"
            sx={{
              fontSize: '0.7rem',
              fontWeight: 800,
              letterSpacing: '0.07em',
              textTransform: 'uppercase',
              color: tok.amber.text,
            }}
          >
            Pending ({ledger.pending.length})
          </Typography>
          {ledger.pending.map((item) => {
            const stoppedMin = item.stoppedDurationSec
              ? Math.max(1, Math.round(item.stoppedDurationSec / 60))
              : null;
            const distText =
              Number.isFinite(Number(item.distanceSinceLastKm)) &&
              Number(item.distanceSinceLastKm) > 0
                ? `+${Number(item.distanceSinceLastKm).toFixed(1)} km frozen`
                : 'GPS odometer frozen';
            return (
              <Box
                key={item.id}
                data-testid="garage-pending-card"
                sx={{
                  p: 1.5,
                  borderRadius: '16px',
                  backgroundColor: tok.surface.deck,
                  boxShadow: `0 0 0 1px ${tok.amber.border}, ${tok.shadow.card}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1.25,
                }}
              >
                <Box
                  sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0, flex: 1 }}
                >
                  <Box
                    sx={{
                      width: 34,
                      height: 34,
                      borderRadius: '10px',
                      backgroundColor: tok.amber.soft,
                      color: tok.amber.text,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <LocalGasStationRoundedIcon sx={{ fontSize: 18 }} />
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography
                      noWrap
                      sx={{ fontSize: '0.84rem', fontWeight: 700, color: tok.text.primary }}
                    >
                      {item.stationName || 'Fuel Stop'} · {formatPendingTime(item.detectedAt)}
                    </Typography>
                    <Typography noWrap sx={{ fontSize: '0.72rem', color: tok.text.secondary }}>
                      {stoppedMin ? `Stopped ${stoppedMin}m · ` : ''}
                      {distText}
                    </Typography>
                  </Box>
                </Box>

                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexShrink: 0 }}>
                  <Box
                    component="button"
                    type="button"
                    data-testid="garage-pending-skip-btn"
                    disabled={busyId === item.id}
                    onClick={() => handleSkipPending(item)}
                    sx={{
                      position: 'relative',
                      height: 30,
                      px: 1.25,
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: tok.control.fill,
                      color: tok.text.secondary,
                      boxShadow: tok.shadow.button,
                      fontFamily: 'inherit',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      cursor: 'pointer',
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
                    Skip
                  </Box>
                  <Box
                    component="button"
                    type="button"
                    data-testid="garage-pending-log-btn"
                    disabled={busyId === item.id}
                    onClick={() => openPendingSheet(item)}
                    sx={{
                      position: 'relative',
                      height: 30,
                      px: 1.5,
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: tok.accent.solid,
                      color: tok.accent.onSolid,
                      boxShadow: tok.shadow.primary,
                      fontFamily: 'inherit',
                      fontSize: '0.74rem',
                      fontWeight: 800,
                      cursor: 'pointer',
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
                    Log
                  </Box>
                </Box>
              </Box>
            );
          })}
        </Box>
      )}

      {/* Recessed 3-Column Summary Well */}
      <Box
        data-testid="garage-summary-well"
        sx={{
          borderRadius: '12px',
          backgroundColor: tok.surface.well,
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          py: 1.4,
        }}
      >
        <Box sx={{ px: 2 }}>
          <Typography
            sx={{
              fontSize: '0.64rem',
              fontWeight: 700,
              letterSpacing: '0.05em',
              color: tok.text.secondary,
            }}
          >
            AVG EFFICIENCY
          </Typography>
          <Typography
            sx={{
              mt: 0.35,
              fontSize: 'clamp(0.95rem, 3.6cqi, 1.15rem)',
              fontWeight: 800,
              color: stats.avgKmPerLiter ? tok.emerald.text : tok.text.secondary,
            }}
          >
            {stats.avgKmPerLiter ? (
              <>
                <TelemetryNumber
                  value={stats.avgKmPerLiter}
                  format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
                />{' '}
                km/L
              </>
            ) : (
              '—'
            )}
          </Typography>
        </Box>

        <Box
          sx={{
            px: 2,
            borderLeft: `${tok.lineWidth} solid ${tok.hairline}`,
          }}
        >
          <Typography
            sx={{
              fontSize: '0.64rem',
              fontWeight: 700,
              letterSpacing: '0.05em',
              color: tok.text.secondary,
            }}
          >
            THIS MONTH
          </Typography>
          <Typography
            sx={{
              mt: 0.35,
              fontSize: 'clamp(0.95rem, 3.6cqi, 1.15rem)',
              fontWeight: 800,
              color: tok.text.primary,
            }}
          >
            {stats.thisMonthPkr > 0 ? formatPkrCompact(stats.thisMonthPkr) : 'Rs. 0'}
          </Typography>
        </Box>

        <Box
          sx={{
            px: 2,
            borderLeft: `${tok.lineWidth} solid ${tok.hairline}`,
          }}
        >
          <Typography
            sx={{
              fontSize: '0.64rem',
              fontWeight: 700,
              letterSpacing: '0.05em',
              color: tok.text.secondary,
            }}
          >
            COST / KM
          </Typography>
          <Typography
            sx={{
              mt: 0.35,
              fontSize: 'clamp(0.95rem, 3.6cqi, 1.15rem)',
              fontWeight: 800,
              color: stats.avgCostPerKm ? tok.accent.text : tok.text.secondary,
            }}
          >
            {stats.avgCostPerKm ? (
              <>
                Rs.{' '}
                <TelemetryNumber value={stats.avgCostPerKm} format={{ maximumFractionDigits: 1 }} />
              </>
            ) : (
              '—'
            )}
          </Typography>
        </Box>
      </Box>

      {/* Recent Refuels Card */}
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        <Typography
          sx={{
            fontSize: '0.7rem',
            fontWeight: 800,
            letterSpacing: '0.07em',
            textTransform: 'uppercase',
            color: tok.text.secondary,
          }}
        >
          Recent Refuels
        </Typography>

        {ledger.entries.length === 0 ? (
          <Box
            sx={{
              p: 3,
              borderRadius: '16px',
              backgroundColor: tok.surface.deck,
              boxShadow: tok.shadow.card,
              textAlign: 'center',
            }}
          >
            <LocalGasStationRoundedIcon
              sx={{ fontSize: 28, color: tok.text.secondary, mb: 0.75 }}
            />
            <Typography sx={{ fontSize: '0.88rem', fontWeight: 700, color: tok.text.primary }}>
              No refuels logged yet
            </Typography>
            <Typography sx={{ fontSize: '0.76rem', color: tok.text.secondary, mt: 0.4 }}>
              Tap Log Refuel now, or stop at any petrol pump — we’ll nudge you right at the pump.
            </Typography>
          </Box>
        ) : (
          <Box
            sx={{
              borderRadius: '16px',
              backgroundColor: tok.surface.deck,
              boxShadow: tok.shadow.card,
              overflow: 'hidden',
            }}
          >
            {ledger.entries.map((entry, idx) => (
              <Box
                key={entry.id}
                data-testid="garage-refuel-row"
                sx={{
                  px: 2,
                  py: 1.35,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1,
                  borderTop: idx > 0 ? `${tok.lineWidth} solid ${tok.hairline}` : 'none',
                }}
              >
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography
                    noWrap
                    sx={{ fontSize: '0.84rem', fontWeight: 700, color: tok.text.primary }}
                  >
                    {entry.stationName || 'Fuel Refill'}
                  </Typography>
                  <Typography
                    noWrap
                    sx={{ fontSize: '0.72rem', color: tok.text.secondary, mt: 0.2 }}
                  >
                    {dayjs(entry.loggedAt).format('MMM D')} · {Number(entry.liters).toFixed(2)} L ·{' '}
                    {entry.fullTank ? 'Full tank' : 'Partial'}
                    {entry.distanceKm ? ` · ${Number(entry.distanceKm).toFixed(0)} km` : ''}
                  </Typography>
                </Box>

                <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
                  <Typography
                    sx={{ fontSize: '0.84rem', fontWeight: 700, color: tok.text.primary }}
                  >
                    Rs. {Math.round(Number(entry.totalPkr) || 0).toLocaleString()}
                  </Typography>
                  <Typography
                    sx={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      color: entry.kmPerLiter ? tok.emerald.text : tok.text.secondary,
                    }}
                  >
                    {entry.kmPerLiter ? `${Number(entry.kmPerLiter).toFixed(1)} km/L` : 'Baseline'}
                  </Typography>
                </Box>

                <IconButton
                  size="small"
                  aria-label="Delete refuel entry"
                  disabled={busyId === entry.id}
                  onClick={() => handleDeleteEntry(entry.id)}
                  sx={{ color: tok.text.secondary, ml: 0.25, mr: '-2px' }}
                >
                  <DeleteOutlineRoundedIcon sx={{ fontSize: 17 }} />
                </IconButton>
              </Box>
            ))}
          </Box>
        )}
      </Box>

      <FuelLogSheet
        open={sheetOpen}
        onClose={() => {
          setSheetOpen(false);
          setActivePending(null);
        }}
        device={device}
        position={position}
        pendingItem={activePending}
      />
    </Box>
  );
};

export default GarageTab;
