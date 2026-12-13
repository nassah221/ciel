import { useDispatch, useSelector } from 'react-redux';
import { makeStyles } from 'tss-react/mui';
import {
  Tooltip,
  Avatar,
  ListItemAvatar,
  ListItemText,
  ListItemButton,
  Typography,
  Box,
  useTheme,
} from '@mui/material';
import BatteryFullIcon from '@mui/icons-material/BatteryFullRounded';
import BatteryChargingFullIcon from '@mui/icons-material/BatteryChargingFullRounded';
import Battery60Icon from '@mui/icons-material/Battery60Rounded';
import BatteryCharging60Icon from '@mui/icons-material/BatteryCharging60Rounded';
import Battery20Icon from '@mui/icons-material/Battery20Rounded';
import BatteryCharging20Icon from '@mui/icons-material/BatteryCharging20Rounded';
import ErrorIcon from '@mui/icons-material/ErrorOutlineRounded';
import BoltRoundedIcon from '@mui/icons-material/BoltRounded';
import PowerOffRoundedIcon from '@mui/icons-material/PowerOffRounded';
import { devicesActions } from '../store';
import {
  formatAgeShort,
  formatAlarm,
  formatPercentage,
  formatStatus,
  isFuelCutPosition,
} from '../common/util/formatter';
import { resolvePowerState } from '../common/util/powerState';
import { useTranslation } from '../common/components/LocalizationProvider';
import { mapIconKey, mapIcons } from '../map/core/preloadImages';
import { useAdministrator } from '../common/util/permissions';
import { useAttributePreference } from '../common/util/preferences';
import GeofencesValue from '../common/components/GeofencesValue';
import DriverValue from '../common/components/DriverValue';

