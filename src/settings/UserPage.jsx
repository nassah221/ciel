import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Typography,
  Box,
  FormControl,
  InputLabel,
  FormControlLabel,
  Checkbox,
  FormGroup,
  TextField,
  Button,
  InputAdornment,
  IconButton,
  OutlinedInput,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Switch,
  Container,
  useTheme,
} from '@mui/material';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import LaptopMacRoundedIcon from '@mui/icons-material/LaptopMacRounded';
import SmartphoneRoundedIcon from '@mui/icons-material/SmartphoneRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import DevicesRoundedIcon from '@mui/icons-material/DevicesRounded';
import GroupRoundedIcon from '@mui/icons-material/GroupRounded';
import PersonRoundedIcon from '@mui/icons-material/PersonRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import PersonAddAlt1RoundedIcon from '@mui/icons-material/PersonAddAlt1Rounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import DeleteForeverRoundedIcon from '@mui/icons-material/DeleteForeverRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import CachedRoundedIcon from '@mui/icons-material/CachedRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import ShieldRoundedIcon from '@mui/icons-material/ShieldRounded';
import { nativePostMessage } from '../common/components/NativeInterface';
import { useDispatch, useSelector } from 'react-redux';
import EditItemView from './components/EditItemView';
import { useTranslation } from '../common/components/LocalizationProvider';
import { sessionActions } from '../store';
import PasswordField from '../common/components/PasswordField';
import TotpQrCodeButton from '../common/components/TotpQrCodeButton';
import SettingsMenu from './components/SettingsMenu';
import PageLayout from '../common/components/PageLayout';
import { useAdministrator, useRestriction, useManager } from '../common/util/permissions';
import { useCatch } from '../reactHelper';
import useSettingsStyles from './common/useSettingsStyles';
import fetchOrThrow from '../common/util/fetchOrThrow';
import { formatAgeShort } from '../common/util/formatter';
import {
  getLocalSessionId,
  detectDeviceMeta,
  parseLinkedSessions,
  registerCurrentSession,
  revokeLinkedSession,
  renameLinkedSession,
  cleanupCurrentSessionOnLogout,
} from '../common/util/linkedSessions';

// Invisible 44px hit area for compact controls (design system §2).
const touchTarget = {
  position: 'relative',
  '&::after': {
    content: '""',
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    transform: 'translateY(-50%)',
    height: 44,
  },
};

const switchTouchTarget = {
  '& .MuiSwitch-switchBase::after': {
    content: '""',
    position: 'absolute',
    left: -9,
    right: -9,
    top: '50%',
    transform: 'translateY(-50%)',
    height: 44,
  },
};

