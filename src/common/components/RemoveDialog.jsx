import { Box, Button, Slide, Snackbar, Typography, useTheme } from '@mui/material';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import { useTranslation } from './LocalizationProvider';
import { useCatch } from '../../reactHelper';
import { snackBarDurationLongMs } from '../util/duration';
import fetchOrThrow from '../util/fetchOrThrow';

/**
 * Two-part destructive confirmation (Shneiderman rules 4 & 5): the safe exit is
 * a raised secondary on the left, the irreversible action a solid crimson
 * primary on the right — never the other way around.
 */
const RemoveDialog = ({ open, endpoint, itemId, onResult }) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const t = useTranslation();

  const handleRemove = useCatch(async () => {
    await fetchOrThrow(`api/${endpoint}/${itemId}`, { method: 'DELETE' });
    onResult(true);
  });

  return (
    <Snackbar
      open={open}
      autoHideDuration={snackBarDurationLongMs}
      onClose={() => onResult(false)}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      slots={{ transition: Slide }}
      slotProps={{
        transition: {
          direction: 'up',
          timeout: { enter: tok.motion.duration.base, exit: tok.motion.duration.exit },
          easing: tok.motion.easing,
        },
      }}
      sx={{
        bottom: {
          xs: `calc(${theme.dimensions.floatingNavHeight + 10}px + ${theme.dimensions.floatingNavBottomCss})`,
          md: 24,
        },
      }}
    >
      <Box
        sx={{
          borderRadius: '20px',
          backgroundColor: tok.surface.sheetGlass,
          backgroundImage: tok.surface.glassSheen,
          backdropFilter: tok.glass.sheetFilter,
          WebkitBackdropFilter: tok.glass.sheetFilter,
          '@media (prefers-reduced-transparency: reduce)': {
            backgroundColor: tok.surface.deck,
            backgroundImage: 'none',
            backdropFilter: 'none',
            WebkitBackdropFilter: 'none',
          },
          '@media (prefers-contrast: more)': {
            backgroundColor: tok.surface.deck,
            backgroundImage: 'none',
            backdropFilter: 'none',
            WebkitBackdropFilter: 'none',
            border: tok.glass.contrastBorder,
          },
          border: 'none',
          boxShadow: tok.shadow.modal,
          p: '6px 6px 6px 8px',
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          minWidth: 260,
          maxWidth: 420,
        }}
      >
        <Box
          sx={{
            width: 32,
            height: 32,
            borderRadius: '8px',
            backgroundColor: tok.amber.soft,
            color: tok.amber.text,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <DeleteOutlineRounded sx={{ fontSize: 18 }} />
        </Box>
        <Typography
          sx={{
            fontSize: '0.78rem',
            fontWeight: 700,
            flex: 1,
            minWidth: 0,
            color: tok.text.primary,
          }}
        >
          {t('sharedRemoveConfirm')}
        </Typography>
        <Button
          size="small"
          variant="outlined"
          onClick={() => onResult(false)}
          sx={{ height: 28, borderRadius: '999px', textTransform: 'none', fontWeight: 700 }}
        >
          {t('sharedCancel')}
        </Button>
        <Button
          size="small"
          variant="contained"
          color="error"
          onClick={handleRemove}
          sx={{ height: 28, borderRadius: '999px', textTransform: 'none', fontWeight: 800 }}
        >
          {t('sharedRemove')}
        </Button>
      </Box>
    </Snackbar>
  );
};

export default RemoveDialog;
