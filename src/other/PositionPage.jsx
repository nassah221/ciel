import { useState } from 'react';
import { useSelector } from 'react-redux';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import {
  Typography,
  Container,
  Paper,
  AppBar,
  Toolbar,
  IconButton,
  Table,
  TableHead,
  TableRow,
  TableCell,
  TableBody,
  Box,
  Collapse,
  Button,
  Link,
} from '@mui/material';
import { makeStyles } from 'tss-react/mui';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import BoltRoundedIcon from '@mui/icons-material/BoltRounded';
import ExploreRoundedIcon from '@mui/icons-material/ExploreRounded';
import CellTowerRoundedIcon from '@mui/icons-material/CellTowerRounded';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import { useNavigate, useParams } from 'react-router-dom';
import { useAsyncTask } from '../reactHelper';
import { useTranslation } from '../common/components/LocalizationProvider';
import PositionValue from '../common/components/PositionValue';
import usePositionAttributes from '../common/attributes/usePositionAttributes';
import { useAttributePreference } from '../common/util/preferences';
import {
  formatCourse,
  formatDistance,
  formatNumericHours,
  formatSpeed,
  formatTime,
} from '../common/util/formatter';
import BackIcon from '../common/components/BackIcon';
import fetchOrThrow from '../common/util/fetchOrThrow';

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

const useStyles = makeStyles()((theme) => {
  const isDark = theme.palette.mode === 'dark';
  return {
    root: {
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      backgroundColor: theme.palette.background.default,
    },
    content: {
      overflow: 'auto',
      paddingTop: theme.spacing(2),
      paddingBottom: theme.spacing(5),
    },
    sectionHeader: {
      display: 'flex',
      alignItems: 'center',
      gap: theme.spacing(0.75),
      fontSize: '0.72rem',
      fontWeight: 700,
      letterSpacing: '0.05em',
      textTransform: 'uppercase',
      color: theme.palette.text.secondary,
      marginTop: theme.spacing(2.25),
      marginBottom: theme.spacing(0.85),
      paddingLeft: theme.spacing(0.5),
    },
    card: {
      borderRadius: 20,
      backgroundColor: isDark ? '#131924' : '#FFFFFF',
      border: `1px solid ${theme.palette.divider}`,
      overflow: 'hidden',
    },
    row: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: theme.spacing(1.3, 2),
      borderBottom: `1px solid ${theme.palette.divider}`,
      gap: theme.spacing(1.5),
      '&:last-child': {
        borderBottom: 'none',
      },
    },
    label: {
      fontSize: '0.82rem',
      color: theme.palette.text.secondary,
      minWidth: 0,
    },
    value: {
      fontSize: '0.84rem',
      fontWeight: 600,
      textAlign: 'right',
      fontVariantNumeric: 'tabular-nums',
      whiteSpace: 'nowrap',
      flexShrink: 0,
    },
  };
});

const CARRIERS = {
  '410-01': 'Jazz PK',
  '410-03': 'Ufone PK',
  '410-04': 'Zong PK',
  '410-06': 'Telenor PK',
  '410-07': 'Warid/Jazz PK',
};

const InfoRow = ({ label, value, color }) => {
  const { classes } = useStyles();
  return (
    <div className={classes.row}>
      <span className={classes.label}>{label}</span>
      <Typography component="span" className={classes.value} color={color || 'text.primary'}>
        {value}
      </Typography>
    </div>
  );
};

