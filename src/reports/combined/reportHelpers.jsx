import { Box, Typography } from '@mui/material';
import dayjs from 'dayjs';
import { speedFromKnots } from '../../common/util/converter';
import { getAlarmLabel } from '../../common/util/alarmRules';
import { isParkWatch } from '../../common/util/geofenceTypes';
import { getRecordedCommands } from '../../common/util/commandAuditLog';

export const MIN_TAP_SIZE = 44;

export const hitArea = {
  '&::after': {
    content: '""',
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: 'translate(-50%, -50%)',
    width: `max(100%, ${MIN_TAP_SIZE}px)`,
    height: `max(100%, ${MIN_TAP_SIZE}px)`,
  },
};

export const formatDateTimeShort = (iso) => {
  if (!iso) return '—';
  const d = dayjs(iso);
  if (d.isSame(dayjs(), 'day')) return `Today · ${d.format('h:mm A')}`;
  if (d.isSame(dayjs().subtract(1, 'day'), 'day')) return `Yesterday · ${d.format('h:mm A')}`;
  return d.format('MMM D · h:mm A');
};

export const formatTimeOnly = (iso) => (iso ? dayjs(iso).format('h:mm A') : '—');

export const formatKm = (km) => (km >= 100 ? Math.round(km).toLocaleString() : km.toFixed(1));

export const computePeriodBounds = (
  periodKey,
  offsetSteps = 0,
  customFrom = '',
  customTo = '',
  lastRefillAt = null,
) => {
  const now = dayjs();
  switch (periodKey) {
    case 'today':
    case 'yesterday':
    case 'day': {
      const steps = periodKey === 'yesterday' ? offsetSteps - 1 : offsetSteps;
      const base = now.add(steps, 'day');
      return {
        from: base.startOf('day').toISOString(),
        to: steps === 0 ? now.toISOString() : base.endOf('day').toISOString(),
        label: base.format('ddd, MMM D'),
        dateStr: base.format('YYYY-MM-DD'),
      };
    }
    case 'sinceRefill': {
      const refillStart = lastRefillAt ? dayjs(lastRefillAt) : null;
      if (refillStart && refillStart.isValid()) {
        return {
          from: refillStart.toISOString(),
          to: now.toISOString(),
          label: `Since refill · ${refillStart.format('MMM D')}`,
          dateStr: refillStart.format('YYYY-MM-DD'),
        };
      }
      return {
        from: now.startOf('day').toISOString(),
        to: now.toISOString(),
        label: now.format('ddd, MMM D'),
        dateStr: now.format('YYYY-MM-DD'),
      };
    }
    case '7d': {
      const end = offsetSteps === 0 ? now : now.add(offsetSteps * 7, 'day').endOf('day');
      const start = end.subtract(6, 'day').startOf('day');
      return {
        from: start.toISOString(),
        to: end.toISOString(),
        label: `${start.format('MMM D')} – ${end.format('MMM D')}`,
      };
    }
    case 'month': {
      const base = now.add(offsetSteps, 'month');
      const start = base.startOf('month');
      const end = offsetSteps === 0 ? now : base.endOf('month');
      return {
        from: start.toISOString(),
        to: end.toISOString(),
        label: base.format('MMM YYYY'),
      };
    }
    case 'custom':
    default: {
      const f = customFrom
        ? dayjs(customFrom).startOf('day')
        : now.subtract(6, 'day').startOf('day');
      const t = customTo ? dayjs(customTo).endOf('day') : now.endOf('day');
      return {
        from: f.isValid() ? f.toISOString() : now.subtract(6, 'day').startOf('day').toISOString(),
        to: t.isValid() ? t.toISOString() : now.toISOString(),
        label: f.isSame(t, 'day')
          ? f.format('ddd, MMM D')
          : `${f.format('MMM D')} – ${t.format('MMM D')}`,
      };
    }
  }
};

export const inferInitialTab = (pathname, searchParams) => {
  const qTab = searchParams.get('tab');
  if (['trips', 'daily', 'stops', 'events'].includes(qTab)) return qTab;
  if (pathname.endsWith('/summary') || pathname.endsWith('/chart')) return 'daily';
  if (pathname.endsWith('/stops')) return 'stops';
  if (pathname.endsWith('/events') || pathname.endsWith('/audit')) return 'events';
  return 'trips';
};