const cardShell = (tok, active = false) => ({
  borderRadius: '16px',
  padding: '14px',
  border: 'none',
  backgroundColor: tok.surface.deck,
  boxShadow: active ? tok.shadow.cardSelected : tok.shadow.card,
  transition: `box-shadow ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
  display: 'flex',
  flexDirection: 'column',
  gap: '12px',
});

const cardHeaderStyle = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
};

const cardTitleRowStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  minWidth: 0,
};

const cardTitleStyle = (tok) => ({
  fontSize: '0.82rem',
  fontWeight: 800,
  lineHeight: 1.3,
  color: tok.text.primary,
});

const statusPillStyle = (tok, tone) => ({
  borderRadius: 999,
  padding: '1px 8px',
  fontSize: '0.66rem',
  fontWeight: 700,
  backgroundColor: tone === 'paused' ? tok.amber.soft : tok.emerald.soft,
  border: `1px solid ${tone === 'paused' ? tok.amber.border : tok.emerald.border}`,
  boxShadow: tok.shadow.badge,
  color: tone === 'paused' ? tok.amber.text : tok.emerald.text,
  whiteSpace: 'nowrap',
});

const driverHasCommands = (driver) => !driver.limitCommands && !driver.deviceReadonly;

/**
 * docs §2 — expand/collapse unfolds on the CSS Grid `0fr <-> 1fr` mechanism,
 * never on height. The wrapper animates; the child clips.
 */
const disclosureOuterStyle = (tok, open, extraTransition = '') => ({
  display: 'grid',
  gridTemplateRows: open ? '1fr' : '0fr',
  opacity: open ? 1 : 0,
  transition: `${
    open
      ? `grid-template-rows ${tok.motion.duration.slow}ms ${tok.motion.easing}, opacity ${tok.motion.duration.base}ms ${tok.motion.easing}`
      : `grid-template-rows ${tok.motion.duration.swap}ms ${tok.motion.easing}, opacity ${tok.motion.duration.exit}ms ${tok.motion.easing}`
  }${extraTransition ? `, ${extraTransition}` : ''}`,
  pointerEvents: open ? 'auto' : 'none',
});

const disclosureInnerStyle = {
  overflow: 'hidden',
  minHeight: 0,
};

const LinkedDevicesCard = ({ user, setItem, dispatch }) => {
  const tok = useTheme().tokens;
  const [busy, setBusy] = useState(false);
  const [renamingId, setRenamingId] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const registeredRef = useRef(false);
  const [fallback] = useState(() => ({
    pushToken: window.localStorage.getItem('notificationToken') || null,
    lastSeenAt: new Date().toISOString(),
  }));

  const mySessionId = getLocalSessionId(user.id);
  const parsed = parseLinkedSessions(user);
  const rawSessions = parsed.length
    ? parsed
    : [
        {
          id: mySessionId || 'current',
          ...detectDeviceMeta(),
          ...fallback,
        },
      ];
  const sessions = [...rawSessions].sort((a, b) => {
    const aCurr = a.id === mySessionId ? 1 : 0;
    const bCurr = b.id === mySessionId ? 1 : 0;
    if (aCurr !== bCurr) return bCurr - aCurr;
    return new Date(b.lastSeenAt || 0).getTime() - new Date(a.lastSeenAt || 0).getTime();
  });
  const currentIndex = sessions.findIndex((session) => session.id === mySessionId);

  const applySaved = (saved) => {
    setItem(saved);
    dispatch(sessionActions.updateUser(saved));
  };

  useEffect(() => {
    if (registeredRef.current || user.readonly) return;
    registeredRef.current = true;
    registerCurrentSession(user)
      .then(applySaved)
      .catch(() => {});
    // eslint-disable-next-line @eslint-react/exhaustive-deps
  }, []);

  const handleLogoutOne = useCatch(async (sessionId) => {
    setBusy(true);
    try {
      applySaved(await revokeLinkedSession(user, sessionId));
    } finally {
      setBusy(false);
    }
  });

  const commitRename = useCatch(async (sessionId) => {
    const label = renameValue.trim();
    setRenamingId(null);
    const existing = sessions.find((session) => session.id === sessionId);
    if (!label || label === existing?.label) return;
    applySaved(await renameLinkedSession(user, sessionId, label));
  });

  return (
    <div style={cardShell(tok, renamingId != null)}>
      <div style={cardHeaderStyle}>
        <div style={cardTitleRowStyle}>
          <DevicesRoundedIcon style={{ fontSize: 17, color: tok.accent.text }} />
          <span style={cardTitleStyle(tok)}>Linked Devices</span>
        </div>
      </div>
      {sessions.map((session, index) => {
        const isCurrent =
          session.id === mySessionId ||
          (currentIndex === -1 && sessions.length === 1 && index === 0);
        const lastSeen = isCurrent ? 'Active now' : formatAgeShort(session.lastSeenAt) || '—';
        const platformLabel = (session.platform || 'Mobile App').replace(/^Traccar\s+/i, '');
        return (
          <div
            key={session.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              paddingTop: index === 0 ? 0 : 8,
              borderTop: index === 0 ? 'none' : `${tok.lineWidth} solid ${tok.hairline}`,
            }}
          >
            <div
              style={{
                flexShrink: 0,
                minWidth: 64,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-start',
              }}
            >
              {isCurrent ? (
                <span style={statusPillStyle(tok, 'active')}>Current</span>
              ) : /web browser|mac|windows|linux/i.test(
                  `${platformLabel} ${session.label || ''}`,
                ) ? (
                <LaptopMacRoundedIcon style={{ fontSize: 20, color: tok.text.secondary }} />
              ) : (
                <SmartphoneRoundedIcon style={{ fontSize: 20, color: tok.text.secondary }} />
              )}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              {renamingId === session.id ? (
                <Box
                  component="input"
                  autoFocus
                  aria-label="Device name"
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onBlur={() => commitRename(session.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') setRenamingId(null);
                  }}
                  sx={{
                    width: '100%',
                    height: 28,
                    padding: '0 8px',
                    borderRadius: '8px',
                    border: 'none',
                    backgroundColor: tok.surface.input,
                    color: tok.text.primary,
                    fontSize: 13.5,
                    fontWeight: 700,
                    outline: 'none',
                    transition: `box-shadow ${tok.motion.duration.fast}ms ${tok.motion.easing}, background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                    '&:focus': {
                      backgroundColor: tok.surface.inputFocus,
                      boxShadow: `0 0 0 2px ${tok.focusRing}`,
                    },
                  }}
                />
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span
                    style={{
                      fontSize: 13.5,
                      fontWeight: 700,
                      color: tok.text.primary,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {session.label || 'Device'}
                  </span>
                  <IconButton
                    size="small"
                    aria-label={`Rename ${session.label || 'device'}`}
                    onClick={() => {
                      setRenamingId(session.id);
                      setRenameValue(session.label || '');
                    }}
                    sx={{ ...touchTarget, p: 0.5, color: tok.text.secondary }}
                  >
                    <EditRoundedIcon style={{ fontSize: 16 }} />
                  </IconButton>
                </div>
              )}
              <div
                style={{
                  fontSize: 11.5,
                  color: tok.text.secondary,
                  marginTop: 1,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {`${platformLabel} · ${lastSeen}`}
              </div>
            </div>
            {!isCurrent && (
              <IconButton
                size="small"
                disabled={busy}
                onClick={() => handleLogoutOne(session.id)}
                aria-label="Unlink device"
                sx={{
                  ...touchTarget,
                  flexShrink: 0,
                  width: 28,
                  height: 28,
                  p: 0,
                  borderRadius: '8px',
                  backgroundColor: tok.control.fill,
                  boxShadow: tok.shadow.button,
                  '--omp-btn-rest-bg': tok.control.fill,
                  color: tok.text.secondary,
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover': { backgroundColor: tok.surface.hover },
                  },
                }}
              >
                <CloseRoundedIcon style={{ fontSize: 16 }} />
              </IconButton>
            )}
          </div>
        );
      })}
    </div>
  );
};

