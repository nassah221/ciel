import { useCallback, useLayoutEffect, useRef } from 'react';
import { Box, CardMedia, IconButton, Tooltip, Typography, useTheme } from '@mui/material';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import { useNavigate } from 'react-router-dom';
import PendingRefuelBanner from '../PendingRefuelBanner';
import AddressValue from '../AddressValue';
import { computeCardLampMetrics } from '../../util/lampFog';
import { formatAgeShort } from '../../util/formatter';
import { animateSpring } from '../../util/fluidPhysics';
import { formatTimestampNice } from './statusCardStyles';

/**
 * Open-stage split hero: vehicle title, live status caption/pill, 3/4 studio cutout
 * with bottom-masked tire contact shadow and lamp metric measurement, timeline drawer,
 * PendingRefuelBanner, and interactive address/zone strip.
 */
const StatusCardHero = ({
  deviceId,
  device,
  position,
  darkMode,
  readonly,
  deviceReadonly,
  pendingRefuels,
  onLogPendingRefuel,
  onDismissPendingRefuel,
  vehiclePreset,
  vehicleThumbSrc,
  vehicleLitSrc,
  vehicleBrakeSrc,
  sideOptics,
  cardRef,
  setLampMetrics,
  isInteractingRef,
  isCollapsedRef,
  ignition,
  isMoving,
  isFreshFix,
  statusMetaColor,
  captionText,
  stateBadge,
  statusExpanded,
  setStatusExpanded,
  activityInfo,
  activeSinceTime,
  durationText,
  userTimezone,
  userDistanceAway,
  linkParts,
  showAddress,
  addressExpanded,
  addressCopied,
  onAddressTap,
  currentZone,
  menuOpen,
  onOpenMenu,
  moreActionsIcon,
  classes,
  cx,
}) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const ease = tok.motion.easing;
  const fast = tok.motion.duration.fast;
  const base = tok.motion.duration.base;
  const navigate = useNavigate();

  const vehicleRigRef = useRef(null);
  const vehicleImgRef = useRef(null);
  const lastCardWidthRef = useRef(0);
  const lastRigTopRef = useRef(null);
  const addressWrapRef = useRef(null);
  const addressInnerRef = useRef(null);
  const cancelAddrSpringRef = useRef(null);
  const prevAddrExpandedRef = useRef(addressExpanded);

  const hasVehicleThumb = Boolean(vehicleThumbSrc);
  const deviceImage = device?.attributes?.deviceImage;

  const measureLampMetrics = useCallback(
    (force = false) => {
      if (!force && isInteractingRef?.current) return;
      const cardEl = cardRef?.current;
      const rigEl = vehicleRigRef.current;
      if (!cardEl || !rigEl) return;
      const cardRect = cardEl.getBoundingClientRect();
      const rigRect = rigEl.getBoundingClientRect();
      const next = computeCardLampMetrics(
        cardRect,
        rigRect,
        vehicleImgRef.current,
        sideOptics,
        'right',
      );
      if (!next) return;
      lastCardWidthRef.current = next.cardW;
      lastRigTopRef.current = Math.round(rigRect.top - cardRect.top);
      setLampMetrics((prev) => {
        if (
          prev.cardW === next.cardW &&
          Math.abs(prev.hl1X - next.hl1X) <= 1.5 &&
          Math.abs(prev.hl1Y - next.hl1Y) <= 1.5 &&
          Math.abs(prev.hl2X - next.hl2X) <= 1.5 &&
          Math.abs(prev.hl2Y - next.hl2Y) <= 1.5 &&
          Math.abs(prev.brakeX - next.brakeX) <= 1.5 &&
          Math.abs(prev.brakeY - next.brakeY) <= 1.5 &&
          Math.abs(prev.carCx - next.carCx) <= 1.5 &&
          Math.abs(prev.carCy - next.carCy) <= 1.5 &&
          Math.abs(prev.carRx - next.carRx) <= 1.5 &&
          Math.abs(prev.carRy - next.carRy) <= 1.5
        ) {
          return prev;
        }
        return next;
      });
    },
    [cardRef, isInteractingRef, setLampMetrics, sideOptics],
  );

  useLayoutEffect(() => {
    if (!hasVehicleThumb) return undefined;
    measureLampMetrics();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver((entries) => {
      if (isInteractingRef?.current || isCollapsedRef?.current) return;
      const cardEl = cardRef?.current;
      const rigEl = vehicleRigRef.current;
      const rigChanged = entries.some((entry) => entry.target === rigEl);
      if (!rigChanged && cardEl && rigEl) {
        const cardRect = cardEl.getBoundingClientRect();
        const rigRect = rigEl.getBoundingClientRect();
        const nextWidth = Math.round(cardRect.width);
        const nextRigTop = Math.round(rigRect.top - cardRect.top);
        if (
          lastCardWidthRef.current !== 0 &&
          Math.abs(nextWidth - lastCardWidthRef.current) < 1 &&
          lastRigTopRef.current !== null &&
          Math.abs(nextRigTop - lastRigTopRef.current) < 1
        ) {
          return;
        }
      }
      measureLampMetrics();
    });
    if (cardRef?.current) observer.observe(cardRef.current);
    if (vehicleRigRef.current) observer.observe(vehicleRigRef.current);
    return () => observer.disconnect();
  }, [
    hasVehicleThumb,
    measureLampMetrics,
    deviceId,
    vehicleThumbSrc,
    cardRef,
    isInteractingRef,
    isCollapsedRef,
  ]);

  useLayoutEffect(() => {
    if (prevAddrExpandedRef.current === addressExpanded) return undefined;
    prevAddrExpandedRef.current = addressExpanded;
    const wrap = addressWrapRef.current;
    const inner = addressInnerRef.current;
    if (isCollapsedRef?.current || isInteractingRef?.current || !wrap || !inner) {
      if (wrap) wrap.style.height = 'auto';
      return undefined;
    }
    cancelAddrSpringRef.current?.();
    cancelAddrSpringRef.current = null;
    const fromH = wrap.offsetHeight;
    wrap.style.transition = '';
    wrap.style.height = 'auto';
    const toH = inner.offsetHeight;
    if (Math.abs(toH - fromH) < 1) return undefined;
    wrap.style.height = `${fromH}px`;
    let settled = false;
    const cancel = animateSpring({
      from: fromH,
      to: toH,
      dampingRatio: 0.94,
      response: 0.2,
      precision: 0.5,
      velocityPrecision: 8,
      onUpdate: (h) => {
        if (addressWrapRef.current) {
          addressWrapRef.current.style.height = `${Math.max(0, h).toFixed(2)}px`;
        }
      },
      onComplete: () => {
        settled = true;
        cancelAddrSpringRef.current = null;
        if (addressWrapRef.current) {
          addressWrapRef.current.style.height = 'auto';
        }
      },
    });
    if (!settled) {
      cancelAddrSpringRef.current = cancel;
    }
    return () => {
      cancelAddrSpringRef.current?.();
      cancelAddrSpringRef.current = null;
    };
  }, [addressExpanded, isCollapsedRef, isInteractingRef]);

  const addressWraps = hasVehicleThumb || addressExpanded;
  const inlineZoneBadge = Boolean(hasVehicleThumb && currentZone);
  const zoneBadge = currentZone && (
    <Box
      component="button"
      type="button"
      className="no-drag"
      data-testid="current-zone-badge"
      title={currentZone.name}
      onClick={(e) => {
        e.stopPropagation();
        navigate(`/geofences?id=${currentZone.id}`);
      }}
      sx={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        gap: hasVehicleThumb ? '2.5px' : '3px',
        verticalAlign: hasVehicleThumb ? 'middle' : undefined,
        alignSelf: hasVehicleThumb ? undefined : addressWraps ? 'flex-start' : 'center',
        mr: hasVehicleThumb ? '5px' : 0,
        mt: hasVehicleThumb ? '-1.5px' : addressWraps ? '1px' : 0,
        maxWidth: hasVehicleThumb ? 'min(100%, 124px)' : '42%',
        minWidth: 0,
        overflow: 'hidden',
        height: hasVehicleThumb ? 15.5 : undefined,
        minHeight: hasVehicleThumb ? 15.5 : 20,
        px: hasVehicleThumb ? '5.5px' : '8px',
        py: hasVehicleThumb ? 0 : '2px',
        borderRadius: '999px',
        border: 'none',
        backgroundColor: tok.accent.soft,
        color: tok.accent.onGlassText,
        boxShadow: tok.shadow.badge,
        fontSize: hasVehicleThumb ? '0.61rem' : '0.67rem',
        lineHeight: 1,
        fontWeight: 700,
        letterSpacing: '0.01em',
        whiteSpace: 'nowrap',
        flexShrink: 1,
        cursor: 'pointer',
        fontFamily: 'inherit',
        transition: `background-color ${fast}ms ${ease}, transform ${fast}ms ${ease}`,
        '@media (hover: hover) and (pointer: fine)': {
          '&:hover': { backgroundColor: tok.accent.softHover },
        },
        '&:active:not(:disabled)': { transform: tok.press.button },
        '&::before': {
          content: '""',
          position: 'absolute',
          inset: 0,
          borderRadius: 'inherit',
          pointerEvents: 'none',
          backgroundImage: darkMode
            ? 'linear-gradient(108deg, rgba(96, 165, 250, 0) 22%, rgba(96, 165, 250, 0.16) 70%, rgba(165, 212, 255, 0.30) 100%)'
            : 'linear-gradient(108deg, rgba(37, 99, 235, 0) 24%, rgba(59, 130, 246, 0.12) 74%, rgba(37, 99, 235, 0.22) 100%)',
          boxShadow: darkMode
            ? 'inset -1px 0.75px 0 rgba(165, 212, 255, 0.46)'
            : 'inset -1px 0.75px 0 rgba(59, 130, 246, 0.34)',
          opacity: inlineZoneBadge && ignition ? 1 : 0,
          transition: `opacity ${ignition ? 340 : 180}ms ${ease}`,
        },
        '&::after': {
          content: '""',
          position: 'absolute',
          left: 0,
          right: 0,
          top: '50%',
          transform: 'translateY(-50%)',
          height: 'max(100%, 44px)',
        },
      }}
    >
      {hasVehicleThumb && (
        <PlaceRoundedIcon
          aria-hidden="true"
          sx={{ fontSize: 10.5, flexShrink: 0, ml: '-1.5px', opacity: 0.92 }}
        />
      )}
      <Box
        component="span"
        dir="auto"
        sx={{
          display: 'block',
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {currentZone.name}
      </Box>
    </Box>
  );

  const addressSection = position && showAddress && (
    <div
      ref={addressWrapRef}
      style={{
        overflow: 'hidden',
        contain: 'layout style',
        minWidth: 0,
        width: '100%',
      }}
    >
      <div ref={addressInnerRef} style={{ minWidth: 0, width: '100%' }}>
        <div
          className={classes.addressRow}
          style={{
            alignItems: addressWraps ? 'flex-start' : 'center',
            gap: 6,
            paddingTop: hasVehicleThumb ? 0 : 1,
            paddingBottom: hasVehicleThumb ? 0 : 1,
            minHeight: hasVehicleThumb ? 20 : 24,
          }}
        >
          {!inlineZoneBadge && (
            <PlaceRoundedIcon
              aria-hidden="true"
              sx={{
                fontSize: 13.5,
                color: tok.accent.onGlassText,
                flexShrink: 0,
                ml: '-2px',
                mt: addressWraps ? '2.5px' : 0,
              }}
            />
          )}
          <Box
            component={hasVehicleThumb ? 'div' : 'button'}
            type={hasVehicleThumb ? undefined : 'button'}
            role={hasVehicleThumb ? 'button' : undefined}
            tabIndex={hasVehicleThumb ? 0 : undefined}
            className={cx(classes.addressText, 'no-drag')}
            onClick={onAddressTap}
            onKeyDown={
              hasVehicleThumb
                ? (e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onAddressTap();
                    }
                  }
                : undefined
            }
            aria-expanded={Boolean(addressExpanded)}
            title={addressCopied ? 'Address copied' : 'Tap to expand and copy address'}
            aria-label="Expand and copy vehicle address"
            sx={{
              position: 'relative',
              appearance: 'none',
              border: 'none',
              background: 'transparent',
              padding: 0,
              margin: 0,
              minHeight: hasVehicleThumb ? 20 : 24,
              textAlign: 'left',
              fontFamily: 'inherit',
              fontSize: hasVehicleThumb
                ? 'clamp(0.69rem, 2.8cqi, 0.75rem)'
                : 'clamp(0.73rem, 3.05cqi, 0.81rem)',
              lineHeight: hasVehicleThumb ? 1.44 : 1.34,
              fontWeight: hasVehicleThumb ? (darkMode ? 500 : 550) : 500,
              letterSpacing: hasVehicleThumb ? '0.004em' : undefined,
              color: addressExpanded ? tok.text.primary : tok.text.onGlassSecondary,
              opacity: addressExpanded ? 1 : darkMode ? 0.92 : 0.95,
              cursor: 'pointer',
              userSelect: 'text',
              display: 'flex',
              alignItems: addressWraps ? 'flex-start' : 'center',
              flex: '1 1 0%',
              minWidth: 0,
              maxWidth: '100%',
              overflow: 'visible',
              gap: 0.75,
              whiteSpace: addressWraps ? 'normal' : 'nowrap',
              '&:focus-visible': {
                outline: `2px solid ${tok.focusRing}`,
                outlineOffset: 2,
                borderRadius: '4px',
              },
              '&::after': {
                content: '""',
                position: 'absolute',
                left: 0,
                right: 0,
                top: '50%',
                transform: 'translateY(-50%)',
                height: 'max(100%, 44px)',
              },
            }}
          >
            <span
              dir="auto"
              style={
                addressExpanded
                  ? {
                      position: 'relative',
                      zIndex: 1,
                      display: 'block',
                      flex: '1 1 auto',
                      minWidth: 0,
                      maxWidth: '100%',
                      overflow: 'visible',
                      textOverflow: 'clip',
                      whiteSpace: 'normal',
                      overflowWrap: 'anywhere',
                      wordBreak: 'break-word',
                    }
                  : hasVehicleThumb
                    ? {
                        position: 'relative',
                        zIndex: 1,
                        display: '-webkit-box',
                        WebkitLineClamp: 3,
                        WebkitBoxOrient: 'vertical',
                        flex: '1 1 auto',
                        minWidth: 0,
                        maxWidth: '100%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'normal',
                        overflowWrap: 'anywhere',
                        wordBreak: 'break-word',
                      }
                    : {
                        position: 'relative',
                        zIndex: 1,
                        display: 'block',
                        flex: '1 1 auto',
                        minWidth: 0,
                        maxWidth: '100%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        overflowWrap: 'anywhere',
                        wordBreak: 'break-word',
                      }
              }
            >
              {hasVehicleThumb && zoneBadge}
              <AddressValue
                latitude={position.latitude}
                longitude={position.longitude}
                originalAddress={position.address}
              />
            </span>
            {addressCopied && (
              <CheckRoundedIcon
                sx={{
                  fontSize: 14,
                  color: tok.emerald.text,
                  flexShrink: 0,
                  mt: addressWraps ? '2px' : 0,
                }}
              />
            )}
          </Box>
          {!hasVehicleThumb && zoneBadge}
          <Box
            component="span"
            role="status"
            aria-live="polite"
            sx={{
              position: 'absolute',
              width: '1px',
              height: '1px',
              padding: 0,
              margin: '-1px',
              overflow: 'hidden',
              clip: 'rect(0, 0, 0, 0)',
              whiteSpace: 'nowrap',
              border: 0,
            }}
          >
            {addressCopied ? 'Address copied' : ''}
          </Box>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {!readonly && !deviceReadonly && (
        <PendingRefuelBanner
          flush
          pendingRefuels={pendingRefuels}
          onLog={onLogPendingRefuel}
          onDismiss={onDismissPendingRefuel}
        />
      )}

      <CardMedia
        className={cx(deviceImage && classes.media)}
        image={deviceImage && `api/media/${device.uniqueId}/${deviceImage}`}
      >
        <div
          className={classes.header}
          style={hasVehicleThumb && !statusExpanded ? { gap: 0 } : undefined}
        >
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) auto',
              alignItems: 'center',
              gap: hasVehicleThumb ? 'clamp(8px, 2.5cqi, 12px)' : 1,
              width: '100%',
            }}
          >
            <Box
              sx={{
                minWidth: 0,
                ...(hasVehicleThumb && {
                  alignSelf: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '5px',
                }),
              }}
            >
              <Box
                sx={{
                  display: 'flex',
                  flexDirection: 'row',
                  flexWrap: hasVehicleThumb ? 'wrap' : 'nowrap',
                  alignItems: 'center',
                  columnGap: 'clamp(6px, 2cqi, 8px)',
                  rowGap: hasVehicleThumb ? '3px' : 0,
                  minWidth: 0,
                }}
              >
                <Typography
                  component="h1"
                  variant="subtitle1"
                  dir="auto"
                  sx={{
                    margin: 0,
                    flexShrink: 1,
                    minWidth: 0,
                    maxWidth: '100%',
                    transformOrigin: 'left top',
                    fontWeight: 700,
                    lineHeight: 1.14,
                    fontSize: hasVehicleThumb
                      ? 'clamp(1.18rem, 5.4cqi, 1.36rem)'
                      : 'clamp(0.94rem, 4.6cqi, 1.24rem)',
                    letterSpacing: '-0.025em',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {device.name}
                </Typography>

                {hasVehicleThumb && position && (
                  <Box
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      minWidth: 0,
                      maxWidth: '100%',
                      flexShrink: 0,
                      pt: '1px',
                    }}
                  >
                    <Box
                      component="span"
                      sx={{
                        width: 6.5,
                        height: 6.5,
                        borderRadius: '50%',
                        flexShrink: 0,
                        backgroundColor:
                          device?.status === 'offline'
                            ? tok.neutral.solid
                            : isFreshFix
                              ? tok.emerald.solid
                              : tok.amber.solid,
                      }}
                    />
                    <Typography
                      variant="caption"
                      sx={{
                        color: statusMetaColor,
                        fontSize: 'clamp(0.71rem, 3cqi, 0.77rem)',
                        fontWeight: 500,
                        fontVariantNumeric: 'tabular-nums',
                        lineHeight: 1.2,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        minWidth: 0,
                      }}
                    >
                      {captionText}
                    </Typography>
                  </Box>
                )}

                {!hasVehicleThumb && (
                  <Box
                    component="button"
                    type="button"
                    className="no-drag"
                    data-testid="statuscard-state-pill"
                    aria-label={`${stateBadge.label}${
                      stateBadge.duration ? ` ${stateBadge.duration}` : ''
                    } — tap for timeline details`}
                    aria-expanded={statusExpanded}
                    onClick={(e) => {
                      e.stopPropagation();
                      setStatusExpanded((prev) => !prev);
                    }}
                    sx={{
                      appearance: 'none',
                      border: 'none',
                      boxShadow: tok.shadow.badge,
                      outline: 'none',
                      cursor: 'pointer',
                      position: 'relative',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      pl: 'clamp(8px, 2.4cqi, 10px)',
                      pr: 'clamp(5px, 1.8cqi, 7px)',
                      py: 0,
                      minHeight: 24,
                      borderRadius: 999,
                      backgroundColor: stateBadge.bg,
                      color: stateBadge.fg,
                      fontFamily: 'inherit',
                      fontSize: 'clamp(0.68rem, 2.85cqi, 0.74rem)',
                      fontWeight: 600,
                      letterSpacing: '0.005em',
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                      '&::after': {
                        content: '""',
                        position: 'absolute',
                        top: '50%',
                        left: '50%',
                        transform: 'translate(-50%, -50%)',
                        width: 'max(100%, 44px)',
                        height: 'max(100%, 44px)',
                      },
                      transition: `background-color ${fast}ms ${ease}, color ${fast}ms ${ease}, transform ${fast}ms ${ease}`,
                      '@media (hover: hover) and (pointer: fine)': {
                        '&:hover': { filter: 'brightness(1.04)' },
                      },
                      '&:active:not(:disabled)': { transform: tok.press.button },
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
                      sx={{
                        fontSize: 14.5,
                        ml: '1px',
                        mr: '-1px',
                        opacity: 0.72,
                        transition: `transform ${fast}ms ${ease}`,
                        transform: statusExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                      }}
                    />
                  </Box>
                )}
              </Box>
              {hasVehicleThumb && addressSection}
            </Box>

            <Box
              sx={{
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
              }}
            >
              {vehicleThumbSrc ? (
                <Tooltip title={`Open ${vehiclePreset?.shortLabel || 'Garage'}`}>
                  <Box
                    component="button"
                    type="button"
                    className="no-drag"
                    data-testid="statuscard-vehicle-thumb"
                    data-vehicle-lit={vehicleLitSrc && ignition ? 'true' : 'false'}
                    data-vehicle-moving={isMoving ? 'true' : 'false'}
                    aria-label={`Open ${vehiclePreset?.shortLabel || 'vehicle'} in Garage`}
                    onClick={() => navigate(`/garage?deviceId=${deviceId}`)}
                    sx={{
                      border: 'none',
                      background: 'transparent',
                      padding: 0,
                      margin: 0,
                      my: '-4px',
                      mr: '-3px',
                      cursor: 'pointer',
                      position: 'relative',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'flex-end',
                      width: 'clamp(132px, 38cqi, 156px)',
                      height: 'clamp(74px, 20.5cqi, 88px)',
                      borderRadius: 2,
                      flexShrink: 0,
                      transition: `transform ${fast}ms ${ease}`,
                      '&::after': {
                        content: '""',
                        position: 'absolute',
                        top: '50%',
                        left: '50%',
                        transform: 'translate(-50%, -50%)',
                        width: 'max(100%, 44px)',
                        height: 'max(100%, 44px)',
                      },
                      '&:active': { transform: tok.press.button },
                    }}
                  >
                    <Box
                      ref={vehicleRigRef}
                      sx={{
                        position: 'relative',
                        zIndex: 1,
                        isolation: 'isolate',
                        width: '100%',
                        height: '100%',
                        pointerEvents: 'none',
                        userSelect: 'none',
                      }}
                    >
                      <Box
                        component="img"
                        src={vehicleThumbSrc}
                        alt=""
                        aria-hidden="true"
                        draggable={false}
                        sx={{
                          position: 'absolute',
                          inset: 0,
                          zIndex: 0,
                          width: '100%',
                          height: '100%',
                          objectFit: 'contain',
                          objectPosition: 'right center',
                          transform: 'translateY(3px)',
                          filter: 'brightness(0) blur(3.5px)',
                          opacity: darkMode ? 0.52 : 0.22,
                          WebkitMaskImage:
                            'linear-gradient(to bottom, transparent 64%, rgba(0, 0, 0, 0.45) 78%, black 92%)',
                          maskImage:
                            'linear-gradient(to bottom, transparent 64%, rgba(0, 0, 0, 0.45) 78%, black 92%)',
                          pointerEvents: 'none',
                          userSelect: 'none',
                        }}
                      />
                      <Box
                        ref={vehicleImgRef}
                        component="img"
                        src={vehicleThumbSrc}
                        alt={vehiclePreset?.subtitle || device.name}
                        draggable={false}
                        loading="eager"
                        decoding="async"
                        fetchPriority="high"
                        onLoad={() => measureLampMetrics()}
                        sx={{
                          position: 'relative',
                          zIndex: 1,
                          width: '100%',
                          height: '100%',
                          objectFit: 'contain',
                          objectPosition: 'right center',
                          pointerEvents: 'none',
                          userSelect: 'none',
                        }}
                      />
                      {vehicleLitSrc && (
                        <Box
                          component="img"
                          src={vehicleLitSrc}
                          alt=""
                          aria-hidden="true"
                          data-testid="vehicle-headlights-overlay"
                          draggable={false}
                          loading="eager"
                          decoding="async"
                          sx={{
                            position: 'absolute',
                            inset: 0,
                            zIndex: 2,
                            width: '100%',
                            height: '100%',
                            objectFit: 'contain',
                            objectPosition: 'right center',
                            opacity: ignition ? 1 : 0,
                            transition: `opacity ${ignition ? 300 : 180}ms ${ease}`,
                            pointerEvents: 'none',
                            userSelect: 'none',
                          }}
                        />
                      )}
                      {vehicleBrakeSrc && (
                        <Box
                          component="img"
                          src={vehicleBrakeSrc}
                          alt=""
                          aria-hidden="true"
                          data-testid="vehicle-brake-overlay"
                          draggable={false}
                          loading="eager"
                          decoding="async"
                          sx={{
                            position: 'absolute',
                            inset: 0,
                            zIndex: 2,
                            width: '100%',
                            height: '100%',
                            objectFit: 'contain',
                            objectPosition: 'right center',
                            opacity: ignition ? 1 : 0,
                            transition: `opacity ${ignition ? 220 : 140}ms ${ease}`,
                            pointerEvents: 'none',
                            userSelect: 'none',
                          }}
                        />
                      )}
                    </Box>
                  </Box>
                </Tooltip>
              ) : (
                <IconButton
                  size="small"
                  className={cx(classes.headerIconBtn, 'no-drag')}
                  aria-label="More vehicle actions"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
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
              )}
            </Box>
          </Box>

          {position && (
            <div
              inert={!statusExpanded}
              style={{
                display: 'grid',
                gridTemplateRows: statusExpanded ? '1fr' : '0fr',
                opacity: statusExpanded ? 1 : 0,
                pointerEvents: statusExpanded ? 'auto' : 'none',
                transition: statusExpanded
                  ? `grid-template-rows ${base}ms ${ease}, opacity ${fast}ms ${ease}`
                  : `grid-template-rows ${fast}ms ${ease}, opacity ${tok.motion.duration.exit}ms ${ease}`,
              }}
            >
              <div style={{ overflow: 'hidden', minHeight: 0 }}>
                <div className={classes.stateDetailBox} data-testid="state-timeline-details">
                  <div className={classes.stateDetailRow}>
                    <span className={classes.stateDetailLabel}>
                      <Box
                        sx={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          backgroundColor: tok.accent.solid,
                        }}
                      />
                      {isMoving ? 'Driving since' : 'Parked since'}
                    </span>
                    <span className={classes.stateDetailValue}>
                      {isMoving
                        ? `${formatTimestampNice(
                            activityInfo?.movingSince ||
                              activityInfo?.engineOnSince ||
                              position?.fixTime,
                            userTimezone,
                          )}${durationText ? ` (${durationText})` : ''}`
                        : `${formatTimestampNice(activeSinceTime, userTimezone)}${
                            durationText ? ` (${durationText})` : ''
                          }`}
                    </span>
                  </div>
                  <div className={classes.stateDetailRow}>
                    <span className={classes.stateDetailLabel}>
                      <Box
                        sx={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          backgroundColor: tok.emerald.solid,
                        }}
                      />
                      {isMoving ? 'Engine on since' : 'Last trip'}
                    </span>
                    <span className={classes.stateDetailValue}>
                      {isMoving
                        ? `${formatTimestampNice(
                            activityInfo?.engineOnSince ||
                              activityInfo?.movingSince ||
                              position?.fixTime,
                            userTimezone,
                          )}${durationText ? ` (${durationText})` : ''}`
                        : activityInfo?.lastTripStart
                          ? `${formatTimestampNice(activityInfo.lastTripStart, userTimezone)}${(() => {
                              if (!activityInfo.lastTripEnd) return '';
                              const endDt = new Date(activityInfo.lastTripEnd);
                              if (Number.isNaN(endDt.getTime())) return '';
                              return ` – ${new Intl.DateTimeFormat('en-US', {
                                timeZone: userTimezone,
                                hour: 'numeric',
                                minute: '2-digit',
                                hour12: true,
                              }).format(endDt)}`;
                            })()}`
                          : '—'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {!hasVehicleThumb && addressSection}

          {position && !hasVehicleThumb && (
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
                  {`${isFreshFix ? 'Live' : 'Updated'} · ${formatAgeShort(position.fixTime)}${
                    userDistanceAway ? ` · ${userDistanceAway}` : ''
                  }`}
                </Typography>
              </Box>

              {linkParts.length > 0 && (
                <Typography
                  variant="caption"
                  sx={{
                    color: tok.text.onGlassSecondary,
                    fontSize: 'clamp(0.68rem, 2.95cqi, 0.76rem)',
                    fontWeight: 600,
                    fontVariantNumeric: 'tabular-nums',
                    textAlign: 'right',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  {linkParts.join('  ·  ')}
                </Typography>
              )}
            </div>
          )}
        </div>
      </CardMedia>
    </>
  );
};

export default StatusCardHero;