export const TripMetricCell = ({ label, value, unit, divider, first = false }) => (
  <Box
    aria-label={`${label}: ${value}${unit ? ` ${unit}` : ''}`}
    sx={{
      pl: first ? 0 : '10px',
      pr: '8px',
      minWidth: 0,
      borderRight: divider || 'none',
    }}
  >
    <Typography
      sx={{
        fontSize: '0.62rem',
        fontWeight: 600,
        color: 'text.secondary',
        lineHeight: 1.15,
      }}
    >
      {label}
    </Typography>
    <Box
      sx={{
        display: 'flex',
        alignItems: 'baseline',
        gap: '2px',
        mt: '2px',
        fontVariantNumeric: 'tabular-nums',
        whiteSpace: 'nowrap',
      }}
    >
      <Box
        component="span"
        sx={{
          fontSize: '0.78rem',
          fontWeight: 800,
          color: 'text.primary',
          lineHeight: 1.2,
        }}
      >
        {value}
      </Box>
      {unit ? (
        <Box
          component="span"
          sx={{
            fontSize: '0.62rem',
            fontWeight: 600,
            color: 'text.secondary',
            lineHeight: 1.2,
          }}
        >
          {unit}
        </Box>
      ) : null}
    </Box>
  </Box>
);

export const toneColor = (tok, tone) => {
  switch (tone) {
    case 'error':
      return tok.crimson.text;
    case 'success':
      return tok.emerald.text;
    case 'warning':
      return tok.amber.text;
    default:
      return tok.accent.text;
  }
};

