import { useState } from 'react';
import { useSelector } from 'react-redux';
import { IconButton } from '@mui/material';
import QrCode2RoundedIcon from '@mui/icons-material/QrCode2Rounded';
import QrCodeDialog from './QrCodeDialog';
import { useTranslation } from './LocalizationProvider';

const TotpQrCodeButton = ({ email, totpKey }) => {
  const t = useTranslation();
  const [open, setOpen] = useState(false);
  const title = useSelector((state) => state.session.server.attributes.title);

  if (!email || !totpKey) {
    return null;
  }

  const issuer = encodeURIComponent(title || 'Traccar');
  const account = encodeURIComponent(email);
  const secret = encodeURIComponent(totpKey);
  const uri = `otpauth://totp/${issuer}:${account}?secret=${secret}&issuer=${issuer}`;

  return (
    <>
      <IconButton
        size="small"
        edge="end"
        aria-label={t('sharedQrCode')}
        onClick={() => setOpen(true)}
      >
        <QrCode2RoundedIcon fontSize="small" />
      </IconButton>
      <QrCodeDialog open={open} onClose={() => setOpen(false)} value={uri} />
    </>
  );
};

export default TotpQrCodeButton;
