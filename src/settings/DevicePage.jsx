import { useEffect, useRef, useState } from 'react';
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
  useTheme,
} from '@mui/material';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import ChecklistRoundedIcon from '@mui/icons-material/ChecklistRounded';
import DirectionsCarRoundedIcon from '@mui/icons-material/DirectionsCarRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import ImageRoundedIcon from '@mui/icons-material/ImageRounded';
import { loadImage, prepareMedallionIcon } from '../map/core/mapUtil';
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
import ServerQrCodeDialog from '../common/components/ServerQrCodeDialog';
import fetchOrThrow from '../common/util/fetchOrThrow';

const VEHICLE_ICON_OPTIONS = [
  { id: 'car', label: 'Car' },
  { id: 'taxi', label: 'Taxi' },
  { id: 'van', label: 'Van' },
  { id: 'electricCar', label: 'Electric' },
  { id: 'truck', label: 'Truck' },
  { id: 'motorcycle', label: 'Motorcycle' },
];

const VEHICLE_COLOR_OPTIONS = [
  {
    // docs §4.4: "Auto" is the split Ocean Blue / Moving Emerald medallion.
    // Hard-edged halves (0/50/50/100), never a blended hue gradient.
    id: 'auto',
    label: 'Auto',
    background: `linear-gradient(135deg, ${MARKER_PALETTE.info.fill} 0 50%, ${MARKER_PALETTE.success.fill} 50% 100%)`,
  },
  ...['info', 'cobalt', 'success', 'warning', 'error'].map((id) => ({
    id,
    label: MARKER_PALETTE[id].label,
    background: MARKER_PALETTE[id].fill,
  })),
];

// The medallion the map actually draws, previewed at picker size.
const MedallionPreview = ({ iconKey, fill }) => {
  const canvasRef = useRef(null);
  useEffect(() => {
    let active = true;
    loadImage(mapIcons[mapIconKey(iconKey)]).then((icon) => {
      if (!active || !canvasRef.current) return;
      const imageData = prepareMedallionIcon(icon, fill);
      canvasRef.current.width = imageData.width;
      canvasRef.current.height = imageData.height;
      canvasRef.current.getContext('2d').putImageData(imageData, 0, 0);
    });
    return () => {
      active = false;
    };
  }, [iconKey, fill]);
  return <canvas ref={canvasRef} style={{ width: 38, height: 38, flexShrink: 0 }} />;
};