export const buildCombinedReportStyles = (tok) => {
  const surfaceBg = tok.surface.deck;
  const cardBase = {
    backgroundColor: surfaceBg,
    backgroundImage: tok.surface.cardSheen,
    border: 'none',
    boxShadow: tok.shadow.card,
  };
  return {
    hairline: tok.hairline,
    surfaceBg,
    wellBg: tok.surface.well,
    pageBg: tok.surface.page,
    divider: `${tok.lineWidth} solid ${tok.hairline}`,
    cardBase,
    raisedControl: {
      border: 'none',
      backgroundColor: tok.control.fill,
      boxShadow: tok.shadow.button,
    },
    selectableCard: (isSel, interactive = true) => ({
      ...cardBase,
      boxShadow: isSel ? tok.shadow.cardSelected : tok.shadow.card,
      cursor: interactive ? 'pointer' : 'default',
      transition: `box-shadow ${tok.motion.duration.fast}ms ${tok.motion.easing}, background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
      ...(interactive &&
        !isSel && {
          '@media (hover: hover) and (pointer: fine)': {
            '&:hover': { backgroundColor: tok.surface.hover },
          },
          '&:active:not(:has(button:active))': { transform: tok.press.card },
        }),
    }),
  };
};

export const normalizeUnifiedEvents = ({
  bounds,
  activeDeviceId,
  events,
  eventPositions,
  auditLogs,
  devices,
  geofences,
  speedUnit,
  spdUnitStr,
  user,
}) => {
  const fromMs = new Date(bounds.from).getTime();
  const toMs = new Date(bounds.to).getTime() + 60000;

  const localCmds = getRecordedCommands(activeDeviceId, devices[activeDeviceId]?.attributes).filter(
    (c) => {
      const tMs = new Date(c.eventTime).getTime();
      return tMs >= fromMs && tMs <= toMs;
    },
  );

  const commandResultEvents = events.filter((e) => e.type === 'commandResult');
  const pairedResultIds = new Set();

  const cmdEntries = localCmds.map((cmd) => {
    const cmdMs = new Date(cmd.eventTime).getTime();
    const matchingReply = commandResultEvents.find((ev) => {
      if (pairedResultIds.has(ev.id)) return false;
      const evMs = new Date(ev.eventTime).getTime();
      return evMs >= cmdMs - 5000 && evMs <= cmdMs + 10 * 60 * 1000;
    });
    if (matchingReply) pairedResultIds.add(matchingReply.id);

    const rawFinalReply = cmd.replyText || matchingReply?.attributes?.result || null;
    const finalReplyText =
      rawFinalReply &&
      (String(rawFinalReply).includes('ID:') || String(rawFinalReply).includes('MODE:'))
        ? 'Settings synced'
        : rawFinalReply;
    const finalReplyTime = cmd.replyTime || matchingReply?.eventTime || null;
    const replyLatencySec =
      cmd.replyLatencySec ||
      (finalReplyTime
        ? Math.max(1, Math.round((new Date(finalReplyTime).getTime() - cmdMs) / 1000))
        : null);

    return {
      id: cmd.id,
      category: 'commands',
      isCommand: true,
      tone: cmd.tone || 'info',
      title: cmd.title,
      eventTime: cmd.eventTime,
      sentCommandCode: cmd.code,
      sentBy: cmd.userName || 'Admin',
      deliveryStatus: finalReplyText ? 'ACK' : cmd.status || 'Sent',
      replyText: finalReplyText,
      replyTime: finalReplyTime,
      replyLatencySec,
      latitude: cmd.latitude,
      longitude: cmd.longitude,
      address: cmd.address,
      speed: cmd.speed,
      voltage: cmd.voltage,
    };
  });

  auditLogs
    .filter(
      (a) =>
        a.actionType === 'command' &&
        (!a.objectId || Number(a.objectId) === Number(activeDeviceId)),
    )
    .forEach((a) => {
      const aMs = new Date(a.actionTime).getTime();
      const duplicate = cmdEntries.some(
        (c) => Math.abs(new Date(c.eventTime).getTime() - aMs) < 15000,
      );
      if (!duplicate) {
        cmdEntries.push({
          id: `audit-${a.id || a.actionTime}`,
          category: 'commands',
          isCommand: true,
          tone: 'info',
          title: 'Command Dispatched',
          eventTime: a.actionTime,
          sentCommandCode: 'GPRS Command',
          sentBy: user?.name || `User #${a.userId || 1}`,
          deliveryStatus: 'Logged',
          replyText: null,
          latitude: null,
          longitude: null,
          address: null,
        });
      }
    });

  const evtEntries = events
    .filter((ev) => !pairedResultIds.has(ev.id))
    .map((ev) => {
      const pos = ev.positionId ? eventPositions[ev.positionId] : null;
      const pAttrs = pos?.attributes || {};
      const voltage =
        pAttrs.power != null
          ? Number(pAttrs.power)
          : pAttrs.io7 != null
            ? Number(pAttrs.io7) / 10.0
            : null;

      if (ev.type === 'commandResult') {
        return {
          id: `ev-${ev.id}`,
          category: 'commands',
          isCommand: true,
          tone: 'info',
          title: 'Tracker Command Reply',
          eventTime: ev.eventTime,
          sentCommandCode: 'Tracker Response',
          sentBy: devices[activeDeviceId]?.name || 'Tracker',
          deliveryStatus: 'ACK',
          replyText: (() => {
            const raw = String(ev.attributes?.result || 'OK');
            return raw.includes('ID:') || raw.includes('MODE:') ? 'Settings synced' : raw;
          })(),
          latitude: pos?.latitude ?? null,
          longitude: pos?.longitude ?? null,
          address: pos?.address || null,
          speed: pos?.speed ?? null,
          voltage,
        };
      }

      let category = 'other';
      let tone = 'info';
      let title;
      let detail = '';

      switch (ev.type) {
        case 'alarm': {
          category = 'alarms';
          tone = 'error';
          const alarmKey = ev.attributes?.alarm || 'general';
          title = getAlarmLabel(alarmKey);
          break;
        }
        case 'deviceOverspeed': {
          category = 'alarms';
          tone = 'warning';
          const spd = ev.attributes?.speed
            ? `${Math.round(speedFromKnots(ev.attributes.speed, speedUnit))} ${spdUnitStr}`
            : '';
          title = `Overspeed${spd ? ` · ${spd}` : ''}`;
          break;
        }
        case 'ignitionOn':
          category = 'ignition';
          tone = 'success';
          title = 'Engine Started';
          break;
        case 'ignitionOff':
          category = 'ignition';
          tone = 'info';
          title = 'Vehicle Parked';
          break;
        case 'deviceMoving':
          category = 'ignition';
          tone = 'success';
          title = 'Vehicle Started Moving';
          break;
        case 'deviceStopped':
          category = 'ignition';
          tone = 'info';
          title = 'Vehicle Stopped';
          break;
        case 'geofenceEnter': {
          category = 'geofences';
          tone = 'success';
          const gf = geofences[ev.geofenceId];
          title = isParkWatch(gf)
            ? 'Park Watch Armed'
            : gf?.name
              ? `Entered ${gf.name}`
              : 'Zone Entered';
          break;
        }
        case 'geofenceExit': {
          category = 'geofences';
          const gf = geofences[ev.geofenceId];
          if (isParkWatch(gf)) {
            tone = 'error';
            title = 'Park Watch Triggered';
          } else {
            tone = 'warning';
            title = gf?.name ? `Left ${gf.name}` : 'Zone Exited';
          }
          break;
        }
        case 'deviceOnline':
          category = 'other';
          tone = 'success';
          title = 'Tracker Connected (Online)';
          break;
        case 'deviceOffline':
          category = 'other';
          tone = 'warning';
          title = 'Tracker Disconnected (Offline)';
          break;
        default:
          title = ev.type.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
          if (ev.attributes && Object.keys(ev.attributes).length > 0) {
            detail = JSON.stringify(ev.attributes);
          }
          break;
      }

      return {
        id: `ev-${ev.id}`,
        category,
        isCommand: false,
        tone,
        title,
        detail,
        eventTime: ev.eventTime,
        latitude: pos?.latitude ?? null,
        longitude: pos?.longitude ?? null,
        address: pos?.address || null,
        speed: pos?.speed ?? null,
        voltage,
      };
    });

  return [...cmdEntries, ...evtEntries].sort(
    (a, b) => new Date(b.eventTime).getTime() - new Date(a.eventTime).getTime(),
  );
};
