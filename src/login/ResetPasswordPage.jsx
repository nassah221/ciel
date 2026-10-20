import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { Button, TextField, Typography, IconButton } from '@mui/material';
import { makeStyles } from 'tss-react/mui';
import { useNavigate, useSearchParams } from 'react-router-dom';
import LoginLayout from './LoginLayout';
import { useTranslation } from '../common/components/LocalizationProvider';
import { messagesActions } from '../store';
import { useCatch } from '../reactHelper';
import BackIcon from '../common/components/BackIcon';
import PasswordField from '../common/components/PasswordField';
import fetchOrThrow from '../common/util/fetchOrThrow';

const useStyles = makeStyles()((theme) => ({
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(2),
  },
  header: {
    display: 'flex',
    alignItems: 'center',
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
  action: {
    height: 42,
    borderRadius: 999,
  },
  footer: {
    display: 'flex',
    justifyContent: 'center',
    marginTop: theme.spacing(-1),
  },
  link: {
    cursor: 'pointer',
  },
}));

const ResetPasswordPage = () => {
  const { classes } = useStyles();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const t = useTranslation();

  const [searchParams] = useSearchParams();
  const token = searchParams.get('passwordReset');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = useCatch(async (event) => {
    event.preventDefault();
    if (!token) {
      await fetchOrThrow('/api/password/reset', {
        method: 'POST',
        body: new URLSearchParams(`email=${encodeURIComponent(email)}`),
      });
      dispatch(
        messagesActions.push({ message: t('loginResetSuccess'), severity: 'success' }),
      );
      setSent(true);
    } else {
      await fetchOrThrow('/api/password/update', {
        method: 'POST',
        body: new URLSearchParams(
          `token=${encodeURIComponent(token)}&password=${encodeURIComponent(password)}`,
        ),
      });
      dispatch(
        messagesActions.push({ message: t('loginUpdateSuccess'), severity: 'success' }),
      );
      navigate('/login');
    }
  });

  return (
    <LoginLayout>
      <div className={classes.container}>
        <div className={classes.header}>
          <IconButton color="primary" onClick={() => navigate('/login')}>
            <BackIcon />
          </IconButton>
          <div className={classes.headerText}>
            <Typography className={classes.title}>
              {sent ? t('loginResetSuccess') : t('loginReset')}
            </Typography>
            {sent && (
              <Typography className={classes.subtitle}>
                {`We sent a password reset link to ${email}`}
              </Typography>
            )}
          </div>
        </div>
        {sent ? (
          <Button
            variant="contained"
            color="primary"
            className={classes.action}
            onClick={() => navigate('/login')}
            fullWidth
          >
            {t('loginLogin')}
          </Button>
        ) : (
          <>
            {!token ? (
              <TextField
                required
                type="email"
                label={t('userEmail')}
                name="email"
                value={email}
                autoComplete="email"
                autoFocus
                onChange={(event) => setEmail(event.target.value)}
              />
            ) : (
              <PasswordField
                required
                label={t('userPassword')}
                name="password"
                value={password}
                autoComplete="current-password"
                autoFocus
                onChange={(event) => setPassword(event.target.value)}
              />
            )}
            <Button
              variant="contained"
              color="primary"
              type="submit"
              onClick={handleSubmit}
              className={classes.action}
              disabled={!/(.+)@(.+)\.(.{2,})/.test(email) && !password}
              fullWidth
            >
              {t('loginReset')}
            </Button>
          </>
        )}
      </div>
    </LoginLayout>
  );
};

export default ResetPasswordPage;
