import { useMemo, useRef, useState } from 'react';
import { useTheme } from '@mui/material';
import MoreVertRoundedIcon from '@mui/icons-material/MoreVertRounded';
import { useTranslation } from './LocalizationProvider';
import { CardLampBack, CardLampFront } from './LampFog';
import FuelLogSheet from './FuelLogSheet';
import DetentSheetShell from './statusCard/DetentSheetShell';
import StatusCardPeek from './statusCard/StatusCardPeek';
import StatusCardHero from './statusCard/StatusCardHero';
import StatusCardDeck from './statusCard/StatusCardDeck';
import StatusCardActions from './statusCard/StatusCardActions';
import { useStatusCardStyles } from './statusCard/statusCardStyles';
import { useStatusCardData } from './statusCard/useStatusCardData';

/**
 * Vehicle status bottom sheet / desktop card.
 * Orchestrates data, detent physics shell, and pure UI slices.
 */
const StatusCard = ({
  deviceId,
  position,
  onClose,
  disableActions,
  desktopPadding = '0px',
  desktopMinLeft = '0px',
  hidden = false,
}) => {
  const { classes, cx } = useStatusCardStyles({ desktopPadding, desktopMinLeft });
  const theme = useTheme();
  const tok = theme.tokens;
  const ease = tok.motion.easing;
  const base = tok.motion.duration.base;
  const t = useTranslation();

  const [anchorEl, setAnchorEl] = useState(null);
  const menuOpenedAtRef = useRef(0);
  const isInteractingRef = useRef(false);
  const isCollapsedRef = useRef(false);
  const cardRef = useRef(null);
  const stageRef = useRef(null);
  const lampAtmosphereRef = useRef(null);
  const rayLightingRef = useRef(null);
  const extraWrapRef = useRef(null);
  const extraContentMoverRef = useRef(null);
  const extraInnerRef = useRef(null);
  const actionsWrapRef = useRef(null);

  const [lampMetrics, setLampMetrics] = useState({
    cardW: 0,
    hl1X: 219,
    hl1Y: 59,
    hl2X: 263,
    hl2Y: 62,
    brakeX: 348,
    brakeY: 47,
    carCx: 290,
    carCy: 56,
    carRx: 66,
    carRy: 32,
  });

  const lampCar = useMemo(
    () => ({
      cx: lampMetrics.carCx,
      cy: lampMetrics.carCy,
      rx: lampMetrics.carRx,
      ry: lampMetrics.carRy,
    }),
    [lampMetrics.carCx, lampMetrics.carCy, lampMetrics.carRx, lampMetrics.carRy],
  );

  const data = useStatusCardData({ deviceId, position, t, isInteractingRef });

  const {
    darkMode,
    user,
    device,
    deviceReadonly,
    readonly,
    limitCommands,
    shareDisabled,
    positionAttributes,
    speedUnit,
    distanceUnit,
    userTimezone,
    vehiclePreset,
    vehicleThumbSrc,
    vehicleLitSrc,
    vehicleBrakeSrc,
    sideOptics,
    addressCopied,
    addressExpanded,
    handleAddressTap,
    statusExpanded,
    setStatusExpanded,
    confirmFuelModal,
    setConfirmFuelModal,
    sendingFuel,
    handleFuelToggle,
    fuelLogPending,
    setFuelLogPending,
    pendingRefuels,
    handleDismissPendingRefuel,
    currentZone,
    activeParkWatch,
    parkWatchRadiusLabel,
    parkWatchBreached,
    busyParkWatch,
    handleArmParkWatch,
    handleDisarmParkWatch,
    todayTrips,
    todayTripsLoading,
    flushPendingTodayTrips,
    activityInfo,
    powerState,
    voltage,
    batt,
    isPowerCut,
    isBackupLow,
    isFuelCut,
    ignition,
    ignitionVal,
    isMoving,
    statusMetaColor,
    sat,
    rssi,
    signalPct,
    totalDist,
    liveDailyMeters,
    speedNum,
    speedVal,
    speedUnitStr,
    rawDailyDist,
    distUnitStr,
    topSpeedVal,
    todayDriveTimeStr,
    lastTripDistVal,
    activeSinceTime,
    durationText,
    stateBadge,
    voltageTone,
    isFreshFix,
    userDistanceAway,
    showAddress,
    extraMetricKeys,
    hasExtraMetrics,
    linkParts,
    captionText,
  } = data;

  const hasVehicleThumb = Boolean(vehicleThumbSrc);
  const edgeLampsOn = Boolean(hasVehicleThumb && ignition);
  const fogLampsOn = Boolean(hasVehicleThumb && ignition);

  const handleOpenMenu = (e) => {
    e.stopPropagation();
    menuOpenedAtRef.current = Date.now();
    setAnchorEl(e.currentTarget);
  };

  const moreActionsIcon = (
    <MoreVertRoundedIcon
      sx={{
        fontSize: 19,
        transform: anchorEl ? 'rotate(90deg)' : 'rotate(0deg)',
        transition: anchorEl
          ? `transform ${base}ms ${ease}`
          : `transform ${tok.motion.duration.exit}ms ${ease}`,
        ...(anchorEl && {
          '@supports (transition-timing-function: linear(0, 1))': {
            transition: `transform ${tok.motion.spring.standardDuration}ms ${tok.motion.spring.standard}`,
          },
        }),
        '@media (prefers-reduced-motion: reduce)': {
          transform: 'none',
        },
      }}
    />
  );

  const actionsElement = device && (
    <StatusCardActions
      deviceId={deviceId}
      device={device}
      position={position}
      disableActions={disableActions}
      deviceReadonly={deviceReadonly}
      readonly={readonly}
      limitCommands={limitCommands}
      shareDisabled={shareDisabled}
      user={user}
      hasVehicleThumb={hasVehicleThumb}
      activeParkWatch={activeParkWatch}
      busyParkWatch={busyParkWatch}
      isMoving={isMoving}
      isFuelCut={isFuelCut}
      currentZone={currentZone}
      handleArmParkWatch={handleArmParkWatch}
      handleDisarmParkWatch={handleDisarmParkWatch}
      confirmFuelModal={confirmFuelModal}
      setConfirmFuelModal={setConfirmFuelModal}
      sendingFuel={sendingFuel}
      handleFuelToggle={handleFuelToggle}
      anchorEl={anchorEl}
      setAnchorEl={setAnchorEl}
      menuOpenedAtRef={menuOpenedAtRef}
      onOpenMenu={handleOpenMenu}
      moreActionsIcon={moreActionsIcon}
      t={t}
    />
  );

  return (
    <>
      <DetentSheetShell
        deviceId={deviceId}
        hasDevice={Boolean(device)}
        hidden={hidden}
        modalOpen={confirmFuelModal || Boolean(anchorEl) || Boolean(fuelLogPending)}
        hasExtraMetrics={hasExtraMetrics}
        extraMetricCount={extraMetricKeys.length}
        onClose={onClose}
        onSettled={flushPendingTodayTrips}
        cardRef={cardRef}
        stageRef={stageRef}
        lampAtmosphereRef={lampAtmosphereRef}
        rayLightingRef={rayLightingRef}
        isInteractingRef={isInteractingRef}
        isCollapsedRef={isCollapsedRef}
        extraWrapRef={extraWrapRef}
        extraContentMoverRef={extraContentMoverRef}
        extraInnerRef={extraInnerRef}
        actionsWrapRef={actionsWrapRef}
        classes={classes}
        backdropContent={
          <>
            <CardLampBack
              metrics={lampMetrics}
              car={lampCar}
              darkMode={darkMode}
              hasBrake={Boolean(vehicleBrakeSrc)}
              lampsOn={fogLampsOn}
              edgeLampsOn={edgeLampsOn}
              ease={ease}
              fogRef={lampAtmosphereRef}
            />
            <CardLampFront
              metrics={lampMetrics}
              car={lampCar}
              darkMode={darkMode}
              hasBrake={Boolean(vehicleBrakeSrc)}
              lampsOn={fogLampsOn}
              edgeLampsOn={edgeLampsOn}
              showLeftBleed={hasVehicleThumb}
              ease={ease}
              fogRef={rayLightingRef}
            />
          </>
        }
        peekContent={
          device && (
            <StatusCardPeek
              device={device}
              position={position}
              stateBadge={stateBadge}
              isFreshFix={isFreshFix}
              isPowerCut={isPowerCut}
              powerState={powerState}
              userDistanceAway={userDistanceAway}
              speedVal={speedVal}
              speedUnitStr={speedUnitStr}
              currentZone={currentZone}
              menuOpen={Boolean(anchorEl)}
              onOpenMenu={handleOpenMenu}
              moreActionsIcon={moreActionsIcon}
              classes={classes}
              cx={cx}
            />
          )
        }
        expandedContent={
          device && (
            <>
              <StatusCardHero
                deviceId={deviceId}
                device={device}
                position={position}
                darkMode={darkMode}
                readonly={readonly}
                deviceReadonly={deviceReadonly}
                pendingRefuels={pendingRefuels}
                onLogPendingRefuel={(item) => setFuelLogPending(item)}
                onDismissPendingRefuel={handleDismissPendingRefuel}
                vehiclePreset={vehiclePreset}
                vehicleThumbSrc={vehicleThumbSrc}
                vehicleLitSrc={vehicleLitSrc}
                vehicleBrakeSrc={vehicleBrakeSrc}
                sideOptics={sideOptics}
                cardRef={cardRef}
                stageRef={stageRef}
                setLampMetrics={setLampMetrics}
                isInteractingRef={isInteractingRef}
                isCollapsedRef={isCollapsedRef}
                ignition={ignition}
                isMoving={isMoving}
                isFreshFix={isFreshFix}
                statusMetaColor={statusMetaColor}
                captionText={captionText}
                stateBadge={stateBadge}
                statusExpanded={statusExpanded}
                setStatusExpanded={setStatusExpanded}
                activityInfo={activityInfo}
                activeSinceTime={activeSinceTime}
                durationText={durationText}
                userTimezone={userTimezone}
                userDistanceAway={userDistanceAway}
                linkParts={linkParts}
                showAddress={showAddress}
                addressExpanded={addressExpanded}
                addressCopied={addressCopied}
                onAddressTap={handleAddressTap}
                currentZone={currentZone}
                menuOpen={Boolean(anchorEl)}
                onOpenMenu={handleOpenMenu}
                moreActionsIcon={moreActionsIcon}
                classes={classes}
                cx={cx}
              />
              <StatusCardDeck
                device={device}
                position={position}
                darkMode={darkMode}
                hasVehicleThumb={hasVehicleThumb}
                vehicleBrakeSrc={vehicleBrakeSrc}
                fogLampsOn={fogLampsOn}
                ignition={ignition}
                ignitionVal={ignitionVal}
                isMoving={isMoving}
                isFuelCut={isFuelCut}
                isPowerCut={isPowerCut}
                isBackupLow={isBackupLow}
                powerState={powerState}
                voltage={voltage}
                voltageTone={voltageTone}
                batt={batt}
                sat={sat}
                rssi={rssi}
                signalPct={signalPct}
                totalDist={totalDist}
                liveDailyMeters={liveDailyMeters}
                speedNum={speedNum}
                speedVal={speedVal}
                speedUnitStr={speedUnitStr}
                rawDailyDist={rawDailyDist}
                distUnitStr={distUnitStr}
                distanceUnit={distanceUnit}
                speedUnit={speedUnit}
                topSpeedVal={topSpeedVal}
                todayDriveTimeStr={todayDriveTimeStr}
                lastTripDistVal={lastTripDistVal}
                activeSinceTime={activeSinceTime}
                stateBadge={stateBadge}
                todayTrips={todayTrips}
                todayTripsLoading={todayTripsLoading}
                userTimezone={userTimezone}
                activeParkWatch={activeParkWatch}
                parkWatchBreached={parkWatchBreached}
                parkWatchRadiusLabel={parkWatchRadiusLabel}
                busyParkWatch={busyParkWatch}
                onDisarmParkWatch={handleDisarmParkWatch}
                setStatusExpanded={setStatusExpanded}
                statusExpanded={statusExpanded}
                extraMetricKeys={extraMetricKeys}
                hasExtraMetrics={hasExtraMetrics}
                extraWrapRef={extraWrapRef}
                extraContentMoverRef={extraContentMoverRef}
                extraInnerRef={extraInnerRef}
                actionsWrapRef={actionsWrapRef}
                positionAttributes={positionAttributes}
                actionsSlot={actionsElement}
                classes={classes}
                cx={cx}
              />
            </>
          )
        }
      />

      <FuelLogSheet
        open={Boolean(fuelLogPending)}
        onClose={() => setFuelLogPending(null)}
        device={device}
        position={position}
        pendingItem={fuelLogPending}
      />
    </>
  );
};

export default StatusCard;
