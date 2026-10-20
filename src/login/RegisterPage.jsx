import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Button, TextField, Typography, Link, IconButton } from '@mui/material';
import { makeStyles } from 'tss-react/mui';
import { useNavigate } from 'react-router-dom';
import LoginLayout from './LoginLayout';
import OtpCodeInput from './OtpCodeInput';
import { useTranslation } from '../common/components/LocalizationProvider';
import { useAsyncTask } from '../reactHelper';
import { messagesActions, sessionActions } from '../store';
import BackIcon from '../common/components/BackIcon';
import PasswordField from '../common/components/PasswordField';
import fetchOrThrow from '../common/util/fetchOrThrow';
import { authFetch } from '../common/util/authApi';
import { generateLoginToken } from '../common/components/NativeInterface';

const useStyles = makeStyles()((theme) => ({
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(2),
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerText: {
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(0.5),
    flex: 1,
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
  action: {
    height: 42,
    borderRadius: 999,
  },
  footer: {
    display: 'flex',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: theme.spacing(-1),
  },
  link: {
    cursor: 'pointer',
  },
}));

const RegisterPage = () => {
  const { classes } = useStyles();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const t = useTranslation();

  const server = useSelector((state) => state.session.server);
  const totpForce = useSelector((state) => state.session.server.attributes.totpForce);

  const [step, setStep] = useState('details');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [totpKey, setTotpKey] = useState(null);

  useEffect(() => {
    if (!cooldown) {
      return undefined;
    }
    const timer = setInterval(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  useAsyncTask(
    async ({ signal }) => {
      if (totpForce) {
        const response = await fetchOrThrow('/api/users/totp', { method: 'POST', signal });
        setTotpKey(await response.text());
      }
    },
    [totpForce, setTotpKey],
  );

  const emailValid = /(.+)@(.+)\.(.{2,})/.test(email);
  const passwordValid = password.length >= 8;

  const stockRegister = async () => {
    await fetchOrThrow('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password, totpKey }),
    });
    dispatch(messagesActions.push({ message: t('loginCreated'), severity: 'success' }));
    dispatch(sessionActions.updateServer({ ...server, newServer: false }));
    navigate('/login');
  };

  const requestCode = async () => {
    setSending(true);
    setError('');
    try {
      await authFetch('/api/auth/signup/request', {
        method: 'POST',
        body: { name, email, password },
      });
      setCode('');
      setStep('code');
      setCooldown(25);
    } catch (requestError) {
      // No sidecar (offline fetch / missing route) — fall back to stock Traccar sign-up.
      const unreachable = !requestError.status || requestError.status === 404 || requestError.status >= 500;
      if (unreachable && server.registration) {
        await stockRegister();
      } else {
        setError(requestError.message);
      }
    } finally {
      setSending(false);
    }
  };

  const handleVerify = async (event) => {
    event.preventDefault();
    setSending(true);
    setError('');
    try {
      const verified = await authFetch('/api/auth/signup/verify', {
        method: 'POST',
        body: { email, code },
      });
      const session = await fetch('/api/session', {
        method: 'POST',
        body: new URLSearchParams(
          `email=${encodeURIComponent(email)}&password=${encodeURIComponent(password)}&code=${encodeURIComponent(verified.loginCode)}`,
        ),
      });
      if (!session.ok) {
        throw Error('Account created, but automatic sign-in failed. Please sign in.');
      }
      generateLoginToken();
      const user = await fetch('/api/session').then((response) => response.json());
      dispatch(sessionActions.updateUser(user));
      navigate('/', { replace: true });
    } catch (verifyError) {
      setError(verifyError.message);
      setSending(false);
    }
  };

  return (
    <LoginLayout>
      <div className={classes.container}>
        <div className={classes.header}>
          {step === 'details' && !server.newServer && (
            <IconButton color="primary" onClick={() => navigate('/login')}>
              <BackIcon />
            </IconButton>
          )}
          <div className={classes.headerText}>
            <Typography className={classes.title}>
              {step === 'code'
                ? t('loginCheckEmail') || 'Check your email'
                : t('loginRegister')}
            </Typography>
            {step === 'code' && (
              <Typography className={classes.subtitle}>
                {`Enter the 6-digit verification code sent to ${email}`}
              </Typography>
            )}
          </div>
          {step === 'details' && !server.newServer && <div style={{ width: 40 }} />}
        </div>
        {step === 'details' ? (
          <>
            <TextField
              required
              label={t('sharedName')}
              name="name"
              value={name}
              autoComplete="name"
              autoFocus
              onChange={(event) => setName(event.target.value)}
            />
            <TextField
              required
              type="email"
              label={t('userEmail')}
              name="email"
              value={email}
              autoComplete="email"
              onChange={(event) => setEmail(event.target.value)}
            />
            <PasswordField
              required
              label={t('userPassword')}
              name="password"
              value={password}
              autoComplete="current-password"
              onChange={(event) => setPassword(event.target.value)}
              helperText={t('loginPasswordHint') || 'At least 8 characters'}
            />
            {totpForce && (
              <TextField
                required
                label={t('loginTotpKey')}
                name="totpKey"
                value={totpKey || ''}
                slotProps={{
                  input: { readOnly: true },
                }}
              />
            )}
            {!!error && <Typography className={classes.error}>{error}</Typography>}
            <Button
              variant="contained"
              color="primary"
              onClick={requestCode}
              type="submit"
              className={classes.action}
              disabled={!name || !emailValid || !passwordValid || sending}
              fullWidth
            >
              {t('sharedContinue') || 'Continue'}
            </Button>
          </>
        ) : (
          <>
            <OtpCodeInput value={code} onChange={setCode} />
            {!!error && <Typography className={classes.error}>{error}</Typography>}
            <Button
              variant="contained"
              color="primary"
              type="submit"
              onClick={handleVerify}
              className={classes.action}
              disabled={code.length !== 6 || sending}
              fullWidth
            >
              {t('loginVerifyCreateAccount') || 'Verify & Create Account'}
            </Button>
            <div className={classes.footer}>
              <Link
                onClick={() => {
                  setStep('details');
                  setCode('');
                  setError('');
                  setCooldown(0);
                }}
                className={classes.link}
                underline="none"
                variant="caption"
              >
                ← Edit email
              </Link>
              <Link
                onClick={() => !cooldown && !sending && requestCode()}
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
      </div>
    </LoginLayout>
  );
};

export default RegisterPage;
