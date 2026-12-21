import dayjs from 'dayjs';
import {
  Box,
  CircularProgress,
  IconButton,
  LinearProgress,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import LocalGasStationRoundedIcon from '@mui/icons-material/LocalGasStationRounded';

import PageLayout from '../common/components/PageLayout';
import LiquidSegmentedBar from '../common/components/LiquidSegmentedBar';
import M3DatePickerModal from '../common/components/M3DatePickerModal';
import TelemetryNumber from '../common/components/TelemetryNumber';
import VehicleSelect from '../common/components/VehicleSelect';
import ReportsMenu from './components/ReportsMenu';
import { triggerHaptic } from '../common/util/haptics';
import { buildCombinedReportStyles, hitArea } from './combined/reportHelpers';
import { useCombinedReport } from './combined/useCombinedReport';
import InlineReportMap from './combined/InlineReportMap';
import TripsTab from './combined/TripsTab';
import DailyTab from './combined/DailyTab';
import StopsTab from './combined/StopsTab';
import EventsTab from './combined/EventsTab';

const CombinedReportPage = () => {
  const theme = useTheme();
  const tok = theme.tokens;
  const styles = buildCombinedReportStyles(tok);
  const report = useCombinedReport();

  const {
    searchParams,
    setSearchParams,
    deviceList,
    activeDeviceId,
    distUnitStr,
    spdUnitStr,
    period,
    setPeriod,
    stepOffset,
    setStepOffset,
    lastRefillEntry,
    dateModalOpen,
    setDateModalOpen,
    activeTab,
    selectTab,
    loading,
    showRefetchOverlay,
    summaryStats,
    bounds,
    isCustomWindow,
    hasStepper,
    stepPeriod,
    openDatePicker,
    commitDateRange,
    handleExportCsv,
    openMapKey,
    renderedMapKey,
    switchingMapKey,
    selectedTrip,
    selectedTripRoute,
    selectedPin,
    toggleCardMap,
  } = report;

  const { pageBg, divider, raisedControl } = styles;
  const tabIndex = Math.max(0, ['trips', 'daily', 'stops', 'events', 'garage'].indexOf(activeTab));

  const tabBodySx = {
    opacity: showRefetchOverlay ? 0.55 : 1,
    pointerEvents: showRefetchOverlay ? 'none' : 'auto',
    transition: `opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
  };

  const renderInlineMapSubcontainer = (cardKey) => (
    <InlineReportMap
      cardKey={cardKey}
      tok={tok}
      openMapKey={openMapKey}
      renderedMapKey={renderedMapKey}
      switchingMapKey={switchingMapKey}
      selectedTrip={selectedTrip}
      selectedTripRoute={selectedTripRoute}
      selectedPin={selectedPin}
      toggleCardMap={toggleCardMap}
    />
  );

  return (
    <PageLayout menu={<ReportsMenu />} breadcrumbs={['Trips']}>
      <Box
        className="page-scroll-shell"
        sx={{
          backgroundColor: pageBg,
        }}
      >
        <Box
          className="page-card-stack"
          sx={{
            containerType: 'inline-size',
          }}
        >
          {/* ROW 1: Vehicle · Date range · Export — one aligned control band */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              width: '100%',
              minWidth: 0,
            }}
          >
            <VehicleSelect
              devices={deviceList}
              value={activeDeviceId}
              onChange={(deviceId) => {
                const next = new URLSearchParams(searchParams);
                next.set('deviceId', String(deviceId));
                setSearchParams(next, { replace: true });
              }}
            />

            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                height: 36,
                flex: '1 1 auto',
                minWidth: 0,
                borderRadius: '999px',
                ...raisedControl,
              }}
            >
              {hasStepper && (
                <IconButton
                  size="small"
                  aria-label="Previous period"
                  title="Previous period"
                  onClick={() => stepPeriod(-1)}
                  sx={{
                    ...hitArea,
                    width: 28,
                    height: '100%',
                    p: 0,
                    borderRadius: 0,
                    borderTopLeftRadius: '999px',
                    borderBottomLeftRadius: '999px',
                    border: 'none',
                    background: 'transparent',
                    color: 'text.secondary',
                    flexShrink: 0,
                    transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                    '@media (hover: hover) and (pointer: fine)': {
                      '&:hover': { backgroundColor: tok.control.fillHover },
                    },
                    '&:active:not(:disabled)': { transform: tok.press.button },
                  }}
                >
                  <ChevronLeftRoundedIcon sx={{ fontSize: 18 }} />
                </IconButton>
              )}
              <Box
                component="button"
                type="button"
                aria-label="Pick report date"
                title="Pick report date"
                onClick={openDatePicker}
                sx={{
                  ...hitArea,
                  position: 'relative',
                  appearance: 'none',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  height: '100%',
                  flex: '1 1 auto',
                  minWidth: 0,
                  px: '6px',
                  border: 'none',
                  borderRadius: !hasStepper ? '999px' : 0,
                  background: 'transparent',
                  borderLeft: hasStepper ? divider : 'none',
                  borderRight: hasStepper ? divider : 'none',
                  fontFamily: 'inherit',
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                  whiteSpace: 'nowrap',
                  color: 'text.primary',
                  transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover': { backgroundColor: tok.control.fillHover },
                  },
                  '&:active': { transform: tok.press.button },
                }}
              >
                {period === 'sinceRefill' && (
                  <LocalGasStationRoundedIcon
                    sx={{ fontSize: 14, color: tok.accent.text, flexShrink: 0 }}
                  />
                )}
                <Box
                  component="span"
                  sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                >
                  {bounds.label}
                </Box>
              </Box>
              {hasStepper && (
                <IconButton
                  size="small"
                  aria-label="Next period"
                  title="Next period"
                  disabled={stepOffset >= 0}
                  onClick={() => stepPeriod(1)}
                  sx={{
                    ...hitArea,
                    width: 28,
                    height: '100%',
                    p: 0,
                    borderRadius: 0,
                    borderTopRightRadius: '999px',
                    borderBottomRightRadius: '999px',
                    border: 'none',
                    background: 'transparent',
                    color: 'text.secondary',
                    flexShrink: 0,
                    transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                    '@media (hover: hover) and (pointer: fine)': {
                      '&:hover': { backgroundColor: tok.control.fillHover },
                    },
                    '&:active:not(:disabled)': { transform: tok.press.button },
                    '&.Mui-disabled': { color: 'text.disabled', opacity: 0.4 },
                  }}
                >
                  <ChevronRightRoundedIcon sx={{ fontSize: 18 }} />
                </IconButton>
              )}
            </Box>

            <Tooltip title="Export current view to CSV">
              <IconButton
                size="small"
                aria-label="Export current view to CSV"
                onClick={handleExportCsv}
                sx={{
                  ...hitArea,
                  width: 36,
                  height: 36,
                  p: 0,
                  borderRadius: '999px',
                  border: 'none',
                  '--omp-btn-rest-bg': tok.control.fill,
                  backgroundColor: tok.control.fill,
                  boxShadow: tok.shadow.button,
                  color: 'text.primary',
                  flexShrink: 0,
                  transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover': { backgroundColor: tok.control.fillHover },
                  },
                  '&:active:not(:disabled)': { transform: tok.press.icon },
                }}
              >
                <FileDownloadRoundedIcon sx={{ fontSize: 18 }} />
              </IconButton>
            </Tooltip>
          </Box>

          {/* ROW 2: Quick Period Filter Pills */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              width: '100%',
              minWidth: 0,
            }}
          >
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.5,
                width: '100%',
                maxWidth: '100%',
                minWidth: 0,
              }}
            >
              {[
                {
                  id: 'today',
                  label: 'Today',
                  active: period === 'day' && stepOffset === 0,
                  onSelect: () => {
                    setPeriod('day');
                    setStepOffset(0);
                  },
                },
                {
                  id: 'yesterday',
                  label: 'Yesterday',
                  active: period === 'day' && stepOffset === -1,
                  onSelect: () => {
                    setPeriod('day');
                    setStepOffset(-1);
                  },
                },
                {
                  id: '7d',
                  label: '7 Days',
                  active: period === '7d' && stepOffset === 0,
                  onSelect: () => {
                    setPeriod('7d');
                    setStepOffset(0);
                  },
                },
                {
                  id: 'month',
                  label: 'Month',
                  active: period === 'month' && stepOffset === 0,
                  onSelect: () => {
                    setPeriod('month');
                    setStepOffset(0);
                  },
                },
                {
                  id: 'custom',
                  label: 'Custom',
                  active: isCustomWindow,
                  onSelect: openDatePicker,
                },
              ].map((p) => {
                const { active } = p;
                return (
                  <Box
                    key={p.id}
                    component="button"
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      triggerHaptic('selection');
                      p.onSelect();
                    }}
                    sx={{
                      ...hitArea,
                      position: 'relative',
                      appearance: 'none',
                      cursor: 'pointer',
                      flex: '1 1 auto',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      height: 34,
                      minHeight: 34,
                      px: 1,
                      borderRadius: '999px',
                      border: 'none',
                      background: active ? tok.surface.skyGlassLens : tok.control.fill,
                      color: active ? tok.text.onSkyGlassLens : 'text.secondary',
                      boxShadow: active ? tok.shadow.skyGlassLens : tok.shadow.button,
                      fontFamily: 'inherit',
                      fontSize: '0.72rem',
                      fontWeight: active ? 700 : 600,
                      whiteSpace: 'nowrap',
                      transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}, background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                      '@media (hover: hover) and (pointer: fine)': {
                        '&:hover': {
                          background: active
                            ? tok.surface.skyGlassLensHover
                            : tok.control.fillHover,
                          color: active ? tok.text.onSkyGlassLens : 'text.primary',
                        },
                      },
                      '&:active': {
                        transform: tok.press.button,
                      },
                    }}
                  >
                    {p.label}
                  </Box>
                );
              })}
            </Box>
          </Box>

          <M3DatePickerModal
            open={dateModalOpen}
            mode="range"
            rangeStart={bounds.from}
            rangeEnd={bounds.to}
            maxDate={dayjs().format('YYYY-MM-DD')}
            onClose={() => setDateModalOpen(false)}
            onSelectRange={commitDateRange}
            refillPreset={
              lastRefillEntry
                ? {
                    active: period === 'sinceRefill',
                    meta: dayjs(lastRefillEntry.loggedAt).format('MMM D'),
                    onSelect: () => {
                      triggerHaptic('selection');
                      setPeriod('sinceRefill');
                      setStepOffset(0);
                    },
                  }
                : null
            }
          />

          {/* ROW 3: Period Summary Ciel Signature Deck */}
          <Box
            data-testid="reports-summary-well"
            sx={{
              borderRadius: '20px',
              background: tok.surface.cielDeck,
              border: `1px solid ${tok.surface.cielDeckBorder}`,
              boxShadow: tok.shadow.cielDeck,
              color: tok.text.onCielDeck,
              overflow: 'hidden',
            }}
          >
            <Box
              sx={{
                p: '14px 16px',
                borderBottom: `${tok.lineWidth} solid ${tok.surface.cielDeckHairline}`,
              }}
            >
              <Typography
                sx={{ fontSize: '0.68rem', fontWeight: 600, color: tok.text.onCielDeckMuted }}
              >
                Distance
              </Typography>
              <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.5, mt: 0.5 }}>
                <Typography
                  sx={{
                    fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
                    fontSize: '2.1rem',
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                    lineHeight: 1.08,
                    letterSpacing: '-0.025em',
                    color: tok.text.onCielDeck,
                  }}
                >
                  <TelemetryNumber
                    value={summaryStats.totalKmNum}
                    format={
                      summaryStats.totalKmNum >= 100
                        ? { maximumFractionDigits: 0 }
                        : { minimumFractionDigits: 1, maximumFractionDigits: 1 }
                    }
                  />
                </Typography>
                <Typography
                  component="span"
                  sx={{
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    color: tok.text.onCielDeckMuted,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {distUnitStr}
                </Typography>
              </Box>
              <Typography
                sx={{
                  fontSize: '0.66rem',
                  color: tok.text.onCielDeckMuted,
                  mt: 0.5,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {summaryStats.perDayStr}
              </Typography>
            </Box>

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              }}
            >
              <Box
                sx={{
                  p: '12px 16px',
                  borderRight: `${tok.lineWidth} solid ${tok.surface.cielDeckHairline}`,
                  minWidth: 0,
                }}
              >
                <Typography
                  sx={{ fontSize: '0.66rem', fontWeight: 600, color: tok.text.onCielDeckMuted }}
                >
                  Drive time
                </Typography>
                <Typography
                  sx={{
                    fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
                    fontSize: '0.95rem',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                    color: tok.text.onCielDeck,
                    lineHeight: 1.2,
                    mt: 0.5,
                  }}
                >
                  {summaryStats.driveTimeStr}
                </Typography>
                <Typography
                  sx={{
                    fontSize: '0.64rem',
                    color: tok.text.onCielDeckMuted,
                    mt: 0.5,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {summaryStats.tripCount} {summaryStats.tripCount === 1 ? 'trip' : 'trips'}
                </Typography>
              </Box>

              <Box
                sx={{
                  p: '12px 16px',
                  borderRight: `${tok.lineWidth} solid ${tok.surface.cielDeckHairline}`,
                  minWidth: 0,
                }}
              >
                <Typography
                  sx={{ fontSize: '0.66rem', fontWeight: 600, color: tok.text.onCielDeckMuted }}
                >
                  Top speed
                </Typography>
                <Typography
                  sx={{
                    fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
                    fontSize: '0.95rem',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                    lineHeight: 1.2,
                    color: tok.text.onCielDeck,
                    mt: 0.5,
                  }}
                >
                  <TelemetryNumber value={summaryStats.maxSpeedNum} />{' '}
                  <Box
                    component="span"
                    sx={{ fontSize: '0.72rem', fontWeight: 600, color: tok.text.onCielDeckMuted }}
                  >
                    {spdUnitStr}
                  </Box>
                </Typography>
                <Typography
                  sx={{
                    fontSize: '0.64rem',
                    color: tok.text.onCielDeckMuted,
                    mt: 0.5,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {summaryStats.avgSpeedStr}
                </Typography>
              </Box>

              <Box sx={{ p: '12px 16px', minWidth: 0 }}>
                <Typography
                  sx={{ fontSize: '0.66rem', fontWeight: 600, color: tok.text.onCielDeckMuted }}
                >
                  Parked stops
                </Typography>
                <Typography
                  sx={{
                    fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
                    fontSize: '0.95rem',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                    color: tok.text.onCielDeck,
                    lineHeight: 1.2,
                    mt: 0.5,
                  }}
                >
                  <TelemetryNumber value={summaryStats.stopCount} />{' '}
                  <Box
                    component="span"
                    sx={{ fontSize: '0.72rem', fontWeight: 600, color: tok.text.onCielDeckMuted }}
                  >
                    {summaryStats.stopCount === 1 ? 'stop' : 'stops'}
                  </Box>
                </Typography>
                <Typography
                  sx={{
                    fontSize: '0.64rem',
                    color: tok.text.onCielDeckMuted,
                    mt: 0.5,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {summaryStats.longestStopStr}
                </Typography>
              </Box>
            </Box>
          </Box>

          {/* ROW 4: 4 Historical Tabs with Shared Liquid Pill Sliding Lens */}
          <LiquidSegmentedBar
            items={[
              { id: 'trips', label: 'Trips' },
              { id: 'daily', label: 'Daily' },
              { id: 'stops', label: 'Stops' },
              { id: 'events', label: 'Events' },
            ]}
            activeIndex={tabIndex}
            onSelect={(tab) => selectTab(tab.id)}
            ariaLabel="Trip history sections"
            height={36}
            fontSize="0.76rem"
          />
          {loading && !showRefetchOverlay && (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
              <CircularProgress size={26} />
            </Box>
          )}
          {showRefetchOverlay && (
            <LinearProgress
              aria-label="Refreshing report"
              sx={{
                height: 2,
                borderRadius: '999px',
                backgroundColor: tok.accent.soft,
                '& .MuiLinearProgress-bar': {
                  backgroundColor: tok.accent.solid,
                  borderRadius: '999px',
                },
              }}
            />
          )}

          {(!loading || showRefetchOverlay) && activeTab === 'trips' && (
            <TripsTab
              tok={tok}
              styles={styles}
              tabBodySx={tabBodySx}
              report={report}
              renderInlineMapSubcontainer={renderInlineMapSubcontainer}
            />
          )}

          {(!loading || showRefetchOverlay) && activeTab === 'daily' && (
            <DailyTab tok={tok} styles={styles} tabBodySx={tabBodySx} report={report} />
          )}

          {(!loading || showRefetchOverlay) && activeTab === 'stops' && (
            <StopsTab
              tok={tok}
              styles={styles}
              tabBodySx={tabBodySx}
              report={report}
              renderInlineMapSubcontainer={renderInlineMapSubcontainer}
            />
          )}

          {(!loading || showRefetchOverlay) && activeTab === 'events' && (
            <EventsTab
              tok={tok}
              styles={styles}
              tabBodySx={tabBodySx}
              report={report}
              renderInlineMapSubcontainer={renderInlineMapSubcontainer}
            />
          )}
        </Box>
      </Box>
    </PageLayout>
  );
};

export default CombinedReportPage;
