import { useEffect, useState } from 'react';
import dayjs from 'dayjs';
import { useDispatch, useSelector } from 'react-redux';
import {
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Typography,
  Container,
  FormControl,
  InputAdornment,
  IconButton,
  OutlinedInput,
  TextField,
  Button,
  Switch,
  Box,
  useTheme,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import CachedIcon from '@mui/icons-material/Cached';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import { useTranslation } from '../common/components/LocalizationProvider';
import PageLayout from '../common/components/PageLayout';
import SettingsMenu from './components/SettingsMenu';
import useMapStyles from '../map/core/useMapStyles';
import { MARKER_PALETTE, mapIcons, mapIconKey } from '../map/core/preloadImages';
import { useCatch } from '../reactHelper';
import { sessionActions, devicesActions } from '../store';
import { useRestriction } from '../common/util/permissions';
import useSettingsStyles from './common/useSettingsStyles';
import fetchOrThrow from '../common/util/fetchOrThrow';

// WCAG 2.5.5 / Material: minimum touch target.
const MIN_TAP_SIZE = 44;

const DEFAULT_ACTIVE_MAP_STYLES = ['locationIqStreets', 'locationIqDark', 'openFreeMap'];
const EXCLUDED_REGIONAL_STYLES = new Set([
  'yandexMap',
  'yandexSat',
  'autoNavi',
  'autoNaviSatellite',
  'tencentMap',
  'ordnanceSurvey',
]);
const DEFAULT_POSITION_ITEMS = ['speed', 'power', 'ignition', 'dailyDistance', 'address'];

const VEHICLE_ICON_OPTIONS = [
  { id: 'navigation', label: 'Navigation' },
  { id: 'car', label: 'Car' },
  { id: 'taxi', label: 'Sedan' },
  { id: 'electricCar', label: 'Sport / EV' },
  { id: 'van', label: 'SUV' },
  { id: 'truck', label: 'Truck' },
  { id: 'motorcycle', label: 'Motorcycle' },
  { id: 'pin', label: 'Pin' },
];

const VEHICLE_COLOR_OPTIONS = [
  { id: 'auto', label: 'Auto (Blue Parked · Green Moving)', fill: MARKER_PALETTE.info.fill },
  ...['info', 'cobalt', 'success', 'warning', 'error'].map((id) => ({
    id,
    label: MARKER_PALETTE[id].label,
    fill: MARKER_PALETTE[id].fill,
  })),
];

// SinoTrack telemetry exposed in the bottom vehicle status sheet.
const POSITION_ITEMS = [
  { id: 'speed', label: 'Speed' },
  { id: 'power', label: 'Battery Voltage' },
  { id: 'ignition', label: 'Ignition' },
  { id: 'dailyDistance', label: "Today's Distance" },
  { id: 'address', label: 'Address' },
  { id: 'totalDistance', label: 'Total Odometer' },
  { id: 'satVisible', label: 'Satellites' },
  { id: 'rssi', label: 'GSM Signal' },
];

const ROUTE_TRAIL_OPTIONS = [
  { id: 'none', label: 'Off' },
  { id: 'selected', label: 'Selected Vehicle' },
  { id: 'all', label: 'All Vehicles' },
];

const DIRECTION_OPTIONS = [
  { id: 'none', label: 'Off' },
  { id: 'selected', label: 'Moving / Selected' },
  { id: 'all', label: 'Always' },
];

const Subtitle = ({ children }) => (
  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.3 }}>
    {children}
  </Typography>
);

const SettingRow = ({ title, subtitle, control }) => (
  <Box
    component="label"
    sx={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 1.5,
      minHeight: 48,
      cursor: control ? 'pointer' : 'default',
    }}
  >
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
        {title}
      </Typography>
      {subtitle && <Subtitle>{subtitle}</Subtitle>}
    </Box>
    {control}
  </Box>
);

const Pill = ({ selected, onClick, children, sx }) => {
  const { tokens } = useTheme();
  return (
    <Box
      component="button"
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      sx={{
        appearance: 'none',
        cursor: 'pointer',
        fontFamily: 'inherit',
        fontSize: '0.8rem',
        fontWeight: selected ? 700 : 600,
        minHeight: 36,
        px: 1.5,
        py: 0.6,
        borderRadius: 999,
        border: `1px solid ${selected ? tokens.accent.border : tokens.hairline}`,
        backgroundColor: selected ? tokens.accent.soft : 'transparent',
        color: selected ? tokens.accent.text : tokens.text.secondary,
        transition: 'all 150ms ease',
        '&:active': { transform: 'scale(0.97)' },
        ...sx,
      }}
    >
      {children}
    </Box>
  );
};

