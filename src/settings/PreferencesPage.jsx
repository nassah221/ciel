import { useEffect, useRef, useState } from 'react';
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
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import CachedRoundedIcon from '@mui/icons-material/CachedRounded';
import DisplaySettingsRoundedIcon from '@mui/icons-material/DisplaySettingsRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import MapRoundedIcon from '@mui/icons-material/MapRounded';
import DirectionsCarRoundedIcon from '@mui/icons-material/DirectionsCarRounded';
import CodeRoundedIcon from '@mui/icons-material/CodeRounded';
import { useTranslation } from '../common/components/LocalizationProvider';
import PageLayout from '../common/components/PageLayout';
import SettingsMenu from './components/SettingsMenu';
import useMapStyles from '../map/core/useMapStyles';
import { loadImage, prepareMedallionIcon } from '../map/core/mapUtil';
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
  { id: 'car', label: 'Car' },
  { id: 'taxi', label: 'Taxi' },
  { id: 'van', label: 'Van' },
  { id: 'electricCar', label: 'Electric' },
  { id: 'truck', label: 'Truck' },
  { id: 'motorcycle', label: 'Motorcycle' },
];

const VEHICLE_COLOR_OPTIONS = [
  {
    // docs §4.4: "Auto" is the split Ocean Blue / Moving Emerald medallion.
    // Hard-edged halves (0/50/50/100), never a blended hue gradient.
    id: 'auto',
    label: 'Auto',
    background: `linear-gradient(135deg, ${MARKER_PALETTE.info.fill} 0 50%, ${MARKER_PALETTE.success.fill} 50% 100%)`,
  },
  ...['info', 'cobalt', 'success', 'warning', 'error'].map((id) => ({
    id,
    label: MARKER_PALETTE[id].label,
    background: MARKER_PALETTE[id].fill,
  })),
];

const POSITION_ITEMS = [
  { id: 'speed', label: 'Speed' },
  { id: 'power', label: 'Voltage' },
  { id: 'ignition', label: 'Ignition' },
  { id: 'dailyDistance', label: 'Today km' },
  { id: 'address', label: 'Address' },
  { id: 'totalDistance', label: 'Odometer' },
  { id: 'satVisible', label: 'Satellites' },
  { id: 'rssi', label: 'Signal' },
];

const ROUTE_TRAIL_OPTIONS = [
  { id: 'none', label: 'Off' },
  { id: 'selected', label: 'Selected' },
  { id: 'all', label: 'All' },
];

const DIRECTION_OPTIONS = [
  { id: 'none', label: 'Off' },
  { id: 'selected', label: 'Selected' },
  { id: 'all', label: 'Always' },
];
const Subtitle = ({ children }) => (
  <Typography variant="caption" sx={{ display: 'block', lineHeight: 1.3, color: 'text.secondary' }}>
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
        py: 0.5,
        borderRadius: '999px',
        border: 'none',
        backgroundColor: selected ? tokens.accent.soft : tokens.control.fill,
        color: selected ? tokens.accent.text : tokens.text.secondary,
        boxShadow: selected ? tokens.shadow.badge : tokens.shadow.button,
        transition: `background-color ${tokens.motion.duration.fast}ms ${tokens.motion.easing}, color ${tokens.motion.duration.fast}ms ${tokens.motion.easing}, box-shadow ${tokens.motion.duration.fast}ms ${tokens.motion.easing}, transform ${tokens.motion.duration.fast}ms ${tokens.motion.easing}`,
        '@media (hover: hover) and (pointer: fine)': {
          '&:hover': {
            backgroundColor: selected ? tokens.accent.softHover : tokens.control.fillHover,
          },
        },
        '&:active': { transform: tokens.press.button },
        ...sx,
      }}
    >
      {children}
    </Box>
  );
};

const PillGroup = ({ value, onChange, options, columns }) => (
  <Box
    sx={
      columns
        ? { display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: 1 }
        : { display: 'flex', flexWrap: 'wrap', gap: 1 }
    }
  >
    {options.map((option) => (
      <Pill
        key={option.id}
        selected={option.selected ?? value === option.id}
        onClick={() => onChange(option.id)}
        sx={
          columns
            ? {
                width: '100%',
                minWidth: 0,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }
            : undefined
        }
      >
        {option.label}
      </Pill>
    ))}
  </Box>
);

