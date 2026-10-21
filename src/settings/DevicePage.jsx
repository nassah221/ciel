import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Typography,
  FormControlLabel,
  Checkbox,
  TextField,
  Button,
  Box,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { mapIconKey, mapIcons, MARKER_PALETTE } from '../map/core/preloadImages';
import FileInput from '../common/components/FileInput';
import EditItemView from './components/EditItemView';
import EditAttributesAccordion from './components/EditAttributesAccordion';
import SelectField from '../common/components/SelectField';
import deviceCategories from '../common/util/deviceCategories';
import { useTranslation } from '../common/components/LocalizationProvider';
import useDeviceAttributes from '../common/attributes/useDeviceAttributes';
import { useManager } from '../common/util/permissions';
import SettingsMenu from './components/SettingsMenu';
import useCommonDeviceAttributes from '../common/attributes/useCommonDeviceAttributes';
import { useCatch } from '../reactHelper';
import useSettingsStyles from './common/useSettingsStyles';
import QrCodeDialog from '../common/components/QrCodeDialog';
import fetchOrThrow from '../common/util/fetchOrThrow';

const VEHICLE_ICON_OPTIONS = [
  { id: 'navigation', label: 'Navigation' },
  { id: 'car', label: 'Car' },
  { id: 'taxi', label: 'Sedan' },
  { id: 'electricCar', label: 'EV / Sport' },
  { id: 'van', label: 'SUV / Van' },
  { id: 'truck', label: 'Truck' },
  { id: 'motorcycle', label: 'Motorcycle' },
  { id: 'scooter', label: 'Scooter' },
  { id: 'bicycle', label: 'Bicycle' },
  { id: 'bus', label: 'Bus' },
  { id: 'camper', label: 'Camper' },
  { id: 'person', label: 'Person' },
  { id: 'pin', label: 'Pin' },
];
const DevicePage = () => {
  const { classes } = useSettingsStyles();
  const t = useTranslation();

  const manager = useManager();

  const commonDeviceAttributes = useCommonDeviceAttributes(t);
  const deviceAttributes = useDeviceAttributes(t);

  const [searchParams] = useSearchParams();
  const uniqueId = searchParams.get('uniqueId');

  const [item, setItem] = useState(uniqueId ? { uniqueId } : null);
  const [showQr, setShowQr] = useState(false);
  const [imageFile, setImageFile] = useState(null);

  const handleFileInput = useCatch(async (newFile) => {
    setImageFile(newFile);
    if (newFile && item?.id) {
      const response = await fetchOrThrow(`/api/devices/${item.id}/image`, {
        method: 'POST',
        body: newFile,
      });
      setItem({ ...item, attributes: { ...item.attributes, deviceImage: await response.text() } });
    } else if (!newFile) {
      // eslint-disable-next-line no-unused-vars
      const { deviceImage, ...remainingAttributes } = item.attributes || {};
      setItem({ ...item, attributes: remainingAttributes });
    }
  });

  const validate = () => item && item.name && item.uniqueId;

  return (
    <EditItemView
      endpoint="devices"
      item={item}
      setItem={setItem}
      validate={validate}
      menu={<SettingsMenu />}
      breadcrumbs={['settingsTitle', 'sharedDevice']}
    >
      {item && (
        <>
          <Accordion defaultExpanded>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Typography variant="subtitle1">{t('sharedRequired')}</Typography>
            </AccordionSummary>
            <AccordionDetails className={classes.details}>
              <TextField
                value={item.name || ''}
                onChange={(event) => setItem({ ...item, name: event.target.value })}
                label={t('sharedName')}
              />
              <TextField
                value={item.uniqueId || ''}
                onChange={(event) => setItem({ ...item, uniqueId: event.target.value })}
                label={t('deviceIdentifier')}
                helperText={t('deviceIdentifierHelp')}
                disabled={Boolean(uniqueId)}
              />
            </AccordionDetails>
          </Accordion>
          <Accordion defaultExpanded>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Typography variant="subtitle1">Vehicle Icon &amp; Map Pin</Typography>
            </AccordionSummary>
            <AccordionDetails className={classes.details}>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                  gap: 1,
                }}
              >
                {VEHICLE_ICON_OPTIONS.map((opt) => {
                  const currentCat = item.category || 'car';
                  const selected =
                    currentCat === opt.id || (opt.id === 'pin' && currentCat === 'default');
                  const iconSrc = mapIcons[mapIconKey(opt.id)];
                  const activeFill =
                    MARKER_PALETTE[item.attributes?.iconColor]?.fill || MARKER_PALETTE.info.fill;
                  return (
                    <Box
                      key={opt.id}
                      component="button"
                      type="button"
                      onClick={() => setItem({ ...item, category: opt.id })}
                      sx={(theme) => ({
                        appearance: 'none',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 0.75,
                        py: 1.25,
                        px: 0.75,
                        borderRadius: 3,
                        border: selected
                          ? '1.5px solid #38BDF8'
                          : `1px solid ${theme.palette.divider}`,
                        backgroundColor: selected
                          ? 'rgba(56, 189, 248, 0.14)'
                          : theme.palette.action.hover,
                        color: selected ? '#38BDF8' : theme.palette.text.primary,
                        fontFamily: 'inherit',
                        transition: 'all 150ms ease',
                      })}
                    >
                      <Box
                        sx={{
                          width: 34,
                          height: 34,
                          borderRadius: '50%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: activeFill,
                          border: '2px solid #FFFFFF',
                          boxShadow: '0 1px 3px rgba(15, 23, 42, 0.35)',
                        }}
                      >
                        <img
                          src={iconSrc}
                          alt={opt.label}
                          style={{
                            width: 19,
                            height: 19,
                            filter: 'brightness(0) invert(1)',
                          }}
                        />
                      </Box>
                      <Typography
                        variant="caption"
                        sx={{
                          fontWeight: selected ? 700 : 600,
                          fontSize: '0.72rem',
                          lineHeight: 1.15,
                        }}
                      >
                        {opt.label}
                      </Typography>
                    </Box>
                  );
                })}
              </Box>
              <SelectField
                value={item.attributes?.iconColor || 'auto'}
                onChange={(event) =>
                  setItem({
                    ...item,
                    attributes: { ...item.attributes, iconColor: event.target.value },
                  })
                }
                data={[
                  { id: 'auto', name: 'Auto Dynamic (Blue=Parked, Green=Running, Red=Fuel Cut)' },
                  ...['info', 'cobalt', 'success', 'warning', 'error', 'neutral'].map((id) => ({
                    id,
                    name: MARKER_PALETTE[id].label,
                  })),
                ]}
                label="Map Pin Color Mode"
              />
            </AccordionDetails>
          </Accordion>
          <Accordion>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Typography variant="subtitle1">{t('sharedExtra')}</Typography>
            </AccordionSummary>
            <AccordionDetails className={classes.details}>
              <SelectField
                value={item.groupId}
                onChange={(event) => setItem({ ...item, groupId: Number(event.target.value) })}
                endpoint="/api/groups"
                label={t('groupParent')}
              />
              <TextField
                value={item.phone || ''}
                onChange={(event) => setItem({ ...item, phone: event.target.value })}
                label={t('sharedPhone')}
              />
              <TextField
                value={item.model || ''}
                onChange={(event) => setItem({ ...item, model: event.target.value })}
                label={t('deviceModel')}
              />
              <TextField
                value={item.contact || ''}
                onChange={(event) => setItem({ ...item, contact: event.target.value })}
                label={t('deviceContact')}
              />
              <SelectField
                value={item.category || 'car'}
                onChange={(event) => setItem({ ...item, category: event.target.value })}
                data={deviceCategories
                  .map((category) => ({
                    id: category,
                    name:
                      t(`category${category.replace(/^\w/, (c) => c.toUpperCase())}`) || category,
                  }))
                  .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))}
                label={t('deviceCategory')}
              />
              <SelectField
                value={item.calendarId}
                onChange={(event) => setItem({ ...item, calendarId: Number(event.target.value) })}
                endpoint="/api/calendars"
                label={t('sharedCalendar')}
              />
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
              <FormControlLabel
                control={
                  <Checkbox
                    checked={item.disabled}
                    onChange={(event) => setItem({ ...item, disabled: event.target.checked })}
                  />
                }
                label={t('sharedDisabled')}
                disabled={!manager}
              />
              <Button variant="outlined" color="primary" onClick={() => setShowQr(true)}>
                {t('sharedQrCode')}
              </Button>
            </AccordionDetails>
          </Accordion>
          {item.id && (
            <Accordion>
              <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                <Typography variant="subtitle1">{t('attributeDeviceImage')}</Typography>
              </AccordionSummary>
              <AccordionDetails className={classes.details}>
                <FileInput
                  placeholder={t('attributeDeviceImage')}
                  value={imageFile}
                  onChange={handleFileInput}
                  slotProps={{ htmlInput: { accept: 'image/*' } }}
                />
              </AccordionDetails>
            </Accordion>
          )}
          <EditAttributesAccordion
            attributes={item.attributes}
            setAttributes={(attributes) => setItem({ ...item, attributes })}
            definitions={{ ...commonDeviceAttributes, ...deviceAttributes }}
          />
        </>
      )}
      <QrCodeDialog open={showQr} onClose={() => setShowQr(false)} />
    </EditItemView>
  );
};

export default DevicePage;
