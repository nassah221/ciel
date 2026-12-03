import { useCallback, useReducer, useState } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import {
  Avatar,
  Box,
  Button,
  Divider,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Menu,
  MenuItem,
  OutlinedInput,
  Skeleton,
  Switch,
  Typography,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import DirectionsCarRoundedIcon from '@mui/icons-material/DirectionsCarRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import LinkRoundedIcon from '@mui/icons-material/LinkRounded';
import MoreVertRoundedIcon from '@mui/icons-material/MoreVertRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import SettingsRemoteRoundedIcon from '@mui/icons-material/SettingsRemoteRounded';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import { useTheme } from '@mui/material/styles';
import { useAsyncTask, useScrollToLoad, pageSize } from '../reactHelper';
import { useTranslation } from '../common/components/LocalizationProvider';
import PageLayout from '../common/components/PageLayout';
import SettingsMenu from './components/SettingsMenu';
import RemoveDialog from '../common/components/RemoveDialog';
import { formatAddress, formatAgeShort, formatStatus, formatTime } from '../common/util/formatter';
import { useDeviceReadonly, useManager, useRestriction } from '../common/util/permissions';
import { usePreference } from '../common/util/preferences';
import usePersistedState from '../common/util/usePersistedState';
import fetchOrThrow from '../common/util/fetchOrThrow';
import AddressValue from '../common/components/AddressValue';
import exportExcel from '../common/util/exportExcel';
import { mapIconKey, mapIcons } from '../map/core/preloadImages';

const DevicesPage = () => {
  const theme = useTheme();
  const tok = theme.tokens;
  const navigate = useNavigate();
  const t = useTranslation();

  const groups = useSelector((state) => state.groups.items);
  const positions = useSelector((state) => state.session.positions);
  const user = useSelector((state) => state.session.user);

  const manager = useManager();
  const deviceReadonly = useDeviceReadonly();
  const limitCommands = useRestriction('limitCommands');
  const shareDisabled = useRestriction('disableShare');
  const coordinateFormat = usePreference('coordinateFormat');

  const [reloadKey, reload] = useReducer((k) => k + 1, 0);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchKeyword, setSearchKeyword] = useState('');
  const [showAll, setShowAll] = usePersistedState('showAllDevices', false);
  const [hasMore, setHasMore] = useState(true);
  const [menuState, setMenuState] = useState({ anchorEl: null, device: null });
  const [removingId, setRemovingId] = useState(null);

  const loadItems = useCallback(
    async (offset, signal) => {
      const query = new URLSearchParams({ all: showAll, limit: pageSize, offset });
      if (searchKeyword) {
        query.append('keyword', searchKeyword);
      }
      const response = await fetchOrThrow(`api/devices?${query.toString()}`, { signal });
      const data = await response.json();
      setItems((previous) => (offset ? [...previous, ...data] : data));
      setHasMore(data.length >= pageSize);
      setLoading(false);
    },
    [searchKeyword, showAll],
  );

  const sentinelRef = useScrollToLoad(() => loadItems(items.length));

  useAsyncTask(
    async ({ signal }) => {
      void reloadKey;
      setLoading(true);
      setItems([]);
      await loadItems(0, signal);
    },
    [reloadKey, loadItems],
  );

  const handleExport = async () => {
    const data = items.map((item) => ({
      [t('sharedName')]: item.name,
      [t('deviceIdentifier')]: item.uniqueId,
      [t('groupParent')]: item.groupId ? groups[item.groupId]?.name : null,
      [t('sharedPhone')]: item.phone,
      [t('deviceModel')]: item.model,
      [t('deviceContact')]: item.contact,
      [t('userExpirationTime')]: formatTime(item.expirationTime, 'date'),
      [t('deviceStatus')]: formatStatus(item.status, t),
      [t('deviceLastUpdate')]: formatTime(item.lastUpdate, 'minutes'),
      [t('positionAddress')]: positions[item.id]
        ? formatAddress(positions[item.id], coordinateFormat)
        : '',
    }));
    const sheets = new Map();
    sheets.set('Vehicles', data);
    await exportExcel('Vehicles', 'devices.xlsx', sheets, theme);
  };

  const closeMenu = () => setMenuState({ anchorEl: null, device: null });
  const showSearch = items.length > 3 || searchKeyword.length > 0;
  const cardBase = {
    borderRadius: '16px',
    backgroundColor: tok.surface.deck,
    boxShadow: tok.shadow.card,
    border: 'none',
    padding: '14px 16px',
  };

  return (
    <PageLayout menu={<SettingsMenu />} breadcrumbs={['settingsTitle', 'Vehicles']}>
      <Box
        className="page-scroll-shell"
        sx={{
          backgroundColor: tok.surface.page,
        }}
      >
        <Box className="page-card-stack">
          {/* Garage Header Card */}
          <Box
            sx={{
              ...cardBase,
              display: 'flex',
              flexDirection: 'column',
              gap: 1.5,
            }}
          >
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 1.5,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
                <DirectionsCarRoundedIcon
                  sx={{ fontSize: 17, color: tok.accent.text, flexShrink: 0 }}
                />
                <Typography
                  sx={{
                    fontSize: '0.82rem',
                    fontWeight: 800,
                    color: tok.text.primary,
                  }}
                >
                  Vehicles
                </Typography>
                {!loading && (
                  <Box
                    component="span"
                    sx={{
                      px: 1,
                      py: '1px',
                      borderRadius: '999px',
                      backgroundColor: tok.accent.soft,
                      color: tok.accent.text,
                      boxShadow: tok.shadow.badge,
                      fontSize: '0.66rem',
                      fontWeight: 700,
                      fontVariantNumeric: 'tabular-nums',
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}
                  >
                    {items.length}
                  </Box>
                )}
              </Box>
              {!deviceReadonly && (
                <Button
                  variant="contained"
                  disableElevation
                  startIcon={<AddRoundedIcon sx={{ fontSize: 17 }} />}
                  onClick={() => navigate('/settings/device')}
                  sx={{
                    position: 'relative',
                    height: 36,
                    minHeight: 36,
                    px: 2,
                    borderRadius: '999px',
                    backgroundColor: tok.accent.solid,
                    color: tok.accent.onSolid,
                    boxShadow: tok.shadow.primary,
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    textTransform: 'none',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    '@media (hover: hover) and (pointer: fine)': {
                      '&:hover': { backgroundColor: tok.accent.fill },
                    },
                    '&:active': { transform: tok.press.button },
                    '&::after': {
                      content: '""',
                      position: 'absolute',
                      inset: '-4px 0',
                    },
                  }}
                >
                  Add Vehicle
                </Button>
              )}
            </Box>

            {showSearch && (
              <OutlinedInput
                size="small"
                fullWidth
                placeholder="Search vehicles by name or IMEI"
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                inputProps={{ 'aria-label': 'Search vehicles' }}
                startAdornment={
                  <InputAdornment position="start">
                    <SearchRoundedIcon sx={{ fontSize: 18, color: tok.text.secondary }} />
                  </InputAdornment>
                }
                sx={{
                  borderRadius: '12px',
                  backgroundColor: tok.surface.input,
                }}
              />
            )}
          </Box>

          {/* Loading Skeleton Cards */}
          {loading && items.length === 0 && (
            <>
              {[0, 1].map((idx) => (
                <Box
                  key={idx}
                  sx={{
                    ...cardBase,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.5,
                  }}
                >
                  <Skeleton variant="circular" width={40} height={40} sx={{ flexShrink: 0 }} />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Skeleton variant="text" width="46%" height={20} />
                    <Skeleton variant="text" width="72%" height={16} />
                  </Box>
                </Box>
              ))}
            </>
          )}

          {/* Empty State */}
          {!loading && items.length === 0 && (
            <Box
              sx={{
                ...cardBase,
                textAlign: 'center',
                py: 3,
              }}
            >
              <Typography
                sx={{
                  fontSize: '0.86rem',
                  fontWeight: 700,
                  color: tok.text.primary,
                  overflowWrap: 'anywhere',
                }}
              >
                {searchKeyword ? `No vehicles match "${searchKeyword}"` : 'No vehicles yet'}
              </Typography>
              <Typography sx={{ fontSize: '0.75rem', color: tok.text.secondary, mt: 0.5 }}>
                {searchKeyword
                  ? 'Try clearing the search filter.'
                  : 'Add a GPS tracker to monitor it on the map.'}
              </Typography>
            </Box>
          )}

          {/* Vehicle Cards */}
          {items.map((item, idx) => {
            const pos = positions[item.id];
            const isOnline = item.status === 'online';
            const statusLabel = isOnline
              ? 'Online'
              : item.status === 'offline'
                ? 'Offline'
                : 'Unknown';
            const statusTone = isOnline ? tok.emerald : tok.neutral;
            const ageLabel = item.lastUpdate ? formatAgeShort(item.lastUpdate) : null;
            const metaParts = [
              item.uniqueId ? `IMEI ${item.uniqueId}` : null,
              ageLabel,
              item.model || null,
            ].filter(Boolean);

            return (
              <Box
                key={item.id}
                ref={idx === items.length - 1 && hasMore ? sentinelRef : undefined}
                data-testid={`vehicle-card-${item.id}`}
                sx={{
                  ...cardBase,
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 0.75,
                }}
              >
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.5,
                    minWidth: 0,
                    '@media (max-width: 379px)': {
                      flexWrap: 'wrap',
                    },
                  }}
                >
                  <Avatar
                    sx={{
                      width: 40,
                      height: 40,
                      flexShrink: 0,
                      backgroundColor: statusTone.soft,
                      border: `1.5px solid ${statusTone.text}`,
                    }}
                  >
                    <img
                      src={mapIcons[mapIconKey(item.category)]}
                      alt=""
                      style={{
                        width: 20,
                        height: 20,
                        filter:
                          theme.palette.mode === 'dark'
                            ? 'brightness(0) invert(1)'
                            : 'brightness(0)',
                        opacity: theme.palette.mode === 'dark' ? 1 : 0.88,
                      }}
                    />
                  </Avatar>

                  <Box sx={{ flex: '1 1 160px', minWidth: 0 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
                      <Typography
                        dir="auto"
                        sx={{
                          fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
                          fontSize: '0.94rem',
                          fontWeight: 800,
                          letterSpacing: '-0.015em',
                          color: tok.text.primary,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {item.name}
                      </Typography>
                      <Box
                        component="span"
                        sx={{
                          px: 1,
                          py: '1px',
                          borderRadius: '999px',
                          backgroundColor: statusTone.soft,
                          color: statusTone.text,
                          boxShadow: tok.shadow.badge,
                          fontSize: '0.66rem',
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                        }}
                      >
                        {statusLabel}
                      </Box>
                    </Box>

                    {metaParts.length > 0 && (
                      <Typography
                        dir="auto"
                        sx={{
                          minWidth: 0,
                          fontSize: '0.73rem',
                          fontWeight: 500,
                          color: tok.text.secondary,
                          fontVariantNumeric: 'tabular-nums',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          mt: 0.25,
                        }}
                      >
                        {metaParts.join(' · ')}
                      </Typography>
                    )}
                  </Box>

                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 0.75,
                      flexShrink: 0,
                      ml: 'auto',
                    }}
                  >
                    {!deviceReadonly && (
                      <Box
                        component="button"
                        type="button"
                        onClick={() => navigate(`/settings/device/${item.id}`)}
                        sx={{
                          position: 'relative',
                          appearance: 'none',
                          cursor: 'pointer',
                          fontFamily: 'inherit',
                          height: 32,
                          px: 1.5,
                          borderRadius: '999px',
                          border: 'none',
                          backgroundColor: tok.control.fill,
                          color: tok.text.primary,
                          boxShadow: tok.shadow.button,
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                          '&::after': {
                            content: '""',
                            position: 'absolute',
                            top: '50%',
                            left: '50%',
                            transform: 'translate(-50%, -50%)',
                            width: 'max(100%, 44px)',
                            height: 44,
                          },
                          '@media (hover: hover) and (pointer: fine)': {
                            '&:hover': { backgroundColor: tok.control.fillHover },
                          },
                          '&:active': { transform: tok.press.button },
                        }}
                      >
                        Edit
                      </Box>
                    )}
                    <IconButton
                      size="small"
                      aria-label={`More actions for ${item.name}`}
                      onClick={(e) => setMenuState({ anchorEl: e.currentTarget, device: item })}
                      sx={{
                        position: 'relative',
                        width: 32,
                        height: 32,
                        mr: -0.75,
                        color: tok.text.secondary,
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
                          '&:hover': { backgroundColor: tok.surface.hoverSoft },
                        },
                        '&:active': { transform: tok.press.icon },
                      }}
                    >
                      <MoreVertRoundedIcon fontSize="small" />
                    </IconButton>
                  </Box>
                </Box>

                {pos && (
                  <Typography
                    dir="auto"
                    sx={{
                      pl: '52px',
                      fontSize: '0.73rem',
                      color: tok.text.secondary,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    <AddressValue
                      latitude={pos.latitude}
                      longitude={pos.longitude}
                      originalAddress={pos.address}
                    />
                  </Typography>
                )}
              </Box>
            );
          })}

          {/* Bottom Utility Bar */}
          {!loading && (
            <Box
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 1.5,
                pt: 0.5,
              }}
            >
              <Button
                disableElevation
                disabled={items.length === 0}
                startIcon={<DownloadRoundedIcon sx={{ fontSize: 16 }} />}
                onClick={handleExport}
                sx={{
                  position: 'relative',
                  height: 34,
                  minHeight: 34,
                  px: 1.75,
                  borderRadius: '999px',
                  border: 'none',
                  backgroundColor: tok.control.fill,
                  color: tok.text.primary,
                  boxShadow: tok.shadow.button,
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  textTransform: 'none',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover:not(:disabled)': { backgroundColor: tok.control.fillHover },
                  },
                  '&:active:not(:disabled)': { transform: tok.press.button },
                  '&:disabled': {
                    backgroundColor: tok.control.disabledBg,
                    color: tok.control.disabledText,
                    boxShadow: 'none',
                  },
                  '&::after': {
                    content: '""',
                    position: 'absolute',
                    inset: '-5px 0',
                  },
                }}
              >
                Export Excel
              </Button>

              {manager && (
                <FormControlLabel
                  sx={{ mr: 0 }}
                  control={
                    <Switch
                      checked={showAll}
                      onChange={(e) => setShowAll(e.target.checked)}
                      size="small"
                      sx={{
                        '&.MuiSwitch-root': {
                          position: 'relative',
                          overflow: 'visible',
                          '&::after': {
                            content: '""',
                            position: 'absolute',
                            top: '50%',
                            left: '50%',
                            width: 'max(100%, 44px)',
                            height: 44,
                            transform: 'translate(-50%, -50%)',
                          },
                        },
                      }}
                    />
                  }
                  label={
                    <Typography
                      sx={{
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        color: tok.text.secondary,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      Show all vehicles
                    </Typography>
                  }
                  labelPlacement="start"
                />
              )}
            </Box>
          )}
        </Box>
      </Box>

      <Menu
        anchorEl={menuState.anchorEl}
        open={Boolean(menuState.anchorEl)}
        onClose={closeMenu}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        {!deviceReadonly && !limitCommands && menuState.device && (
          <MenuItem
            onClick={() => {
              const id = menuState.device.id;
              closeMenu();
              navigate(`/settings/device/${id}/command`);
            }}
          >
            <SettingsRemoteRoundedIcon fontSize="small" sx={{ mr: 1.5 }} />
            Tracker control
          </MenuItem>
        )}
        {menuState.device && (
          <MenuItem
            onClick={() => {
              const id = menuState.device.id;
              closeMenu();
              navigate(`/settings/device/${id}/connections`);
            }}
          >
            <LinkRoundedIcon fontSize="small" sx={{ mr: 1.5 }} />
            Connections
          </MenuItem>
        )}
        {!shareDisabled && !user?.temporary && menuState.device && (
          <MenuItem
            onClick={() => {
              const id = menuState.device.id;
              closeMenu();
              navigate(`/settings/device/${id}/share`);
            }}
          >
            <ShareRoundedIcon fontSize="small" sx={{ mr: 1.5 }} />
            Share location
          </MenuItem>
        )}
        {!deviceReadonly && menuState.device && <Divider sx={{ my: 0.5 }} />}
        {!deviceReadonly && menuState.device && (
          <MenuItem
            sx={{ color: tok.crimson.text }}
            onClick={() => {
              const id = menuState.device.id;
              closeMenu();
              setRemovingId(id);
            }}
          >
            <DeleteOutlineRoundedIcon fontSize="small" sx={{ mr: 1.5 }} />
            Remove vehicle
          </MenuItem>
        )}
      </Menu>

      <RemoveDialog
        open={removingId != null}
        endpoint="devices"
        itemId={removingId}
        onResult={(removed) => {
          setRemovingId(null);
          if (removed) {
            reload();
          }
        }}
      />
    </PageLayout>
  );
};

export default DevicesPage;
