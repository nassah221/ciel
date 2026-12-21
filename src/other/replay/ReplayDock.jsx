import { IconButton, Slider, Tooltip, CircularProgress } from '@mui/material';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import PauseRoundedIcon from '@mui/icons-material/PauseRounded';
import SkipPreviousRoundedIcon from '@mui/icons-material/SkipPreviousRounded';
import SkipNextRoundedIcon from '@mui/icons-material/SkipNextRounded';
import Replay5RoundedIcon from '@mui/icons-material/Replay5Rounded';
import Forward5RoundedIcon from '@mui/icons-material/Forward5Rounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import FastForwardRoundedIcon from '@mui/icons-material/FastForwardRounded';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import NearMeRoundedIcon from '@mui/icons-material/NearMeRounded';
import InfoRoundedIcon from '@mui/icons-material/InfoRounded';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { useTranslation } from '../../common/components/LocalizationProvider';
import AddressValue from '../../common/components/AddressValue';
import TelemetryNumber from '../../common/components/TelemetryNumber';
import ReplaySpeedProfile from '../ReplaySpeedProfile';
import { formatDurationShort, formatReplayDateLabel } from './replayHelpers';

const ReplayDock = ({ classes, cx, tok, engine }) => {
  const t = useTranslation();
  const navigate = useNavigate();

  const {
    positions,
    setIndex,
    deviceName,
    showCard,
    setInfoDrawerOpen,
    setDateModalOpen,
    from,
    loaded,
    loading,
    playing,
    setPlaying,
    isScrubbing,
    setIsScrubbing,
    speed,
    speedUnit,
    speedNumeric,
    speedUnitStr,
    isTodaySelected,
    chapters,
    parkedChapters,
    activeParkedChapter,
    nextChapter,
    clampedIndex,
    currentPosition,
    atEnd,
    isCurrentlyAtRest,
    compass,
    voltage,
    ignition,
    isFuelCut,
    satCount,
    dockCardRef,
    infoWrapRef,
    infoInnerRef,
    dockDragHandlers,
    stepDay,
    stepPrevChapterOrPoint,
    stepNextChapterOrPoint,
    seekBy,
    togglePlay,
    cycleSpeed,
    handleDownload,
  } = engine;

  return (
    <div className={classes.bottomDockWrap}>
      <div
        ref={dockCardRef}
        className={cx(classes.dockCard, showCard && classes.dockCardExpanded)}
        data-testid="replay-controls"
        {...dockDragHandlers}
      >
        {loaded && (
          <button
            type="button"
            data-testid="replay-sheet-handle"
            aria-expanded={showCard}
            aria-label={showCard ? 'Collapse replay details' : 'Expand replay details'}
            className={classes.sheetHandleWrap}
            onClick={() => setInfoDrawerOpen((s) => !s)}
          >
            <div className={classes.sheetHandle} />
          </button>
        )}

        {/* Row 1: Vehicle Title + [ ‹ | Today · Oct 19 | › ] Direct Day/Date Picker + Download */}
        <div className={classes.headerRow}>
          <div className={classes.headerLeft}>
            <IconButton
              className={classes.iconBtnSmall}
              onClick={() => navigate(-1)}
              size="small"
              aria-label="Go back"
            >
              <ArrowBackRoundedIcon sx={{ fontSize: 16 }} />
            </IconButton>
            <button
              type="button"
              data-testid="replay-info-toggle"
              className={classes.deviceTitleBtn}
              aria-expanded={Boolean(showCard)}
              onClick={() => loaded && setInfoDrawerOpen((s) => !s)}
              title={deviceName || t('reportReplay')}
            >
              <span dir="auto" className={classes.deviceTitleLabel}>
                {deviceName || t('reportReplay')}
              </span>
            </button>
          </div>

          <div className={classes.headerRight}>
            <div className={classes.dateStepperWrap} data-testid="replay-date-stepper">
              <button
                type="button"
                data-testid="replay-prev-day"
                className={classes.dateStepArrowBtn}
                onClick={() => stepDay(-1)}
                title="Previous day"
                aria-label="Previous day"
              >
                <ChevronLeftRoundedIcon sx={{ fontSize: 20 }} />
              </button>
              <button
                type="button"
                data-testid="replay-date-picker-toggle"
                className={classes.dateCenterBtn}
                onClick={() => setDateModalOpen(true)}
                title="Select date"
              >
                <span className={classes.dateCenterLabel}>{formatReplayDateLabel(from)}</span>
              </button>
              <button
                type="button"
                data-testid="replay-next-day"
                className={classes.dateStepArrowBtn}
                onClick={() => stepDay(1)}
                disabled={isTodaySelected}
                title="Next day"
                aria-label="Next day"
              >
                <ChevronRightRoundedIcon sx={{ fontSize: 20 }} />
              </button>
            </div>

            {loaded && (
              <Tooltip title="Download KML">
                <IconButton
                  className={classes.iconBtnSmall}
                  onClick={handleDownload}
                  size="small"
                  aria-label="Download KML"
                >
                  <DownloadRoundedIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </Tooltip>
            )}
          </div>
        </div>

        {loading && (
          <div className={classes.emptyDayBox}>
            <span>{'Loading replay…'}</span>
            <CircularProgress size={16} />
          </div>
        )}

        {!loading && !loaded && (
          <div className={classes.emptyDayBox} data-testid="replay-empty-day">
            <span>{`No recorded trips on ${formatReplayDateLabel(from)}.`}</span>
            <button
              type="button"
              className={classes.chapterNextJumpBtn}
              onClick={() => stepDay(-1)}
            >
              <span
                style={{
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                Try previous day
              </span>
            </button>
          </div>
        )}

        {loaded && (
          <>
            {/* Integrated Non-Overlapping Advanced Info Popup */}
            <div
              ref={infoWrapRef}
              className={classes.infoDrawer}
              data-testid="replay-info-drawer"
              style={{ pointerEvents: showCard ? 'auto' : 'none' }}
            >
              <div ref={infoInnerRef} className={classes.infoDrawerInner} inert={!showCard}>
                {currentPosition && (
                  <div className={classes.infoDrawerContent}>
                    <div className={classes.addressLine}>
                      <div className={classes.addressLeft}>
                        <div className={classes.addressText} title={currentPosition.address || ''}>
                          <AddressValue
                            latitude={currentPosition.latitude}
                            longitude={currentPosition.longitude}
                            originalAddress={currentPosition.address}
                          />
                        </div>
                      </div>
                      <div className={classes.miniLinkGroup}>
                        <button
                          type="button"
                          className={classes.miniLinkPill}
                          onClick={() => navigate(`/position/${currentPosition.id}`)}
                        >
                          <InfoRoundedIcon sx={{ fontSize: 14 }} />
                          <span>Details</span>
                        </button>
                        <a
                          className={classes.miniLinkPill}
                          target="_blank"
                          rel="noreferrer"
                          href={`https://www.google.com/maps/dir/?api=1&destination=${currentPosition.latitude}%2C${currentPosition.longitude}`}
                        >
                          <NearMeRoundedIcon sx={{ fontSize: 14 }} />
                          <span>Maps</span>
                        </a>
                      </div>
                    </div>

                    <div className={classes.instrumentWell} data-testid="replay-instrument-well">
                      <div className={classes.instrumentCell}>
                        <div className={classes.cellLabel}>Speed</div>
                        <div className={classes.cellValueRow}>
                          <span className={classes.cellPrimary}>
                            {isCurrentlyAtRest ? (
                              'Stationary'
                            ) : (
                              <>
                                <TelemetryNumber
                                  value={speedNumeric}
                                  animated={!isScrubbing && !(playing && speed >= 4)}
                                />{' '}
                                {speedUnitStr}
                              </>
                            )}
                          </span>
                          {!isCurrentlyAtRest && (
                            <span
                              className={classes.cellBadge}
                              title={`Heading ${compass.word} (${Math.round(currentPosition?.course || 0)}°)`}
                              aria-label={`Heading ${compass.word}, ${Math.round(currentPosition?.course || 0)} degrees`}
                            >
                              {`${compass.arrow} ${compass.code}`}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className={classes.instrumentCell}>
                        <div className={classes.cellLabel}>Car Battery</div>
                        <div className={classes.cellValueRow}>
                          <span className={classes.cellPrimary}>
                            {voltage != null ? (
                              <>
                                <TelemetryNumber
                                  value={voltage}
                                  format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
                                  animated={!isScrubbing && !(playing && speed >= 4)}
                                />{' '}
                                V
                              </>
                            ) : (
                              '—'
                            )}
                          </span>
                          {voltage != null && (
                            <span
                              className={cx(
                                classes.cellBadge,
                                voltage >= 13.4
                                  ? classes.cellBadgeEmerald
                                  : voltage >= 12.2
                                    ? classes.cellBadgeCyan
                                    : classes.cellBadgeCrimson,
                              )}
                            >
                              {voltage >= 13.4 ? 'Charging' : voltage >= 12.2 ? 'Healthy' : 'Low'}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className={classes.instrumentCell}>
                        <div className={classes.cellLabel}>Ignition</div>
                        <div className={classes.cellValueRow}>
                          <span className={classes.cellPrimary}>
                            {ignition ? 'ACC On' : 'ACC Off'}
                          </span>
                          <span
                            className={cx(
                              classes.cellBadge,
                              isFuelCut ? classes.cellBadgeCrimson : classes.cellBadgeEmerald,
                            )}
                          >
                            {isFuelCut ? 'Fuel Cut' : 'Relay OK'}
                          </span>
                        </div>
                      </div>

                      <div className={classes.instrumentCell}>
                        <div className={classes.cellLabel}>Timestamp</div>
                        <div className={classes.cellValueRow}>
                          <span className={classes.cellPrimary}>
                            {dayjs(currentPosition.fixTime).format('h:mm:ss A')}
                          </span>
                          {satCount != null && (
                            <span className={classes.cellBadge}>{`${satCount} sat`}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Row 2: Clean, Less-Dense Telemetry Row (Unboxed status + quiet time on left; Next: Drive skip button on right) */}
            {currentPosition && (
              <div className={classes.telemetryStrip} data-testid="replay-telemetry-strip">
                <div className={classes.telemetryLeft}>
                  <span
                    className={classes.statusDot}
                    style={{
                      backgroundColor: activeParkedChapter
                        ? tok.amber.fill
                        : isCurrentlyAtRest
                          ? tok.accent.solid
                          : tok.emerald.fill,
                    }}
                  />
                  {!showCard && (
                    <>
                      <span className={classes.stateTextPrimary} data-testid="replay-state-text">
                        {activeParkedChapter
                          ? `Parked · ${formatDurationShort(activeParkedChapter.durationMs)}`
                          : isCurrentlyAtRest
                            ? 'Parked'
                            : `${speedNumeric} ${speedUnitStr}`}
                      </span>
                      <span className={classes.stateSeparator}>·</span>
                    </>
                  )}
                  <span className={classes.timestampText} data-testid="replay-timestamp">
                    {dayjs(currentPosition.fixTime).format('h:mm A')}
                  </span>
                </div>

                {nextChapter && (
                  <button
                    type="button"
                    data-testid="replay-next-chapter"
                    className={classes.chapterNextJumpBtn}
                    onClick={() => setIndex(nextChapter.startIdx)}
                  >
                    <span
                      style={{
                        minWidth: 0,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {nextChapter.type === 'parked'
                        ? `Next: Parked ${formatDurationShort(nextChapter.durationMs)}`
                        : `Next: Drive ${dayjs(nextChapter.startTime).format('h:mm A')}`}
                    </span>
                    <FastForwardRoundedIcon sx={{ fontSize: 16, flexShrink: 0 }} />
                  </button>
                )}
              </div>
            )}

            {/* Row 3: Shared-Axis Speed Profile + Color-Coded Segmented Chapter Seekbar */}
            {positions.length > 2 && (
              <ReplaySpeedProfile
                positions={positions}
                parkedChapters={parkedChapters}
                index={clampedIndex}
                onScrubStart={() => {
                  setPlaying(false);
                  setIsScrubbing(true);
                }}
                onScrubChange={(nextIdx) => {
                  setIsScrubbing(true);
                  setIndex(nextIdx);
                }}
                onScrubEnd={() => setIsScrubbing(false)}
                speedUnit={speedUnit}
                speedUnitStr={speedUnitStr}
              />
            )}

            <div className={classes.scrubberRow}>
              <div className={classes.segmentedTrackWrap} data-testid="replay-segmented-seekbar">
                <div className={classes.chapterSegmentsBar}>
                  {(() => {
                    // One shared [0, totalMax] axis: the Slider places index i at
                    // i / totalMax, so the segments must be laid out on exactly
                    // that scale — adjacent chapters meeting at the midpoint
                    // between them — or the fill ends beside the thumb instead
                    // of under it.
                    const totalMax = Math.max(1, positions.length - 1);
                    const chaptersList =
                      chapters.length > 0
                        ? chapters
                        : [{ type: 'drive', startIdx: 0, endIdx: totalMax }];
                    return chaptersList.map((ch, k) => {
                      const segStart = k === 0 ? 0 : ch.startIdx;
                      const segEnd =
                        k === chaptersList.length - 1 ? totalMax : chaptersList[k + 1].startIdx;
                      const span = Math.max(0.001, segEnd - segStart);
                      const isParked = ch.type === 'parked';
                      const isActive = clampedIndex >= ch.startIdx && clampedIndex <= ch.endIdx;
                      const fillPct =
                        clampedIndex <= segStart
                          ? 0
                          : clampedIndex >= segEnd
                            ? 100
                            : ((clampedIndex - segStart) / span) * 100;
                      const baseColor = isParked ? tok.amber.border : tok.accent.border;
                      const fillColor = isParked ? tok.amber.fill : tok.accent.solid;
                      return (
                        <div
                          key={`${ch.type}-${ch.startIdx}`}
                          data-testid={`replay-chapter-seg-${ch.type}`}
                          data-active={isActive ? 'true' : 'false'}
                          className={classes.chapterSegment}
                          style={{
                            flexGrow: span,
                            backgroundColor: baseColor,
                            willChange: isActive ? 'transform' : 'auto',
                            transform: isActive ? 'scaleY(1.4)' : 'scaleY(1)',
                          }}
                        >
                          <div
                            className={classes.chapterSegmentFill}
                            style={{
                              transform: `scaleX(${fillPct / 100})`,
                              backgroundColor: fillColor,
                              transition: isScrubbing || playing ? 'none' : undefined,
                            }}
                          />
                        </div>
                      );
                    });
                  })()}
                </div>
                <Slider
                  className={classes.slider}
                  max={positions.length - 1}
                  step={1}
                  value={clampedIndex}
                  onMouseDown={() => setIsScrubbing(true)}
                  onTouchStart={() => setIsScrubbing(true)}
                  onChange={(_, value) => {
                    setIsScrubbing(true);
                    setIndex(value);
                  }}
                  onChangeCommitted={() => setIsScrubbing(false)}
                  sx={{
                    '& .MuiSlider-thumb': {
                      backgroundColor: activeParkedChapter ? tok.amber.fill : tok.accent.solid,
                      '@media (hover: hover) and (pointer: fine)': {
                        '&:hover': {
                          boxShadow: `0 0 0 5px ${tok.neutral.soft}`,
                        },
                      },
                      '&.Mui-focusVisible': {
                        boxShadow: `0 0 0 5px ${tok.neutral.soft}`,
                      },
                    },
                  }}
                />
              </div>
            </div>

            {/* Row 4: Bottom Transport Row — Non-Tappable Counter Pill | M3 Stadium Pill Play | 1-Tap Cycle Speed */}
            <div className={classes.controlsRow}>
              <div className={classes.controlsLeftSlot}>
                <span className={classes.counterPill} data-testid="replay-counter-pill">
                  {`${clampedIndex + 1}/${positions.length}`}
                </span>
              </div>

              <div className={classes.transportGroup} data-testid="replay-transport-group">
                <IconButton
                  className={classes.circleControlBtn}
                  data-testid="replay-seek-back-5s"
                  onClick={() => seekBy(-1)}
                  disabled={clampedIndex <= 0}
                  title="Rewind 5s"
                  aria-label="Rewind 5 seconds"
                >
                  <Replay5RoundedIcon sx={{ fontSize: 20 }} />
                </IconButton>
                <IconButton
                  className={classes.circleControlBtn}
                  sx={{ ml: 0.25 }}
                  data-testid="replay-prev-chapter-btn"
                  onClick={stepPrevChapterOrPoint}
                  disabled={clampedIndex <= 0}
                  title="Previous chapter / point"
                  aria-label="Previous chapter or point"
                >
                  <SkipPreviousRoundedIcon sx={{ fontSize: 20 }} />
                </IconButton>
                <IconButton
                  className={classes.playBtn}
                  data-testid="replay-play-btn"
                  onClick={togglePlay}
                  aria-pressed={playing}
                  title={playing ? 'Pause' : 'Play'}
                  aria-label={playing ? 'Pause replay' : 'Play replay'}
                >
                  {playing ? (
                    <PauseRoundedIcon sx={{ fontSize: 24, color: tok.accent.onSolid }} />
                  ) : (
                    <PlayArrowRoundedIcon sx={{ fontSize: 24, color: tok.accent.onSolid }} />
                  )}
                </IconButton>
                <IconButton
                  className={classes.circleControlBtn}
                  data-testid="replay-next-chapter-btn"
                  onClick={stepNextChapterOrPoint}
                  disabled={atEnd}
                  title="Next chapter / point"
                  aria-label="Next chapter or point"
                >
                  <SkipNextRoundedIcon sx={{ fontSize: 20 }} />
                </IconButton>
                <IconButton
                  className={classes.circleControlBtn}
                  sx={{ ml: 0.25 }}
                  data-testid="replay-seek-fwd-5s"
                  onClick={() => seekBy(1)}
                  disabled={atEnd}
                  title="Forward 5s"
                  aria-label="Forward 5 seconds"
                >
                  <Forward5RoundedIcon sx={{ fontSize: 20 }} />
                </IconButton>
              </div>

              <div className={classes.controlsRightSlot}>
                <button
                  type="button"
                  data-testid="replay-speed-cycle"
                  className={classes.speedCycleBtn}
                  onClick={cycleSpeed}
                  title="Playback speed"
                  aria-label={`Playback speed ${speed}x. Tap to cycle playback speed`}
                >
                  <span>{`${speed}x`}</span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default ReplayDock;
