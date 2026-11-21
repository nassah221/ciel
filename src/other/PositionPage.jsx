import { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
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
  useTheme,
} from '@mui/material';
import { makeStyles } from 'tss-react/mui';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import BoltRoundedIcon from '@mui/icons-material/BoltRounded';
import ExploreRoundedIcon from '@mui/icons-material/ExploreRounded';
import CellTowerRoundedIcon from '@mui/icons-material/CellTowerRounded';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import { useNavigate, useParams } from 'react-router-dom';
import { useAsyncTask } from '../reactHelper';
import { useTranslation } from '../common/components/LocalizationProvider';
import PositionValue from '../common/components/PositionValue';
import usePositionAttributes from '../common/attributes/usePositionAttributes';
import { useAttributePreference } from '../common/util/preferences';
import { formatAgeShort, formatCourse, formatTime } from '../common/util/formatter';
import { speedFromKnots, speedUnitString } from '../common/util/converter';
import BackIcon from '../common/components/BackIcon';
import fetchOrThrow from '../common/util/fetchOrThrow';

const useStyles = makeStyles()((theme) => {
  return {
    root: {
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      backgroundColor: theme.tokens.surface.page,
    },
    content: {
      overflow: 'auto',
      paddingTop: theme.spacing(2),
      paddingBottom: theme.spacing(5),
    },
    sectionHeader: {
      display: 'flex',
      alignItems: 'center',
      gap: theme.spacing(1),
      fontSize: '0.68rem',
      fontWeight: 600,
      color: theme.tokens.text.secondary,
      marginTop: theme.spacing(2),
      marginBottom: theme.spacing(1),
      paddingLeft: theme.spacing(0.5),
    },
    card: {
      borderRadius: '16px',
      backgroundColor: theme.tokens.surface.deck,
      border: 'none',
      boxShadow: theme.tokens.shadow.card,
      overflow: 'hidden',
    },
    row: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: theme.spacing(1.5, 2),
      borderBottom: `${theme.tokens.lineWidth} solid ${theme.tokens.hairline}`,
      gap: theme.spacing(1.5),
      '&:last-child': {
        borderBottom: 'none',
      },
    },
    label: {
      fontSize: '0.82rem',
      color: theme.tokens.text.secondary,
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

/* Spell the heading out — a lone "S" in a row of text means nothing to anyone
   who has not memorised compass notation (docs §4.3). */
const CARDINAL_WORDS = {
  N: 'North',
  NE: 'North-East',
  E: 'East',
  SE: 'South-East',
  S: 'South',
  SW: 'South-West',
  W: 'West',
  NW: 'North-West',
};

const getCompassCardinal = (course) => {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const norm = (((Number(course) || 0) % 360) + 360) % 360;
  return dirs[Math.round(norm / 45) % 8];
};

const InfoRow = ({ label, value, color }) => {
  const { classes } = useStyles();
  const tok = useTheme().tokens;
  return (
    <div className={classes.row}>
      <span className={classes.label}>{label}</span>
      <Typography
        component="span"
        className={classes.value}
        sx={{ color: color || tok.text.primary }}
      >
        {value}
      </Typography>
    </div>
  );
};

const PositionPage = () => {
  const { classes } = useStyles();
  const theme = useTheme();
  const navigate = useNavigate();
  const t = useTranslation();

  const positionAttributes = usePositionAttributes(t);
  const speedUnit = useAttributePreference('speedUnit', 'kmh');

  const { id } = useParams();
  const [item, setItem] = useState();
  const [showRaw, setShowRaw] = useState(false);
  const [copiedCoordinates, setCopiedCoordinates] = useState(false);
  const copyTimerRef = useRef(null);

  useEffect(() => () => clearTimeout(copyTimerRef.current), []);

  useAsyncTask(
    async ({ signal }) => {
      if (id) {
        const response = await fetchOrThrow(`api/positions?id=${id}`, { signal });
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
    attrs.power != null ? Number(attrs.power) : attrs.io7 != null ? Number(attrs.io7) / 10.0 : null;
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

  // Shneiderman Rule 3: the glyph flips on the press, before the write resolves.
  // A rejected clipboard reverts immediately — no toast, no busy spinner.
  const copyCoordinates = async () => {
    if (!item) return;
    const text = `${item.latitude.toFixed(5)}, ${item.longitude.toFixed(5)}`;
    setCopiedCoordinates(true);
    clearTimeout(copyTimerRef.current);
    try {
      await navigator.clipboard.writeText(text);
      copyTimerRef.current = setTimeout(() => setCopiedCoordinates(false), 1200);
    } catch {
      setCopiedCoordinates(false);
    }
  };

  const stateBadge = isFuelCut
    ? { label: 'Immobilized', fg: theme.tokens.crimson.text, bg: theme.tokens.crimson.soft }
    : isMoving
      ? { label: 'ACC On', fg: theme.tokens.emerald.text, bg: theme.tokens.emerald.soft }
      : { label: 'Parked', fg: theme.tokens.accent.text, bg: theme.tokens.accent.soft };

  return (
    <div className={classes.root}>
      <AppBar
        position="sticky"
        color="inherit"
        elevation={0}
        sx={{ borderBottom: `${theme.tokens.lineWidth} solid ${theme.tokens.hairline}` }}
      >
        <Toolbar sx={{ justifyContent: 'space-between' }}>
          <Box sx={{ display: 'flex', alignItems: 'center' }}>
            <IconButton color="inherit" edge="start" sx={{ mr: 1 }} onClick={() => navigate(-1)}>
              <BackIcon />
            </IconButton>
            <Typography variant="h6" sx={{ fontSize: '1.05rem', fontWeight: 700 }}>
              {deviceName || t('sharedDevice')}
            </Typography>
          </Box>
          {item && (
            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: theme.spacing(1),
                px: 1.5,
                py: 0.5,
                borderRadius: '999px',
                backgroundColor: stateBadge.bg,
                color: stateBadge.fg,
                boxShadow: theme.tokens.shadow.badge,
                fontSize: '0.74rem',
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {stateBadge.label}
            </Box>
          )}
        </Toolbar>
      </AppBar>

      <div className={classes.content}>
        {item && (
          <Container maxWidth="sm">
            <Paper elevation={0} className={classes.card} sx={{ p: 1.75 }}>
              <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5, mb: 1 }}>
                <PlaceRoundedIcon
                  sx={{ fontSize: 20, color: theme.tokens.accent.text, mt: 0.25 }}
                />
                <Box>
                  <Typography
                    variant="subtitle2"
                    sx={{ fontWeight: 700, lineHeight: 1.35, mb: 0.5 }}
                  >
                    {item.address || 'Location fix'}
                  </Typography>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
                    <Typography
                      variant="caption"
                      sx={{
                        color: theme.tokens.text.secondary,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {item.latitude.toFixed(5)}° N, {item.longitude.toFixed(5)}° E ·{' '}
                      {formatTime(item.fixTime, 'time')} · {formatAgeShort(item.fixTime)}
                    </Typography>
                    <Box
                      component="button"
                      type="button"
                      aria-label={copiedCoordinates ? 'Coordinates copied' : 'Copy coordinates'}
                      title={copiedCoordinates ? 'Coordinates copied' : 'Copy coordinates'}
                      onClick={copyCoordinates}
                      sx={{
                        position: 'relative',
                        appearance: 'none',
                        flexShrink: 0,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: 28,
                        height: 28,
                        p: 0,
                        cursor: 'pointer',
                        border: 'none',
                        borderRadius: '8px',
                        backgroundColor: theme.tokens.control.fill,
                        boxShadow: theme.tokens.shadow.button,
                        color: copiedCoordinates
                          ? theme.tokens.emerald.text
                          : theme.tokens.text.secondary,
                        transition: `color ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, background-color ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, transform ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
                        '@media (hover: hover)': {
                          '&:hover': { backgroundColor: theme.tokens.control.fillHover },
                        },
                        '&:active': { transform: theme.tokens.press.icon },
                        '&::after': {
                          content: '""',
                          position: 'absolute',
                          left: 0,
                          right: 0,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          height: 44,
                        },
                      }}
                    >
                      {copiedCoordinates ? (
                        <CheckRoundedIcon sx={{ fontSize: 16 }} />
                      ) : (
                        <ContentCopyRoundedIcon sx={{ fontSize: 16 }} />
                      )}
                    </Box>
                  </Box>
                </Box>
              </Box>
              <Box sx={{ pl: 4 }}>
                <Link
                  href={`https://www.google.com/maps/search/?api=1&query=${item.latitude}%2C${item.longitude}`}
                  target="_blank"
                  rel="noopener"
                  underline="hover"
                  sx={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 1,
                    fontSize: '0.8rem',
                    fontWeight: 600,
                  }}
                >
                  Open in Google Maps <OpenInNewRoundedIcon sx={{ fontSize: 16 }} />
                </Link>
              </Box>
            </Paper>

            <Box className={classes.sectionHeader}>
              <BoltRoundedIcon sx={{ fontSize: 17, color: theme.tokens.text.secondary }} />
              <span>Power</span>
            </Box>
            <Paper elevation={0} className={classes.card}>
              <InfoRow
                label="Car Battery"
                value={
                  voltage != null
                    ? `${voltage.toFixed(1)} V · ${
                        voltage >= 13.4 ? 'Charging' : voltage < 12.0 ? 'Low' : 'Healthy'
                      }`
                    : '—'
                }
                color={
                  voltage == null
                    ? undefined
                    : voltage < 12.0
                      ? theme.tokens.amber.text
                      : theme.tokens.emerald.text
                }
              />
              <InfoRow
                label="Ignition"
                value={`${ignition ? 'Active' : 'Off'} · ${
                  attrs.charge !== false ? 'Connected' : 'Disconnected'
                }`}
              />
              <InfoRow
                label="Fuel Relay"
                value={`${isFuelCut ? 'Fuel Cut' : 'Normal'}${batt != null ? ` · ${batt} %` : ''}`}
                color={isFuelCut ? theme.tokens.crimson.text : theme.tokens.emerald.text}
              />
            </Paper>

            <Box className={classes.sectionHeader}>
              <ExploreRoundedIcon sx={{ fontSize: 17, color: theme.tokens.text.secondary }} />
              <span>Location</span>
            </Box>
            <Paper elevation={0} className={classes.card}>
              <InfoRow
                label="Speed"
                value={
                  isMoving
                    ? `${Math.round(speedFromKnots(item.speed || 0, speedUnit))} ${speedUnitString(
                        speedUnit,
                        t,
                      )} · ${formatCourse(item.course)} ${
                        CARDINAL_WORDS[getCompassCardinal(item.course)]
                      }`
                    : 'Stationary'
                }
              />
              <InfoRow
                label="Satellites"
                value={`${item.valid ? 'Valid Fix' : 'Last Known'}${
                  sat != null ? ` · ${sat} sat` : ''
                }`}
                color={
                  item.valid && (sat == null || sat > 3)
                    ? theme.tokens.emerald.text
                    : theme.tokens.amber.text
                }
              />
              <InfoRow
                label="Odometer"
                value={`${Math.round((attrs.totalDistance || 0) / 1000).toLocaleString()} km`}
              />
            </Paper>

            <Box className={classes.sectionHeader}>
              <CellTowerRoundedIcon sx={{ fontSize: 17, color: theme.tokens.text.secondary }} />
              <span>Cellular</span>
            </Box>
            <Paper elevation={0} className={classes.card}>
              <InfoRow
                label="Cellular Signal"
                value={`${rssi != null ? `${rssi}/31 CSQ` : '—'}${
                  carrierName ? ` · ${carrierName}` : ''
                }`}
              />
              <InfoRow
                label="Cell Tower"
                value={`${attrs.io3 && attrs.io4 ? `${attrs.io3}/${attrs.io4}` : '—'}`}
              />
            </Paper>

            <Box sx={{ mt: 2 }}>
              <Button
                size="small"
                onClick={() => setShowRaw((prev) => !prev)}
                endIcon={showRaw ? <ExpandLessRoundedIcon /> : <ExpandMoreRoundedIcon />}
                sx={{ textTransform: 'none', fontWeight: 600, color: theme.tokens.text.secondary }}
              >
                {showRaw ? 'Hide Raw Attributes' : 'Raw Attributes'}
              </Button>
              <Collapse
                in={showRaw}
                timeout={theme.tokens.motion.duration.base}
                easing={theme.tokens.motion.easing}
              >
                <Box sx={{ pt: 1, px: '4px', pb: '6px', mx: '-4px', mb: '-6px' }}>
                  <Paper elevation={0} className={classes.card}>
                    <Table size="small" sx={{ fontVariantNumeric: 'tabular-nums' }}>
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
                </Box>
              </Collapse>
            </Box>
          </Container>
        )}
      </div>
    </div>
  );
};

export default PositionPage;