const useStyles = makeStyles()((theme) => ({
  row: {
    borderRadius: 16,
    margin: theme.spacing(0.4, 1),
    padding: theme.spacing(1, 1.5),
    transition: `background-color ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, transform ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
    '&:active': { transform: theme.tokens.press.card },
  },
  icon: {
    width: '20px',
    height: '20px',
    filter: 'brightness(0) invert(1)',
  },
  success: {
    color: theme.tokens.emerald.text,
  },
  warning: {
    color: theme.tokens.amber.text,
  },
  error: {
    color: theme.tokens.crimson.text,
  },
  neutral: {
    color: theme.tokens.neutral.text,
  },
  selected: {
    backgroundColor: theme.tokens.accent.soft,
    boxShadow: 'none',
  },
}));

const DeviceRow = ({ devices, index, style }) => {
  const { classes, cx } = useStyles();
  const theme = useTheme();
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
    deviceSecondary && deviceSecondary !== devicePrimary
      ? resolveFieldValue(deviceSecondary)
      : null;

  const isFuelCut = isFuelCutPosition(position);
  const isMoving = Boolean(position?.attributes?.ignition) || (position?.speed || 0) > 1;

  const avatarBg =
    item.status !== 'online'
      ? theme.tokens.neutral.soft
      : isFuelCut
        ? theme.tokens.crimson.soft
        : isMoving
          ? theme.tokens.emerald.soft
          : theme.tokens.accent.soft;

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
                ? theme.tokens.neutral.text
                : isFuelCut
                  ? theme.tokens.crimson.text
                  : isMoving
                    ? theme.tokens.emerald.text
                    : theme.tokens.accent.text,
            fontWeight: 500,
          }}
        >
          {status}
        </span>
      </>
    );
  };

  const powerState = resolvePowerState(position);
  const { voltage, backupPct, isPowerCut, rowPillLabel } = powerState;
  const isLowVoltage = !isPowerCut && voltage != null && voltage < 12.0;

  return (
    <div style={style}>
      <ListItemButton
        key={item.id}
        onClick={() => dispatch(devicesActions.selectId(item.id))}
        disabled={!admin && item.disabled}
        selected={selectedDeviceId === item.id}
        className={cx(classes.row, selectedDeviceId === item.id && classes.selected)}
      >
        <ListItemAvatar sx={{ minWidth: 0, mr: 1.5, flexShrink: 0 }}>
          <Avatar
            sx={{
              width: 42,
              height: 42,
              flexShrink: 0,
              backgroundColor: avatarBg,
              borderRadius: '12px',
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
              dir: 'auto',
              sx: {
                fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
                fontWeight: 700,
                fontSize: '0.94rem',
                letterSpacing: '-0.01em',
              },
            },
            secondary: {
              noWrap: true,
              dir: 'auto',
              sx: { fontSize: '0.78rem', mt: 0.25, fontVariantNumeric: 'tabular-nums' },
            },
          }}
        />
        {position && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>
            {position.attributes.hasOwnProperty('alarm') && (
              <Tooltip title={`${t('eventAlarm')}: ${formatAlarm(position.attributes.alarm, t)}`}>
                <Box
                  component="span"
                  role="img"
                  aria-label={`${t('eventAlarm')}: ${formatAlarm(position.attributes.alarm, t)}`}
                  sx={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 28,
                    height: 28,
                    borderRadius: '8px',
                    color: theme.tokens.crimson.text,
                  }}
                >
                  <ErrorIcon sx={{ fontSize: 18 }} />
                </Box>
              </Tooltip>
            )}
            {(isPowerCut || voltage != null) && (
              <Box
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.5,
                  px: 1,
                  py: 0.5,
                  borderRadius: '999px',
                  border: 'none',
                  backgroundColor: isPowerCut
                    ? theme.tokens.crimson.soft
                    : isLowVoltage
                      ? theme.tokens.amber.soft
                      : theme.tokens.emerald.soft,
                  color: isPowerCut
                    ? theme.tokens.crimson.text
                    : isLowVoltage
                      ? theme.tokens.amber.text
                      : theme.tokens.emerald.text,
                  boxShadow: theme.tokens.shadow.badge,
                  fontVariantNumeric: 'tabular-nums',
                  fontWeight: 700,
                  fontSize: '0.73rem',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                {isPowerCut ? (
                  <>
                    <PowerOffRoundedIcon sx={{ fontSize: 15 }} />
                    {rowPillLabel}
                  </>
                ) : (
                  <>
                    <BoltRoundedIcon sx={{ fontSize: 16 }} />
                    {voltage.toFixed(1)}
                    <span style={{ fontWeight: 500, fontSize: '0.66rem', opacity: 0.85 }}>
                      {' V'}
                    </span>
                  </>
                )}
              </Box>
            )}
            {!(isPowerCut && backupPct != null) &&
              position.attributes.hasOwnProperty('batteryLevel') && (
                <Tooltip
                  title={`${t('positionBatteryLevel')}: ${formatPercentage(position.attributes.batteryLevel)}`}
                >
                  <Box
                    component="span"
                    role="img"
                    aria-label={`${t('positionBatteryLevel')}: ${formatPercentage(position.attributes.batteryLevel)}`}
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: 28,
                      height: 28,
                      borderRadius: '8px',
                    }}
                  >
                    {(position.attributes.batteryLevel > 70 &&
                      (position.attributes.charge ? (
                        <BatteryChargingFullIcon
                          sx={{ fontSize: 18 }}
                          className={classes.success}
                        />
                      ) : (
                        <BatteryFullIcon sx={{ fontSize: 18 }} className={classes.success} />
                      ))) ||
                      (position.attributes.batteryLevel > 30 &&
                        (position.attributes.charge ? (
                          <BatteryCharging60Icon
                            sx={{ fontSize: 18 }}
                            className={classes.warning}
                          />
                        ) : (
                          <Battery60Icon sx={{ fontSize: 18 }} className={classes.warning} />
                        ))) ||
                      (position.attributes.charge ? (
                        <BatteryCharging20Icon sx={{ fontSize: 18 }} className={classes.error} />
                      ) : (
                        <Battery20Icon sx={{ fontSize: 18 }} className={classes.error} />
                      ))}
                  </Box>
                </Tooltip>
              )}
          </Box>
        )}
      </ListItemButton>
    </div>
  );
};

export default DeviceRow;
