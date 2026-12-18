import { useState, useMemo, useEffect } from 'react';
import { Box, Dialog, IconButton, useTheme } from '@mui/material';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import LocalGasStationRoundedIcon from '@mui/icons-material/LocalGasStationRounded';
import TodayRoundedIcon from '@mui/icons-material/TodayRounded';
import dayjs from 'dayjs';
import { makeStyles } from 'tss-react/mui';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const asDay = (iso) => (iso ? dayjs(iso).startOf('day') : null);

const useStyles = makeStyles()((theme) => ({
  headline: {
    fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
    fontWeight: 800,
    letterSpacing: '-0.025em',
    lineHeight: 1.15,
    whiteSpace: 'nowrap',
    color: theme.tokens.text.primary,
  },
  monthLabel: {
    fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
    fontSize: '0.9rem',
    fontWeight: 800,
    letterSpacing: '-0.01em',
    color: theme.tokens.text.primary,
  },
  weekday: {
    fontSize: '0.68rem',
    fontWeight: 700,
    color: theme.tokens.text.secondary,
    opacity: 0.7,
    lineHeight: '28px',
  },
  dayEmpty: {
    width: 38,
    height: 38,
  },
}));

/**
 * M3 date picker.
 *
 * `mode="single"` — one date, `onSelect(isoDate)` fires on tap and the dialog
 * closes itself (ReplayPage, Reports single-day).
 * `mode="range"` — two-tap range with a draft start/end; `onSelectRange(startIso,
 * endIso)` fires from the Apply button (Reports custom period).
 */
