import { useEffect, useRef, useState } from 'react';
import {
  useMediaQuery,
  Select,
  MenuItem,
  FormControl,
  Button,
  TextField,
  Link,
  Alert,
  IconButton,
  Tooltip,
  Box,
  CircularProgress,
} from '@mui/material';
import CountryFlag from 'react-country-flag';
import { makeStyles } from 'tss-react/mui';
import VpnLockRoundedIcon from '@mui/icons-material/VpnLockRounded';
import QrCode2RoundedIcon from '@mui/icons-material/QrCode2Rounded';
import { useTheme } from '@mui/material/styles';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { sessionActions } from '../store';
import { useLocalization, useTranslation } from '../common/components/LocalizationProvider';
import LoginLayout from './LoginLayout';
import usePersistedState from '../common/util/usePersistedState';
import {
  generateLoginToken,
  handleLoginTokenListeners,
  nativeEnvironment,
  nativePostMessage,
} from '../common/components/NativeInterface';
import LogoImage from './LogoImage';
import { useCatch } from '../reactHelper';
import ServerQrCodeDialog from '../common/components/ServerQrCodeDialog';
import PasswordField from '../common/components/PasswordField';
import { isSessionRevoked, registerCurrentSession } from '../common/util/linkedSessions';

const useStyles = makeStyles()((theme) => ({
  options: {
    position: 'fixed',
    top: theme.spacing(2),
    right: theme.spacing(2),
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing(1),
  },
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(2),
  },
  extraContainer: {
    display: 'flex',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: theme.spacing(4),
    marginTop: theme.spacing(2),
  },
  registerButton: {
    minWidth: 'unset',
  },
  link: {
    cursor: 'pointer',
    position: 'relative',
    display: 'inline-flex',
    alignItems: 'center',
    minHeight: 24,
    padding: '4px 6px',
    borderRadius: 8,
    transition: `transform ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, color ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
    '&::after': {
      content: '""',
      position: 'absolute',
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      width: 'max(100%, 44px)',
      height: 44,
    },
    '&:active': {
      transform: theme.tokens.press.button,
    },
  },
}));

const LoginPage = () => {
  const { classes } = useStyles();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const theme = useTheme();
  const t = useTranslation();

  const { languages, language, setLocalLanguage } = useLocalization();
  const languageList = Object.entries(languages).map((values) => ({
    code: values[0],
    country: values[1].country,
    name: values[1].name,
  }));

  const [failed, setFailed] = useState(false);

  const [email, setEmail] = usePersistedState('loginEmail', '');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [code, setCode] = useState('');
  const [showServerTooltip, setShowServerTooltip] = useState(false);
  const [showQr, setShowQr] = useState(false);

  const registrationEnabled = useSelector((state) => state.session.server.registration);
  const languageEnabled = useSelector((state) => {
    const attributes = state.session.server.attributes;
    return !attributes.language && !attributes['ui.disableLoginLanguage'];
  });
  const changeEnabled = useSelector((state) => !state.session.server.attributes.disableChange);
  const emailEnabled = useSelector((state) => state.session.server.emailEnabled);
  const openIdEnabled = useSelector((state) => state.session.server.openIdEnabled);
  const openIdForced = useSelector(
    (state) => state.session.server.openIdEnabled && state.session.server.openIdForce,
  );
  const [codeEnabled, setCodeEnabled] = useState(false);

  const [announcementShown, setAnnouncementShown] = useState(false);
  const announcement = useSelector((state) => state.session.server.announcement);

  const handlePasswordLogin = useCatch(async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setFailed(false);
    const formEl =
      event.currentTarget?.tagName === 'FORM'
        ? event.currentTarget
        : event.target?.closest?.('form');
    const effectiveEmail =
      email || formEl?.elements?.username?.value || formEl?.elements?.email?.value || '';
    const effectivePassword = password || formEl?.elements?.password?.value || '';
    try {
      const query = `email=${encodeURIComponent(effectiveEmail)}&password=${encodeURIComponent(effectivePassword)}`;
      const response = await fetch('api/session', {
        method: 'POST',
        body: new URLSearchParams(code.length ? `${query}&code=${code}` : query),
      });
      if (response.ok) {
        const user = await response.json();
        const updatedUser = await registerCurrentSession(user, { forceNew: true }).catch(
          () => user,
        );
        generateLoginToken();
        dispatch(sessionActions.updateUser(updatedUser));
        const target = window.sessionStorage.getItem('postLogin') || '/';
        window.sessionStorage.removeItem('postLogin');
        navigate(target, { replace: true });
      } else if (response.status === 401 && response.headers.get('WWW-Authenticate') === 'TOTP') {
        setCodeEnabled(true);
      } else if (response.status === 401) {
        setFailed(true);
      } else {
        throw Error(await response.text());
      }
    } finally {
      setSubmitting(false);
    }
  });

  const handleTokenLogin = useCatch(async (token) => {
    const response = await fetch(`api/session?token=${encodeURIComponent(token)}`);
    if (response.ok) {
      const user = await response.json();
      if (isSessionRevoked(user)) {
        await fetch('api/session', { method: 'DELETE' }).catch(() => {});
        nativePostMessage('logout');
        return;
      }
      const updatedUser = await registerCurrentSession(user).catch(() => user);
      dispatch(sessionActions.updateUser(updatedUser));
      navigate('/');
    } else if (response.status === 401) {
      nativePostMessage('logout');
    }
  });

  const handleTokenLoginRef = useRef(handleTokenLogin);
  handleTokenLoginRef.current = handleTokenLogin;

  const handleOpenIdLogin = () => {
    document.location = 'api/session/openid/auth';
  };

  useEffect(() => nativePostMessage('authentication'), []);

  useEffect(() => {
    const listener = (token) => handleTokenLoginRef.current(token);
    handleLoginTokenListeners.add(listener);
    return () => handleLoginTokenListeners.delete(listener);
  }, []);

  useEffect(() => {
    if (window.localStorage.getItem('hostname') !== window.location.hostname) {
      window.localStorage.setItem('hostname', window.location.hostname);
      setShowServerTooltip(true);
    }
  }, []);

  return (
    <LoginLayout>
      <div className={classes.options}>
        {nativeEnvironment && changeEnabled && (
          <Tooltip
            title={`${t('settingsServer')}: ${window.location.hostname}`}
            open={showServerTooltip}
            onClose={() => setShowServerTooltip(false)}
            arrow
          >
            <IconButton
              color="primary"
              aria-label={t('settingsServer')}
              onClick={() => {
                setShowServerTooltip(false);
                navigate('/change-server');
              }}
            >
              <VpnLockRoundedIcon />
            </IconButton>
          </Tooltip>
        )}
        {!nativeEnvironment && (
          <Tooltip title={t('sharedQrCode')}>
            <IconButton
              color="primary"
              aria-label={t('sharedQrCode')}
              onClick={() => setShowQr(true)}
            >
              <QrCode2RoundedIcon />
            </IconButton>
          </Tooltip>
        )}
        {languageEnabled && (
          <FormControl>
            <Select
              value={language}
              onChange={(e) => setLocalLanguage(e.target.value)}
              SelectDisplayProps={{ 'aria-label': t('loginLanguage') }}
              inputProps={{ 'aria-label': t('loginLanguage') }}
            >
              {languageList.map((it) => (
                <MenuItem key={it.code} value={it.code}>
                  <Box
                    component="span"
                    sx={{ display: 'inline-flex', alignItems: 'center', gap: 1 }}
                  >
                    <CountryFlag countryCode={it.country} svg />
                    <span>{it.name}</span>
                  </Box>
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        )}
      </div>
      <form
        className={classes.container}
        onSubmit={handlePasswordLogin}
        method="post"
        action="/login"
        autoComplete="on"
      >
        {useMediaQuery(theme.breakpoints.down('lg')) && (
          <LogoImage color={theme.palette.primary.main} />
        )}
        {!!announcement && !announcementShown && (
          <Alert severity="info" onClose={() => setAnnouncementShown(true)}>
            {announcement}
          </Alert>
        )}
        {!openIdForced && (
          <>
            <TextField
              required
              error={failed}
              label={t('userEmail')}
              id="username"
              name="username"
              type="email"
              value={email}
              autoComplete="username"
              autoFocus={!email}
              slotProps={{
                htmlInput: {
                  inputMode: 'email',
                  autoCapitalize: 'none',
                  autoCorrect: 'off',
                  spellCheck: false,
                },
              }}
              onChange={(e) => setEmail(e.target.value)}
              onInput={(e) => setEmail(e.target.value)}
              helperText={failed && t('loginFailed')}
            />
            <PasswordField
              required
              error={failed}
              label={t('userPassword')}
              id="password"
              name="password"
              value={password}
              autoComplete="current-password"
              autoFocus={!!email}
              onChange={(e) => setPassword(e.target.value)}
              onInput={(e) => setPassword(e.target.value)}
            />
            <Box
              inert={!codeEnabled}
              sx={{
                display: 'grid',
                gridTemplateRows: codeEnabled ? '1fr' : '0fr',
                opacity: codeEnabled ? 1 : 0,
                marginTop: codeEnabled ? 0 : -2,
                pointerEvents: codeEnabled ? 'auto' : 'none',
                transition: codeEnabled
                  ? `grid-template-rows ${theme.tokens.motion.duration.slow}ms ${theme.tokens.motion.easing}, opacity ${theme.tokens.motion.duration.base}ms ${theme.tokens.motion.easing}, margin-top ${theme.tokens.motion.duration.slow}ms ${theme.tokens.motion.easing}`
                  : `grid-template-rows ${theme.tokens.motion.duration.swap}ms ${theme.tokens.motion.easing}, opacity ${theme.tokens.motion.duration.exit}ms ${theme.tokens.motion.easing}, margin-top ${theme.tokens.motion.duration.swap}ms ${theme.tokens.motion.easing}`,
              }}
            >
              <Box sx={{ overflow: 'hidden', minHeight: 0 }}>
                <Box sx={{ pt: '6px' }}>
                  <TextField
                    fullWidth
                    required={codeEnabled}
                    error={failed}
                    label={t('loginTotpCode')}
                    name="code"
                    value={code}
                    type="text"
                    autoComplete="one-time-code"
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                    slotProps={{ htmlInput: { inputMode: 'numeric', pattern: '[0-9]*' } }}
                    sx={{ '& .MuiInputBase-input': { fontVariantNumeric: 'tabular-nums' } }}
                  />
                </Box>
              </Box>
            </Box>
            <Button
              type="submit"
              variant="contained"
              color="primary"
              disabled={submitting || (codeEnabled && !code)}
              startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : undefined}
            >
              {submitting ? 'Signing in…' : t('loginLogin')}
            </Button>
          </>
        )}
        {openIdEnabled && (
          <Button
            onClick={() => handleOpenIdLogin()}
            variant="outlined"
            color="primary"
            disabled={submitting}
          >
            {t('loginOpenId')}
          </Button>
        )}
        {!openIdForced && (
          <div className={classes.extraContainer}>
            {registrationEnabled && (
              <Link
                component={RouterLink}
                to="/register"
                className={classes.link}
                underline="none"
                variant="caption"
              >
                {t('loginRegister')}
              </Link>
            )}
            {emailEnabled && (
              <Link
                component={RouterLink}
                to="/reset-password"
                className={classes.link}
                underline="none"
                variant="caption"
              >
                {t('loginReset')}
              </Link>
            )}
          </div>
        )}
      </form>
      <ServerQrCodeDialog open={showQr} onClose={() => setShowQr(false)} />
    </LoginLayout>
  );
};

export default LoginPage;
