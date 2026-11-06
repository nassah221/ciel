import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Typography,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  FormControlLabel,
  Checkbox,
  FormGroup,
  TextField,
  Button,
  InputAdornment,
  IconButton,
  OutlinedInput,
  Dialog,
  DialogContent,
  DialogActions,
  Switch,
  useTheme,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMoreRounded';
import SmartphoneRoundedIcon from '@mui/icons-material/SmartphoneRounded';
import LaptopMacRoundedIcon from '@mui/icons-material/LaptopMacRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import PersonAddAlt1RoundedIcon from '@mui/icons-material/PersonAddAlt1Rounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import LockRoundedIcon from '@mui/icons-material/LockRounded';
import DeleteForeverIcon from '@mui/icons-material/DeleteForeverRounded';
import CachedIcon from '@mui/icons-material/CachedRounded';
import CloseIcon from '@mui/icons-material/CloseRounded';
import ExitToAppIcon from '@mui/icons-material/ExitToAppRounded';
import { nativePostMessage } from '../common/components/NativeInterface';
import { useDispatch, useSelector } from 'react-redux';
import EditItemView from './components/EditItemView';
import EditAttributesAccordion from './components/EditAttributesAccordion';
import { useTranslation } from '../common/components/LocalizationProvider';
import useUserAttributes from '../common/attributes/useUserAttributes';
import { sessionActions } from '../store';
import SelectField from '../common/components/SelectField';
import PasswordField from '../common/components/PasswordField';
import SettingsMenu from './components/SettingsMenu';
import useCommonUserAttributes from '../common/attributes/useCommonUserAttributes';
import { useAdministrator, useRestriction, useManager } from '../common/util/permissions';
import { useCatch } from '../reactHelper';
import useMapStyles from '../map/core/useMapStyles';
import { map } from '../map/core/MapView';
import useSettingsStyles from './common/useSettingsStyles';
import fetchOrThrow from '../common/util/fetchOrThrow';
import { formatAgeShort } from '../common/util/formatter';
import {
  getLocalSessionId,
  detectDeviceMeta,
  parseLinkedSessions,
  registerCurrentSession,
  revokeLinkedSession,
  revokeOtherLinkedSessions,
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

const cardShell = (tok) => ({
  borderRadius: '16px',
  padding: '16px',
  border: `1px solid ${tok.hairline}`,
  backgroundColor: tok.surface.deck,
  display: 'flex',
  flexDirection: 'column',
  gap: '12px',
});

const cardTitleStyle = (tok) => ({
  fontSize: 15,
  fontWeight: 700,
  lineHeight: 1.3,
  color: tok.text.primary,
});

const cardSubtitleStyle = (tok) => ({
  fontSize: 12,
  marginTop: '2px',
  color: tok.text.secondary,
});

const driverHasCommands = (driver) => !driver.limitCommands && !driver.deviceReadonly;

const driverPhoneCount = (driver) => {
  const linked = parseLinkedSessions(driver).length;
  if (linked > 0) return linked;
  const tokens = driver.attributes?.notificationTokens;
  return tokens ? String(tokens).split(',').filter(Boolean).length : 0;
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

  const handleLogoutOthers = useCatch(async () => {
    setBusy(true);
    try {
      applySaved(await revokeOtherLinkedSessions(user));
    } finally {
      setBusy(false);
    }
  });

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
    <div style={cardShell(tok)}>
      <div
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={cardTitleStyle(tok)}>Linked Devices</div>
          <div style={cardSubtitleStyle(tok)}>Signed into {user.email}</div>
        </div>
        <Button
          disableElevation
          size="small"
          onClick={handleLogoutOthers}
          disabled={sessions.length <= 1 || busy}
          sx={{
            ...touchTarget,
            flexShrink: 0,
            height: 30,
            minHeight: 30,
            px: 1.5,
            borderRadius: '8px',
            backgroundColor: tok.crimson.soft,
            border: `1px solid ${tok.crimson.border}`,
            color: tok.crimson.text,
            fontWeight: 700,
            fontSize: '0.75rem',
            whiteSpace: 'nowrap',
            '&:hover': { backgroundColor: tok.crimson.softHover },
            '&.Mui-disabled': { color: tok.text.secondary, border: `1px solid ${tok.hairline}` },
          }}
        >
          Log out others
        </Button>
      </div>
      {sessions.map((session, index) => {
        const isCurrent =
          session.id === mySessionId ||
          (currentIndex === -1 && sessions.length === 1 && index === 0);
        const lastSeen = isCurrent ? 'Active now' : formatAgeShort(session.lastSeenAt) || 'Never';
        return (
          <div
            key={session.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              paddingTop: index === 0 ? 0 : 10,
              borderTop: index === 0 ? 'none' : `1px solid ${tok.hairline}`,
            }}
          >
            <div
              style={{
                flexShrink: 0,
                width: 38,
                height: 38,
                borderRadius: '10px',
                display: 'grid',
                placeItems: 'center',
                backgroundColor: tok.surface.well,
                color: tok.text.secondary,
              }}
            >
              {session.isMobile !== false ? (
                <SmartphoneRoundedIcon style={{ fontSize: 20 }} />
              ) : (
                <LaptopMacRoundedIcon style={{ fontSize: 20 }} />
              )}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              {renamingId === session.id ? (
                <input
                  autoFocus
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onBlur={() => commitRename(session.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename(session.id);
                    if (e.key === 'Escape') setRenamingId(null);
                  }}
                  style={{
                    width: '100%',
                    height: 28,
                    padding: '0 8px',
                    borderRadius: '8px',
                    border: `1px solid ${tok.hairline}`,
                    backgroundColor: tok.surface.input,
                    color: tok.text.primary,
                    fontSize: 13.5,
                    fontWeight: 700,
                    outline: 'none',
                  }}
                />
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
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
                    onClick={() => {
                      setRenamingId(session.id);
                      setRenameValue(session.label || '');
                    }}
                    sx={{ ...touchTarget, p: 0.25, color: tok.text.secondary }}
                  >
                    <EditRoundedIcon style={{ fontSize: 14 }} />
                  </IconButton>
                  {isCurrent && (
                    <span
                      style={{
                        borderRadius: '6px',
                        padding: '2px 7px',
                        fontSize: '0.64rem',
                        fontWeight: 700,
                        backgroundColor: tok.emerald.soft,
                        border: `1px solid ${tok.emerald.border}`,
                        color: tok.emerald.text,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      THIS DEVICE
                    </span>
                  )}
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
                {`${(session.platform || 'Mobile App').replace(/^Traccar\s+/i, '')}${session.pushToken ? ' · Push active' : ''} · ${lastSeen}`}
              </div>
            </div>
            {!isCurrent && (
              <Button
                disableElevation
                size="small"
                disabled={busy}
                onClick={() => handleLogoutOne(session.id)}
                sx={{
                  ...touchTarget,
                  flexShrink: 0,
                  height: 30,
                  minHeight: 30,
                  padding: '0 12px',
                  borderRadius: '8px',
                  backgroundColor: tok.surface.raised,
                  border: `1px solid ${tok.hairline}`,
                  color: tok.crimson.text,
                  fontWeight: 600,
                  fontSize: '0.75rem',
                  '&:hover': { backgroundColor: tok.surface.hover },
                }}
              >
                Log out
              </Button>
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
  const primaryDevice = Object.values(devices)[0];
  const [drivers, setDrivers] = useState([]);
  const [commands, setCommands] = useState([]);
  const [passwords, setPasswords] = useState({});
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState({ name: '', email: '', password: '', allowCommands: false });

  useEffect(() => {
    let cancelled = false;
    fetchOrThrow('/api/users')
      .then((response) => response.json())
      .then((users) => {
        if (!cancelled) setDrivers(users.filter((entry) => entry.id !== user.id));
      })
      .catch(() => {});
    fetchOrThrow('/api/commands')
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
    const response = await fetchOrThrow(`/api/users/${driver.id}`, {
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
        fetchOrThrow('/api/permissions', {
          method: enable ? 'POST' : 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: driverId, commandId: command.id }),
        }),
      ),
    );

  const handleAccountToggle = useCatch(async (driver, enabled) => {
    setBusy(true);
    try {
      await saveDriver(driver, { disabled: !enabled });
    } finally {
      setBusy(false);
    }
  });

  const handleCommandsToggle = useCatch(async (driver, enabled) => {
    setBusy(true);
    try {
      await saveDriver(driver, { limitCommands: !enabled, deviceReadonly: !enabled });
      await grantCommands(driver.id, enabled);
      setStatus(`Commands ${enabled ? 'unlocked' : 'locked'} for ${driver.name}`);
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
      setStatus(`Password updated for ${driver.name}`);
    } finally {
      setBusy(false);
    }
  });

  const handleLogoutPhones = useCatch(async (driver) => {
    setBusy(true);
    try {
      await saveDriver(driver, {
        attributes: {
          ...(driver.attributes || {}),
          notificationTokens: undefined,
          linkedSessions: undefined,
          sessionEpoch: new Date().toISOString(),
        },
      });
      setStatus(`Signed out ${driver.name}'s phones`);
    } finally {
      setBusy(false);
    }
  });

  const closeAdd = () => {
    setAddOpen(false);
    setDraft({ name: '', email: '', password: '', allowCommands: false });
  };

  const handleCreate = useCatch(async () => {
    if (!draft.name.trim() || !draft.email.trim() || !draft.password) return;
    setCreating(true);
    try {
      const response = await fetchOrThrow('/api/users', {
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
      if (primaryDevice?.id) {
        await fetchOrThrow('/api/permissions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: created.id, deviceId: primaryDevice.id }),
        });
      }
      const [notifs, computedAttrs] = await Promise.all([
        fetchOrThrow('/api/notifications')
          .then((r) => r.json())
          .catch(() => []),
        fetchOrThrow('/api/attributes/computed')
          .then((r) => r.json())
          .catch(() => []),
      ]);
      await Promise.all([
        ...notifs.map((n) =>
          fetchOrThrow('/api/permissions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: created.id, notificationId: n.id }),
          }).catch(() => {}),
        ),
        ...computedAttrs.map((a) =>
          fetchOrThrow('/api/permissions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: created.id, attributeId: a.id }),
          }).catch(() => {}),
        ),
      ]);
      if (draft.allowCommands) {
        await grantCommands(created.id, true);
      }
      const users = await (await fetchOrThrow('/api/users')).json();
      setDrivers(users.filter((entry) => entry.id !== user.id));
      setStatus(`${created.name} can now access ${primaryDevice?.name || 'your vehicle'}`);
      closeAdd();
    } finally {
      setCreating(false);
    }
  });

  return (
    <div style={cardShell(tok)}>
      <div
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={cardTitleStyle(tok)}>
            Shared Drivers · {primaryDevice?.name || 'My Vehicle'}
          </div>
          <div style={cardSubtitleStyle(tok)}>Manage permissions & passwords inline</div>
        </div>
        <Button
          disableElevation
          size="small"
          onClick={() => setAddOpen(true)}
          startIcon={<PersonAddAlt1RoundedIcon style={{ fontSize: 15 }} />}
          sx={{
            ...touchTarget,
            flexShrink: 0,
            height: 30,
            minHeight: 30,
            padding: '0 12px',
            borderRadius: '8px',
            backgroundColor: tok.accent.solid,
            color: tok.accent.onSolid,
            fontWeight: 700,
            fontSize: '0.75rem',
            whiteSpace: 'nowrap',
            '&:hover': { backgroundColor: tok.accent.fill },
          }}
        >
          Add Driver
        </Button>
      </div>
      {drivers.map((driver) => {
        const phoneCount = driverPhoneCount(driver);
        const allowCommands = driverHasCommands(driver);
        return (
          <div
            key={driver.id}
            style={{
              borderRadius: '12px',
              padding: '14px',
              border: `1px solid ${tok.hairline}`,
              backgroundColor: tok.surface.well,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  flexShrink: 0,
                  width: 32,
                  height: 32,
                  borderRadius: '50%',
                  display: 'grid',
                  placeItems: 'center',
                  backgroundColor: tok.accent.soft,
                  color: tok.accent.text,
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                {(driver.name || '?').charAt(0).toUpperCase()}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 14,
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
                  {`${driver.email} · ${phoneCount} ${phoneCount === 1 ? 'phone' : 'phones'} linked`}
                </div>
              </div>
              <span
                style={{
                  flexShrink: 0,
                  borderRadius: '6px',
                  padding: '2px 7px',
                  fontSize: '0.64rem',
                  fontWeight: 700,
                  backgroundColor: driver.disabled ? tok.amber.soft : tok.emerald.soft,
                  border: `1px solid ${driver.disabled ? tok.amber.border : tok.emerald.border}`,
                  color: driver.disabled ? tok.amber.text : tok.emerald.text,
                }}
              >
                {driver.disabled ? 'PAUSED' : 'ACTIVE'}
              </span>
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: tok.text.primary }}>
                  Account Enabled
                </div>
                <div style={{ fontSize: 11, color: tok.text.secondary, marginTop: 1 }}>
                  Live map, replay, reports & push alerts
                </div>
              </div>
              <Switch
                checked={!driver.disabled}
                disabled={busy}
                onChange={(e) => handleAccountToggle(driver, e.target.checked)}
                sx={switchTouchTarget}
              />
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: tok.text.primary }}>
                  Allow Fuel Cut & Commands
                </div>
                <div style={{ fontSize: 11, color: tok.text.secondary, marginTop: 1 }}>
                  When off, Cut Fuel & Tracker Control are locked
                </div>
              </div>
              <Switch
                checked={allowCommands}
                disabled={busy}
                onChange={(e) => handleCommandsToggle(driver, e.target.checked)}
                sx={switchTouchTarget}
              />
            </div>
            <div
              style={{
                height: 36,
                borderRadius: '12px',
                padding: '3px',
                border: `1px solid ${tok.hairline}`,
                backgroundColor: tok.surface.input,
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <LockRoundedIcon style={{ fontSize: 14, marginLeft: 6, color: tok.text.secondary }} />
              <input
                type="password"
                value={passwords[driver.id] || ''}
                onChange={(e) => setPasswords((prev) => ({ ...prev, [driver.id]: e.target.value }))}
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
                disabled={busy || !(passwords[driver.id] || '').trim()}
                onClick={() => handlePassword(driver)}
                sx={{
                  ...touchTarget,
                  flexShrink: 0,
                  height: 28,
                  minHeight: 28,
                  padding: '0 10px',
                  borderRadius: '8px',
                  backgroundColor: tok.accent.solid,
                  color: tok.accent.onSolid,
                  fontWeight: 700,
                  fontSize: '0.7rem',
                  '&:hover': { backgroundColor: tok.accent.fill },
                  '&.Mui-disabled': {
                    backgroundColor: tok.accent.solid,
                    color: tok.accent.onSolid,
                    opacity: 0.55,
                  },
                }}
              >
                Set Password
              </Button>
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                borderTop: `1px solid ${tok.hairline}`,
                paddingTop: 10,
              }}
            >
              <div style={{ fontSize: 11, color: tok.text.secondary, minWidth: 0 }}>
                Commands attributed as &quot;{driver.name}&quot;
              </div>
              {phoneCount > 0 && (
                <Button
                  disableElevation
                  size="small"
                  disabled={busy}
                  onClick={() => handleLogoutPhones(driver)}
                  sx={{
                    ...touchTarget,
                    flexShrink: 0,
                    height: 30,
                    minHeight: 30,
                    padding: '0 8px',
                    borderRadius: '8px',
                    backgroundColor: 'transparent',
                    color: tok.crimson.text,
                    fontWeight: 600,
                    fontSize: '0.72rem',
                    whiteSpace: 'nowrap',
                    '&:hover': { backgroundColor: tok.crimson.soft },
                  }}
                >
                  Log out phones
                </Button>
              )}
            </div>
          </div>
        );
      })}
      {status && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            borderTop: `1px solid ${tok.hairline}`,
            paddingTop: 8,
            fontSize: '0.66rem',
            color: tok.text.secondary,
          }}
        >
          <CheckCircleRoundedIcon style={{ fontSize: 13, color: tok.emerald.text }} />
          {status}
        </div>
      )}
      <Dialog open={addOpen} onClose={closeAdd} fullWidth maxWidth="xs">
        <DialogContent
          style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 20 }}
        >
          <div style={{ fontSize: 15, fontWeight: 700, color: tok.text.primary }}>Add Driver</div>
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
          <FormControlLabel
            control={
              <Checkbox
                checked={draft.allowCommands}
                onChange={(e) => setDraft({ ...draft, allowCommands: e.target.checked })}
              />
            }
            label="Allow Fuel Cut & Commands"
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={closeAdd}>{t('sharedCancel')}</Button>
          <Button
            variant="contained"
            disableElevation
            onClick={handleCreate}
            disabled={creating || !draft.name.trim() || !draft.email.trim() || !draft.password}
          >
            {creating ? 'Adding...' : 'Add Driver'}
          </Button>
        </DialogActions>
      </Dialog>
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

  const mapStyles = useMapStyles();
  const commonUserAttributes = useCommonUserAttributes(t);
  const userAttributes = useUserAttributes(t);

  const { id } = useParams();
  const [item, setItem] = useState(id === currentUser.id.toString() ? currentUser : null);

  const [deleteEmail, setDeleteEmail] = useState();
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [revokeDialogOpen, setRevokeDialogOpen] = useState(false);
  const [revokeToken, setRevokeToken] = useState('');

  const handleDelete = useCatch(async () => {
    if (deleteEmail === currentUser.email) {
      setDeleteFailed(false);
      await fetchOrThrow(`/api/users/${currentUser.id}`, { method: 'DELETE' });
      navigate('/login');
      dispatch(sessionActions.updateUser(null));
    } else {
      setDeleteFailed(true);
    }
  });

  const handleGenerateTotp = useCatch(async () => {
    const response = await fetchOrThrow('/api/users/totp', { method: 'POST' });
    setItem({ ...item, totpKey: await response.text() });
  });

  const closeRevokeDialog = () => {
    setRevokeDialogOpen(false);
    setRevokeToken('');
  };

  const handleRevokeToken = useCatch(async () => {
    await fetchOrThrow('/api/session/token/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: revokeToken }).toString(),
    });
    closeRevokeDialog();
  });

  const [searchParams, setSearchParams] = useSearchParams();
  const attribute = searchParams.get('attribute');

  useEffect(() => {
    if (item && attribute) {
      if (!item.attributes.hasOwnProperty(attribute)) {
        setItem({ ...item, attributes: { ...item.attributes, [attribute]: '' } });

        const newParams = new URLSearchParams(searchParams);
        newParams.delete('attribute');
        setSearchParams(newParams, { replace: true });
      }
    }
  }, [item, searchParams, setSearchParams, attribute]);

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
    await fetch('/api/session', { method: 'DELETE' });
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
          {item.id === currentUser.id && (
            <>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '14px 16px',
                  borderRadius: 16,
                  border: `1px solid ${tok.crimson.border}`,
                  backgroundColor: tok.crimson.soft,
                }}
              >
                <div>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                    {item.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {item.email} {item.administrator ? '· Administrator' : ''}
                  </Typography>
                </div>
                <Button
                  variant="contained"
                  color="error"
                  disableElevation
                  startIcon={<ExitToAppIcon fontSize="small" />}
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
                  onClick={handleLogout}
                >
                  {t('loginLogout')}
                </Button>
              </div>
              <LinkedDevicesCard user={item} setItem={setItem} dispatch={dispatch} />
              {(manager || admin) && <SharedDriversCard user={item} />}
            </>
          )}
          <Accordion defaultExpanded={!attribute}>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Typography variant="subtitle1">{t('sharedRequired')}</Typography>
            </AccordionSummary>
            <AccordionDetails className={classes.details}>
              <TextField
                value={item.name || ''}
                onChange={(e) => setItem({ ...item, name: e.target.value })}
                label={t('sharedName')}
              />
              <TextField
                value={item.email || ''}
                onChange={(e) => setItem({ ...item, email: e.target.value })}
                label={t('userEmail')}
                disabled={fixedEmail && item.id === currentUser.id}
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
                        <IconButton size="small" edge="end" onClick={handleGenerateTotp}>
                          <CachedIcon fontSize="small" />
                        </IconButton>
                        <IconButton
                          size="small"
                          edge="end"
                          onClick={() => setItem({ ...item, totpKey: null })}
                        >
                          <CloseIcon fontSize="small" />
                        </IconButton>
                      </InputAdornment>
                    }
                  />
                </FormControl>
              )}
            </AccordionDetails>
          </Accordion>
          <Accordion>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Typography variant="subtitle1">{t('sharedPreferences')}</Typography>
            </AccordionSummary>
            <AccordionDetails className={classes.details}>
              <TextField
                value={item.phone || ''}
                onChange={(e) => setItem({ ...item, phone: e.target.value })}
                label={t('sharedPhone')}
              />
              <FormControl>
                <InputLabel>{t('mapDefault')}</InputLabel>
                <Select
                  label={t('mapDefault')}
                  value={item.map || 'locationIqStreets'}
                  onChange={(e) => setItem({ ...item, map: e.target.value })}
                >
                  {mapStyles
                    .filter((style) => style.available)
                    .map((style) => (
                      <MenuItem key={style.id} value={style.id}>
                        <Typography component="span">{style.title}</Typography>
                      </MenuItem>
                    ))}
                </Select>
              </FormControl>
              <FormControl>
                <InputLabel>{t('settingsCoordinateFormat')}</InputLabel>
                <Select
                  label={t('settingsCoordinateFormat')}
                  value={item.coordinateFormat || 'dd'}
                  onChange={(e) => setItem({ ...item, coordinateFormat: e.target.value })}
                >
                  <MenuItem value="dd">{t('sharedDecimalDegrees')}</MenuItem>
                  <MenuItem value="ddm">{t('sharedDegreesDecimalMinutes')}</MenuItem>
                  <MenuItem value="dms">{t('sharedDegreesMinutesSeconds')}</MenuItem>
                </Select>
              </FormControl>
              <FormControl>
                <InputLabel>{t('settingsSpeedUnit')}</InputLabel>
                <Select
                  label={t('settingsSpeedUnit')}
                  value={(item.attributes && item.attributes.speedUnit) || 'kn'}
                  onChange={(e) =>
                    setItem({
                      ...item,
                      attributes: { ...item.attributes, speedUnit: e.target.value },
                    })
                  }
                >
                  <MenuItem value="kn">{t('sharedKn')}</MenuItem>
                  <MenuItem value="kmh">{t('sharedKmh')}</MenuItem>
                  <MenuItem value="mph">{t('sharedMph')}</MenuItem>
                </Select>
              </FormControl>
              <FormControl>
                <InputLabel>{t('settingsDistanceUnit')}</InputLabel>
                <Select
                  label={t('settingsDistanceUnit')}
                  value={(item.attributes && item.attributes.distanceUnit) || 'km'}
                  onChange={(e) =>
                    setItem({
                      ...item,
                      attributes: { ...item.attributes, distanceUnit: e.target.value },
                    })
                  }
                >
                  <MenuItem value="km">{t('sharedKm')}</MenuItem>
                  <MenuItem value="mi">{t('sharedMi')}</MenuItem>
                  <MenuItem value="nmi">{t('sharedNmi')}</MenuItem>
                </Select>
              </FormControl>
              <FormControl>
                <InputLabel>{t('settingsAltitudeUnit')}</InputLabel>
                <Select
                  label={t('settingsAltitudeUnit')}
                  value={(item.attributes && item.attributes.altitudeUnit) || 'm'}
                  onChange={(e) =>
                    setItem({
                      ...item,
                      attributes: { ...item.attributes, altitudeUnit: e.target.value },
                    })
                  }
                >
                  <MenuItem value="m">{t('sharedMeters')}</MenuItem>
                  <MenuItem value="ft">{t('sharedFeet')}</MenuItem>
                </Select>
              </FormControl>
              <FormControl>
                <InputLabel>{t('settingsVolumeUnit')}</InputLabel>
                <Select
                  label={t('settingsVolumeUnit')}
                  value={(item.attributes && item.attributes.volumeUnit) || 'ltr'}
                  onChange={(e) =>
                    setItem({
                      ...item,
                      attributes: { ...item.attributes, volumeUnit: e.target.value },
                    })
                  }
                >
                  <MenuItem value="ltr">{t('sharedLiter')}</MenuItem>
                  <MenuItem value="usGal">{t('sharedUsGallon')}</MenuItem>
                  <MenuItem value="impGal">{t('sharedImpGallon')}</MenuItem>
                </Select>
              </FormControl>
              <SelectField
                value={item.attributes && item.attributes.timezone}
                onChange={(e) =>
                  setItem({ ...item, attributes: { ...item.attributes, timezone: e.target.value } })
                }
                endpoint="/api/server/timezones"
                keyGetter={(it) => it}
                titleGetter={(it) => it}
                label={t('sharedTimezone')}
              />
              <TextField
                value={item.poiLayer || ''}
                onChange={(e) => setItem({ ...item, poiLayer: e.target.value })}
                label={t('mapPoiLayer')}
              />
            </AccordionDetails>
          </Accordion>
          <Accordion>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Typography variant="subtitle1">{t('sharedLocation')}</Typography>
            </AccordionSummary>
            <AccordionDetails className={classes.details}>
              <TextField
                type="number"
                value={item.latitude || 0}
                onChange={(e) => setItem({ ...item, latitude: Number(e.target.value) })}
                label={t('positionLatitude')}
              />
              <TextField
                type="number"
                value={item.longitude || 0}
                onChange={(e) => setItem({ ...item, longitude: Number(e.target.value) })}
                label={t('positionLongitude')}
              />
              <TextField
                type="number"
                value={item.zoom || 0}
                onChange={(e) => setItem({ ...item, zoom: Number(e.target.value) })}
                label={t('serverZoom')}
              />
              <Button
                variant="outlined"
                color="primary"
                onClick={() => {
                  const { lng, lat } = map.getCenter();
                  setItem({
                    ...item,
                    latitude: Number(lat.toFixed(6)),
                    longitude: Number(lng.toFixed(6)),
                    zoom: Number(map.getZoom().toFixed(1)),
                  });
                }}
              >
                {t('mapCurrentLocation')}
              </Button>
            </AccordionDetails>
          </Accordion>
          <Accordion>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Typography variant="subtitle1">{t('sharedPermissions')}</Typography>
            </AccordionSummary>
            <AccordionDetails className={classes.details}>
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
              />
              <TextField
                type="number"
                value={item.userLimit || 0}
                onChange={(e) => setItem({ ...item, userLimit: Number(e.target.value) })}
                label={t('userUserLimit')}
                disabled={!admin}
              />
              <Button variant="outlined" color="primary" onClick={() => setRevokeDialogOpen(true)}>
                {t('userRevokeToken')}
              </Button>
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
          <EditAttributesAccordion
            attribute={attribute}
            attributes={item.attributes}
            setAttributes={(attributes) => setItem({ ...item, attributes })}
            definitions={{ ...commonUserAttributes, ...userAttributes }}
            focusAttribute={attribute}
          />
          {registrationEnabled && item.id === currentUser.id && !manager && (
            <Accordion>
              <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                <Typography variant="subtitle1" color="error">
                  {t('userDeleteAccount')}
                </Typography>
              </AccordionSummary>
              <AccordionDetails className={classes.details}>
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
                  startIcon={<DeleteForeverIcon />}
                >
                  {t('userDeleteAccount')}
                </Button>
              </AccordionDetails>
            </Accordion>
          )}
        </>
      )}
      <Dialog open={revokeDialogOpen} onClose={closeRevokeDialog} fullWidth maxWidth="xs">
        <DialogContent className={classes.details}>
          <TextField
            value={revokeToken}
            onChange={(e) => setRevokeToken(e.target.value)}
            label={t('userToken')}
            autoFocus
            fullWidth
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={closeRevokeDialog}>{t('sharedCancel')}</Button>
          <Button onClick={handleRevokeToken} disabled={!revokeToken} variant="contained">
            {t('userRevokeToken')}
          </Button>
        </DialogActions>
      </Dialog>
    </EditItemView>
  );
};

export default UserPage;