// The medallion the map actually draws, previewed at picker size.
const MedallionPreview = ({ iconKey, fill }) => {
  const canvasRef = useRef(null);
  useEffect(() => {
    let active = true;
    loadImage(mapIcons[mapIconKey(iconKey)]).then((icon) => {
      if (!active || !canvasRef.current) return;
      const imageData = prepareMedallionIcon(icon, fill);
      canvasRef.current.width = imageData.width;
      canvasRef.current.height = imageData.height;
      canvasRef.current.getContext('2d').putImageData(imageData, 0, 0);
    });
    return () => {
      active = false;
    };
  }, [iconKey, fill]);
  return <canvas ref={canvasRef} style={{ width: 38, height: 38, flexShrink: 0 }} />;
};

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
  const [copiedToken, setCopiedToken] = useState(false);
  const [tokenExpiration, setTokenExpiration] = useState(() =>
    dayjs().add(1, 'week').locale('en').format('YYYY-MM-DD'),
  );

  const mapStyles = useMapStyles();

  useEffect(() => {
    if (!copiedToken) return undefined;
    const timer = setTimeout(() => setCopiedToken(false), 1200);
    return () => clearTimeout(timer);
  }, [copiedToken]);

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
    const response = await fetchOrThrow(`api/users/${user.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(nextUser),
    });
    dispatch(sessionActions.updateUser(await response.json()));
    if (nextDevice) {
      const deviceResponse = await fetchOrThrow(`api/devices/${nextDevice.id}`, {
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
    const response = await fetchOrThrow('api/session/token', {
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

  const rawIcon = attributes.vehicleIcon || device?.category || 'car';
  const currentIcon = VEHICLE_ICON_OPTIONS.some((o) => o.id === rawIcon) ? rawIcon : 'car';
  const currentColor = attributes.vehicleColor || 'auto';
  const activeFill = MARKER_PALETTE[currentColor]?.fill || MARKER_PALETTE.info.fill;

  const positionItems = (attributes.positionItems?.split(',') || DEFAULT_POSITION_ITEMS).filter(
    Boolean,
  );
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
            padding: '14px',
            borderRadius: '16px',
            border: 'none',
            backgroundColor: tok.surface.deck,
            boxShadow: tok.shadow.card,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
            <DisplaySettingsRoundedIcon style={{ fontSize: 17, color: tok.accent.text }} />
            <span style={{ fontSize: '0.82rem', fontWeight: 800, color: tok.text.primary }}>
              Interface
            </span>
            <Typography
              variant="caption"
              aria-live="polite"
              sx={{
                px: 1,
                py: 0.25,
                borderRadius: '999px',
                fontSize: '0.66rem',
                fontWeight: 700,
                whiteSpace: 'nowrap',
                backgroundColor: tok.emerald.soft,
                color: tok.emerald.text,
                border: 'none',
                boxShadow: tok.shadow.badge,
                opacity: saved ? 1 : 0,
                transition: `opacity ${tok.motion.duration.swap}ms ${tok.motion.easing}`,
              }}
            >
              {t('sharedSaved')}
            </Typography>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
            <Button
              disableElevation
              startIcon={<CachedRoundedIcon fontSize="small" />}
              sx={{
                position: 'relative',
                whiteSpace: 'nowrap',
                height: 36,
                minHeight: 36,
                px: 2,
                fontSize: '0.8rem',
                fontWeight: 700,
                borderRadius: '999px',
                backgroundColor: tok.control.fill,
                color: tok.text.primary,
                border: 'none',
                boxShadow: tok.shadow.button,
                transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                '@media (hover: hover) and (pointer: fine)': {
                  '&:hover': { backgroundColor: tok.control.fillHover },
                },
                '&:active': { transform: tok.press.button },
                '&::after': { content: '""', position: 'absolute', inset: '-4px 0' },
              }}
              onClick={async () => {
                try {
                  if ('serviceWorker' in navigator) {
                    const registrations = await navigator.serviceWorker.getRegistrations();
                    await Promise.all(registrations.map((r) => r.unregister()));
                  }
                  if ('caches' in window) {
                    const keys = await window.caches.keys();
                    await Promise.all(keys.map((k) => window.caches.delete(k)));
                  }
                } catch {
                  // ignore
                }
                window.location.replace(`/?v=${Date.now()}`);
              }}
            >
              Reload UI
            </Button>
          </div>
        </div>
        {!readonly && (
          <>
            <Accordion defaultExpanded>
              <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                  <MapRoundedIcon sx={{ fontSize: 17, color: tok.accent.text, flexShrink: 0 }} />
                  <Typography variant="subtitle1" sx={{ fontSize: '0.82rem', fontWeight: 800 }}>
                    Map
                  </Typography>
                </Box>
              </AccordionSummary>
              <AccordionDetails className={classes.details} sx={{ px: '16px', pt: 0, pb: '16px' }}>
                <SettingRow
                  title="Auto Night Map"
                  control={
                    <Switch
                      checked={attributes.hasOwnProperty('mapDark') ? attributes.mapDark : true}
                      onChange={(e) => persist({ mapDark: e.target.checked })}
                      slotProps={{ input: { 'aria-label': 'Auto Night Map' } }}
                    />
                  }
                />
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                    Styles
                  </Typography>
                  <PillGroup
                    value={null}
                    onChange={toggleMapStyle}
                    columns={2}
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
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                    Trail
                  </Typography>
                  <PillGroup
                    value={attributes.mapLiveRoutes || 'none'}
                    onChange={(value) => persist({ mapLiveRoutes: value })}
                    options={ROUTE_TRAIL_OPTIONS}
                  />
                </Box>
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                    Heading
                  </Typography>
                  <PillGroup
                    value={attributes.mapDirection || 'selected'}
                    onChange={(value) => persist({ mapDirection: value })}
                    options={DIRECTION_OPTIONS}
                  />
                </Box>
              </AccordionDetails>
            </Accordion>
            <Accordion defaultExpanded>
              <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                  <DirectionsCarRoundedIcon
                    sx={{ fontSize: 17, color: tok.accent.text, flexShrink: 0 }}
                  />
                  <Typography variant="subtitle1" sx={{ fontSize: '0.82rem', fontWeight: 800 }}>
                    Vehicle
                  </Typography>
                </Box>
              </AccordionSummary>
              <AccordionDetails className={classes.details} sx={{ px: '16px', pt: 0, pb: '16px' }}>
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                    gap: 1,
                  }}
                >
                  {VEHICLE_ICON_OPTIONS.map((option) => {
                    const selected = currentIcon === option.id;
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
                          gap: 1,
                          py: 1,
                          px: 1,
                          minHeight: 80,
                          borderRadius: '12px',
                          border: 'none',
                          backgroundColor: selected ? tok.accent.soft : tok.control.fill,
                          boxShadow: selected ? tok.shadow.cardSelected : tok.shadow.button,
                          transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, box-shadow ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                          '@media (hover: hover) and (pointer: fine)': {
                            '&:hover': {
                              backgroundColor: selected
                                ? tok.accent.softHover
                                : tok.control.fillHover,
                            },
                          },
                          '&:active': { transform: tok.press.button },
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
                <Box
                  role="radiogroup"
                  aria-label="Vehicle pointer color"
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-around',
                    py: 0.5,
                  }}
                >
                  {VEHICLE_COLOR_OPTIONS.map((option) => {
                    const selected = currentColor === option.id;
                    return (
                      <Box
                        key={option.id}
                        component="button"
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        aria-label={option.label}
                        title={option.label}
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
                          position: 'relative',
                          appearance: 'none',
                          cursor: 'pointer',
                          width: 30,
                          height: 30,
                          p: 0,
                          borderRadius: '50%',
                          background: option.background,
                          boxShadow: selected
                            ? `0 0 0 2.5px ${tok.accent.solid}, ${tok.shadow.deck}`
                            : `0 0 0 1px ${tok.hairlineStrong}`,
                          transition: `box-shadow ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                          '&:active': { transform: tok.press.icon },
                          '&::after': {
                            content: '""',
                            position: 'absolute',
                            inset: -7,
                          },
                        }}
                      />
                    );
                  })}
                </Box>
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                    Telemetry
                  </Typography>
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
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
          <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
              <CodeRoundedIcon sx={{ fontSize: 17, color: tok.accent.text, flexShrink: 0 }} />
              <Typography variant="subtitle1" sx={{ fontSize: '0.82rem', fontWeight: 800 }}>
                Developer
              </Typography>
            </Box>
          </AccordionSummary>
          <AccordionDetails className={classes.details} sx={{ px: '16px', pt: 0, pb: '16px' }}>
            <TextField
              label={t('userExpirationTime')}
              type="date"
              value={tokenExpiration}
              onChange={(e) => {
                setTokenExpiration(e.target.value);
                setToken(null);
              }}
              sx={{
                '& .MuiInputBase-input': {
                  minHeight: MIN_TAP_SIZE,
                  fontVariantNumeric: 'tabular-nums',
                },
              }}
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
                        <CachedRoundedIcon fontSize="small" />
                      </IconButton>
                      <IconButton
                        size="small"
                        edge="end"
                        aria-label={copiedToken ? 'API token copied' : 'Copy API token'}
                        title={copiedToken ? 'Copied' : 'Copy API token'}
                        sx={{
                          width: MIN_TAP_SIZE,
                          height: MIN_TAP_SIZE,
                          color: copiedToken ? tok.emerald.text : undefined,
                          transition: `color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                        }}
                        onClick={() => {
                          setCopiedToken(true);
                          navigator.clipboard?.writeText(token).catch(() => {});
                        }}
                        disabled={!token}
                      >
                        {copiedToken ? (
                          <CheckRoundedIcon fontSize="small" />
                        ) : (
                          <ContentCopyRoundedIcon fontSize="small" />
                        )}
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
