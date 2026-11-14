import { Box, Dialog, DialogContent, DialogActions, Button, useTheme } from '@mui/material';
import { makeStyles } from 'tss-react/mui';
import { QRCode } from 'react-qr-code';
import { useTranslation } from './LocalizationProvider';

const useStyles = makeStyles()((theme) => ({
  qrCode: {
    display: 'flex',
    justifyContent: 'center',
    marginBottom: theme.spacing(2),
  },
}));

const QrCodeDialog = ({ open, onClose, value, children }) => {
  const { classes } = useStyles();
  const theme = useTheme();
  const tok = theme.tokens;
  const t = useTranslation();
  const dark = theme.palette.mode === 'dark';

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogContent>
        <div className={classes.qrCode}>
          <Box
            sx={{
              display: 'inline-flex',
              padding: '12px',
              borderRadius: '12px',
              backgroundColor: dark ? tok.text.primary : tok.surface.deck,
            }}
          >
            <QRCode
              value={value}
              size={theme.dimensions.qrCodeSize}
              title={t('sharedQrCode')}
              bgColor="transparent"
              fgColor={dark ? tok.surface.page : tok.text.primary}
            />
          </Box>
        </div>

        {children}
      </DialogContent>

      <DialogActions>
        <Button onClick={onClose}>{t('sharedCancel')}</Button>
      </DialogActions>
    </Dialog>
  );
};

export default QrCodeDialog;
