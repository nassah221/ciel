import { useDispatch, useSelector } from 'react-redux';
import { makeStyles } from 'tss-react/mui';
import {
  IconButton,
  Tooltip,
  Avatar,
  ListItemAvatar,
  ListItemText,
  ListItemButton,
  Typography,
  Box,
} from '@mui/material';
import BatteryFullIcon from '@mui/icons-material/BatteryFull';
import BatteryChargingFullIcon from '@mui/icons-material/BatteryChargingFull';
import Battery60Icon from '@mui/icons-material/Battery60';
import BatteryCharging60Icon from '@mui/icons-material/BatteryCharging60';
import Battery20Icon from '@mui/icons-material/Battery20';
import BatteryCharging20Icon from '@mui/icons-material/BatteryCharging20';
import ErrorIcon from '@mui/icons-material/Error';
import BoltRoundedIcon from '@mui/icons-material/BoltRounded';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import { devicesActions } from '../store';
import {
  formatAlarm,
  formatBoolean,
  formatPercentage,
  formatStatus,
} from '../common/util/formatter';
import { useTranslation } from '../common/components/LocalizationProvider';
import { mapIconKey, mapIcons } from '../map/core/preloadImages';
import { useAdministrator } from '../common/util/permissions';
import EngineIcon from '../resources/images/data/engine.svg?react';
import { useAttributePreference } from '../common/util/preferences';
import GeofencesValue from '../common/components/GeofencesValue';
import DriverValue from '../common/components/DriverValue';
import MotionBar from './components/MotionBar';

dayjs.extend(relativeTime);

const formatAgeShort = (time) => {
  if (!time) return '';
  const sec = Math.max(0, Math.round((Date.now() - new Date(time).getTime()) / 1000));
  if (sec < 15) return 'just now';
  if (sec < 60) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return dayjs(time).fromNow();
};

const useStyles = makeStyles()((theme) => ({
  row: {
    borderRadius: 16,
    margin: theme.spacing(0.4, 1),
    padding: theme.spacing(1, 1.5),
    transition: 'background-color 180ms ease',
  },
  icon: {
    width: '22px',
    height: '22px',
    filter: 'brightness(0) invert(1)',
  },
  success: {
    color: theme.palette.success.main,
  },
  warning: {
    color: theme.palette.warning.main,
  },
  error: {
    color: theme.palette.error.main,
  },
  neutral: {
    color: theme.palette.neutral.main,
  },
  selected: {
    backgroundColor:
      theme.palette.mode === 'dark'
        ? 'rgba(129, 140, 248, 0.14)'
        : 'rgba(79, 70, 229, 0.08)',
  },
}));