const PillGroup = ({ value, onChange, options }) => (
  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
    {options.map((option) => (
      <Pill
        key={option.id}
        selected={option.selected ?? value === option.id}
        onClick={() => onChange(option.id)}
      >
        {option.label}
      </Pill>
    ))}
  </Box>
);

// The medallion the map actually draws, previewed at picker size.
const MedallionPreview = ({ iconKey, fill }) => (
  <Box
    sx={{
      width: 34,
      height: 34,
      borderRadius: '50%',
      backgroundColor: fill,
      border: '2px solid #FFFFFF',
      boxShadow: '0 1px 3px rgba(15, 23, 42, 0.35)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    }}
  >
    <img
      src={mapIcons[mapIconKey(iconKey)]}
      alt=""
      style={{ width: 19, height: 19, filter: 'brightness(0) invert(1)' }}
    />
  </Box>
);

const PreferencesPage = () => {
  const { classes } = useSettingsStyles();
  const theme = useTheme();
  const tok = theme.tokens;
  const dispatch = useDispatch();
  const t = useTranslation();

  const readonly = useRestriction('readonly');

  const user = useSelector((state) => state.session.user);
  const devices = useSelector((state) => state.devices.items);
  const selectedDeviceId = useSelector((state) => state.devices.selectedId);
  const device = devices[selectedDeviceId] || Object.values(devices)[0];

  const [attributes, setAttributes] = useState(user.attributes);
  const [saved, setSaved] = useState(false);

  const versionApp = import.meta.env.VITE_APP_VERSION;
  const versionServer = useSelector((state) => state.session.server.version);
  const socket = useSelector((state) => state.session.socket);

  const [token, setToken] = useState(null);
  const [tokenExpiration, setTokenExpiration] = useState(() =>
    dayjs().add(1, 'week').locale('en').format('YYYY-MM-DD'),
  );

  const mapStyles = useMapStyles();

  useEffect(() => {
    if (!saved) return undefined;
    const timer = setTimeout(() => setSaved(false), 1800);
    return () => clearTimeout(timer);
  }, [saved]);

  // Every control applies immediately: local state + Redux first (the map and
  // the UI react in the same frame), the PUTs follow in the background.
  const persist = useCatch(async (changes, nextDevice) => {
    const nextUser = { ...user, attributes: { ...attributes, ...changes } };
    setAttributes(nextUser.attributes);
    dispatch(sessionActions.updateUser(nextUser));
    const response = await fetchOrThrow(`/api/users/${user.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(nextUser),
    });
    dispatch(sessionActions.updateUser(await response.json()));
    if (nextDevice) {
      const deviceResponse = await fetchOrThrow(`/api/devices/${nextDevice.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextDevice),
      });
      dispatch(devicesActions.update([await deviceResponse.json()]));
    }
    setSaved(true);
  });

  const generateToken = useCatch(async () => {
    const expiration = dayjs(tokenExpiration, 'YYYY-MM-DD').toISOString();
    const response = await fetchOrThrow('/api/session/token', {
      method: 'POST',
      body: new URLSearchParams(`expiration=${expiration}`),
    });
    setToken(await response.text());
  });

  const activeMapStyles = (
    attributes.activeMapStyles?.split(',') || DEFAULT_ACTIVE_MAP_STYLES
  ).filter(Boolean);
  const toggleMapStyle = (id) => {
    const next = activeMapStyles.includes(id)
      ? activeMapStyles.filter((style) => style !== id)
      : [...activeMapStyles, id];
    persist({ activeMapStyles: next.join(',') });
  };

  const currentIcon = attributes.vehicleIcon || device?.category || 'car';
  const currentColor = attributes.vehicleColor || 'auto';
  const activeFill = MARKER_PALETTE[currentColor]?.fill || MARKER_PALETTE.info.fill;

  const positionItems = (
    attributes.positionItems?.split(',') || DEFAULT_POSITION_ITEMS
  ).filter(Boolean);
  const togglePositionItem = (id) => {
    const next = positionItems.includes(id)
      ? positionItems.filter((item) => item !== id)
      : [...positionItems, id];
    persist({ positionItems: next.join(',') });
  };

  return (
    <PageLayout menu={<SettingsMenu />} breadcrumbs={['settingsTitle', 'sharedPreferences']}>
      <Container maxWidth="xs" className={classes.container}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '14px 16px',
            borderRadius: 16,
            border: `1px solid ${tok.hairlineStrong}`,
            backgroundColor: tok.accent.soft,
            marginBottom: 8,
          }}
        >
          <div>
            <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
              App Interface
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Pull latest UI bundle without clearing app data
            </Typography>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
            <Typography
              variant="caption"
              aria-live="polite"
              sx={{
                mr: 1,
                px: 1,
                py: 0.25,
                borderRadius: 999,
                fontWeight: 700,
                whiteSpace: 'nowrap',
                backgroundColor: tok.emerald.soft,
                color: tok.emerald.text,
                border: `1px solid ${tok.emerald.border}`,
                opacity: saved ? 1 : 0,
                transition: 'opacity 200ms ease',
              }}
            >
              {t('sharedSaved')}
            </Typography>
            <Button
              variant="contained"
              disableElevation
              startIcon={<CachedIcon fontSize="small" />}
              sx={{
                position: 'relative',
                whiteSpace: 'nowrap',
                height: 36,
                minHeight: 36,
                px: 2,
                fontSize: '0.8rem',
                fontWeight: 700,
                borderRadius: 999,
                '&::after': { content: '""', position: 'absolute', inset: '-4px 0' },
              }}
              onClick={() => {
                window.location.href = `/?v=${Date.now()}`;
              }}
            >
              Reload UI
            </Button>
          </div>
        </div>
        {!readonly && (
          <>
            <Accordion defaultExpanded>
              <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                <Typography variant="subtitle1">Map &amp; Appearance</Typography>
              </AccordionSummary>
              <AccordionDetails className={classes.details}>
                <SettingRow
                  title="Auto Night Map"
                  subtitle="Switch the map to dark tiles when dark mode is on"
                  control={
                    <Switch
                      checked={attributes.hasOwnProperty('mapDark') ? attributes.mapDark : true}
                      onChange={(e) => persist({ mapDark: e.target.checked })}
                      slotProps={{ input: { 'aria-label': 'Auto Night Map' } }}
                    />
                  }
                />
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.75 }}>
                    Available Map Styles
                  </Typography>
                  <PillGroup
                    value={null}
                    onChange={toggleMapStyle}
                    options={mapStyles
                      .filter((style) => style.available && !EXCLUDED_REGIONAL_STYLES.has(style.id))
                      .map((style) => ({
                        id: style.id,
                        label: style.title,
                        selected: activeMapStyles.includes(style.id),
                      }))}
                  />
                </Box>
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                    Live Route Trail
                  </Typography>
                  <Subtitle>
                    Draw a live breadcrumb trail behind moving vehicles on the main map
                  </Subtitle>
                  <Box sx={{ mt: 1 }}>
                    <PillGroup
                      value={attributes.mapLiveRoutes || 'none'}
                      onChange={(value) => persist({ mapLiveRoutes: value })}
                      options={ROUTE_TRAIL_OPTIONS}
                    />
                  </Box>
                </Box>
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                    Heading Pointer
                  </Typography>
                  <Subtitle>Show directional heading nose on the vehicle marker</Subtitle>
                  <Box sx={{ mt: 1 }}>
                    <PillGroup
                      value={attributes.mapDirection || 'selected'}
                      onChange={(value) => persist({ mapDirection: value })}
                      options={DIRECTION_OPTIONS}
                    />
                  </Box>
                </Box>
              </AccordionDetails>
            </Accordion>
            <Accordion defaultExpanded>
              <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                <Typography variant="subtitle1">Vehicle Pointer &amp; Status</Typography>
              </AccordionSummary>
              <AccordionDetails className={classes.details}>
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.75 }}>
                    Vehicle Pointer Icon
                  </Typography>
                  <Box
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                      gap: 1,
                    }}
                  >
                    {VEHICLE_ICON_OPTIONS.map((option) => {
                      const selected =
                        currentIcon === option.id ||
                        (option.id === 'pin' && currentIcon === 'default');
                      return (
                        <Box
                          key={option.id}
                          component="button"
                          type="button"
                          aria-pressed={selected}
                          onClick={() =>
                            persist(
                              { vehicleIcon: option.id },
                              device && { ...device, category: option.id },
                            )
                          }
                          sx={{
                            appearance: 'none',
                            cursor: 'pointer',
                            fontFamily: 'inherit',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 0.75,
                            py: 1.25,
                            px: 0.5,
                            minHeight: 80,
                            borderRadius: 3,
                            border: selected
                              ? `1.5px solid ${tok.accent.border}`
                              : `1px solid ${tok.hairline}`,
                            backgroundColor: selected ? tok.accent.soft : tok.surface.subtle,
                            transition: 'all 150ms ease',
                          }}
                        >
                          <MedallionPreview iconKey={option.id} fill={activeFill} />
                          <Typography
                            variant="caption"
                            sx={{
                              fontWeight: selected ? 700 : 600,
                              fontSize: '0.7rem',
                              lineHeight: 1.15,
                              textAlign: 'center',
                              color: selected ? tok.accent.text : 'text.primary',
                            }}
                          >
                            {option.label}
                          </Typography>
                        </Box>
                      );
                    })}
                  </Box>
                </Box>
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.75 }}>
                    Vehicle Pointer Color
                  </Typography>
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                    {VEHICLE_COLOR_OPTIONS.map((option) => {
                      const selected = currentColor === option.id;
                      return (
                        <Pill
                          key={option.id}
                          selected={selected}
                          onClick={() =>
                            persist(
                              { vehicleColor: option.id },
                              device && {
                                ...device,
                                attributes: { ...device.attributes, iconColor: option.id },
                              },
                            )
                          }
                          sx={{
                            width: '100%',
                            minHeight: MIN_TAP_SIZE,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 1,
                            justifyContent: 'flex-start',
                            fontSize: '0.85rem',
                          }}
                        >
                          <Box
                            sx={{
                              width: 16,
                              height: 16,
                              borderRadius: '50%',
                              backgroundColor: option.fill,
                              border: '2px solid #FFFFFF',
                              boxShadow: `0 0 0 1px ${tok.hairlineStrong}`,
                              flexShrink: 0,
                            }}
                          />
                          {option.label}
                        </Pill>
                      );
                    })}
                  </Box>
                </Box>
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                    Popup Card Telemetry
                  </Typography>
                  <Subtitle>Metrics shown when expanding the bottom vehicle status sheet</Subtitle>
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 1 }}>
                    {POSITION_ITEMS.map((item) => (
                      <Pill
                        key={item.id}
                        selected={positionItems.includes(item.id)}
                        onClick={() => togglePositionItem(item.id)}
                      >
                        {item.label}
                      </Pill>
                    ))}
                  </Box>
                </Box>
              </AccordionDetails>
            </Accordion>
          </>
        )}
        <Accordion>
          <AccordionSummary expandIcon={<ExpandMoreIcon />}>
            <Typography variant="subtitle1">Developer &amp; System Info</Typography>
          </AccordionSummary>
          <AccordionDetails className={classes.details}>
            <TextField
              label={t('userExpirationTime')}
              type="date"
              value={tokenExpiration}
              onChange={(e) => {
                setTokenExpiration(e.target.value);
                setToken(null);
              }}
              sx={{ '& .MuiInputBase-input': { minHeight: MIN_TAP_SIZE } }}
            />
            <FormControl>
              <OutlinedInput
                multiline
                rows={6}
                readOnly
                type="text"
                value={token || ''}
                endAdornment={
                  <InputAdornment position="end">
                    <div className={classes.verticalActions}>
                      <IconButton
                        size="small"
                        edge="end"
                        aria-label="Generate API token"
                        title="Generate API token"
                        sx={{ width: MIN_TAP_SIZE, height: MIN_TAP_SIZE }}
                        onClick={generateToken}
                        disabled={!!token}
                      >
                        <CachedIcon fontSize="small" />
                      </IconButton>
                      <IconButton
                        size="small"
                        edge="end"
                        aria-label="Copy API token"
                        title="Copy API token"
                        sx={{ width: MIN_TAP_SIZE, height: MIN_TAP_SIZE }}
                        onClick={() => navigator.clipboard.writeText(token)}
                        disabled={!token}
                      >
                        <ContentCopyIcon fontSize="small" />
                      </IconButton>
                    </div>
                  </InputAdornment>
                }
              />
            </FormControl>
            <TextField value={versionApp} label={t('settingsAppVersion')} disabled />
            <TextField value={versionServer || '-'} label={t('settingsServerVersion')} disabled />
            <TextField
              value={socket ? t('deviceStatusOnline') : t('deviceStatusOffline')}
              label={t('settingsConnection')}
              disabled
            />
          </AccordionDetails>
        </Accordion>
      </Container>
    </PageLayout>
  );
};

export default PreferencesPage;