const PositionPage = () => {
  const { classes } = useStyles();
  const navigate = useNavigate();
  const t = useTranslation();

  const positionAttributes = usePositionAttributes(t);
  const speedUnit = useAttributePreference('speedUnit', 'kmh');
  const distanceUnit = useAttributePreference('distanceUnit', 'km');

  const { id } = useParams();
  const [item, setItem] = useState();
  const [showRaw, setShowRaw] = useState(false);

  useAsyncTask(
    async ({ signal }) => {
      if (id) {
        const response = await fetchOrThrow(`/api/positions?id=${id}`, { signal });
        const positions = await response.json();
        if (positions.length > 0) {
          setItem(positions[0]);
        }
      }
    },
    [id],
  );

  const deviceName = useSelector((state) => {
    if (item) {
      const device = state.devices.items[item.deviceId];
      if (device) {
        return device.name;
      }
    }
    return null;
  });

  const attrs = item?.attributes || {};
  const rawStatus = attrs.status;
  const isFuelCut =
    (typeof rawStatus === 'number' && (rawStatus & 134217728) === 0) ||
    (typeof attrs.Status === 'string' && attrs.Status.includes('FUEL CUT'));
  const ignition = Boolean(attrs.ignition);
  const isMoving = ignition || (item?.speed || 0) > 1;
  const voltage =
    attrs.power != null
      ? Number(attrs.power)
      : attrs.io7 != null
        ? Number(attrs.io7) / 10.0
        : null;
  const sat = attrs.sat != null ? Number(attrs.sat) : attrs.io5 != null ? Number(attrs.io5) : null;
  const rssi =
    attrs.rssi != null ? Number(attrs.rssi) : attrs.io6 != null ? Number(attrs.io6) : null;
  const batt =
    attrs.batteryLevel != null
      ? Number(attrs.batteryLevel)
      : attrs.io8 != null
        ? Number(attrs.io8)
        : null;
  const mccMnc =
    attrs.io1 && attrs.io2 ? `${attrs.io1}-${String(attrs.io2).padStart(2, '0')}` : null;
  const carrierName = mccMnc ? CARRIERS[mccMnc] || mccMnc : null;
  const statusHex =
    typeof rawStatus === 'number' ? `0x${(rawStatus >>> 0).toString(16).toUpperCase()}` : null;
  const lagSec =
    item?.serverTime && item?.fixTime
      ? Math.max(0, (new Date(item.serverTime) - new Date(item.fixTime)) / 1000).toFixed(1)
      : null;

  const stateBadge = isFuelCut
    ? { label: 'Immobilized', fg: '#FB7185', bg: 'rgba(251, 113, 133, 0.16)' }
    : isMoving
      ? { label: 'ACC On', fg: '#34D399', bg: 'rgba(52, 211, 153, 0.15)' }
      : { label: 'Parked', fg: '#38BDF8', bg: 'rgba(56, 189, 248, 0.14)' };

  return (
    <div className={classes.root}>
      <AppBar position="sticky" color="inherit" elevation={0} sx={{ borderBottom: 1, borderColor: 'divider' }}>
        <Toolbar sx={{ justifyContent: 'space-between' }}>
          <Box sx={{ display: 'flex', alignItems: 'center' }}>
            <IconButton color="inherit" edge="start" sx={{ mr: 1 }} onClick={() => navigate(-1)}>
              <BackIcon />
            </IconButton>
            <Typography variant="h6" sx={{ fontSize: '1.05rem', fontWeight: 700 }}>
              {deviceName || t('sharedDevice')} · Telemetry
            </Typography>
          </Box>
          {item && (
            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.75,
                px: 1.25,
                py: 0.4,
                borderRadius: 999,
                backgroundColor: stateBadge.bg,
                color: stateBadge.fg,
                fontSize: '0.74rem',
                fontWeight: 700,
              }}
            >
              <Box
                sx={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  backgroundColor: stateBadge.fg,
                }}
              />
              {stateBadge.label}
            </Box>
          )}
        </Toolbar>
      </AppBar>

      <div className={classes.content}>
        {item && (
          <Container maxWidth="sm">
            <Paper elevation={0} className={classes.card} sx={{ p: 2.25 }}>
              <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.25, mb: 1 }}>
                <PlaceRoundedIcon sx={{ fontSize: 20, color: 'primary.main', mt: 0.15 }} />
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, lineHeight: 1.35, mb: 0.4 }}>
                    {item.address || `${item.latitude.toFixed(5)}°, ${item.longitude.toFixed(5)}°`}
                  </Typography>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    display="block"
                    sx={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {item.latitude.toFixed(5)}° N, {item.longitude.toFixed(5)}° E ·{' '}
                    {formatTime(item.fixTime, 'time')} ({formatAgeShort(item.fixTime)}
                    {lagSec != null ? ` · ${lagSec}s lag` : ''})
                  </Typography>
                </Box>
              </Box>
              <Box sx={{ pl: 3.75 }}>
                <Link
                  href={`https://www.google.com/maps/search/?api=1&query=${item.latitude}%2C${item.longitude}`}
                  target="_blank"
                  rel="noopener"
                  underline="hover"
                  sx={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.5,
                    fontSize: '0.8rem',
                    fontWeight: 600,
                  }}
                >
                  Open in Google Maps <OpenInNewRoundedIcon sx={{ fontSize: 14 }} />
                </Link>
              </Box>
            </Paper>

            <Box className={classes.sectionHeader}>
              <BoltRoundedIcon sx={{ fontSize: 16, color: 'warning.main' }} />
              <span>Power & Immobilizer</span>
            </Box>
            <Paper elevation={0} className={classes.card}>
              <InfoRow
                label="Car Battery"
                value={
                  voltage != null
                    ? `${voltage.toFixed(2)} V · ${
                        voltage >= 13.4 ? 'Charging' : voltage < 12.0 ? 'Low' : 'Healthy'
                      }`
                    : '—'
                }
                color={
                  voltage == null
                    ? undefined
                    : voltage < 12.0
                      ? 'warning.main'
                      : 'success.main'
                }
              />
              <InfoRow
                label="Ignition · External Power"
                value={`${ignition ? 'Active (ON)' : 'Off'} · ${
                  attrs.charge !== false ? 'Connected' : 'Disconnected'
                }`}
              />
              <InfoRow
                label="Immobilizer · Backup Batt"
                value={`${
                  isFuelCut ? 'Fuel Cut' : 'Normal'
                }${batt != null ? ` · ${batt}%` : ''}`}
                color={isFuelCut ? 'error.main' : 'success.main'}
              />
            </Paper>

            <Box className={classes.sectionHeader}>
              <ExploreRoundedIcon sx={{ fontSize: 15, color: 'info.main' }} />
              <span>GPS & Odometer</span>
            </Box>
            <Paper elevation={0} className={classes.card}>
              <InfoRow
                label="Speed & Heading"
                value={`${formatSpeed(item.speed, speedUnit, t)} · ${formatCourse(item.course)} (${Math.round(
                  item.course || 0,
                )}°)`}
              />
              <InfoRow
                label="GPS Fix & Satellites"
                value={`${item.valid ? 'Valid Fix' : 'Last Known'}${
                  sat != null ? ` · ${sat} Sat` : ''
                }`}
                color={item.valid && (sat == null || sat > 3) ? 'success.main' : 'warning.main'}
              />
              <InfoRow
                label="Odometer · Engine Hours"
                value={`${formatDistance(attrs.totalDistance || 0, distanceUnit, t)}${
                  attrs.hours ? ` · ${formatNumericHours(attrs.hours, t)}` : ''
                }`}
              />
            </Paper>

            <Box className={classes.sectionHeader}>
              <CellTowerRoundedIcon sx={{ fontSize: 15, color: 'secondary.main' }} />
              <span>Cellular & Network ({item.protocol?.toUpperCase()})</span>
            </Box>
            <Paper elevation={0} className={classes.card}>
              <InfoRow
                label="GSM Signal & Carrier"
                value={`${
                  rssi != null ? `${rssi}/31 CSQ (${Math.round((rssi / 31) * 100)}%)` : '—'
                }${carrierName ? ` · ${carrierName}` : ''}`}
              />
              <InfoRow
                label="Cell Tower · Status Word"
                value={`${attrs.io3 && attrs.io4 ? `${attrs.io3}/${attrs.io4}` : '—'}${
                  statusHex ? ` · ${statusHex}` : ''
                }`}
              />
            </Paper>

            <Box sx={{ mt: 2 }}>
              <Button
                size="small"
                onClick={() => setShowRaw((prev) => !prev)}
                endIcon={showRaw ? <ExpandLessRoundedIcon /> : <ExpandMoreRoundedIcon />}
                sx={{ textTransform: 'none', fontWeight: 600, color: 'text.secondary' }}
              >
                {showRaw ? 'Hide' : 'Show'} Raw Protocol Attributes (
                {Object.keys(item).length - 1 + Object.keys(attrs).length} fields)
              </Button>
              <Collapse in={showRaw} timeout={240}>
                <Paper elevation={0} className={classes.card} sx={{ mt: 1 }}>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>{t('stateName')}</TableCell>
                        <TableCell>{t('sharedName')}</TableCell>
                        <TableCell>{t('stateValue')}</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {Object.getOwnPropertyNames(item)
                        .filter((it) => it !== 'attributes')
                        .map((property) => (
                          <TableRow key={property}>
                            <TableCell>{property}</TableCell>
                            <TableCell>
                              <strong>{positionAttributes[property]?.name}</strong>
                            </TableCell>
                            <TableCell>
                              <PositionValue position={item} property={property} />
                            </TableCell>
                          </TableRow>
                        ))}
                      {Object.getOwnPropertyNames(item.attributes).map((attribute) => (
                        <TableRow key={attribute}>
                          <TableCell>{attribute}</TableCell>
                          <TableCell>
                            <strong>{positionAttributes[attribute]?.name}</strong>
                          </TableCell>
                          <TableCell>
                            <PositionValue position={item} attribute={attribute} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Paper>
              </Collapse>
            </Box>
          </Container>
        )}
      </div>
    </div>
  );
};

export default PositionPage;
