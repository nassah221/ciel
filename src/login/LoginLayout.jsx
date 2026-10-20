import { Paper, Typography, useTheme } from '@mui/material';
import { makeStyles } from 'tss-react/mui';
import { useSelector } from 'react-redux';
import LogoImage from './LogoImage';

const useStyles = makeStyles()((theme) => ({
  root: {
    position: 'relative',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: '100vh',
    width: '100%',
    overflow: 'hidden',
    padding: theme.spacing(2),
    backgroundColor: theme.tokens.surface.page,
  },
  glow: {
    position: 'absolute',
    top: '-20%',
    left: '50%',
    transform: 'translateX(-50%)',
    width: 'min(720px, 140vw)',
    height: 'min(720px, 140vw)',
    borderRadius: '50%',
    pointerEvents: 'none',
    background: `radial-gradient(circle, ${theme.tokens.accent.soft} 0%, transparent 65%)`,
  },
  card: {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(2),
    maxWidth: 420,
    width: '100%',
    borderRadius: '24px',
    backgroundColor: theme.tokens.surface.raised,
    border: `1px solid ${theme.tokens.hairlineStrong}`,
    boxShadow: theme.tokens.shadow.raised,
    padding: '24px 20px',
    [theme.breakpoints.up('sm')]: {
      padding: '32px 28px',
    },
  },
  brand: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: theme.spacing(1),
    marginBottom: theme.spacing(1),
  },
  badge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: theme.spacing(1),
    alignSelf: 'center',
    padding: '6px 14px',
    borderRadius: '999px',
    backgroundColor: theme.tokens.accent.soft,
    border: `1px solid ${theme.tokens.accent.border}`,
    color: theme.tokens.accent.text,
    fontSize: '0.8125rem',
    fontWeight: 800,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
  },
  subtitle: {
    color: theme.tokens.text.secondary,
    fontSize: '0.75rem',
    fontWeight: 600,
    letterSpacing: '0.02em',
  },
}));

const LoginLayout = ({ children }) => {
  const { classes } = useStyles();
  const theme = useTheme();
  const customLogo = useSelector((state) => state.session.server?.attributes?.logo);

  return (
    <main className={classes.root}>
      <div className={classes.glow} />
      <Paper elevation={0} className={classes.card}>
        <div className={classes.brand}>
          {customLogo ? (
            <LogoImage color={theme.tokens.accent.text} />
          ) : (
            <span className={classes.badge}>SinoTrack GPS</span>
          )}
          <Typography className={classes.subtitle}>Live vehicle telemetry</Typography>
        </div>
        {children}
      </Paper>
    </main>
  );
};

export default LoginLayout;
