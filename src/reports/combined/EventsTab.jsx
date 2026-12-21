import { Box, Typography } from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';
import AddressValue from '../../common/components/AddressValue';
import TrackerCommandPanel from '../../common/components/TrackerCommandPanel';
import { speedFromKnots } from '../../common/util/converter';
import { formatDateTimeShort, hitArea, toneColor } from './reportHelpers';

const EventsTab = ({ tok, styles, tabBodySx, report, renderInlineMapSubcontainer }) => {
  const {
    activeDeviceId,
    speedUnit,
    spdUnitStr,
    revealDataset,
    eventFilter,
    setEventFilter,
    filteredEvents,
    eventCounts,
    openMapKey,
    toggleCardMap,
    commandOpen,
    setCommandOpen,
    onCommandDispatched,
  } = report;

  const { cardBase, surfaceBg, wellBg, selectableCard } = styles;

  return (
    <Box
      className="card-stack"
      sx={{
        animation: revealDataset
          ? `sectionReveal ${tok.motion.duration.base}ms ${tok.motion.easing} both`
          : 'none',
        ...tabBodySx,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'stretch',
          gap: 1,
          width: '100%',
          minWidth: 0,
        }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '6px',
            rowGap: '8px',
            width: '100%',
            minWidth: 0,
          }}
        >
          {[
            { id: 'all', label: 'All', count: eventCounts.all, showAlways: true },
            { id: 'commands', label: 'Commands', count: eventCounts.commands },
            { id: 'alarms', label: 'Alarms', count: eventCounts.alarms },
            { id: 'ignition', label: 'Ignition', count: eventCounts.ignition },
            { id: 'geofences', label: 'Geofences', count: eventCounts.geofences },
          ].map((f) => {
            const active = eventFilter === f.id;
            const showCount = f.showAlways || f.count > 0;
            return (
              <Box
                key={f.id}
                component="button"
                type="button"
                aria-pressed={active}
                onClick={() => setEventFilter(f.id)}
                sx={{
                  appearance: 'none',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  height: 34,
                  minHeight: 34,
                  px: 1.5,
                  borderRadius: '999px',
                  border: 'none',
                  background: active ? tok.surface.skyGlassLens : tok.control.fill,
                  color: active ? tok.text.onSkyGlassLens : 'text.secondary',
                  boxShadow: active ? tok.shadow.skyGlassLens : tok.shadow.button,
                  fontFamily: 'inherit',
                  fontSize: '0.72rem',
                  fontWeight: active ? 700 : 600,
                  whiteSpace: 'nowrap',
                  fontVariantNumeric: 'tabular-nums',
                  transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}, background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover': {
                      background: active ? tok.surface.skyGlassLensHover : tok.control.fillHover,
                      color: active ? tok.text.onSkyGlassLens : 'text.primary',
                    },
                  },
                  '&:active': { transform: tok.press.button },
                }}
              >
                <span>{f.label}</span>
                {showCount && (
                  <Box
                    component="span"
                    sx={{
                      fontSize: '0.68rem',
                      fontWeight: 600,
                      opacity: active ? 0.88 : 0.68,
                    }}
                  >
                    {f.count}
                  </Box>
                )}
              </Box>
            );
          })}
        </Box>

        <Box
          component="button"
          type="button"
          aria-expanded={commandOpen}
          onClick={() => setCommandOpen((v) => !v)}
          sx={{
            appearance: 'none',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 0.5,
            height: 40,
            px: 1.5,
            borderRadius: '999px',
            alignSelf: 'stretch',
            border: 'none',
            backgroundColor: tok.accent.solid,
            color: tok.accent.onSolid,
            boxShadow: tok.shadow.primary,
            fontFamily: 'inherit',
            fontSize: '0.72rem',
            fontWeight: 800,
            flexShrink: 0,
            transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}, filter ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
            '@media (hover: hover) and (pointer: fine)': {
              '&:hover': { filter: 'brightness(1.06)' },
            },
            '&:active': { transform: tok.press.button },
            ...hitArea,
          }}
        >
          <AddRoundedIcon
            sx={{
              fontSize: 16,
              transform: commandOpen ? 'rotate(45deg)' : 'rotate(0deg)',
              transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
            }}
          />
          <span>Command</span>
        </Box>
      </Box>

      {/* Smoothly Animated Inline Tracker Command & Alert Console */}
      <div
        inert={!commandOpen}
        style={{
          display: 'grid',
          gridTemplateRows: commandOpen ? '1fr' : '0fr',
          opacity: commandOpen ? 1 : 0,
          marginBottom: commandOpen ? 0 : '-12px',
          borderRadius: '16px',
          backgroundColor: surfaceBg,
          boxShadow: commandOpen ? tok.shadow.cardSelected : 'none',
          pointerEvents: commandOpen ? 'auto' : 'none',
          transition: commandOpen
            ? `grid-template-rows ${tok.motion.duration.modal}ms ${tok.motion.easing}, opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}, margin-bottom ${tok.motion.duration.modal}ms ${tok.motion.easing}, box-shadow ${tok.motion.duration.fast}ms ${tok.motion.easing}`
            : `grid-template-rows ${tok.motion.duration.swap}ms ${tok.motion.easing}, opacity ${tok.motion.duration.exit}ms ${tok.motion.easing}, margin-bottom ${tok.motion.duration.swap}ms ${tok.motion.easing}, box-shadow ${tok.motion.duration.exit}ms ${tok.motion.easing}`,
        }}
      >
        <div style={{ overflow: 'hidden', minHeight: 0 }}>
          <Box sx={{ p: 1.5 }}>
            <TrackerCommandPanel
              deviceId={activeDeviceId}
              compact
              initialSection="commands"
              onCommandSent={onCommandDispatched}
              onClose={() => setCommandOpen(false)}
            />
          </Box>
        </div>
      </div>

      {/* Events & Command Audit Cards */}
      {filteredEvents.length === 0 ? (
        <Box
          sx={{
            p: 2,
            borderRadius: '16px',
            ...cardBase,
            textAlign: 'center',
          }}
        >
          <Typography sx={{ fontWeight: 700, fontSize: '0.9rem' }}>
            No activity in this period
          </Typography>
        </Box>
      ) : (
        filteredEvents.map((ev) => {
          const accent = toneColor(tok, ev.tone);
          const hasCoords = ev.latitude != null && ev.longitude != null;
          const spdVal =
            ev.speed != null
              ? `${Math.round(speedFromKnots(ev.speed, speedUnit))} ${spdUnitStr}`
              : null;

          const cardKey = `ev-${ev.id}`;
          const isSel = openMapKey === cardKey;
          return (
            <Box
              key={ev.id}
              onClick={() => {
                if (hasCoords) {
                  toggleCardMap(cardKey, {
                    pin: {
                      latitude: ev.latitude,
                      longitude: ev.longitude,
                      startTime: ev.eventTime,
                    },
                  });
                }
              }}
              sx={{
                p: '12px 14px',
                borderRadius: '16px',
                ...selectableCard(isSel, hasCoords),
                display: 'flex',
                flexDirection: 'column',
                gap: 1,
              }}
            >
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1,
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
                  <Box
                    sx={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      backgroundColor: accent,
                      flexShrink: 0,
                    }}
                  />
                  <Typography
                    sx={{
                      fontWeight: 800,
                      fontSize: '0.84rem',
                      fontVariantNumeric: 'tabular-nums',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={ev.title}
                  >
                    {ev.title}
                  </Typography>
                </Box>

                <Typography
                  sx={{
                    fontSize: '0.7rem',
                    fontWeight: 600,
                    color: 'text.secondary',
                    fontVariantNumeric: 'tabular-nums',
                    flexShrink: 0,
                  }}
                >
                  {formatDateTimeShort(ev.eventTime)}
                </Typography>
              </Box>

              {ev.isCommand && (
                <Box
                  sx={{
                    p: '8px 12px',
                    borderRadius: '8px',
                    backgroundColor: wellBg,
                    border: 'none',
                    boxShadow: 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 0.5,
                  }}
                >
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 1,
                    }}
                  >
                    <Typography sx={{ fontSize: '0.71rem', color: 'text.secondary' }}>
                      Sent:{' '}
                      <Box component="span" sx={{ fontWeight: 700, color: 'text.primary' }}>
                        {ev.sentCommandCode}
                      </Box>{' '}
                      · by {ev.sentBy}
                    </Typography>
                    <Box
                      sx={{
                        px: 1,
                        py: 0.5,
                        borderRadius: '999px',
                        backgroundColor:
                          ev.deliveryStatus === 'ACK' ? tok.emerald.soft : tok.accent.soft,
                        color: ev.deliveryStatus === 'ACK' ? tok.emerald.text : tok.accent.text,
                        boxShadow: tok.shadow.badge,
                        fontSize: '0.66rem',
                        fontWeight: 800,
                      }}
                    >
                      {ev.deliveryStatus}
                    </Box>
                  </Box>

                  <Typography
                    sx={{
                      fontSize: '0.71rem',
                      color: ev.replyText ? tok.emerald.text : 'text.secondary',
                      fontWeight: ev.replyText ? 700 : 500,
                    }}
                  >
                    {ev.replyText
                      ? `Tracker Reply: ${ev.replyText}${
                          ev.replyLatencySec ? ` (${ev.replyLatencySec}s)` : ''
                        }`
                      : 'Pending'}
                  </Typography>
                </Box>
              )}

              {(hasCoords || ev.address || spdVal || ev.voltage != null) && (
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 1,
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}>
                    <PlaceRoundedIcon
                      sx={{ fontSize: 16, color: 'text.secondary', flexShrink: 0 }}
                    />
                    <Typography
                      sx={{
                        fontSize: '0.73rem',
                        fontWeight: 600,
                        color: 'text.secondary',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                      title={ev.address || ''}
                    >
                      {hasCoords ? (
                        <AddressValue
                          latitude={ev.latitude}
                          longitude={ev.longitude}
                          originalAddress={ev.address}
                        />
                      ) : (
                        ev.address || '—'
                      )}
                    </Typography>
                  </Box>

                  {(spdVal || ev.voltage != null) && (
                    <Typography
                      sx={{
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        color: 'text.secondary',
                        fontVariantNumeric: 'tabular-nums',
                        flexShrink: 0,
                      }}
                    >
                      {[spdVal, ev.voltage != null ? `${ev.voltage.toFixed(1)} V` : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </Typography>
                  )}
                </Box>
              )}

              {hasCoords && renderInlineMapSubcontainer(cardKey)}
            </Box>
          );
        })
      )}
    </Box>
  );
};

export default EventsTab;
