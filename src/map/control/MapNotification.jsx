import { useEffect, useRef } from 'react';
import { useTheme } from '@mui/material';
import { makeStyles } from 'tss-react/mui';
import { createRoot } from 'react-dom/client';
import NotificationsIcon from '@mui/icons-material/NotificationsRounded';
import { map } from '../core/MapView';

const useStyles = makeStyles()((theme) => ({
  button: {
    '&&': {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      color: theme.tokens.text.primary,
    },
    '&.active': {
      color: theme.tokens.crimson.text,
    },
    '& .MuiSvgIcon-root': {
      fontSize: 20,
    },
  },
}));

const MapNotification = ({ enabled, onClick }) => {
  const theme = useTheme();
  const { classes, cx } = useStyles();

  const onClickRef = useRef(onClick);
  onClickRef.current = onClick;

  const buttonRef = useRef(null);

  useEffect(() => {
    let container;
    let root;
    const control = {
      onAdd: () => {
        container = document.createElement('div');
        container.className = 'maplibregl-ctrl maplibregl-ctrl-group';
        const button = document.createElement('button');
        button.type = 'button';
        button.title = 'Alerts';
        button.setAttribute('aria-label', 'Alerts');
        button.className = cx('maplibregl-ctrl-icon', classes.button);
        button.onclick = () => onClickRef.current();
        container.appendChild(button);
        root = createRoot(button);
        root.render(<NotificationsIcon fontSize="small" />);
        buttonRef.current = button;
        return container;
      },
      onRemove: () => {
        queueMicrotask(() => root.unmount());
        container.remove();
      },
    };
    map.addControl(control, theme.direction === 'rtl' ? 'top-left' : 'top-right');
    return () => map.removeControl(control);
  }, [theme.direction, classes.button, cx]);

  useEffect(() => {
    buttonRef.current?.classList.toggle('active', enabled);
  }, [enabled]);

  return null;
};

export default MapNotification;
