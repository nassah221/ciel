import { useEffect, useReducer } from 'react';
import { useDispatch } from 'react-redux';
import { makeStyles } from 'tss-react/mui';
import { Box, Typography, useTheme } from '@mui/material';
import { List } from 'react-window';
import SearchOffRoundedIcon from '@mui/icons-material/SearchOffRounded';
import DirectionsCarRoundedIcon from '@mui/icons-material/DirectionsCarRounded';
import { devicesActions } from '../store';
import { useAsyncTask } from '../reactHelper';
import DeviceRow from './DeviceRow';
import fetchOrThrow from '../common/util/fetchOrThrow';
import { triggerHaptic } from '../common/util/haptics';

const useStyles = makeStyles()((theme) => ({
  list: {
    height: '100%',
    direction: theme.direction,
  },
  listInner: {
    position: 'relative',
    margin: theme.spacing(1.5, 0),
  },
  empty: {
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing(1),
    padding: theme.spacing(3),
    textAlign: 'center',
  },
}));

const DeviceList = ({ devices, hasActiveFilter = false, onClearFilters }) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const { classes } = useStyles();
  const dispatch = useDispatch();

  const [, forceUpdate] = useReducer((x) => x + 1, 0);

  useEffect(() => {
    const interval = setInterval(forceUpdate, 60000);
    return () => {
      clearInterval(interval);
    };
  }, []);

  useAsyncTask(
    async ({ signal }) => {
      const response = await fetchOrThrow('api/devices', { signal });
      dispatch(devicesActions.refresh(await response.json()));
    },
    [dispatch],
  );

  if (devices.length === 0) {
    const Icon = hasActiveFilter ? SearchOffRoundedIcon : DirectionsCarRoundedIcon;
    return (
      <Box className={classes.empty}>
        <Box
          sx={{
            width: 48,
            height: 48,
            borderRadius: '14px',
            backgroundColor: tok.surface.well,
            color: tok.text.secondary,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon sx={{ fontSize: 24 }} />
        </Box>
        <Typography sx={{ fontSize: '0.82rem', fontWeight: 800, color: 'text.primary' }}>
          {hasActiveFilter ? 'No matching vehicles' : 'No vehicles yet'}
        </Typography>
        {hasActiveFilter && (
          <>
            <Typography sx={{ fontSize: '0.74rem', color: 'text.secondary' }}>
              Try clearing your search or status filter.
            </Typography>
            {onClearFilters && (
              <Box
                component="button"
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  onClearFilters();
                }}
                sx={{
                  appearance: 'none',
                  cursor: 'pointer',
                  height: 44,
                  px: 2,
                  borderRadius: '999px',
                  border: 'none',
                  backgroundColor: tok.control.fill,
                  boxShadow: tok.shadow.button,
                  color: 'text.primary',
                  fontFamily: 'inherit',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}, background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                  '&:active': { transform: tok.press.button },
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover': { backgroundColor: tok.control.fillHover },
                  },
                }}
              >
                Clear filters
              </Box>
            )}
          </>
        )}
      </Box>
    );
  }

  return (
    <List
      className={classes.list}
      rowComponent={DeviceRow}
      rowCount={devices.length}
      rowHeight={72}
      rowProps={{ devices }}
      overscanCount={5}
    />
  );
};

export default DeviceList;
