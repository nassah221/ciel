import { useState, useMemo, useEffect } from 'react';
import { Dialog, IconButton, useTheme } from '@mui/material';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import TodayRoundedIcon from '@mui/icons-material/TodayRounded';
import dayjs from 'dayjs';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const asDay = (iso) => (iso ? dayjs(iso).startOf('day') : null);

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
}) => {
  const theme = useTheme();
  const tok = theme.tokens;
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
    setViewMonth((isRange ? startDay || today : selectedDay).startOf('month'));
    if (isRange) {
      // A reversed or half-open range coming from the caller is normalised so
      // the second tap always completes a forward range.
      const end = endDay && startDay && endDay.isBefore(startDay, 'day') ? startDay : endDay;
      setDraftStart(startDay);
      setDraftEnd(end);
    }
  }, [open, isRange, startDay, endDay, selectedDay, today]);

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
    return cells;
  }, [viewMonth]);

  const canGoNextMonth = viewMonth
    .add(1, 'month')
    .startOf('month')
    .isBefore(maxAllowed.add(1, 'day'));

  const surfaceBg = tok.surface.deck;
  const wellBg = tok.surface.well;
  const hairline = tok.hairline;
  const accent = tok.accent.text;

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

  const headline = (() => {
    if (!isRange) return selectedDay.format('ddd, MMM D');
    if (draftStart && draftEnd && draftStart.isSame(draftEnd, 'day')) {
      return draftStart.format('ddd, MMM D');
    }
    return `${draftStart ? draftStart.format('MMM D') : '...'} – ${
      draftEnd ? draftEnd.format('MMM D') : '...'
    }`;
  })();

  return (
    <Dialog
      open={open}
      onClose={onClose}
      data-testid="m3-date-picker-modal"
      slotProps={{
        backdrop: {
          sx: {
            backgroundColor: tok.surface.scrim,
            backdropFilter: 'blur(6px)',
          },
        },
        paper: {
          sx: {
            width: '100%',
            maxWidth: 344,
            m: 2,
            /* Law 1 — dialog tier of the radius ladder. */
            borderRadius: '16px',
            backgroundColor: surfaceBg,
            backgroundImage: 'none',
            border: `1px solid ${tok.hairlineStrong}`,
            boxShadow: tok.elevation.sheet,
            p: '16px',
            boxSizing: 'border-box',
            overflow: 'hidden',
          },
        },
      }}
    >
      {/* M3 Expressive Header Block */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          paddingBottom: 12,
          borderBottom: `1px solid ${hairline}`,
        }}
      >
        <span
          data-testid="m3-date-headline"
          style={{
            fontFamily: '"Plus Jakarta Sans", "Inter", system-ui, sans-serif',
            fontSize: isRange ? '1.15rem' : '1.3rem',
            fontWeight: 800,
            letterSpacing: '-0.025em',
            lineHeight: 1.15,
            whiteSpace: 'nowrap',
            color: theme.palette.text.primary,
          }}
        >
          {headline}
        </span>

        {/* Quick 1-Tap Jump Pills (Today / Yesterday) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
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
              <button
                key={preset.label}
                type="button"
                data-testid={`m3-quick-${preset.label.toLowerCase()}`}
                onClick={() => handlePreset(preset.day)}
                style={{
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  height: 28,
                  padding: '0 12px',
                  borderRadius: 999,
                  appearance: 'none',
                  WebkitAppearance: 'none',
                  outline: 'none',
                  border: `1px solid ${isActive ? tok.accent.border : hairline}`,
                  backgroundColor: isActive ? tok.accent.soft : wellBg,
                  color: isActive ? accent : theme.palette.text.secondary,
                  fontFamily: 'inherit',
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  transition: `transform ${durFast}ms ${easing}, background-color ${durFast}ms ${easing}`,
                }}
              >
                {preset.label === 'Today' && <TodayRoundedIcon sx={{ fontSize: 16 }} />}
                <span>{preset.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Month & Year Navigation Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 2px 8px',
        }}
      >
        <span
          style={{
            fontFamily: '"Plus Jakarta Sans", "Inter", system-ui, sans-serif',
            fontSize: '0.9rem',
            fontWeight: 800,
            letterSpacing: '-0.01em',
            color: theme.palette.text.primary,
          }}
        >
          {viewMonth.format('MMMM YYYY')}
        </span>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <IconButton
            size="small"
            aria-label="Previous month"
            data-testid="m3-prev-month"
            onClick={() => setViewMonth((m) => m.subtract(1, 'month'))}
            sx={{
              width: 32,
              height: 32,
              borderRadius: 999,
              appearance: 'none',
              WebkitAppearance: 'none',
              outline: 'none',
              backgroundColor: wellBg,
              border: `1px solid ${hairline}`,
              color: theme.palette.text.secondary,
              // Resting fill, so a latched touch :hover stays invisible
              // (see the touch block in public/styles.css).
              '--omp-btn-rest-bg': wellBg,
              '@media (hover: hover)': {
                '&:hover': { color: theme.palette.text.primary, backgroundColor: wellBg },
              },
              '&:active': { transform: 'scale(0.95)' },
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
              width: 32,
              height: 32,
              borderRadius: 999,
              appearance: 'none',
              WebkitAppearance: 'none',
              outline: 'none',
              backgroundColor: wellBg,
              border: `1px solid ${hairline}`,
              color: theme.palette.text.secondary,
              '--omp-btn-rest-bg': wellBg,
              '@media (hover: hover)': {
                '&:hover': { color: theme.palette.text.primary, backgroundColor: wellBg },
              },
              '&:active': { transform: 'scale(0.95)' },
              '&.Mui-disabled': { opacity: 0.3 },
            }}
          >
            <ChevronRightRoundedIcon sx={{ fontSize: 20 }} />
          </IconButton>
        </div>
      </div>

      {/* 7-Column Weekday Header */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          textAlign: 'center',
          paddingBottom: 4,
        }}
      >
        {WEEKDAYS.map((wd, idx) => (
          <span
            key={`${wd}-${idx}`}
            style={{
              fontSize: '0.68rem',
              fontWeight: 700,
              color: theme.palette.text.secondary,
              opacity: 0.7,
              lineHeight: '28px',
            }}
          >
            {wd}
          </span>
        ))}
      </div>

      {/* 7-Column Day Grid (M3 Expressive Stadium/Circle Cells) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          rowGap: 4,
          columnGap: 4,
          justifyItems: 'center',
        }}
      >
        {calendarCells.map((dayObj, idx) => {
          if (!dayObj) {
            return <div key={`empty-${idx}`} style={{ width: 38, height: 38 }} />;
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
          const radius = isEndpoint ? 14 : isInRange ? 10 : 999;

          return (
            <button
              key={dayObj.format('YYYY-MM-DD')}
              type="button"
              disabled={isDisabled}
              data-testid={`m3-day-${dayObj.date()}`}
              data-in-range={isInRange ? 'true' : undefined}
              onClick={() => handlePickDay(dayObj)}
              style={{
                cursor: isDisabled ? 'default' : 'pointer',
                width: 38,
                height: 38,
                padding: 0,
                borderRadius: radius,
                appearance: 'none',
                WebkitAppearance: 'none',
                outline: 'none',
                border:
                  !isEndpoint && !isInRange && isToday
                    ? `1.5px solid ${accent}`
                    : '1.5px solid transparent',
                backgroundColor: isEndpoint
                  ? tok.accent.solid
                  : isInRange
                    ? tok.accent.soft
                    : 'transparent',
                color: isEndpoint
                  ? tok.accent.onSolid
                  : isInRange || isToday
                    ? accent
                    : theme.palette.text.primary,
                opacity: isDisabled ? 0.25 : 1,
                fontFamily: 'inherit',
                fontSize: '0.82rem',
                fontWeight: isEndpoint || isToday ? 800 : 600,
                fontVariantNumeric: 'tabular-nums',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: `transform ${durFast}ms ${easing}, background-color ${durFast}ms ${easing}, border-color ${durFast}ms ${easing}`,
              }}
            >
              {dayObj.date()}
            </button>
          );
        })}
      </div>

      {/* Footer Actions */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: isRange ? 'space-between' : 'flex-end',
          gap: 8,
          paddingTop: 12,
          marginTop: 8,
          borderTop: `1px solid ${hairline}`,
        }}
      >
        {isRange ? (
          <>
            <button
              type="button"
              data-testid="m3-date-cancel"
              onClick={onClose}
              style={{
                cursor: 'pointer',
                height: 32,
                padding: '0 14px',
                borderRadius: 999,
                appearance: 'none',
                WebkitAppearance: 'none',
                outline: 'none',
                border: `1px solid ${hairline}`,
                backgroundColor: wellBg,
                color: theme.palette.text.secondary,
                fontFamily: 'inherit',
                fontSize: '0.74rem',
                fontWeight: 700,
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="m3-date-apply"
              onClick={() => applyRange(draftStart, draftEnd)}
              style={{
                cursor: 'pointer',
                height: 32,
                padding: '0 16px',
                borderRadius: 999,
                appearance: 'none',
                WebkitAppearance: 'none',
                outline: 'none',
                border: 'none',
                backgroundColor: tok.accent.solid,
                color: tok.accent.onSolid,
                fontFamily: 'inherit',
                fontSize: '0.74rem',
                fontWeight: 800,
              }}
            >
              Apply
            </button>
          </>
        ) : (
          <button
            type="button"
            data-testid="m3-date-close"
            onClick={onClose}
            style={{
              cursor: 'pointer',
              height: 32,
              padding: '0 14px',
              borderRadius: 999,
              appearance: 'none',
              WebkitAppearance: 'none',
              outline: 'none',
              border: `1px solid ${hairline}`,
              backgroundColor: wellBg,
              color: theme.palette.text.secondary,
              fontFamily: 'inherit',
              fontSize: '0.74rem',
              fontWeight: 700,
            }}
          >
            Close
          </button>
        )}
      </div>
    </Dialog>
  );
};

export default M3DatePickerModal;
