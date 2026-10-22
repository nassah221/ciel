import { Box, Button, Snackbar, Typography, useTheme } from '@mui/material';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import { useTranslation } from './LocalizationProvider';
import { useCatch } from '../../reactHelper';
import { snackBarDurationLongMs } from '../util/duration';
import fetchOrThrow from '../util/fetchOrThrow';

const RemoveDialog = ({ open, endpoint, itemId, onResult }) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const t = useTranslation();

  const handleRemove = useCatch(async () => {
    await fetchOrThrow(`/api/${endpoint}/${itemId}`, { method: 'DELETE' });
    onResult(true);
  });

  return (
    <Snackbar
      open={open}
      autoHideDuration={snackBarDurationLongMs}
      onClose={() => onResult(false)}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      sx={{
        bottom: {
          xs: `calc(${theme.dimensions.bottomBarHeight}px + 8px)`,
          md: 24,
        },
      }}
    >
      <Box
        sx={{
          borderRadius: '12px',
          backgroundColor: tok.surface.deck,
          border: `1px solid ${tok.amber.border}`,
          boxShadow: tok.elevation.card,
          p: '6px 10px 6px 6px',
          display: 'flex',
          alignItems: 'center',
          gap: 1.25,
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
        <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, flex: 1, minWidth: 0 }}>
          {t('sharedRemoveConfirm')}
        </Typography>
        <Button
          size="small"
          onClick={handleRemove}
          sx={{
            height: 28,
            borderRadius: '8px',
            textTransform: 'none',
            fontWeight: 800,
            fontSize: '0.72rem',
            backgroundColor: tok.amber.soft,
            color: tok.amber.text,
            '&:hover': { backgroundColor: tok.amber.softHover },
          }}
        >
          {t('sharedRemove')}
        </Button>
      </Box>
    </Snackbar>
  );
};

export default RemoveDialog;