const DeviceRow = ({ devices, index, style }) => {
  const { classes, cx } = useStyles();
  const dispatch = useDispatch();
  const t = useTranslation();

  const admin = useAdministrator();
  const selectedDeviceId = useSelector((state) => state.devices.selectedId);

  const item = devices[index];
  const position = useSelector((state) => state.session.positions[item.id]);

  const devicePrimary = useAttributePreference('devicePrimary', 'name');
  const deviceSecondary = useAttributePreference('deviceSecondary', '');

  const resolveFieldValue = (field) => {
    if (field === 'geofenceIds') {
      const geofenceIds = position?.geofenceIds;
      return geofenceIds?.length ? <GeofencesValue geofenceIds={geofenceIds} /> : null;
    }
    if (field === 'driverUniqueId') {
      const driverUniqueId = position?.attributes?.driverUniqueId;
      return driverUniqueId ? <DriverValue driverUniqueId={driverUniqueId} /> : null;
    }
    if (field === 'motion') {
      return item.name;
    }
    return item[field] || item.name;
  };

  const primaryValue = resolveFieldValue(devicePrimary) || item.name;
  const secondaryValue =
    deviceSecondary && deviceSecondary !== devicePrimary ? resolveFieldValue(deviceSecondary) : null;

  const rawStatus = position?.attributes?.status;
  const isFuelCut = typeof rawStatus === 'number' && (rawStatus & 134217728) === 0;
  const isMoving = Boolean(position?.attributes?.ignition) || (position?.speed || 0) > 1;

  const avatarBg =
    item.status !== 'online'
      ? 'rgba(148, 163, 184, 0.22)'
      : isFuelCut
        ? 'rgba(251, 113, 133, 0.24)'
        : isMoving
          ? 'rgba(52, 211, 153, 0.24)'
          : 'rgba(56, 189, 248, 0.22)';

  const secondaryText = () => {
    let status;
    if (item.status === 'online' && position?.fixTime) {
      const stateLabel = isFuelCut ? 'Immobilized' : isMoving ? 'ACC On' : 'Parked';
      status = `${stateLabel} · ${formatAgeShort(position.fixTime)}`;
    } else if (item.status === 'online' || !item.lastUpdate) {
      status = formatStatus(item.status, t);
    } else {
      status = formatAgeShort(item.lastUpdate);
    }
    return (
      <>
        {secondaryValue && (
          <>
            {secondaryValue}
            {' · '}
          </>
        )}
        <span
          style={{
            color:
              item.status !== 'online'
                ? '#94A3B8'
                : isFuelCut
                  ? '#FB7185'
                  : isMoving
                    ? '#34D399'
                    : '#38BDF8',
            fontWeight: 500,
          }}
        >
          {status}
        </span>
      </>
    );
  };

  const voltage =
    position?.attributes?.power != null
      ? Number(position.attributes.power)
      : position?.attributes?.io7 != null
        ? Number(position.attributes.io7) / 10.0
        : null;
  const isLowVoltage = voltage != null && voltage < 12.0;

  return (
    <div style={style}>
      <ListItemButton
        key={item.id}
        onClick={() => dispatch(devicesActions.selectId(item.id))}
        disabled={!admin && item.disabled}
        selected={selectedDeviceId === item.id}
        className={cx(classes.row, selectedDeviceId === item.id && classes.selected)}
      >
        <ListItemAvatar>
          <Avatar
            sx={{
              width: 42,
              height: 42,
              backgroundColor: avatarBg,
              borderRadius: '14px',
            }}
          >
            <img className={classes.icon} src={mapIcons[mapIconKey(item.category)]} alt="" />
          </Avatar>
        </ListItemAvatar>
        <ListItemText
          primary={primaryValue}
          secondary={secondaryText()}
          slots={{
            primary: Typography,
            secondary: Typography,
          }}
          slotProps={{
            primary: {
              noWrap: true,
              sx: { fontWeight: 700, fontSize: '0.94rem', letterSpacing: '-0.01em' },
            },
            secondary: { noWrap: true, sx: { fontSize: '0.78rem', mt: 0.2 } },
          }}
        />
        {position && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            {position.attributes.hasOwnProperty('alarm') && (
              <Tooltip title={`${t('eventAlarm')}: ${formatAlarm(position.attributes.alarm, t)}`}>
                <IconButton size="small">
                  <ErrorIcon fontSize="small" className={classes.error} />
                </IconButton>
              </Tooltip>
            )}
            {position.attributes.hasOwnProperty('ignition') && (
              <Tooltip
                title={`${t('positionIgnition')}: ${formatBoolean(position.attributes.ignition, t)}`}
              >
                <IconButton size="small">
                  {position.attributes.ignition ? (
                    <EngineIcon width={18} height={18} className={classes.success} />
                  ) : (
                    <EngineIcon width={18} height={18} className={classes.neutral} />
                  )}
                </IconButton>
              </Tooltip>
            )}
            {voltage != null && (
              <Box
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.25,
                  px: 1,
                  py: 0.35,
                  borderRadius: 999,
                  backgroundColor: isLowVoltage
                    ? 'rgba(251, 191, 36, 0.15)'
                    : 'rgba(52, 211, 153, 0.14)',
                  color: isLowVoltage ? 'warning.main' : 'success.main',
                  fontVariantNumeric: 'tabular-nums',
                  fontWeight: 700,
                  fontSize: '0.73rem',
                }}
              >
                <BoltRoundedIcon sx={{ fontSize: 13, mr: -0.2 }} />
                {voltage.toFixed(1)}
                <span style={{ fontWeight: 500, fontSize: '0.66rem', opacity: 0.85, marginLeft: 1 }}>
                  V
                </span>
              </Box>
            )}
            {position.attributes.hasOwnProperty('batteryLevel') && (
              <Tooltip
                title={`${t('positionBatteryLevel')}: ${formatPercentage(position.attributes.batteryLevel)}`}
              >
                <IconButton size="small">
                  {(position.attributes.batteryLevel > 70 &&
                    (position.attributes.charge ? (
                      <BatteryChargingFullIcon fontSize="small" className={classes.success} />
                    ) : (
                      <BatteryFullIcon fontSize="small" className={classes.success} />
                    ))) ||
                    (position.attributes.batteryLevel > 30 &&
                      (position.attributes.charge ? (
                        <BatteryCharging60Icon fontSize="small" className={classes.warning} />
                      ) : (
                        <Battery60Icon fontSize="small" className={classes.warning} />
                      ))) ||
                    (position.attributes.charge ? (
                      <BatteryCharging20Icon fontSize="small" className={classes.error} />
                    ) : (
                      <Battery20Icon fontSize="small" className={classes.error} />
                    ))}
                </IconButton>
              </Tooltip>
            )}
          </Box>
        )}
      </ListItemButton>
    </div>
  );
};

export default DeviceRow;