const SharedDriversCard = ({ user }) => {
  const tok = useTheme().tokens;
  const t = useTranslation();
  const devices = useSelector((state) => state.devices.items);
  const deviceList = Object.values(devices || {});
  const primaryDevice = deviceList[0];
  const userLimit = Number(user.userLimit || 0);
  const hasLimit = !user.administrator && userLimit > 0;
  const [drivers, setDrivers] = useState([]);
  const [commands, setCommands] = useState([]);
  const [passwords, setPasswords] = useState({});
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [removeTarget, setRemoveTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [expandedDriverId, setExpandedDriverId] = useState(null);
  const [draft, setDraft] = useState({
    name: '',
    email: '',
    password: '',
    allowCommands: false,
    deviceIds: [],
  });
  const atLimit = hasLimit && drivers.length >= userLimit;

  useEffect(() => {
    let cancelled = false;
    fetchOrThrow('api/users')
      .then((response) => response.json())
      .then((users) => {
        if (!cancelled) setDrivers(users.filter((entry) => entry.id !== user.id));
      })
      .catch(() => {});
    fetchOrThrow('api/commands')
      .then((response) => response.json())
      .then((list) => {
        if (cancelled) return;
        setCommands(
          list.filter(
            (command) =>
              /fuel/i.test(command.description || '') ||
              command.type === 'engineStop' ||
              command.type === 'engineResume',
          ),
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user.id]);

  const saveDriver = async (driver, patch) => {
    const response = await fetchOrThrow(`api/users/${driver.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...driver, ...patch }),
    });
    const saved = await response.json();
    setDrivers((prev) => prev.map((entry) => (entry.id === saved.id ? saved : entry)));
    return saved;
  };

  const grantCommands = (driverId, enable) =>
    Promise.all(
      commands.map((command) =>
        fetchOrThrow('api/permissions', {
          method: enable ? 'POST' : 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: driverId, commandId: command.id }),
        }),
      ),
    );

  const handleAccountToggle = useCatch(async (driver, enabled) => {
    setBusy(true);
    try {
      const patch = enabled
        ? { disabled: false }
        : {
            disabled: true,
            attributes: {
              ...(driver.attributes || {}),
              notificationTokens: undefined,
              linkedSessions: undefined,
              sessionEpoch: new Date().toISOString(),
            },
          };
      await saveDriver(driver, patch);
    } finally {
      setBusy(false);
    }
  });

  const handleCommandsToggle = useCatch(async (driver, enabled) => {
    setBusy(true);
    try {
      await saveDriver(driver, { limitCommands: !enabled, deviceReadonly: !enabled });
      await grantCommands(driver.id, enabled);
    } finally {
      setBusy(false);
    }
  });

  const handlePassword = useCatch(async (driver) => {
    const password = (passwords[driver.id] || '').trim();
    if (!password) return;
    setBusy(true);
    try {
      await saveDriver(driver, { password });
      setPasswords((prev) => ({ ...prev, [driver.id]: '' }));
      setStatus(`Updated password for ${driver.name || driver.email}`);
    } finally {
      setBusy(false);
    }
  });

  const openAdd = () => {
    setDraft({
      name: '',
      email: '',
      password: '',
      allowCommands: false,
      deviceIds: deviceList.map((device) => device.id),
    });
    setAddOpen(true);
  };

  const closeAdd = () => {
    setAddOpen(false);
    setDraft({ name: '', email: '', password: '', allowCommands: false, deviceIds: [] });
  };

  const toggleDraftDevice = (deviceId) => {
    setDraft((prev) => {
      const exists = prev.deviceIds.includes(deviceId);
      if (exists && prev.deviceIds.length === 1) return prev;
      return {
        ...prev,
        deviceIds: exists
          ? prev.deviceIds.filter((id) => id !== deviceId)
          : [...prev.deviceIds, deviceId],
      };
    });
  };

  const handleCreate = useCatch(async () => {
    if (!draft.name.trim() || !draft.email.trim() || !draft.password || atLimit) return;
    setCreating(true);
    try {
      const response = await fetchOrThrow('api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: draft.name.trim(),
          email: draft.email.trim(),
          password: draft.password,
          readonly: false,
          deviceReadonly: !draft.allowCommands,
          limitCommands: !draft.allowCommands,
          disableReports: false,
          userLimit: 0,
          deviceLimit: 0,
          map: user.map || 'googleRoad',
          attributes: {
            activeMapStyles:
              user.attributes?.activeMapStyles ||
              'googleRoad,googleHybrid,locationIqStreets,openFreeMap,osm',
            positionItems:
              user.attributes?.positionItems || 'speed,power,ignition,dailyDistance,address',
            speedUnit: user.attributes?.speedUnit || 'kmh',
            distanceUnit: user.attributes?.distanceUnit || 'km',
            timezone: user.attributes?.timezone || 'Asia/Karachi',
          },
        }),
      });
      const created = await response.json();
      const targetDeviceIds = draft.deviceIds.length
        ? draft.deviceIds
        : primaryDevice?.id
          ? [primaryDevice.id]
          : [];
      await Promise.all(
        targetDeviceIds.map((deviceId) =>
          fetchOrThrow('api/permissions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: created.id, deviceId }),
          }),
        ),
      );
      const [notifs, computedAttrs, geofences] = await Promise.all([
        fetchOrThrow('api/notifications')
          .then((r) => r.json())
          .catch(() => []),
        fetchOrThrow('api/attributes/computed')
          .then((r) => r.json())
          .catch(() => []),
        user.administrator
          ? Promise.resolve([])
          : fetchOrThrow(`api/geofences?userId=${user.id}`)
              .then((r) => r.json())
              .catch(() => []),
      ]);
      await Promise.all([
        ...notifs.map((n) =>
          fetchOrThrow('api/permissions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: created.id, notificationId: n.id }),
          }).catch(() => {}),
        ),
        ...computedAttrs.map((a) =>
          fetchOrThrow('api/permissions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: created.id, attributeId: a.id }),
          }).catch(() => {}),
        ),
        ...geofences.map((g) =>
          fetchOrThrow('api/permissions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: created.id, geofenceId: g.id }),
          }).catch(() => {}),
        ),
      ]);
      if (draft.allowCommands) {
        await grantCommands(created.id, true);
      }
      const users = await (await fetchOrThrow('api/users')).json();
      setDrivers(users.filter((entry) => entry.id !== user.id));
      const sharedNames = targetDeviceIds.map((id) => devices?.[id]?.name).filter(Boolean);
      const vehicleLabel =
        sharedNames.length > 1
          ? `${sharedNames.length} vehicles`
          : sharedNames[0] || primaryDevice?.name || 'your vehicle';
      setStatus(`${created.name} can now access ${vehicleLabel}`);
      closeAdd();
    } finally {
      setCreating(false);
    }
  });

  const closeRemove = () => {
    if (!deleting) setRemoveTarget(null);
  };

  const handleRemoveDriver = useCatch(async () => {
    const target = removeTarget;
    if (!target || target.id === user.id || deleting) return;
    setDeleting(true);
    try {
      await fetchOrThrow(`api/users/${target.id}`, { method: 'DELETE' });
      setDrivers((prev) => prev.filter((entry) => entry.id !== target.id));
      setPasswords((prev) => {
        if (!(target.id in prev)) return prev;
        const next = { ...prev };
        delete next[target.id];
        return next;
      });
      setExpandedDriverId((prev) => (prev === target.id ? null : prev));
      setStatus(`Removed ${target.name || target.email}`);
      setRemoveTarget(null);
    } finally {
      setDeleting(false);
    }
  });

  const dividerRule = `${tok.lineWidth} solid ${tok.hairline}`;

  return (
    <div style={cardShell(tok, false)}>
      <div style={cardHeaderStyle}>
        <div style={cardTitleRowStyle}>
          <GroupRoundedIcon style={{ fontSize: 17, color: tok.accent.text, flexShrink: 0 }} />
          <span style={cardTitleStyle(tok)}>Shared Drivers</span>
          {hasLimit && drivers.length > 0 && (
            <span
              style={{
                borderRadius: 999,
                padding: '1px 8px',
                fontSize: '0.66rem',
                fontWeight: 700,
                backgroundColor: tok.accent.soft,
                border: `1px solid ${tok.accent.border}`,
                color: tok.accent.text,
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
              }}
            >
              {`${drivers.length} / ${userLimit}`}
            </span>
          )}
        </div>
        <Button
          disableElevation
          size="small"
          disabled={atLimit}
          onClick={openAdd}
          startIcon={<PersonAddAlt1RoundedIcon style={{ fontSize: 16 }} />}
          sx={{
            ...touchTarget,
            flexShrink: 0,
            height: 30,
            minHeight: 30,
            px: 1.5,
            borderRadius: '999px',
            backgroundColor: tok.accent.solid,
            color: tok.accent.onSolid,
            boxShadow: tok.shadow.primary,
            fontWeight: 700,
            fontSize: '0.75rem',
            whiteSpace: 'nowrap',
            '@media (hover: hover) and (pointer: fine)': {
              '&:hover:not(:disabled)': { backgroundColor: tok.accent.fill },
            },
            '&:active:not(:disabled)': { transform: tok.press.button },
            '&.Mui-disabled': {
              backgroundColor: tok.control.disabledBg,
              color: tok.control.disabledText,
              boxShadow: 'none',
              opacity: 1,
            },
          }}
        >
          {atLimit ? 'Limit Reached' : 'Add Driver'}
        </Button>
      </div>

      {drivers.length === 0 ? (
        <div
          style={{
            borderTop: dividerRule,
            paddingTop: 10,
            fontSize: '0.76rem',
            lineHeight: 1.45,
            color: tok.text.secondary,
          }}
        >
          No shared drivers yet. Add family or a driver to share live location and optional fuel
          cutoff access.
        </div>
      ) : (
        drivers.map((driver) => {
          const allowCommands = driverHasCommands(driver);
          const isExpanded = expandedDriverId === driver.id;
          return (
            <div
              key={driver.id}
              style={{
                borderTop: dividerRule,
                paddingTop: 10,
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <Box
                role="button"
                tabIndex={0}
                aria-expanded={isExpanded}
                onClick={() => setExpandedDriverId(isExpanded ? null : driver.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setExpandedDriverId(isExpanded ? null : driver.id);
                  }
                }}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  cursor: 'pointer',
                  minWidth: 0,
                  mx: '-6px',
                  px: '6px',
                  py: '2px',
                  borderRadius: '8px',
                  transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover': { backgroundColor: tok.surface.hover },
                  },
                  '&:active': { transform: tok.press.card },
                }}
              >
                <div
                  style={{
                    flexShrink: 0,
                    minWidth: 64,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'flex-start',
                  }}
                >
                  <span style={statusPillStyle(tok, driver.disabled ? 'paused' : 'active')}>
                    {driver.disabled ? 'Disabled' : 'Active'}
                  </span>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 13.5,
                      fontWeight: 700,
                      color: tok.text.primary,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {driver.name}
                  </div>
                  <div
                    style={{
                      fontSize: 11.5,
                      color: tok.text.secondary,
                      marginTop: 1,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {`${driver.email} · ${allowCommands ? 'Fuel Cut' : 'View Only'}`}
                  </div>
                </div>
                {isExpanded ? (
                  <ExpandLessRoundedIcon
                    style={{
                      fontSize: 16,
                      color: tok.text.secondary,
                      marginRight: -4,
                      flexShrink: 0,
                    }}
                  />
                ) : (
                  <ExpandMoreRoundedIcon
                    style={{
                      fontSize: 16,
                      color: tok.text.secondary,
                      marginRight: -4,
                      flexShrink: 0,
                    }}
                  />
                )}
              </Box>
              <div style={disclosureOuterStyle(tok, isExpanded)} inert={!isExpanded}>
                <div style={disclosureInnerStyle}>
                  <div
                    style={{
                      marginTop: 10,
                      padding: '10px 12px',
                      borderRadius: '10px',
                      backgroundColor: tok.surface.well,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: tok.text.primary }}>
                          Account Enabled
                        </div>
                        <div style={{ fontSize: 11, color: tok.text.secondary, marginTop: 1 }}>
                          Can sign in and view live location
                        </div>
                      </div>
                      <Switch
                        checked={!driver.disabled}
                        disabled={busy || deleting}
                        onChange={(e) => handleAccountToggle(driver, e.target.checked)}
                        slotProps={{
                          input: {
                            'aria-label': `Account enabled for ${driver.name || driver.email}`,
                          },
                        }}
                        sx={switchTouchTarget}
                      />
                    </div>
                    <div
                      style={{
                        borderTop: dividerRule,
                        paddingTop: 10,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: tok.text.primary }}>
                          Fuel Cut Access
                        </div>
                        <div style={{ fontSize: 11, color: tok.text.secondary, marginTop: 1 }}>
                          Allow remote immobilizer commands
                        </div>
                      </div>
                      <Switch
                        checked={allowCommands}
                        disabled={busy || deleting}
                        onChange={(e) => handleCommandsToggle(driver, e.target.checked)}
                        slotProps={{
                          input: {
                            'aria-label': `Fuel cut permission for ${driver.name || driver.email}`,
                          },
                        }}
                        sx={switchTouchTarget}
                      />
                    </div>
                    <div style={{ borderTop: dividerRule, paddingTop: 10 }}>
                      <Box
                        sx={{
                          height: 36,
                          borderRadius: '12px',
                          padding: '3px',
                          backgroundColor: tok.surface.input,
                          border: dividerRule,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          transition: `box-shadow ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                          '&:focus-within': { boxShadow: `0 0 0 2px ${tok.focusRing}` },
                        }}
                      >
                        <input
                          type="password"
                          aria-label={`New password for ${driver.name || driver.email}`}
                          value={passwords[driver.id] || ''}
                          onChange={(e) =>
                            setPasswords((prev) => ({ ...prev, [driver.id]: e.target.value }))
                          }
                          placeholder="Set new password"
                          style={{
                            flex: 1,
                            minWidth: 0,
                            height: 28,
                            borderRadius: '8px',
                            border: 'none',
                            background: 'transparent',
                            color: tok.text.primary,
                            fontSize: 12,
                            padding: '0 8px',
                            outline: 'none',
                          }}
                        />
                        <Button
                          disableElevation
                          size="small"
                          disabled={busy || deleting || !(passwords[driver.id] || '').trim()}
                          onClick={() => handlePassword(driver)}
                          sx={{
                            ...touchTarget,
                            flexShrink: 0,
                            height: 28,
                            minHeight: 28,
                            padding: '0 10px',
                            borderRadius: '8px',
                            backgroundColor: tok.control.fill,
                            color: tok.accent.text,
                            boxShadow: tok.shadow.button,
                            fontWeight: 700,
                            fontSize: '0.72rem',
                            '@media (hover: hover) and (pointer: fine)': {
                              '&:hover:not(:disabled)': { backgroundColor: tok.control.fillHover },
                            },
                            '&:active:not(:disabled)': { transform: tok.press.button },
                            '&.Mui-disabled': {
                              backgroundColor: tok.control.disabledBg,
                              color: tok.control.disabledText,
                              boxShadow: 'none',
                              opacity: 1,
                            },
                          }}
                        >
                          Update
                        </Button>
                      </Box>
                    </div>
                    <div
                      style={{
                        borderTop: dividerRule,
                        paddingTop: 10,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: tok.text.primary }}>
                          Remove Driver
                        </div>
                        <div style={{ fontSize: 11, color: tok.text.secondary, marginTop: 1 }}>
                          Revoke access and delete this account
                        </div>
                      </div>
                      <Button
                        disableElevation
                        size="small"
                        disabled={busy || deleting}
                        aria-label={`Remove ${driver.name || driver.email}`}
                        onClick={() => setRemoveTarget(driver)}
                        startIcon={<DeleteOutlineRoundedIcon style={{ fontSize: 15 }} />}
                        sx={{
                          ...touchTarget,
                          flexShrink: 0,
                          height: 30,
                          minHeight: 30,
                          px: 1.5,
                          borderRadius: '999px',
                          border: `1px solid ${tok.crimson.border}`,
                          backgroundColor: tok.crimson.soft,
                          color: tok.crimson.text,
                          fontWeight: 700,
                          fontSize: '0.75rem',
                          whiteSpace: 'nowrap',
                          '@media (hover: hover) and (pointer: fine)': {
                            '&:hover:not(:disabled)': {
                              backgroundColor: tok.crimson.softHover,
                            },
                          },
                          '&:active:not(:disabled)': { transform: tok.press.button },
                          '&.Mui-disabled': {
                            borderColor: 'transparent',
                            backgroundColor: tok.control.disabledBg,
                            color: tok.control.disabledText,
                            opacity: 1,
                          },
                        }}
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })
      )}

      {status && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            borderTop: dividerRule,
            paddingTop: 10,
            fontSize: '0.7rem',
            color: tok.text.secondary,
          }}
        >
          <CheckCircleRoundedIcon
            style={{ fontSize: 14, color: tok.emerald.text, flexShrink: 0 }}
          />
          <span>{status}</span>
        </div>
      )}

      <Dialog open={addOpen} onClose={closeAdd} fullWidth maxWidth="xs">
        <DialogTitle
          sx={{
            px: 3,
            pt: 2.5,
            pb: 1.25,
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            fontSize: '0.95rem',
            fontWeight: 800,
          }}
        >
          <PersonAddAlt1RoundedIcon sx={{ fontSize: 18, color: tok.accent.text }} />
          Add Shared Driver
        </DialogTitle>
        <DialogContent
          sx={{
            px: 3,
            pt: '4px !important',
            pb: 1.75,
            display: 'flex',
            flexDirection: 'column',
            gap: 1.5,
          }}
        >
          <TextField
            label="Name"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
          <TextField
            label="Email"
            type="email"
            value={draft.email}
            onChange={(e) => setDraft({ ...draft, email: e.target.value })}
          />
          <TextField
            label="Password"
            type="password"
            value={draft.password}
            onChange={(e) => setDraft({ ...draft, password: e.target.value })}
          />
          {deviceList.length > 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: tok.text.secondary }}>
                Vehicles
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {deviceList.map((device) => {
                  const selected = draft.deviceIds.includes(device.id);
                  return (
                    <Box
                      key={device.id}
                      component="button"
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleDraftDevice(device.id)}
                      sx={{
                        ...touchTarget,
                        appearance: 'none',
                        cursor: 'pointer',
                        height: 32,
                        px: 1.5,
                        borderRadius: '999px',
                        fontFamily: 'inherit',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        border: selected ? `1px solid ${tok.accent.border}` : 'none',
                        backgroundColor: selected ? tok.accent.soft : tok.control.fill,
                        color: selected ? tok.accent.text : tok.text.secondary,
                        boxShadow: selected ? 'none' : tok.shadow.button,
                        transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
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
                      {device.name}
                    </Box>
                  );
                })}
              </div>
            </div>
          )}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              padding: '10px 12px',
              borderRadius: '12px',
              backgroundColor: tok.surface.well,
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: tok.text.primary }}>
                Fuel Cut Access
              </div>
              <div style={{ fontSize: 11, color: tok.text.secondary, marginTop: 1 }}>
                Allow remote immobilizer commands
              </div>
            </div>
            <Switch
              checked={draft.allowCommands}
              onChange={(e) => setDraft({ ...draft, allowCommands: e.target.checked })}
              slotProps={{ input: { 'aria-label': 'Fuel Cut Access' } }}
              sx={switchTouchTarget}
            />
          </div>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5, pt: 0.5, gap: 1 }}>
          <Button
            onClick={closeAdd}
            sx={{
              ...touchTarget,
              height: 34,
              minHeight: 34,
              px: 2,
              borderRadius: '999px',
              backgroundColor: tok.control.fill,
              color: tok.text.primary,
              boxShadow: tok.shadow.button,
              fontWeight: 700,
              fontSize: '0.78rem',
              '@media (hover: hover) and (pointer: fine)': {
                '&:hover': { backgroundColor: tok.control.fillHover },
              },
              '&:active': { transform: tok.press.button },
            }}
          >
            {t('sharedCancel')}
          </Button>
          <Button
            variant="contained"
            disableElevation
            onClick={handleCreate}
            disabled={creating || !draft.name.trim() || !draft.email.trim() || !draft.password}
            sx={{
              ...touchTarget,
              height: 34,
              minHeight: 34,
              px: 2.25,
              borderRadius: '999px',
              backgroundColor: tok.accent.solid,
              color: tok.accent.onSolid,
              boxShadow: tok.shadow.primary,
              fontWeight: 700,
              fontSize: '0.78rem',
              '@media (hover: hover) and (pointer: fine)': {
                '&:hover:not(:disabled)': { backgroundColor: tok.accent.fill },
              },
              '&:active:not(:disabled)': { transform: tok.press.button },
              '&.Mui-disabled': {
                backgroundColor: tok.control.disabledBg,
                color: tok.control.disabledText,
                boxShadow: 'none',
                opacity: 1,
              },
            }}
          >
            {creating ? 'Adding...' : 'Add Driver'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(removeTarget)} onClose={closeRemove} fullWidth maxWidth="xs">
        <DialogTitle
          sx={{
            px: 3,
            pt: 2.5,
            pb: 1.25,
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            fontSize: '0.95rem',
            fontWeight: 800,
            overflowWrap: 'anywhere',
          }}
        >
          <DeleteOutlineRoundedIcon sx={{ fontSize: 18, color: tok.crimson.text, flexShrink: 0 }} />
          {`Remove ${removeTarget?.name?.trim() || removeTarget?.email || 'driver'}?`}
        </DialogTitle>
        <DialogContent sx={{ px: 3, pt: '4px !important', pb: 1.75 }}>
          <Typography
            sx={{
              fontSize: '0.8rem',
              lineHeight: 1.5,
              color: tok.text.secondary,
              overflowWrap: 'anywhere',
            }}
          >
            {`This permanently deletes this account${
              removeTarget?.name?.trim() && removeTarget?.email ? ` (${removeTarget.email})` : ''
            } and revokes vehicle access immediately. This cannot be undone.`}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5, pt: 0.5, gap: 1 }}>
          <Button
            onClick={closeRemove}
            disabled={deleting}
            sx={{
              ...touchTarget,
              height: 34,
              minHeight: 34,
              px: 2,
              borderRadius: '999px',
              backgroundColor: tok.control.fill,
              color: tok.text.primary,
              boxShadow: tok.shadow.button,
              fontWeight: 700,
              fontSize: '0.78rem',
              '@media (hover: hover) and (pointer: fine)': {
                '&:hover:not(:disabled)': { backgroundColor: tok.control.fillHover },
              },
              '&:active:not(:disabled)': { transform: tok.press.button },
            }}
          >
            {t('sharedCancel')}
          </Button>
          <Button
            variant="contained"
            disableElevation
            onClick={handleRemoveDriver}
            disabled={deleting}
            sx={{
              ...touchTarget,
              height: 34,
              minHeight: 34,
              px: 2.25,
              borderRadius: '999px',
              backgroundColor: tok.crimson.solid,
              color: tok.crimson.onSolid,
              boxShadow: 'none',
              fontWeight: 700,
              fontSize: '0.78rem',
              '@media (hover: hover) and (pointer: fine)': {
                '&:hover:not(:disabled)': {
                  backgroundColor: tok.crimson.fill,
                  opacity: 0.9,
                },
              },
              '&:active:not(:disabled)': { transform: tok.press.button },
              '&.Mui-disabled': {
                backgroundColor: tok.control.disabledBg,
                color: tok.control.disabledText,
                boxShadow: 'none',
                opacity: 1,
              },
            }}
          >
            {deleting ? 'Removing...' : 'Remove Driver'}
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  );
};