const M3DatePickerModal = ({
  open,
  value,
  maxDate,
  onClose,
  onSelect,
  mode = 'single',
  rangeStart,
  rangeEnd,
  onSelectRange,
  refillPreset = null,
}) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const { classes } = useStyles();
  /* One easing curve + one duration (docs §2). */
  const easing = tok.motion.easing;
  const durFast = tok.motion.duration.fast;

  const isRange = mode === 'range';
  const selectedDay = useMemo(
    () => (value ? dayjs(value).startOf('day') : dayjs().startOf('day')),
    [value],
  );
  const startDay = useMemo(() => asDay(rangeStart), [rangeStart]);
  const endDay = useMemo(() => asDay(rangeEnd), [rangeEnd]);
  const maxAllowed = useMemo(
    () => (maxDate ? dayjs(maxDate).startOf('day') : dayjs().startOf('day')),
    [maxDate],
  );
  const today = useMemo(() => dayjs().startOf('day'), []);

  const [viewMonth, setViewMonth] = useState(() =>
    (isRange ? startDay || today : selectedDay).startOf('month'),
  );
  const [draftStart, setDraftStart] = useState(() => (isRange ? startDay : null));
  const [draftEnd, setDraftEnd] = useState(() => (isRange ? endDay : null));

  useEffect(() => {
    if (!open) return;
    if (mode !== 'range') {
      setViewMonth(selectedDay.startOf('month'));
      return;
    }
    // Every open re-seeds the draft from the caller's active window (falling
    // back to `value`), so Cancel never leaves a half-picked range behind.
    const seedStart = asDay(rangeStart) || asDay(value) || today;
    const rawEnd = asDay(rangeEnd) || asDay(value);
    // A reversed or half-open range coming from the caller is normalised so
    // the second tap always completes a forward range.
    const seedEnd = rawEnd && rawEnd.isBefore(seedStart, 'day') ? seedStart : rawEnd;
    setDraftStart(seedStart);
    setDraftEnd(seedEnd);
    setViewMonth((seedEnd || seedStart).startOf('month'));
  }, [open, mode, rangeStart, rangeEnd, value, selectedDay, today]);

  const calendarCells = useMemo(() => {
    const startOfMonth = viewMonth.startOf('month');
    const daysInMonth = viewMonth.daysInMonth();
    const startWeekday = startOfMonth.day(); // 0 (Sun) .. 6 (Sat)
    const cells = [];

    for (let i = 0; i < startWeekday; i += 1) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push(startOfMonth.date(d));
    }
    // Keep a constant 6-row grid (42 cells) so month changes never jump modal height.
    while (cells.length < 42) {
      cells.push(null);
    }
    return cells;
  }, [viewMonth]);

  const canGoNextMonth = viewMonth
    .add(1, 'month')
    .startOf('month')
    .isBefore(maxAllowed.add(1, 'day'));

  const applyRange = (start, end) => {
    onSelectRange?.(
      (start || today).format('YYYY-MM-DD'),
      (end || start || today).format('YYYY-MM-DD'),
    );
    onClose();
  };

  const handlePickDay = (dayObj) => {
    if (!dayObj || dayObj.isAfter(maxAllowed, 'day')) return;

    if (!isRange) {
      onSelect(dayObj.format('YYYY-MM-DD'));
      onClose();
      return;
    }

    // Complete range, or tap before the anchor -> start a fresh one.
    const restart = !draftStart || draftEnd || dayObj.isBefore(draftStart, 'day');
    if (restart) {
      setDraftStart(dayObj);
      setDraftEnd(null);
      return;
    }
    setDraftEnd(dayObj);
  };

  const handlePreset = (day) => {
    if (!isRange) {
      onSelect(day.format('YYYY-MM-DD'));
      onClose();
      return;
    }
    setDraftStart(day);
    setDraftEnd(day);
    applyRange(day, day);
  };

  const canApply = !isRange || !!draftStart;

  /* Shneiderman rule 4 — Enter commits a valid draft range. */
  const handlePaperKeyDown = (event) => {
    if (event.key !== 'Enter' || !canApply) return;
    event.preventDefault();
    if (isRange) {
      applyRange(draftStart, draftEnd);
    } else {
      onSelect(selectedDay.format('YYYY-MM-DD'));
      onClose();
    }
  };

  const dayLabel = (d) => d.format(d.year() === today.year() ? 'ddd, MMM D' : 'ddd, MMM D, YYYY');
  const shortDay = (d) => d.format(d.year() === today.year() ? 'MMM D' : 'MMM D, YYYY');
  const draftDays = draftStart && draftEnd ? draftEnd.diff(draftStart, 'day') + 1 : 0;

  const headline = (() => {
    if (!isRange) return dayLabel(selectedDay);
    if (draftStart && !draftEnd) return dayLabel(draftStart);
    if (draftStart && draftEnd) {
      return draftDays === 1
        ? dayLabel(draftStart)
        : `${shortDay(draftStart)} – ${shortDay(draftEnd)}`;
    }
    return 'Pick a date';
  })();

  const subtitle = (() => {
    if (!isRange) return null;
    if (draftStart && !draftEnd) return 'Tap end date, or Apply for 1 day';
    if (draftStart && draftEnd) {
      return draftDays === 1
        ? '1 day · tap a date to start a new pick'
        : `${draftDays} days · tap a date to start a new pick`;
    }
    return 'Tap a start date';
  })();

  const applyLabel = (() => {
    if (!draftStart) return 'Apply';
    if (!draftEnd || draftDays === 1) return 'Apply 1 day';
    return `Apply ${draftDays} days`;
  })();

  const pillSx = (isActive) => ({
    position: 'relative',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    height: 28,
    px: '12px',
    borderRadius: '999px',
    appearance: 'none',
    outline: 'none',
    border: 'none',
    backgroundColor: isActive ? tok.accent.soft : tok.control.fill,
    color: isActive ? tok.accent.text : tok.text.secondary,
    boxShadow: isActive ? tok.shadow.badge : tok.shadow.button,
    fontFamily: 'inherit',
    fontSize: '0.7rem',
    fontWeight: 700,
    transition: `transform ${durFast}ms ${easing}, background-color ${durFast}ms ${easing}, box-shadow ${durFast}ms ${easing}`,
    '&::after': {
      content: '""',
      position: 'absolute',
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      width: 'max(100%, 44px)',
      height: 'max(100%, 44px)',
    },
    '@media (hover: hover) and (pointer: fine)': {
      '&:hover': { backgroundColor: isActive ? tok.accent.softHover : tok.control.fillHover },
    },
    '&:active:not(:disabled)': { transform: tok.press.button },
  });

  const secondaryBtnSx = {
    position: 'relative',
    cursor: 'pointer',
    height: 32,
    px: '14px',
    borderRadius: '999px',
    appearance: 'none',
    outline: 'none',
    border: 'none',
    backgroundColor: tok.control.fill,
    color: tok.text.primary,
    boxShadow: tok.shadow.button,
    fontFamily: 'inherit',
    fontSize: '0.74rem',
    fontWeight: 700,
    transition: `transform ${durFast}ms ${easing}, background-color ${durFast}ms ${easing}`,
    '&::after': {
      content: '""',
      position: 'absolute',
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      width: 'max(100%, 44px)',
      height: 'max(100%, 44px)',
    },
    '@media (hover: hover) and (pointer: fine)': {
      '&:hover': { backgroundColor: tok.control.fillHover },
    },
    '&:active:not(:disabled)': { transform: tok.press.button },
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      data-testid="m3-date-picker-modal"
      slotProps={{
        backdrop: {
          sx: {
            backgroundColor: tok.surface.scrim,
          },
        },
        paper: {
          onKeyDown: handlePaperKeyDown,
          sx: {
            width: '100%',
            maxWidth: 344,
            m: 2,
            /* Liquid Glass floating card — dialog tier. */
            borderRadius: '24px',
            backgroundColor: tok.surface.sheetGlass,
            backgroundImage: tok.surface.glassSheen,
            backdropFilter: tok.glass.sheetFilter,
            WebkitBackdropFilter: tok.glass.sheetFilter,
            '@media (prefers-reduced-transparency: reduce)': {
              backgroundColor: tok.surface.raised,
              backgroundImage: 'none',
              backdropFilter: 'none',
              WebkitBackdropFilter: 'none',
            },
            '@media (prefers-contrast: more)': {
              backgroundColor: tok.surface.deck,
              backgroundImage: 'none',
              backdropFilter: 'none',
              WebkitBackdropFilter: 'none',
              border: tok.glass.contrastBorder,
            },
            border: 'none',
            boxShadow: tok.shadow.modal,
            p: '16px',
            boxSizing: 'border-box',
            overflow: 'hidden',
          },
        },
      }}
    >
      {/* M3 Expressive Header Block */}
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: '4px',
          pb: '12px',
          borderBottom: `${tok.lineWidth} solid ${tok.hairline}`,
        }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            minWidth: 0,
          }}
        >
          <Box
            component="span"
            data-testid="m3-date-headline"
            className={classes.headline}
            sx={{
              fontSize: isRange ? '1.15rem' : '1.3rem',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              minWidth: 0,
            }}
          >
            {headline}
          </Box>

          {/* Quick 1-Tap Jump Pills (Today / Yesterday) */}
          <Box
            component="span"
            sx={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}
          >
            {[
              { label: 'Yesterday', day: today.subtract(1, 'day') },
              { label: 'Today', day: today },
            ].map((preset) => {
              const isActive = isRange
                ? !!draftStart &&
                  !!draftEnd &&
                  draftStart.isSame(preset.day, 'day') &&
                  draftEnd.isSame(preset.day, 'day')
                : selectedDay.isSame(preset.day, 'day');
              return (
                <Box
                  key={preset.label}
                  component="button"
                  type="button"
                  data-testid={`m3-quick-${preset.label.toLowerCase()}`}
                  aria-pressed={isActive}
                  onClick={() => handlePreset(preset.day)}
                  sx={pillSx(isActive)}
                >
                  {preset.label === 'Today' && <TodayRoundedIcon sx={{ fontSize: 16 }} />}
                  <span>{preset.label}</span>
                </Box>
              );
            })}
          </Box>
        </Box>

        {subtitle && (
          <Box
            component="span"
            data-testid="m3-date-subtitle"
            sx={{
              fontSize: '0.66rem',
              fontWeight: 600,
              lineHeight: 1.3,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              color: draftStart && !draftEnd ? tok.accent.text : tok.text.secondary,
            }}
          >
            {subtitle}
          </Box>
        )}

        {isRange && refillPreset && (
          <Box
            component="button"
            type="button"
            data-testid="m3-quick-since-refill"
            aria-pressed={Boolean(refillPreset.active)}
            onClick={() => {
              refillPreset.onSelect?.();
              onClose();
            }}
            sx={{
              ...pillSx(Boolean(refillPreset.active)),
              mt: '6px',
              width: '100%',
              justifyContent: 'space-between',
              height: 32,
              px: '12px',
              gap: '8px',
            }}
          >
            <Box
              component="span"
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                minWidth: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              <LocalGasStationRoundedIcon sx={{ fontSize: 15, flexShrink: 0 }} />
              <span>From last refill</span>
            </Box>
            {refillPreset.meta && (
              <Box
                component="span"
                sx={{
                  fontSize: '0.66rem',
                  fontWeight: 600,
                  opacity: 0.82,
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {refillPreset.meta}
              </Box>
            )}
          </Box>
        )}
      </Box>

      {/* Month & Year Navigation Bar */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          pt: '12px',
          pb: '8px',
          px: 0,
        }}
      >
        <Box component="span" className={classes.monthLabel}>
          {viewMonth.format('MMMM YYYY')}
        </Box>

        <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <IconButton
            size="small"
            aria-label="Previous month"
            data-testid="m3-prev-month"
            onClick={() => setViewMonth((m) => m.subtract(1, 'month'))}
            sx={{
              position: 'relative',
              width: 32,
              height: 32,
              borderRadius: '999px',
              appearance: 'none',
              outline: 'none',
              backgroundColor: tok.control.fill,
              border: 'none',
              boxShadow: tok.shadow.button,
              color: tok.text.secondary,
              /* Resting fill, so a latched touch :hover stays invisible
                 (see the touch block in public/styles.css). */
              '--omp-btn-rest-bg': tok.control.fill,
              transition: `transform ${durFast}ms ${easing}, background-color ${durFast}ms ${easing}`,
              '&::after': {
                content: '""',
                position: 'absolute',
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                width: 44,
                height: 44,
              },
              '@media (hover: hover) and (pointer: fine)': {
                '&:hover': { color: tok.text.primary, backgroundColor: tok.control.fillHover },
              },
              '&:active:not(:disabled)': { transform: tok.press.icon },
            }}
          >
            <ChevronLeftRoundedIcon sx={{ fontSize: 20 }} />
          </IconButton>
          <IconButton
            size="small"
            aria-label="Next month"
            data-testid="m3-next-month"
            disabled={!canGoNextMonth}
            onClick={() => setViewMonth((m) => m.add(1, 'month'))}
            sx={{
              position: 'relative',
              width: 32,
              height: 32,
              borderRadius: '999px',
              appearance: 'none',
              outline: 'none',
              backgroundColor: tok.control.fill,
              border: 'none',
              boxShadow: tok.shadow.button,
              color: tok.text.secondary,
              '--omp-btn-rest-bg': tok.control.fill,
              transition: `transform ${durFast}ms ${easing}, background-color ${durFast}ms ${easing}`,
              '&::after': {
                content: '""',
                position: 'absolute',
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                width: 44,
                height: 44,
              },
              '@media (hover: hover) and (pointer: fine)': {
                '&:hover': { color: tok.text.primary, backgroundColor: tok.control.fillHover },
              },
              '&:active:not(:disabled)': { transform: tok.press.icon },
              '&.Mui-disabled': { opacity: 0.3, boxShadow: 'none' },
            }}
          >
            <ChevronRightRoundedIcon sx={{ fontSize: 20 }} />
          </IconButton>
        </Box>
      </Box>

      {/* 7-Column Weekday Header */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          textAlign: 'center',
          pb: '4px',
        }}
      >
        {WEEKDAYS.map((wd, idx) => (
          <Box component="span" key={`${wd}-${idx}`} className={classes.weekday}>
            {wd}
          </Box>
        ))}
      </Box>

      {/* 7-Column Day Grid (M3 Expressive Stadium/Circle Cells) */}
      <Box
        key={viewMonth.format('YYYY-MM')}
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          rowGap: '4px',
          columnGap: '4px',
          justifyItems: 'center',
          transition: `opacity ${durFast}ms ${easing}, filter ${durFast}ms ${easing}`,
          '@starting-style': {
            opacity: 0,
            filter: 'blur(1.5px)',
          },
        }}
      >
        {calendarCells.map((dayObj, idx) => {
          if (!dayObj) {
            return <Box key={`empty-${idx}`} className={classes.dayEmpty} />;
          }
          const isToday = dayObj.isSame(today, 'day');
          const isDisabled = dayObj.isAfter(maxAllowed, 'day');
          const isStart = isRange && !!draftStart && dayObj.isSame(draftStart, 'day');
          const isEnd = isRange && !!draftEnd && dayObj.isSame(draftEnd, 'day');
          const isEndpoint = isRange ? isStart || isEnd : dayObj.isSame(selectedDay, 'day');
          const isInRange =
            isRange &&
            !!draftStart &&
            !!draftEnd &&
            dayObj.isAfter(draftStart, 'day') &&
            dayObj.isBefore(draftEnd, 'day');
          const radius = isEndpoint ? '14px' : isInRange ? '10px' : '999px';

          return (
            <Box
              component="button"
              type="button"
              key={dayObj.format('YYYY-MM-DD')}
              disabled={isDisabled}
              data-testid={`m3-day-${dayObj.date()}`}
              data-in-range={isInRange ? 'true' : undefined}
              aria-pressed={isEndpoint}
              onClick={() => handlePickDay(dayObj)}
              sx={{
                cursor: isDisabled ? 'default' : 'pointer',
                width: 38,
                height: 38,
                p: 0,
                borderRadius: radius,
                appearance: 'none',
                outline: 'none',
                border: 'none',
                backgroundColor: isEndpoint
                  ? tok.accent.solid
                  : isInRange
                    ? tok.accent.soft
                    : 'transparent',
                /* Selected endpoints rise; today reads as an inset ring so the
                   cell keeps its exact 38px footprint. */
                boxShadow: isEndpoint
                  ? tok.shadow.primary
                  : isToday
                    ? `inset 0 0 0 1.5px ${tok.accent.text}`
                    : 'none',
                color: isEndpoint
                  ? tok.accent.onSolid
                  : isInRange || isToday
                    ? tok.accent.text
                    : tok.text.primary,
                opacity: isDisabled ? 0.25 : 1,
                fontFamily: 'inherit',
                fontSize: '0.82rem',
                fontWeight: isEndpoint || isToday ? 800 : 600,
                fontVariantNumeric: 'tabular-nums',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: `transform ${durFast}ms ${easing}, background-color ${durFast}ms ${easing}`,
                '@media (hover: hover) and (pointer: fine)': {
                  '&:hover:not(:disabled)': {
                    backgroundColor: isEndpoint
                      ? tok.accent.solid
                      : isInRange
                        ? tok.accent.softHover
                        : tok.surface.hover,
                  },
                },
                '&:active:not(:disabled)': { transform: tok.press.icon },
              }}
            >
              {dayObj.date()}
            </Box>
          );
        })}
      </Box>

      {/* Footer Actions */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: isRange ? 'space-between' : 'flex-end',
          gap: '8px',
          pt: '12px',
          mt: '8px',
          borderTop: `${tok.lineWidth} solid ${tok.hairline}`,
        }}
      >
        {isRange ? (
          <>
            <Box
              component="button"
              type="button"
              data-testid="m3-date-cancel"
              onClick={onClose}
              sx={secondaryBtnSx}
            >
              Cancel
            </Box>
            <Box
              component="button"
              type="button"
              data-testid="m3-date-apply"
              disabled={!canApply}
              onClick={() => applyRange(draftStart, draftEnd)}
              sx={{
                position: 'relative',
                cursor: canApply ? 'pointer' : 'default',
                height: 32,
                px: '16px',
                borderRadius: '999px',
                appearance: 'none',
                outline: 'none',
                border: 'none',
                backgroundColor: canApply ? tok.accent.solid : tok.control.disabledBg,
                color: canApply ? tok.accent.onSolid : tok.control.disabledText,
                boxShadow: canApply ? tok.shadow.primary : 'none',
                opacity: 1,
                fontFamily: 'inherit',
                fontSize: '0.74rem',
                fontWeight: 800,
                transition: `transform ${durFast}ms ${easing}, background-color ${durFast}ms ${easing}, filter ${durFast}ms ${easing}`,
                '&::after': {
                  content: '""',
                  position: 'absolute',
                  top: '50%',
                  left: '50%',
                  transform: 'translate(-50%, -50%)',
                  width: 'max(100%, 44px)',
                  height: 'max(100%, 44px)',
                },
                '@media (hover: hover) and (pointer: fine)': {
                  '&:hover:not(:disabled)': {
                    backgroundColor: tok.accent.solid,
                    filter: 'brightness(1.06)',
                  },
                },
                '&:active:not(:disabled)': { transform: tok.press.button },
              }}
            >
              {applyLabel}
            </Box>
          </>
        ) : (
          <Box
            component="button"
            type="button"
            data-testid="m3-date-close"
            onClick={onClose}
            sx={secondaryBtnSx}
          >
            Close
          </Box>
        )}
      </Box>
    </Dialog>
  );
};

export default M3DatePickerModal;
