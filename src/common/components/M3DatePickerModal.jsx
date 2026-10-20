import { useState, useMemo, useEffect } from 'react';
import { Dialog, IconButton, useTheme } from '@mui/material';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import TodayRoundedIcon from '@mui/icons-material/TodayRounded';
import dayjs from 'dayjs';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const M3DatePickerModal = ({ open, value, maxDate, onClose, onSelect }) => {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const tok = theme.tokens;

  const selectedDay = useMemo(() => (value ? dayjs(value).startOf('day') : dayjs().startOf('day')), [value]);
  const maxAllowed = useMemo(() => (maxDate ? dayjs(maxDate).startOf('day') : dayjs().startOf('day')), [maxDate]);
  const today = useMemo(() => dayjs().startOf('day'), []);

  const [viewMonth, setViewMonth] = useState(() => selectedDay.startOf('month'));

  useEffect(() => {
    if (open) {
      setViewMonth(selectedDay.startOf('month'));
    }
  }, [open, selectedDay]);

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

  const canGoNextMonth = viewMonth.add(1, 'month').startOf('month').isBefore(maxAllowed.add(1, 'day'));

  const surfaceBg = tok.surface.deck;
  const wellBg = tok.surface.well;
  const hairline = tok.hairline;
  const accent = tok.accent.text;

  const handlePickDay = (dayObj) => {
    if (!dayObj || dayObj.isAfter(maxAllowed, 'day')) return;
    onSelect(dayObj.format('YYYY-MM-DD'));
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      data-testid="m3-date-picker-modal"
      slotProps={{
        backdrop: {
          sx: {
            backgroundColor: isDark ? 'rgba(2, 6, 23, 0.68)' : 'rgba(15, 23, 42, 0.4)',
            backdropFilter: 'blur(6px)',
          },
        },
        paper: {
          sx: {
            width: '100%',
            maxWidth: 344,
            m: 2,
            borderRadius: '28px',
            backgroundColor: surfaceBg,
            backgroundImage: 'none',
            border: `1px solid ${tok.hairlineStrong}`,
            boxShadow: isDark
              ? '0 24px 56px -12px rgba(0, 0, 0, 0.82)'
              : '0 20px 48px -12px rgba(15, 23, 42, 0.22)',
            p: '18px 18px 16px',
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
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 10,
          paddingBottom: 14,
          borderBottom: `1px solid ${hairline}`,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span
            style={{
              fontSize: '0.68rem',
              fontWeight: 700,
              color: theme.palette.text.secondary,
              letterSpacing: '0.01em',
            }}
          >
            Select replay date
          </span>
          <span
            data-testid="m3-date-headline"
            style={{
              fontFamily: '"Plus Jakarta Sans", "Inter", system-ui, sans-serif',
              fontSize: '1.45rem',
              fontWeight: 800,
              letterSpacing: '-0.025em',
              lineHeight: 1.15,
              color: theme.palette.text.primary,
            }}
          >
            {selectedDay.format('ddd, MMM D')}
          </span>
        </div>

        {/* Quick 1-Tap Jump Pills (Today / Yesterday) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingTop: 4 }}>
          {[
            { label: 'Yesterday', day: today.subtract(1, 'day') },
            { label: 'Today', day: today },
          ].map((preset) => {
            const isActive = selectedDay.isSame(preset.day, 'day');
            return (
              <button
                key={preset.label}
                type="button"
                data-testid={`m3-quick-${preset.label.toLowerCase()}`}
                onClick={() => handlePickDay(preset.day)}
                style={{
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  height: 28,
                  padding: '0 10px',
                  borderRadius: 999,
                  appearance: 'none',
                  WebkitAppearance: 'none',
                  outline: 'none',
                  border: `1px solid ${isActive ? tok.accent.border : hairline}`,
                  backgroundColor: isActive ? tok.accent.soft : wellBg,
                  color: isActive ? accent : theme.palette.text.secondary,
                  fontFamily: 'inherit',
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  transition: 'transform 120ms ease',
                }}
              >
                {preset.label === 'Today' && <TodayRoundedIcon sx={{ fontSize: 12 }} />}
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

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <IconButton
            size="small"
            data-testid="m3-prev-month"
            onClick={() => setViewMonth((m) => m.subtract(1, 'month'))}
            sx={{
              width: 30,
              height: 30,
              borderRadius: 999,
              appearance: 'none',
              WebkitAppearance: 'none',
              outline: 'none',
              backgroundColor: wellBg,
              border: `1px solid ${hairline}`,
              color: theme.palette.text.secondary,
              '&:hover': { color: theme.palette.text.primary, backgroundColor: wellBg },
              '&:active': { transform: 'scale(0.92)' },
            }}
          >
            <ChevronLeftRoundedIcon sx={{ fontSize: 18 }} />
          </IconButton>
          <IconButton
            size="small"
            data-testid="m3-next-month"
            disabled={!canGoNextMonth}
            onClick={() => setViewMonth((m) => m.add(1, 'month'))}
            sx={{
              width: 30,
              height: 30,
              borderRadius: 999,
              appearance: 'none',
              WebkitAppearance: 'none',
              outline: 'none',
              backgroundColor: wellBg,
              border: `1px solid ${hairline}`,
              color: theme.palette.text.secondary,
              '&:hover': { color: theme.palette.text.primary, backgroundColor: wellBg },
              '&:active': { transform: 'scale(0.92)' },
              '&.Mui-disabled': { opacity: 0.3 },
            }}
          >
            <ChevronRightRoundedIcon sx={{ fontSize: 18 }} />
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
              lineHeight: '26px',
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
          columnGap: 2,
          justifyItems: 'center',
        }}
      >
        {calendarCells.map((dayObj, idx) => {
          if (!dayObj) {
            return <div key={`empty-${idx}`} style={{ width: 38, height: 38 }} />;
          }
          const isSelected = dayObj.isSame(selectedDay, 'day');
          const isToday = dayObj.isSame(today, 'day');
          const isDisabled = dayObj.isAfter(maxAllowed, 'day');

          return (
            <button
              key={dayObj.format('YYYY-MM-DD')}
              type="button"
              disabled={isDisabled}
              data-testid={`m3-day-${dayObj.date()}`}
              onClick={() => handlePickDay(dayObj)}
              style={{
                cursor: isDisabled ? 'default' : 'pointer',
                width: 38,
                height: 38,
                padding: 0,
                borderRadius: isSelected ? 14 : 999,
                appearance: 'none',
                WebkitAppearance: 'none',
                outline: 'none',
                border:
                  !isSelected && isToday
                    ? `1.5px solid ${accent}`
                    : '1.5px solid transparent',
                backgroundColor: isSelected ? tok.accent.solid : 'transparent',
                color: isSelected
                  ? tok.accent.onSolid
                  : isToday
                    ? accent
                    : theme.palette.text.primary,
                opacity: isDisabled ? 0.25 : 1,
                fontFamily: 'inherit',
                fontSize: '0.82rem',
                fontWeight: isSelected || isToday ? 800 : 600,
                fontVariantNumeric: 'tabular-nums',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition:
                  'transform 120ms cubic-bezier(0.22, 1, 0.36, 1), background-color 120ms ease, border-radius 150ms ease',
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
          justifyContent: 'flex-end',
          paddingTop: 12,
          marginTop: 8,
          borderTop: `1px solid ${hairline}`,
        }}
      >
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
      </div>
    </Dialog>
  );
};

export default M3DatePickerModal;