const ProfileCard = ({ item, setItem, handleLogout, dispatch }) => {
  const tok = useTheme().tokens;
  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState(item.name || '');
  const [password, setPassword] = useState('');
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [busy, setBusy] = useState(false);

  const save = async (patch) => {
    setBusy(true);
    try {
      const response = await fetchOrThrow(`api/users/${item.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...item, ...patch }),
      });
      const saved = await response.json();
      setItem(saved);
      dispatch(sessionActions.updateUser(saved));
      return saved;
    } finally {
      setBusy(false);
    }
  };

  const commitName = useCatch(async () => {
    setEditingName(false);
    const trimmed = name.trim();
    if (!trimmed || trimmed === item.name) {
      setName(item.name || '');
      return;
    }
    await save({ name: trimmed });
  });

  const commitPassword = useCatch(async () => {
    const trimmed = password.trim();
    if (!trimmed) return;
    await save({ password: trimmed });
    setPassword('');
  });

  return (
    <div style={cardShell(tok, showPasswordForm || editingName)}>
      <div style={cardHeaderStyle}>
        <div style={cardTitleRowStyle}>
          <PersonRoundedIcon style={{ fontSize: 17, color: tok.accent.text }} />
          <span style={cardTitleStyle(tok)}>Profile</span>
        </div>
        <Button
          disableElevation
          size="small"
          onClick={handleLogout}
          sx={{
            ...touchTarget,
            flexShrink: 0,
            height: 30,
            minHeight: 30,
            px: 1.5,
            borderRadius: '999px',
            backgroundColor: tok.control.fill,
            border: 'none',
            boxShadow: tok.shadow.button,
            color: tok.text.secondary,
            fontWeight: 700,
            fontSize: '0.75rem',
            whiteSpace: 'nowrap',
            '@media (hover: hover) and (pointer: fine)': {
              '&:hover': { backgroundColor: tok.control.fillHover },
            },
            '&:active': { transform: tok.press.button },
          }}
        >
          Sign out
        </Button>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div
          style={{
            flexShrink: 0,
            width: 38,
            height: 38,
            borderRadius: '50%',
            display: 'grid',
            placeItems: 'center',
            backgroundColor: tok.accent.soft,
            color: tok.accent.text,
            fontWeight: 700,
          }}
        >
          {(item.name || '?').charAt(0).toUpperCase()}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          {editingName ? (
            <Box
              component="input"
              autoFocus
              aria-label="Your name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
                if (e.key === 'Escape') {
                  setName(item.name || '');
                  setEditingName(false);
                }
              }}
              sx={{
                width: '100%',
                height: 28,
                padding: '0 8px',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: tok.surface.input,
                color: tok.text.primary,
                fontSize: 13.5,
                fontWeight: 700,
                outline: 'none',
                transition: `box-shadow ${tok.motion.duration.fast}ms ${tok.motion.easing}, background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                '&:focus': {
                  backgroundColor: tok.surface.inputFocus,
                  boxShadow: `0 0 0 2px ${tok.focusRing}`,
                },
              }}
            />
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <span
                style={{
                  fontSize: 14,
                  fontWeight: 700,
                  color: tok.text.primary,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {item.name}
              </span>
              <IconButton
                size="small"
                disabled={busy}
                onClick={() => {
                  setName(item.name || '');
                  setEditingName(true);
                }}
                sx={{ ...touchTarget, p: 0.5, color: tok.text.secondary }}
                aria-label="Edit name"
              >
                <EditRoundedIcon style={{ fontSize: 16 }} />
              </IconButton>
            </div>
          )}
          <div style={{ fontSize: 12, color: tok.text.secondary }}>{item.email}</div>
        </div>
      </div>
      <div style={{ borderTop: `${tok.lineWidth} solid ${tok.hairline}` }} />
      <Box
        role="button"
        tabIndex={0}
        aria-expanded={showPasswordForm}
        onClick={() => setShowPasswordForm((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setShowPasswordForm((prev) => !prev);
          }
        }}
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          cursor: 'pointer',
          mx: '-6px',
          px: '6px',
          borderRadius: '8px',
          transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
          '@media (hover: hover) and (pointer: fine)': {
            '&:hover': { backgroundColor: tok.surface.hover },
          },
          '&:active': { transform: tok.press.card },
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 700, color: tok.text.primary }}>
          Change password
        </span>
        {showPasswordForm ? (
          <ExpandLessRoundedIcon
            style={{ fontSize: 16, color: tok.text.secondary, marginRight: -4 }}
          />
        ) : (
          <ExpandMoreRoundedIcon
            style={{ fontSize: 16, color: tok.text.secondary, marginRight: -4 }}
          />
        )}
      </Box>
      <div style={disclosureOuterStyle(tok, showPasswordForm)} inert={!showPasswordForm}>
        <div style={disclosureInnerStyle}>
          <div style={{ paddingBlock: 6 }}>
            <Box
              sx={{
                height: 36,
                borderRadius: '12px',
                padding: '3px',
                backgroundColor: tok.surface.input,
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                transition: `box-shadow ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                '&:focus-within': { boxShadow: `0 0 0 2px ${tok.focusRing}` },
              }}
            >
              <input
                type="password"
                aria-label="New password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="New password"
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: 28,
                  borderRadius: '8px',
                  border: 'none',
                  background: 'transparent',
                  color: tok.text.primary,
                  fontSize: 12,
                  padding: '0 6px',
                  outline: 'none',
                }}
              />
              <Button
                disableElevation
                size="small"
                disabled={busy || !password.trim()}
                onClick={commitPassword}
                sx={{
                  ...touchTarget,
                  flexShrink: 0,
                  height: 28,
                  minHeight: 28,
                  padding: '0 10px',
                  borderRadius: '8px',
                  backgroundColor: tok.accent.solid,
                  color: tok.accent.onSolid,
                  boxShadow: tok.shadow.primary,
                  fontWeight: 700,
                  fontSize: '0.7rem',
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover': { backgroundColor: tok.accent.fill },
                  },
                  '&:active:not(:disabled)': { transform: tok.press.button },
                  '&.Mui-disabled': {
                    backgroundColor: tok.control.disabledBg,
                    color: tok.control.disabledText,
                    boxShadow: 'none',
                    opacity: 1,
                  },
                }}
              >
                Set Password
              </Button>
            </Box>
          </div>
        </div>
      </div>
    </div>
  );
};

const UserPage = () => {
  const { classes } = useSettingsStyles();
  const tok = useTheme().tokens;
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const t = useTranslation();

  const admin = useAdministrator();
  const manager = useManager();
  const fixedEmail = useRestriction('fixedEmail');

  const currentUser = useSelector((state) => state.session.user);
  const registrationEnabled = useSelector((state) => state.session.server.registration);
  const openIdForced = useSelector((state) => state.session.server.openIdForce);
  const totpEnable = useSelector((state) => state.session.server.attributes.totpEnable);
  const totpForce = useSelector((state) => state.session.server.attributes.totpForce);

  const { id } = useParams();
  const [item, setItem] = useState(id === currentUser.id.toString() ? currentUser : null);

  const [deleteEmail, setDeleteEmail] = useState();
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = useCatch(async () => {
    if (deleting) return;
    if (deleteEmail === currentUser.email) {
      setDeleting(true);
      try {
        setDeleteFailed(false);
        await fetchOrThrow(`api/users/${currentUser.id}`, { method: 'DELETE' });
        navigate('/login');
        dispatch(sessionActions.updateUser(null));
      } finally {
        setDeleting(false);
      }
    } else {
      setDeleteFailed(true);
    }
  });

  const handleGenerateTotp = useCatch(async () => {
    const response = await fetchOrThrow('api/users/totp', { method: 'POST' });
    setItem({ ...item, totpKey: await response.text() });
  });

  const onItemSaved = (result) => {
    if (result.id === currentUser.id) {
      dispatch(sessionActions.updateUser(result));
    }
  };
  const handleLogout = async () => {
    try {
      await cleanupCurrentSessionOnLogout(currentUser);
    } catch {
      // never block a sign-out on bookkeeping
    }
    await fetch('api/session', { method: 'DELETE' });
    nativePostMessage('logout');
    navigate('/login');
    dispatch(sessionActions.updateUser(null));
  };
  const validate = () =>
    item &&
    item.name &&
    item.email &&
    (item.id || item.password || openIdForced) &&
    (admin || !totpForce || item.totpKey);

  const sharedDriverCards = item && (manager || admin) ? <SharedDriversCard user={item} /> : null;

  if (item && item.id === currentUser.id) {
    return (
      <PageLayout menu={<SettingsMenu />} breadcrumbs={['settingsTitle', 'settingsUser']}>
        <Container maxWidth="xs" className={classes.container}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <ProfileCard
              item={item}
              setItem={setItem}
              handleLogout={handleLogout}
              dispatch={dispatch}
            />
            <LinkedDevicesCard user={item} setItem={setItem} dispatch={dispatch} />
            {sharedDriverCards}
            {registrationEnabled && !manager && (
              <Accordion>
                <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    <DeleteForeverRoundedIcon
                      sx={{ fontSize: 17, color: tok.crimson.text, flexShrink: 0 }}
                    />
                    <Typography
                      variant="subtitle1"
                      sx={{ fontSize: '0.82rem', fontWeight: 800, color: tok.crimson.text }}
                    >
                      {t('userDeleteAccount')}
                    </Typography>
                  </Box>
                </AccordionSummary>
                <AccordionDetails className={classes.details} sx={{ px: '16px', pb: '16px' }}>
                  <TextField
                    value={deleteEmail}
                    onChange={(e) => setDeleteEmail(e.target.value)}
                    label={t('userEmail')}
                    error={deleteFailed}
                  />
                  <Button
                    variant="outlined"
                    color="error"
                    onClick={handleDelete}
                    disabled={deleting}
                    startIcon={<DeleteForeverRoundedIcon />}
                  >
                    {t('userDeleteAccount')}
                  </Button>
                </AccordionDetails>
              </Accordion>
            )}
          </div>
        </Container>
      </PageLayout>
    );
  }

  return (
    <EditItemView
      endpoint="users"
      item={item}
      setItem={setItem}
      defaultItem={admin ? { deviceLimit: -1 } : {}}
      validate={validate}
      onItemSaved={onItemSaved}
      menu={<SettingsMenu />}
      breadcrumbs={['settingsTitle', 'settingsUser']}
    >
      {item && (
        <>
          <div
            style={{
              padding: '14px',
              borderRadius: '16px',
              border: 'none',
              backgroundColor: tok.surface.deck,
              boxShadow: tok.shadow.card,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <TextField
              value={item.name || ''}
              onChange={(e) => setItem({ ...item, name: e.target.value })}
              label={t('sharedName')}
            />
            <TextField
              value={item.email || ''}
              onChange={(e) => setItem({ ...item, email: e.target.value })}
              label={t('userEmail')}
              disabled={fixedEmail}
            />
            {!openIdForced && (
              <PasswordField
                onChange={(e) => setItem({ ...item, password: e.target.value })}
                label={t('userPassword')}
              />
            )}
            {totpEnable && (
              <FormControl>
                <InputLabel>{t('loginTotpKey')}</InputLabel>
                <OutlinedInput
                  readOnly
                  label={t('loginTotpKey')}
                  value={item.totpKey || ''}
                  endAdornment={
                    <InputAdornment position="end">
                      <TotpQrCodeButton email={item.email} totpKey={item.totpKey} />
                      <IconButton
                        size="small"
                        edge="end"
                        aria-label="Generate TOTP key"
                        sx={touchTarget}
                        onClick={handleGenerateTotp}
                      >
                        <CachedRoundedIcon fontSize="small" />
                      </IconButton>
                      <IconButton
                        size="small"
                        edge="end"
                        aria-label="Clear TOTP key"
                        sx={touchTarget}
                        onClick={() => setItem({ ...item, totpKey: null })}
                      >
                        <CloseRoundedIcon fontSize="small" />
                      </IconButton>
                    </InputAdornment>
                  }
                />
              </FormControl>
            )}
          </div>
          {admin && (
            <Accordion>
              <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                  <ShieldRoundedIcon sx={{ fontSize: 17, color: tok.accent.text, flexShrink: 0 }} />
                  <Typography variant="subtitle1" sx={{ fontSize: '0.82rem', fontWeight: 800 }}>
                    {t('sharedPermissions')}
                  </Typography>
                </Box>
              </AccordionSummary>
              <AccordionDetails className={classes.details} sx={{ px: '16px', pb: '16px' }}>
                <TextField
                  label={t('userExpirationTime')}
                  type="date"
                  value={item.expirationTime ? item.expirationTime.split('T')[0] : '2099-01-01'}
                  onChange={(e) => {
                    if (e.target.value) {
                      setItem({ ...item, expirationTime: new Date(e.target.value).toISOString() });
                    }
                  }}
                  disabled={!manager}
                />
                <TextField
                  type="number"
                  value={item.deviceLimit || 0}
                  onChange={(e) => setItem({ ...item, deviceLimit: Number(e.target.value) })}
                  label={t('userDeviceLimit')}
                  disabled={!admin}
                  sx={{ '& .MuiInputBase-input': { fontVariantNumeric: 'tabular-nums' } }}
                />
                <TextField
                  type="number"
                  value={item.userLimit || 0}
                  onChange={(e) => setItem({ ...item, userLimit: Number(e.target.value) })}
                  label={t('userUserLimit')}
                  disabled={!admin}
                  sx={{ '& .MuiInputBase-input': { fontVariantNumeric: 'tabular-nums' } }}
                />
                <FormGroup>
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={item.disabled}
                        onChange={(e) => setItem({ ...item, disabled: e.target.checked })}
                      />
                    }
                    label={t('sharedDisabled')}
                    disabled={!manager}
                  />
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={item.administrator}
                        onChange={(e) => setItem({ ...item, administrator: e.target.checked })}
                      />
                    }
                    label={t('userAdmin')}
                    disabled={!admin}
                  />
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={item.readonly}
                        onChange={(e) => setItem({ ...item, readonly: e.target.checked })}
                      />
                    }
                    label={t('serverReadonly')}
                    disabled={!manager}
                  />
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={item.deviceReadonly}
                        onChange={(e) => setItem({ ...item, deviceReadonly: e.target.checked })}
                      />
                    }
                    label={t('userDeviceReadonly')}
                    disabled={!manager}
                  />
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={item.limitCommands}
                        onChange={(e) => setItem({ ...item, limitCommands: e.target.checked })}
                      />
                    }
                    label={t('userLimitCommands')}
                    disabled={!manager}
                  />
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={item.disableReports}
                        onChange={(e) => setItem({ ...item, disableReports: e.target.checked })}
                      />
                    }
                    label={t('userDisableReports')}
                    disabled={!manager}
                  />
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={item.fixedEmail}
                        onChange={(e) => setItem({ ...item, fixedEmail: e.target.checked })}
                      />
                    }
                    label={t('userFixedEmail')}
                    disabled={!manager}
                  />
                </FormGroup>
              </AccordionDetails>
            </Accordion>
          )}
        </>
      )}
    </EditItemView>
  );
};

export default UserPage;
