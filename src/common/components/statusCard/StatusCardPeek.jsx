import { Box, IconButton, Typography, useTheme } from '@mui/material';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';

/**
 * Pure Mini Peek header bar rendered in the sheet's fixed Peek slot.
 * Stays mounted in a single DOM tree so collapsing/expanding never swaps nodes.
 */
const StatusCardPeek = ({
  device,
  position,
  stateBadge,
  isFreshFix,
  isPowerCut,
  powerState,
  userDistanceAway,
  speedVal,
  speedUnitStr,
  currentZone,
  collapsed,
  menuOpen,
  onOpenMenu,
  moreActionsIcon,
  classes,
  cx,
}) => {
  const theme = useTheme();
  const tok = theme.tokens;

  const peekSummaryNode = position
    ? (() => {
        const peekItems = [
          userDistanceAway,
          Number(speedVal) > 0 ? `${speedVal} ${speedUnitStr}` : null,
          powerState.peekLabel,
          currentZone ? currentZone.name : null,
          position.address ||
            (Number.isFinite(position.latitude) && Number.isFinite(position.longitude)
              ? `${position.latitude.toFixed(4)}, ${position.longitude.toFixed(4)}`
              : null),
        ].filter(Boolean);
        if (!isPowerCut || !powerState.peekLabel) {
          return peekItems.join(' · ');
        }
        return peekItems.map((item, idx) => (
          <span key={`${item}-${idx}`}>
            {idx > 0 ? ' · ' : ''}
            {item === powerState.peekLabel ? (
              <span style={{ color: tok.crimson.text, fontWeight: 700 }}>{item}</span>
            ) : (
              item
            )}
          </span>
        ));
      })()
    : null;

  return (
    <Box
      data-testid="statuscard-peek"
      sx={{
        padding: '2px clamp(12px, 3.8cqi, 16px) 8px',
        display: 'flex',
        flexDirection: 'column',
        gap: 'clamp(2px, 0.8cqi, 4px)',
      }}
    >
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) auto',
          alignItems: 'center',
          gap: 1,
          minHeight: 28,
          width: '100%',
        }}
      >
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'row',
            flexWrap: 'nowrap',
            alignItems: 'center',
            columnGap: 'clamp(6px, 2cqi, 8px)',
            minWidth: 0,
          }}
        >
          <Typography
            component="span"
            variant="subtitle1"
            dir="auto"
            sx={{
              margin: 0,
              flexShrink: 1,
              minWidth: 0,
              maxWidth: '100%',
              fontWeight: 700,
              lineHeight: 1.14,
              fontSize: 'clamp(0.94rem, 4.6cqi, 1.24rem)',
              letterSpacing: '-0.025em',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {device.name}
          </Typography>
          <Box
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              pl: 'clamp(8px, 2.4cqi, 10px)',
              pr: 'clamp(5px, 1.8cqi, 7px)',
              minHeight: 24,
              borderRadius: 999,
              backgroundColor: stateBadge.bg,
              color: stateBadge.fg,
              boxShadow: tok.shadow.badge,
              fontSize: 'clamp(0.68rem, 2.85cqi, 0.74rem)',
              fontWeight: 600,
              letterSpacing: '0.005em',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            <span>{stateBadge.label}</span>
            {stateBadge.duration && (
              <>
                <Box component="span" sx={{ opacity: 0.45 }}>
                  ·
                </Box>
                <Box
                  component="span"
                  sx={{
                    fontWeight: 500,
                    opacity: 0.86,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {stateBadge.duration}
                </Box>
              </>
            )}
            <KeyboardArrowDownRoundedIcon
              sx={{ fontSize: 14.5, ml: '1px', mr: '-1px', opacity: 0.72 }}
            />
          </Box>
        </Box>

        <IconButton
          size="small"
          className={cx(classes.headerIconBtn, 'no-drag')}
          aria-label="More vehicle actions"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          tabIndex={collapsed ? 0 : -1}
          onClick={onOpenMenu}
          sx={
            menuOpen
              ? {
                  backgroundColor: tok.accent.soft,
                  '--omp-btn-rest-bg': tok.accent.soft,
                  color: tok.accent.text,
                  boxShadow: tok.shadow.badge,
                }
              : undefined
          }
        >
          {moreActionsIcon}
        </IconButton>
      </Box>

      {position && (
        <div className={classes.metaRow}>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
              color: tok.text.onGlassSecondary,
              minWidth: 0,
              flex: 1,
            }}
          >
            <Box
              sx={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                backgroundColor: isFreshFix ? tok.emerald.solid : tok.amber.solid,
                flexShrink: 0,
              }}
            />
            <Typography
              variant="caption"
              sx={{
                color: tok.text.onGlassSecondary,
                fontSize: 'clamp(0.68rem, 2.95cqi, 0.76rem)',
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {peekSummaryNode}
            </Typography>
          </Box>
        </div>
      )}
    </Box>
  );
};

export default StatusCardPeek;