const DevicePage = () => {
  const { classes } = useSettingsStyles();
  const theme = useTheme();
  const tok = theme.tokens;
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
      const response = await fetchOrThrow(`api/devices/${item.id}/image`, {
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
            <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                <ChecklistRoundedIcon
                  sx={{ fontSize: 17, color: tok.accent.text, flexShrink: 0 }}
                />
                <Typography variant="subtitle1" sx={{ fontSize: '0.82rem', fontWeight: 800 }}>
                  {t('sharedRequired')}
                </Typography>
              </Box>
            </AccordionSummary>
            <AccordionDetails className={classes.details} sx={{ px: '16px', pb: '16px' }}>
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
            <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                <DirectionsCarRoundedIcon
                  sx={{ fontSize: 17, color: tok.accent.text, flexShrink: 0 }}
                />
                <Typography variant="subtitle1" sx={{ fontSize: '0.82rem', fontWeight: 800 }}>
                  Vehicle
                </Typography>
              </Box>
            </AccordionSummary>
            <AccordionDetails className={classes.details} sx={{ px: '16px', pb: '16px' }}>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: 1,
                }}
              >
                {VEHICLE_ICON_OPTIONS.map((opt) => {
                  const selected = (item.category || 'car') === opt.id;
                  const activeFill =
                    MARKER_PALETTE[item.attributes?.iconColor]?.fill || MARKER_PALETTE.info.fill;
                  return (
                    <Box
                      key={opt.id}
                      component="button"
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setItem({ ...item, category: opt.id })}
                      sx={{
                        appearance: 'none',
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 1,
                        py: 1,
                        px: 1,
                        minHeight: 80,
                        borderRadius: '12px',
                        border: 'none',
                        backgroundColor: selected ? tok.accent.soft : tok.control.fill,
                        boxShadow: selected ? tok.shadow.cardSelected : tok.shadow.button,
                        transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, box-shadow ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                        '@media (hover: hover) and (pointer: fine)': {
                          '&:hover': {
                            backgroundColor: selected
                              ? tok.accent.softHover
                              : tok.control.fillHover,
                          },
                        },
                        '&:active': { transform: tok.press.button },
                      }}
                    >
                      <MedallionPreview iconKey={opt.id} fill={activeFill} />
                      <Typography
                        variant="caption"
                        sx={{
                          fontWeight: selected ? 700 : 600,
                          fontSize: '0.7rem',
                          lineHeight: 1.15,
                          textAlign: 'center',
                          color: selected ? tok.accent.text : 'text.primary',
                        }}
                      >
                        {opt.label}
                      </Typography>
                    </Box>
                  );
                })}
              </Box>
              <Box
                role="radiogroup"
                aria-label="Vehicle pointer color"
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  py: 0.5,
                }}
              >
                {VEHICLE_COLOR_OPTIONS.map((option) => {
                  const currentColor = item.attributes?.iconColor || 'auto';
                  const selected = currentColor === option.id;
                  return (
                    <Box
                      key={option.id}
                      component="button"
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={option.label}
                      title={option.label}
                      onClick={() =>
                        setItem({
                          ...item,
                          attributes: { ...item.attributes, iconColor: option.id },
                        })
                      }
                      sx={{
                        position: 'relative',
                        appearance: 'none',
                        cursor: 'pointer',
                        width: 30,
                        height: 30,
                        p: 0,
                        borderRadius: '50%',
                        background: option.background,
                        boxShadow: selected
                          ? `0 0 0 2.5px ${tok.accent.solid}, ${tok.shadow.deck}`
                          : `0 0 0 1px ${tok.hairlineStrong}`,
                        transition: `box-shadow ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                        '&:active': { transform: tok.press.icon },
                        '&::after': {
                          content: '""',
                          position: 'absolute',
                          inset: -7,
                        },
                      }}
                    />
                  );
                })}
              </Box>
            </AccordionDetails>
          </Accordion>
          <Accordion>
            <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                <TuneRoundedIcon sx={{ fontSize: 17, color: tok.accent.text, flexShrink: 0 }} />
                <Typography variant="subtitle1" sx={{ fontSize: '0.82rem', fontWeight: 800 }}>
                  {t('sharedExtra')}
                </Typography>
              </Box>
            </AccordionSummary>
            <AccordionDetails className={classes.details} sx={{ px: '16px', pb: '16px' }}>
              <SelectField
                value={item.groupId}
                onChange={(event) => setItem({ ...item, groupId: Number(event.target.value) })}
                endpoint="api/groups"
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
                endpoint="api/calendars"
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
                sx={{ ml: '-9px' }}
                control={
                  <Checkbox
                    checked={item.disabled}
                    onChange={(event) => setItem({ ...item, disabled: event.target.checked })}
                    sx={{ p: '6px', mr: '-2px' }}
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
              <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                  <ImageRoundedIcon sx={{ fontSize: 17, color: tok.accent.text, flexShrink: 0 }} />
                  <Typography variant="subtitle1" sx={{ fontSize: '0.82rem', fontWeight: 800 }}>
                    {t('attributeDeviceImage')}
                  </Typography>
                </Box>
              </AccordionSummary>
              <AccordionDetails className={classes.details} sx={{ px: '16px', pb: '16px' }}>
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
      <ServerQrCodeDialog open={showQr} onClose={() => setShowQr(false)} />
    </EditItemView>
  );
};

export default DevicePage;
