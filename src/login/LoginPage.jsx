import { useEffect, useRef, useState } from 'react';
import {
  Select,
  MenuItem,
  FormControl,
  Button,
  TextField,
  Link,
  Alert,
  Typography,
  IconButton,
  Tooltip,
} from '@mui/material';
import CountryFlag from 'react-country-flag';
import { makeStyles } from 'tss-react/mui';
import VpnLockIcon from '@mui/icons-material/VpnLock';
import QrCode2Icon from '@mui/icons-material/QrCode2';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { sessionActions } from '../store';
import { useLocalization, useTranslation } from '../common/components/LocalizationProvider';
import LoginLayout from './LoginLayout';
import OtpCodeInput from './OtpCodeInput';
import usePersistedState from '../common/util/usePersistedState';
import {
  generateLoginToken,
  handleLoginTokenListeners,
  nativeEnvironment,
  nativePostMessage,
} from '../common/components/NativeInterface';
import { authFetch, fetchAuthStatus } from '../common/util/authApi';
import { useCatch } from '../reactHelper';
import QrCodeDialog from '../common/components/QrCodeDialog';
import PasswordField from '../common/components/PasswordField';

const useStyles = makeStyles()((theme) => ({
  options: {
    position: 'fixed',
    top: theme.spacing(2),
    right: theme.spacing(2),
    zIndex: 2,
    display: 'flex',
    flexDirection: 'row',
    gap: theme.spacing(1),
  },
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(2),
  },
  header: {
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(0.5),
  },
  title: {
    fontSize: '1.25rem',
    fontWeight: 800,
    letterSpacing: '-0.02em',
    color: theme.tokens.text.primary,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: '0.8125rem',
    color: theme.tokens.text.secondary,
    textAlign: 'center',
  },
  error: {
    fontSize: '0.8125rem',
    color: theme.tokens.crimson.text,
    textAlign: 'center',
  },
  footer: {
    display: 'flex',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: theme.spacing(3),
    marginTop: theme.spacing(1),
  },
  secondaryRow: {
    display: 'flex',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: theme.spacing(-1),
  },
  action: {
    height: 42,
    borderRadius: 999,
  },
  link: {
    cursor: 'pointer',
  },
  flag: {
    marginRight: theme.spacing(1),
  },
}));

const LoginPage = () => {
  const { classes } = useStyles();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const t = useTranslation();

  const { languages, language, setLocalLanguage } = useLocalization();
  const languageList = Object.entries(languages).map((values) => ({
    code: values[0],
    country: values[1].country,
    name: values[1].name,
  }));

  const [step, setStep] = useState('credentials');
  const [failed, setFailed] = useState(false);
  const [mailFailed, setMailFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  const [email, setEmail] = usePersistedState('loginEmail', '');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [authStatus, setAuthStatus] = useState(null);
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

  const [announcementShown, setAnnouncementShown] = useState(false);
  const announcement = useSelector((state) => state.session.server.announcement);

  const showRegister = registrationEnabled || authStatus?.registrationEnabled;

  useEffect(() => {
    fetchAuthStatus().then(setAuthStatus);
  }, []);

  useEffect(() => {
    if (!cooldown) {
      return undefined;
    }
    const timer = setInterval(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const sendLoginCode = async (targetEmail, targetPassword) => {
    setSending(true);
    setMailFailed(false);
    try {
      const result = await authFetch('/api/auth/login-code', {
        method: 'POST',
        body: { email: targetEmail, password: targetPassword },
      });
      setMaskedEmail(result.maskedEmail || '');
      setCooldown(25);
    } catch {
      // Best effort: an authenticator app code still works on this screen.
      setMailFailed(true);
    } finally {
      setSending(false);
    }
  };

  const handlePasswordLogin = async (event) => {
    event.preventDefault();
    setFailed(false);
    const codeStep = step === 'code';
    const formEl =
      event.currentTarget?.tagName === 'FORM' ? event.currentTarget : event.target?.closest?.('form');
    const effectiveEmail =
      email || formEl?.elements?.username?.value || formEl?.elements?.email?.value || '';
    const effectivePassword = password || formEl?.elements?.password?.value || '';
    try {
      const query = `email=${encodeURIComponent(effectiveEmail)}&password=${encodeURIComponent(effectivePassword)}`;
      const response = await fetch('/api/session', {
        method: 'POST',
        body: new URLSearchParams(code && codeStep ? `${query}&code=${code}` : query),
      });
      if (response.ok) {
        const user = await response.json();
        generateLoginToken();
        dispatch(sessionActions.updateUser(user));
        const target = window.sessionStorage.getItem('postLogin') || '/';
        window.sessionStorage.removeItem('postLogin');
        navigate(target, { replace: true });
      } else if (
        !codeStep &&
        response.status === 401 &&
        response.headers.get('WWW-Authenticate') === 'TOTP'
      ) {
        setCode('');
        setStep('code');
        // Autofill can leave state behind the DOM values; the resend/verify step reads state.
        setEmail(effectiveEmail);
        setPassword(effectivePassword);
        sendLoginCode(effectiveEmail, effectivePassword);
      } else {
        throw Error(await response.text());
      }
    } catch {
      setFailed(true);
      if (!codeStep) {
        setPassword('');
      }
    }
  };

  const handleBackToCredentials = () => {
    setStep('credentials');
    setCode('');
    setFailed(false);
    setMailFailed(false);
    setCooldown(0);
  };

  const handleTokenLogin = useCatch(async (token) => {
    const response = await fetch(`/api/session?token=${encodeURIComponent(token)}`);
    if (response.ok) {
      const user = await response.json();
      dispatch(sessionActions.updateUser(user));
      navigate('/');
    } else if (response.status === 401) {
      nativePostMessage('logout');
    }
  });

  const handleTokenLoginRef = useRef(handleTokenLogin);
  handleTokenLoginRef.current = handleTokenLogin;

  const handleOpenIdLogin = () => {
    document.location = '/api/session/openid/auth';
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
          <IconButton color="primary" onClick={() => navigate('/change-server')}>
            <Tooltip
              title={`${t('settingsServer')}: ${window.location.hostname}`}
              open={showServerTooltip}
              arrow
            >
              <VpnLockIcon />
            </Tooltip>
          </IconButton>
        )}
        {!nativeEnvironment && (
          <IconButton color="primary" onClick={() => setShowQr(true)}>
            <QrCode2Icon />
          </IconButton>
        )}
        {languageEnabled && (
          <FormControl>
            <Select value={language} onChange={(e) => setLocalLanguage(e.target.value)}>
              {languageList.map((it) => (
                <MenuItem key={it.code} value={it.code}>
                  <span className={classes.flag}>
                    <CountryFlag countryCode={it.country} svg />
                  </span>
                  {it.name}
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
        {!!announcement && !announcementShown && (
          <Alert severity="info" onClose={() => setAnnouncementShown(true)}>
            {announcement}
          </Alert>
        )}
        {step === 'code' && (
          <>
            <div className={classes.header}>
              <Typography className={classes.title}>{t('loginVerifySignIn') || 'Verify sign-in'}</Typography>
              <Typography className={classes.subtitle}>
                {`We sent a 6-digit code to ${maskedEmail || email}. You can also use your authenticator app.`}
              </Typography>
            </div>
            <OtpCodeInput value={code} onChange={setCode} />
            {failed && (
              <Typography className={classes.error}>Invalid or expired code, try again</Typography>
            )}
            {mailFailed && (
              <Typography className={classes.error}>
                We could not send the code, use your authenticator app
              </Typography>
            )}
            <Button
              onClick={handlePasswordLogin}
              type="submit"
              variant="contained"
              color="primary"
              className={classes.action}
              disabled={code.length !== 6 || sending}
            >
              {t('loginVerifySignInAction') || 'Verify & Sign In'}
            </Button>
            <div className={classes.secondaryRow}>
              <Link
                onClick={handleBackToCredentials}
                className={classes.link}
                underline="none"
                variant="caption"
              >
                {t('loginBackToSignIn') || '← Back to sign in'}
              </Link>
              <Link
                onClick={() =>
                  !cooldown &&
                  !sending &&
                  sendLoginCode(email, password)
                }
                className={classes.link}
                underline="none"
                variant="caption"
                sx={{ opacity: cooldown ? 0.5 : 1 }}
              >
                {cooldown
                  ? `${t('loginResendCode') || 'Resend code'} in ${cooldown}s`
                  : t('loginResendCode') || 'Resend code'}
              </Link>
            </div>
          </>
        )}
        {step === 'credentials' && (
          <>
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
                  onChange={(e) => setEmail(e.target.value)}
                  onInput={(e) => setEmail(e.target.value)}
                  helperText={failed && 'Invalid username or password'}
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
                <Button
                  onClick={handlePasswordLogin}
                  type="submit"
                  variant="contained"
                  color="primary"
                  className={classes.action}
                >
                  {t('loginLogin')}
                </Button>
              </>
            )}
            {openIdEnabled && (
              <Button
                onClick={() => handleOpenIdLogin()}
                variant="contained"
                color="primary"
                className={classes.action}
              >
                {t('loginOpenId')}
              </Button>
            )}
            {!openIdForced && (
              <div className={classes.footer}>
                {showRegister && (
                  <Link
                    onClick={() => navigate('/register')}
                    className={classes.link}
                    underline="none"
                    variant="caption"
                  >
                    {t('loginCreateAccount') || 'Create account'}
                  </Link>
                )}
                {emailEnabled && (
                  <Link
                    onClick={() => navigate('/reset-password')}
                    className={classes.link}
                    underline="none"
                    variant="caption"
                  >
                    {t('loginForgotPassword') || 'Forgot password?'}
                  </Link>
                )}
              </div>
            )}
          </>
        )}
      </form>
      <QrCodeDialog open={showQr} onClose={() => setShowQr(false)} />
    </LoginLayout>
  );
};

export default LoginPage;
