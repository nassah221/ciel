package app.ciel.drive.feature.map

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.LocalGasStation
import androidx.compose.material.icons.rounded.Navigation
import androidx.compose.material.icons.rounded.PowerOff
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.ciel.drive.core.design.Ciel
import app.ciel.drive.core.design.CielInstrumentWell
import app.ciel.drive.core.design.CielMotion
import app.ciel.drive.core.design.CielPrimaryButton
import app.ciel.drive.core.design.CielRadii
import app.ciel.drive.core.design.CielVehicleCutout
import app.ciel.drive.core.design.GeistFontFamily
import app.ciel.drive.core.design.cielFrostedChrome
import app.ciel.drive.core.design.tabularNums
import app.ciel.drive.core.domain.TelemetryFormatter
import app.ciel.drive.core.domain.VehicleCatalog
import app.ciel.drive.core.domain.VehicleLiveState
import app.ciel.drive.core.domain.getArmedState
import app.ciel.drive.core.domain.getDoorOpen
import app.ciel.drive.core.domain.resolveTrackerProfile
import app.ciel.drive.core.network.PendingRefuelInfo
import app.ciel.drive.core.network.TraccarDevice
import app.ciel.drive.core.network.TraccarGeofence
import app.ciel.drive.core.network.TraccarPosition
import app.ciel.drive.core.network.TraccarTrip
import app.ciel.drive.core.network.TraccarUser
import app.ciel.drive.core.network.bool
import app.ciel.drive.core.network.dbl
import app.ciel.drive.core.network.fuelLedgerSnapshot
import app.ciel.drive.core.network.lng
import app.ciel.drive.core.network.parseIsoEpochMs
import app.ciel.drive.core.network.str
import app.ciel.drive.core.network.vehicleModelPrefForDevice
import dev.chrisbanes.haze.HazeState
import kotlin.math.roundToInt

enum class SheetDetent {
    PEEK,
    DEFAULT,
}

/**
 * Horizon Deck — Sculptural two-piece map hero:
 * 1. Open-air editorial hero floating over an atmospheric horizon mist (unboxed title,
 *    address, live status kicker + clean zero-bleed studio vehicle cutout with grounding shadow).
 * 2. Continuous luminous Sky Azure deck (`28dp` radius) holding Today's Activity ribbon,
 *    3-column live instrument strip, and action pill row + pearl-white Go CTA.
 */
@Composable
fun StatusSheet(
    device: TraccarDevice,
    position: TraccarPosition?,
    user: TraccarUser?,
    geofences: Map<Long, TraccarGeofence>,
    todayTrips: List<TraccarTrip>,
    todayDistanceKm: Double?,
    detent: SheetDetent,
    bottomNavClearance: Dp,
    hazeState: HazeState?,
    onDetentChange: (SheetDetent) -> Unit,
    onHeightPxChanged: (Int) -> Unit,
    onNavigate: (lat: Double, lon: Double, label: String) -> Unit,
    onShareLocation: (lat: Double, lon: Double, label: String, address: String) -> Unit,
    onOpenEvents: () -> Unit,
    onOpenTrips: () -> Unit,
    onOpenGarage: () -> Unit,
    onOpenDetails: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val tok = Ciel.tokens
    val deck = tok.cielDeck
    val reducedMotion = Ciel.reducedMotion
    val density = LocalDensity.current
    val haptics = LocalHapticFeedback.current

    var dragAccumulatedPx by remember { mutableFloatStateOf(0f) }
    var addressExpanded by remember(device.id) { mutableStateOf(false) }
    var refuelDismissed by remember(device.id) { mutableStateOf(false) }

    val attrs = position?.attributes
    val statusMask = attrs?.lng("status")
    val isFuelCut = TelemetryFormatter.isFuelCutPosition(
        protocol = position?.protocol,
        blockedAttr = attrs?.bool("blocked"),
        statusBitmask = statusMask,
        statusText = attrs?.str("Status"),
    )
    val ignition = attrs?.bool("ignition")
    val speedKmh = TelemetryFormatter.knotsToKmh(position?.speed ?: 0.0)
    val doorOpen = getDoorOpen(position?.protocol, attrs?.bool("door"), statusMask)

    val liveState = TelemetryFormatter.resolveVehicleLiveState(
        deviceStatus = device.status,
        ignition = ignition,
        speedKmh = speedKmh,
        isFuelCut = isFuelCut,
        isDoorOpen = doorOpen,
    )

    val hasParkWatch = remember(geofences, device.id) {
        geofences.values.any { gf ->
            gf.attributes.str("kind") == "parkWatch" && gf.attributes.lng("deviceId") == device.id
        }
    }

    val pendingRefuel = remember(device.attributes) {
        device.fuelLedgerSnapshot().pending.firstOrNull()
    }

    val preset = remember(device.id, device.name, device.attributes, user) {
        VehicleCatalog.resolveVehiclePreset(
            deviceName = device.name,
            deviceModelAttr = device.attributes.str("vehicleModel"),
            userModelPref = user?.vehicleModelPrefForDevice(device.id),
            userKey = listOfNotNull(user?.email, user?.name).joinToString(" "),
        )
    }

    val fixEpochMs = parseIsoEpochMs(position?.fixTime ?: position?.deviceTime ?: device.lastUpdate)
    val ageText = TelemetryFormatter.formatAgeShort(fixEpochMs)
    val voltageVal = attrs?.dbl("power") ?: attrs?.dbl("io7")?.let { it / 10.0 }
    val batteryPct = attrs?.dbl("batteryLevel") ?: attrs?.dbl("io8")
    val isPowerCut = isPowerCutPosition(
        protocol = position?.protocol,
        voltageVal = voltageVal,
        alarm = attrs?.str("alarm"),
        statusMask = statusMask,
    )
    val isBackupLow = batteryPct != null && batteryPct.roundToInt() <= 25
    val todayKmVal = todayDistanceKm ?: (todayTrips.sumOf { it.distance } / 1000.0)
    val hasCoords = position != null && (position.latitude != 0.0 || position.longitude != 0.0)
    val isPeek = detent == SheetDetent.PEEK

    // Semantic status dot + kicker text matching Horizon Deck hierarchy
    val statusDotColor = when {
        isFuelCut || isPowerCut || liveState == VehicleLiveState.ACC_BRAKE -> tok.crimson.solid
        hasParkWatch || liveState == VehicleLiveState.DOOR_OPEN -> tok.amber.solid
        liveState == VehicleLiveState.MOVING -> tok.emerald.solid
        liveState == VehicleLiveState.OFFLINE -> tok.neutral.solid
        else -> tok.accent.solid
    }
    val kickerTextColor = when {
        isFuelCut || isPowerCut || liveState == VehicleLiveState.ACC_BRAKE -> tok.crimson.text
        hasParkWatch || liveState == VehicleLiveState.DOOR_OPEN -> tok.amber.text
        liveState == VehicleLiveState.MOVING -> tok.emerald.text
        else -> tok.accent.text
    }
    val kickerLabel = buildString {
        when {
            isFuelCut -> append("FUEL CUT")
            isPowerCut -> append("POWER CUT")
            liveState == VehicleLiveState.DOOR_OPEN -> append("DOOR OPEN")
            hasParkWatch -> append("PARK WATCH")
            liveState == VehicleLiveState.MOVING -> append("MOVING · ${speedKmh.roundToInt()} KM/H")
            else -> append(liveState.label.uppercase())
        }
        if (ageText.isNotBlank()) append(" · ${ageText.uppercase()}")
    }

    val addressText = position?.address?.takeIf { it.isNotBlank() }
        ?: position?.let { TelemetryFormatter.formatCoordinatePair(it.latitude, it.longitude) }
        ?: "Waiting for GPS fix"

    val rimColorTarget: Color? = when {
        isFuelCut || isPowerCut || liveState == VehicleLiveState.ACC_BRAKE -> tok.crimson.solid
        hasParkWatch || liveState == VehicleLiveState.DOOR_OPEN -> tok.amber.solid
        else -> null
    }
    val animatedRim by animateColorAsState(
        targetValue = rimColorTarget ?: Color.Transparent,
        animationSpec = CielMotion.colorEffects(reducedMotion),
        label = "horizonDeckRim",
    )

    val dragThresholdPx = with(density) { 26.dp.toPx() }
    val mist = tok.surface.horizonMist
    val deckShape = RoundedCornerShape(CielRadii.HeroDeck)

    Column(
        modifier = modifier
            .fillMaxWidth()
            .wrapContentHeight()
            .onSizeChanged { onHeightPxChanged(it.height) }
            .background(
                Brush.verticalGradient(
                    0.00f to mist.copy(alpha = 0f),
                    0.22f to mist.copy(alpha = if (tok.isDark) 0.32f else 0.30f),
                    0.46f to mist.copy(alpha = if (tok.isDark) 0.86f else 0.88f),
                    1.00f to mist.copy(alpha = 0.98f),
                ),
            )
            .padding(top = 48.dp, start = 14.dp, end = 14.dp, bottom = bottomNavClearance),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (!isPeek && pendingRefuel != null && !refuelDismissed) {
            RefuelBanner(
                pending = pendingRefuel,
                hazeState = hazeState,
                onLogClick = onOpenGarage,
                onDismiss = { refuelDismissed = true },
            )
        }

        // Open-Air Editorial Hero Lockup (unboxed!)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 4.dp),
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Column(
                modifier = Modifier
                    .weight(1f)
                    .padding(bottom = 2.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(7.dp)
                            .clip(CircleShape)
                            .background(statusDotColor),
                    )
                    Text(
                        text = kickerLabel,
                        fontFamily = GeistFontFamily,
                        fontWeight = FontWeight.Bold,
                        fontSize = 11.sp,
                        letterSpacing = 0.45.sp,
                        color = kickerTextColor,
                        style = MaterialTheme.typography.labelMedium.tabularNums(),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                Spacer(Modifier.height(3.dp))

                Text(
                    text = device.name,
                    fontFamily = GeistFontFamily,
                    fontWeight = FontWeight.ExtraBold,
                    fontSize = 27.sp,
                    lineHeight = 29.sp,
                    letterSpacing = (-0.9).sp,
                    color = tok.text.primary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )

                Spacer(Modifier.height(4.dp))

                Text(
                    text = addressText,
                    fontFamily = GeistFontFamily,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 12.sp,
                    lineHeight = 16.sp,
                    color = if (addressExpanded) tok.text.primary else tok.text.secondary,
                    maxLines = if (addressExpanded) 4 else 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = { addressExpanded = !addressExpanded },
                        ),
                )
            }

            CielVehicleCutout(
                preset = preset,
                contentDescription = preset?.subtitle ?: device.name,
                modifier = Modifier
                    .width(178.dp)
                    .height(100.dp)
                    .offset(y = 4.dp),
            )
        }

        // Continuous Luminous Sky Azure Horizon Deck Card
        if (!isPeek && isPowerCut) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(tok.crimson.soft)
                    .border(1.dp, tok.crimson.border, RoundedCornerShape(10.dp))
                    .padding(horizontal = 10.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                Icon(
                    imageVector = Icons.Rounded.PowerOff,
                    contentDescription = "Power disconnected",
                    tint = tok.crimson.text,
                    modifier = Modifier.size(16.dp),
                )
                Text(
                    text = formatPowerCutBanner(batteryPct),
                    fontFamily = GeistFontFamily,
                    fontWeight = FontWeight.Bold,
                    fontSize = 12.sp,
                    color = tok.crimson.text,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .shadow(
                    elevation = if (tok.isDark) 20.dp else 16.dp,
                    shape = deckShape,
                    ambientColor = tok.surface.frostRimOuter,
                    spotColor = if (tok.isDark) Color(0xCC020610) else Color(0x5C183EA8),
                )
                .clip(deckShape)
                .background(
                    Brush.linearGradient(
                        colors = listOf(deck.gradientStart, deck.gradientMid, deck.gradientEnd),
                    ),
                )
                .drawBehind {
                    val r = CielRadii.HeroDeck.toPx()
                    // Subtle upper-right specular catchlight
                    drawCircle(
                        brush = Brush.radialGradient(
                            colors = listOf(deck.radialGlow, Color.Transparent),
                            center = Offset(size.width * 0.86f, size.height * 0.06f),
                            radius = size.maxDimension * 0.62f,
                        ),
                        center = Offset(size.width * 0.86f, size.height * 0.06f),
                        radius = size.maxDimension * 0.62f,
                    )
                    // Base luminous inset hairline
                    drawRoundRect(
                        color = deck.border,
                        cornerRadius = CornerRadius(r, r),
                        style = Stroke(width = 1.dp.toPx()),
                    )
                    // Semantic amber / crimson alert rim
                    if (animatedRim.alpha > 0.01f) {
                        drawRoundRect(
                            color = animatedRim.copy(alpha = 0.62f),
                            cornerRadius = CornerRadius(r, r),
                            style = Stroke(width = 1.75.dp.toPx()),
                        )
                    }
                }
                .animateContentSize(animationSpec = CielMotion.spatialDefault(reducedMotion))
                .draggable(
                    orientation = Orientation.Vertical,
                    state = rememberDraggableState { delta -> dragAccumulatedPx += delta },
                    onDragStarted = { dragAccumulatedPx = 0f },
                    onDragStopped = { velocityY ->
                        val next = when {
                            dragAccumulatedPx < -dragThresholdPx || velocityY < -420f -> SheetDetent.DEFAULT
                            dragAccumulatedPx > dragThresholdPx || velocityY > 420f -> SheetDetent.PEEK
                            else -> detent
                        }
                        if (next != detent) {
                            haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            onDetentChange(next)
                        }
                        dragAccumulatedPx = 0f
                    },
                ),
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                // Grab handle pill (toggles DEFAULT <-> PEEK)
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            role = Role.Button,
                            onClick = {
                                val next = if (isPeek) SheetDetent.DEFAULT else SheetDetent.PEEK
                                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                onDetentChange(next)
                            },
                        )
                        .padding(top = 9.dp, bottom = 5.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Box(
                        modifier = Modifier
                            .width(34.dp)
                            .height(4.dp)
                            .clip(RoundedCornerShape(CielRadii.Pill))
                            .background(Color.White.copy(alpha = 0.34f)),
                    )
                }

                if (isPeek) {
                    // Compact 1-line luminous peek strip
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                                onClick = {
                                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    onDetentChange(SheetDetent.DEFAULT)
                                },
                            )
                            .padding(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        val peekSummary = buildString {
                            if (liveState == VehicleLiveState.MOVING) {
                                append("Moving ${speedKmh.roundToInt()} km/h")
                            } else {
                                append("${liveState.label} · ${"%.1f".format(todayKmVal)} km")
                            }
                            if (isPowerCut) {
                                append(
                                    batteryPct?.let { " · Power cut · ${it.roundToInt()}% backup" }
                                        ?: " · Power cut",
                                )
                            } else {
                                voltageVal?.let { append(" · %.1f V".format(it)) }
                            }
                            append(if (ignition == true) " · ACC On" else " · ACC Off")
                        }
                        Text(
                            text = peekSummary,
                            fontFamily = GeistFontFamily,
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 13.5.sp,
                            color = deck.onDeck,
                            style = MaterialTheme.typography.titleSmall.tabularNums(),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                        Icon(
                            imageVector = Icons.Rounded.KeyboardArrowUp,
                            contentDescription = "Expand deck",
                            tint = deck.onDeck.copy(alpha = 0.85f),
                            modifier = Modifier.size(18.dp),
                        )
                    }
                } else {
                    // Continuous Today's Activity Ribbon Band (transparent on Azure, solid bottom hairline)
                    if (todayTrips.isNotEmpty()) {
                        val timeZoneId = device.attributes.str("timezone") ?: "Asia/Karachi"
                        ActivityRibbon(
                            trips = todayTrips,
                            totalTodayKm = todayKmVal,
                            timeZoneId = timeZoneId,
                            onDeck = true,
                            isMoving = liveState == VehicleLiveState.MOVING,
                            modifier = Modifier.padding(start = 15.dp, end = 15.dp, top = 4.dp),
                        )
                    }

                    // 3-Column Live Instrument Strip + 4 Action Pills
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(start = 15.dp, end = 15.dp, top = 12.dp, bottom = 14.dp),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(IntrinsicSize.Min)
                                .clickable(
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null,
                                    onClick = onOpenDetails,
                                ),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            // Column 1: Primary Live Status / Speed
                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .padding(end = 9.dp),
                            ) {
                                Text(
                                    text = if (liveState == VehicleLiveState.MOVING) "Speed" else liveState.label,
                                    fontFamily = GeistFontFamily,
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 10.5.sp,
                                    color = deck.onDeckMuted,
                                    maxLines = 1,
                                )
                                Text(
                                    text = if (liveState == VehicleLiveState.MOVING) {
                                        "${speedKmh.roundToInt()} km/h"
                                    } else {
                                        "%.1f km".format(todayKmVal)
                                    },
                                    fontFamily = GeistFontFamily,
                                    fontWeight = FontWeight.ExtraBold,
                                    fontSize = 16.5.sp,
                                    letterSpacing = (-0.4).sp,
                                    color = deck.onDeck,
                                    style = MaterialTheme.typography.titleMedium.tabularNums(),
                                    maxLines = 1,
                                )
                                Text(
                                    text = if (liveState == VehicleLiveState.MOVING) {
                                        "Today %.1f km".format(todayKmVal)
                                    } else if (todayTrips.isNotEmpty()) {
                                        "Today (${todayTrips.size} ${if (todayTrips.size == 1) "trip" else "trips"})"
                                    } else {
                                        "Ready"
                                    },
                                    fontFamily = GeistFontFamily,
                                    fontWeight = FontWeight.Medium,
                                    fontSize = 10.5.sp,
                                    color = deck.onDeckMuted,
                                    style = MaterialTheme.typography.bodySmall.tabularNums(),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }

                            Box(
                                modifier = Modifier
                                    .width(1.dp)
                                    .fillMaxHeight()
                                    .background(deck.hairline),
                            )

                            // Column 2: Car Battery Voltage & SoC
                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .padding(horizontal = 9.dp),
                            ) {
                                Text(
                                    text = "Battery",
                                    fontFamily = GeistFontFamily,
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 10.5.sp,
                                    color = deck.onDeckMuted,
                                    maxLines = 1,
                                )
                                Text(
                                    text = formatBatteryPrimary(voltageVal, isPowerCut),
                                    fontFamily = GeistFontFamily,
                                    fontWeight = FontWeight.ExtraBold,
                                    fontSize = 16.5.sp,
                                    letterSpacing = (-0.4).sp,
                                    color = if (isPowerCut) deck.dangerText else deck.onDeck,
                                    style = MaterialTheme.typography.titleMedium.tabularNums(),
                                    maxLines = 1,
                                )
                                val battSub = formatBatterySub(
                                    voltageVal = voltageVal,
                                    ignition = ignition,
                                    backupPct = batteryPct,
                                    isPowerCut = isPowerCut,
                                )
                                Text(
                                    text = battSub,
                                    fontFamily = GeistFontFamily,
                                    fontWeight = if (isPowerCut) FontWeight.SemiBold else FontWeight.Medium,
                                    fontSize = 10.5.sp,
                                    color = if (isPowerCut && isBackupLow) deck.dangerText else deck.onDeckMuted,
                                    style = MaterialTheme.typography.bodySmall.tabularNums(),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }

                            Box(
                                modifier = Modifier
                                    .width(1.dp)
                                    .fillMaxHeight()
                                    .background(deck.hairline),
                            )

                            // Column 3: Engine ACC & Relay
                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .padding(start = 9.dp),
                            ) {
                                Text(
                                    text = "Engine",
                                    fontFamily = GeistFontFamily,
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 10.5.sp,
                                    color = deck.onDeckMuted,
                                    maxLines = 1,
                                )
                                Text(
                                    text = if (ignition == true) "ACC On" else "ACC Off",
                                    fontFamily = GeistFontFamily,
                                    fontWeight = FontWeight.ExtraBold,
                                    fontSize = 16.5.sp,
                                    letterSpacing = (-0.4).sp,
                                    color = deck.onDeck,
                                    maxLines = 1,
                                )
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                                ) {
                                    val subDot = when {
                                        isFuelCut -> Color(0xFFFCA5A5)
                                        doorOpen == true -> tok.amber.solid
                                        else -> deck.onDeckSuccess
                                    }
                                    val subLabel = when {
                                        isFuelCut -> "Fuel Cut"
                                        doorOpen == true -> "Door Open"
                                        else -> "Relay OK"
                                    }
                                    Box(
                                        modifier = Modifier
                                            .size(6.dp)
                                            .clip(CircleShape)
                                            .background(subDot),
                                    )
                                    Text(
                                        text = subLabel,
                                        fontFamily = GeistFontFamily,
                                        fontWeight = FontWeight.SemiBold,
                                        fontSize = 10.5.sp,
                                        color = if (isFuelCut) deck.dangerText else deck.onDeckMuted,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                        }

                        Spacer(Modifier.height(13.dp))

                        // 4-Pill Action Row + Pearl-White Go CTA
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            DeckGlassPill(
                                label = "Trips",
                                onClick = onOpenTrips,
                                modifier = Modifier.weight(1f),
                            )
                            DeckGlassPill(
                                label = "Alerts",
                                onClick = onOpenEvents,
                                modifier = Modifier.weight(1f),
                            )
                            DeckGlassPill(
                                label = "Share",
                                enabled = hasCoords,
                                onClick = {
                                    if (position != null) {
                                        onShareLocation(
                                            position.latitude,
                                            position.longitude,
                                            device.name,
                                            position.address ?: "",
                                        )
                                    }
                                },
                                modifier = Modifier.weight(1f),
                            )
                            DeckGoCtaPill(
                                enabled = hasCoords,
                                onClick = {
                                    if (position != null) {
                                        onNavigate(position.latitude, position.longitude, device.name)
                                    }
                                },
                                modifier = Modifier.weight(1.08f),
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun RefuelBanner(
    pending: PendingRefuelInfo,
    hazeState: HazeState?,
    onLogClick: () -> Unit,
    onDismiss: () -> Unit,
) {
    val tok = Ciel.tokens
    val refuel = tok.refuel
    val shape = RoundedCornerShape(CielRadii.RefuelBanner)

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .cielFrostedChrome(
                hazeState = hazeState,
                shape = shape,
                strong = true,
                elevation = 8.dp,
                borderColor = refuel.border,
                tintOverride = refuel.bg,
                opaqueOverride = refuel.opaqueBg,
            )
            .padding(start = 11.dp, end = 7.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(7.dp),
    ) {
        Icon(
            imageVector = Icons.Rounded.LocalGasStation,
            contentDescription = null,
            tint = tok.amber.solid,
            modifier = Modifier.size(16.dp),
        )
        Text(
            text = "Refuel · ${pending.stationName}",
            fontFamily = GeistFontFamily,
            fontWeight = FontWeight.Bold,
            fontSize = 11.5.sp,
            color = refuel.fg,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        pending.distanceSinceLastKm?.takeIf { it > 0.0 }?.let { km ->
            Text(
                text = "${km.roundToInt()} km",
                style = MaterialTheme.typography.labelMedium.tabularNums(),
                fontSize = 11.5.sp,
                fontWeight = FontWeight.Bold,
                color = refuel.km,
                maxLines = 1,
            )
        }
        Surface(
            onClick = onLogClick,
            shape = RoundedCornerShape(CielRadii.Pill),
            color = refuel.buttonBg,
        ) {
            Text(
                text = "Log",
                fontFamily = GeistFontFamily,
                fontWeight = FontWeight.ExtraBold,
                fontSize = 11.5.sp,
                color = refuel.buttonFg,
                modifier = Modifier.padding(horizontal = 11.dp, vertical = 5.dp),
            )
        }
        Box(
            modifier = Modifier
                .size(28.dp)
                .clip(CircleShape)
                .background(tok.neutral.soft)
                .clickable(role = Role.Button, onClick = onDismiss),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = Icons.Rounded.Close,
                contentDescription = "Dismiss refuel prompt",
                tint = tok.text.secondary,
                modifier = Modifier.size(13.dp),
            )
        }
    }
}

/**
 * Extended vehicle diagnostics modal sheet (opened by tapping the 3-column Horizon Deck metrics),
 * keeping the map StatusSheet minimal while preserving full telemetry access.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TelemetryDetailsSheet(
    device: TraccarDevice,
    position: TraccarPosition?,
    todayTrips: List<TraccarTrip>,
    todayDistanceKm: Double?,
    onOpenGarage: () -> Unit,
    onDismiss: () -> Unit,
) {
    val tok = Ciel.tokens
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val attrs = position?.attributes
    val statusMask = attrs?.lng("status")
    val isFuelCut = TelemetryFormatter.isFuelCutPosition(
        protocol = position?.protocol,
        blockedAttr = attrs?.bool("blocked"),
        statusBitmask = statusMask,
        statusText = attrs?.str("Status"),
    )
    val ignition = attrs?.bool("ignition")
    val speedKmh = TelemetryFormatter.knotsToKmh(position?.speed ?: 0.0)
    val doorOpen = getDoorOpen(position?.protocol, attrs?.bool("door"), statusMask)
    val armedState = getArmedState(position?.protocol, attrs?.bool("armed"), statusMask)
    val trackerProfile = resolveTrackerProfile(
        protocol = position?.protocol,
        deviceModel = device.model,
        trackerProtocolAttr = device.attributes.str("trackerProtocol"),
        trackerModelAttr = device.attributes.str("trackerModel"),
    )
    val liveState = TelemetryFormatter.resolveVehicleLiveState(
        deviceStatus = device.status,
        ignition = ignition,
        speedKmh = speedKmh,
        isFuelCut = isFuelCut,
        isDoorOpen = doorOpen,
    )
    val totalDistKm = attrs?.dbl("totalDistance")?.let { it / 1000.0 }
    val batteryPct = attrs?.dbl("batteryLevel") ?: attrs?.dbl("io8")
    val satCount = attrs?.lng("sat") ?: attrs?.lng("io5")
    val rssi = attrs?.lng("rssi") ?: attrs?.lng("io6")
    val todayKmVal = todayDistanceKm ?: (todayTrips.sumOf { it.distance } / 1000.0)

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        shape = RoundedCornerShape(topStart = CielRadii.HeroDeck, topEnd = CielRadii.HeroDeck),
        containerColor = tok.surface.deck,
        contentColor = tok.text.primary,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column {
                Text(
                    text = "${device.name} · Telemetry",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.ExtraBold,
                    color = tok.text.primary,
                )
                device.model?.takeIf { it.isNotBlank() }?.let { model ->
                    Text(
                        text = model,
                        style = MaterialTheme.typography.bodySmall,
                        color = tok.text.tertiary,
                    )
                }
            }

            if (todayTrips.isNotEmpty()) {
                val timeZoneId = device.attributes.str("timezone") ?: "Asia/Karachi"
                CielInstrumentWell(cornerRadius = 18.dp, padding = PaddingValues(13.dp)) {
                    ActivityRibbon(
                        trips = todayTrips,
                        totalTodayKm = todayKmVal,
                        timeZoneId = timeZoneId,
                        onDeck = false,
                        isMoving = liveState == VehicleLiveState.MOVING,
                    )
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    TelemetryWellCell(
                        label = "Odometer",
                        value = totalDistKm?.let { "${it.roundToInt()} km" } ?: "—",
                        modifier = Modifier.weight(1f),
                    )
                    TelemetryWellCell(
                        label = "Heading",
                        value = if (liveState == VehicleLiveState.MOVING && position != null) {
                            TelemetryFormatter.formatCoursePill(position.course)
                        } else {
                            "Stationary"
                        },
                        modifier = Modifier.weight(1f),
                    )
                    TelemetryWellCell(
                        label = "Backup",
                        value = batteryPct?.let { "${it.roundToInt()}%" } ?: "—",
                        modifier = Modifier.weight(1f),
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    TelemetryWellCell(
                        label = "Satellites",
                        value = satCount?.let { "$it sat" } ?: "—",
                        modifier = Modifier.weight(1f),
                    )
                    TelemetryWellCell(
                        label = "Signal",
                        value = rssi?.let { "$it/31 CSQ" } ?: "—",
                        modifier = Modifier.weight(1f),
                    )
                    TelemetryWellCell(
                        label = if (trackerProfile.supportsArmed) "Alarm" else "Protocol",
                        value = if (trackerProfile.supportsArmed && armedState != null) {
                            if (armedState) "Armed" else "Disarmed"
                        } else {
                            trackerProfile.protocol.uppercase()
                        },
                        modifier = Modifier.weight(1f),
                    )
                }
            }

            CielPrimaryButton(
                label = "Open Full Garage & Ledger",
                onClick = {
                    onDismiss()
                    onOpenGarage()
                },
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
internal fun TelemetryWellCell(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
) {
    val tok = Ciel.tokens
    CielInstrumentWell(
        modifier = modifier,
        cornerRadius = 14.dp,
        padding = PaddingValues(horizontal = 10.dp, vertical = 9.dp),
    ) {
        Text(
            text = label.uppercase(),
            fontFamily = GeistFontFamily,
            fontWeight = FontWeight.Bold,
            fontSize = 9.5.sp,
            letterSpacing = 0.35.sp,
            color = tok.text.tertiary,
            maxLines = 1,
        )
        Spacer(Modifier.height(3.dp))
        Text(
            text = value,
            fontFamily = GeistFontFamily,
            fontWeight = FontWeight.ExtraBold,
            fontSize = 13.5.sp,
            color = tok.text.primary,
            style = MaterialTheme.typography.bodySmall.tabularNums(),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

internal fun isPowerCutPosition(
    protocol: String?,
    voltageVal: Double?,
    alarm: String?,
    statusMask: Long?,
): Boolean {
    if (voltageVal != null && voltageVal < 5.0) return true
    if (alarm?.split(',')?.any { it.trim() == "powerCut" || it.trim() == "powerOff" } == true) return true
    val proto = protocol?.lowercase().orEmpty()
    val isJt808Family = proto == "jt808" || proto == "huabao" || proto == "gt06"
    return !isJt808Family && statusMask != null && (statusMask and 524288L) == 0L
}

internal fun formatPowerCutBanner(backupPct: Double?): String {
    val pct = backupPct?.roundToInt()
    return when {
        pct != null && pct <= 25 -> "Battery disconnected · Tracker backup low ($pct%)"
        pct != null -> "Battery disconnected · Running on $pct% tracker backup"
        else -> "External battery disconnected"
    }
}

internal fun formatBatteryPrimary(voltageVal: Double?, isPowerCut: Boolean): String = when {
    isPowerCut -> "Unplugged"
    voltageVal != null -> "%.1f V".format(voltageVal)
    else -> "—"
}

internal fun formatBatterySub(
    voltageVal: Double?,
    ignition: Boolean?,
    backupPct: Double? = null,
    isPowerCut: Boolean = false,
): String = when {
    isPowerCut -> {
        val pct = backupPct?.roundToInt()
        when {
            pct != null && pct <= 25 -> "Tracker $pct% · Low"
            pct != null -> "Tracker $pct%"
            voltageVal != null -> "%.1f V ext".format(voltageVal)
            else -> "External power off"
        }
    }
    voltageVal == null -> "No data"
    ignition == true -> when {
        voltageVal >= 13.4 -> "Charging"
        voltageVal < 13.2 -> "Alt Low"
        else -> "Active"
    }
    else -> {
        val soc = estimateBatterySoc(voltageVal)
        val tag = when {
            voltageVal >= 12.4 -> "Healthy"
            voltageVal >= 12.0 -> "Fair"
            else -> "Weak"
        }
        if (soc != null) "$tag · ~$soc%" else tag
    }
}

private fun estimateBatterySoc(voltage: Double): Int? = when {
    voltage < 5.0 -> null
    voltage >= 12.65 -> 100
    voltage >= 12.55 -> 90
    voltage >= 12.45 -> 80
    voltage >= 12.35 -> 70
    voltage >= 12.25 -> 60
    voltage >= 12.15 -> 50
    voltage >= 12.05 -> 40
    voltage >= 11.95 -> 25
    else -> 15
}

@Composable
private fun DeckGlassPill(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    val deck = Ciel.tokens.cielDeck
    Box(
        modifier = modifier
            .defaultMinSize(minHeight = 48.dp)
            .clickable(
                enabled = enabled,
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                role = Role.Button,
                onClick = onClick,
            ),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(36.dp)
                .clip(RoundedCornerShape(CielRadii.Pill))
                .background(Brush.verticalGradient(listOf(deck.pillBgTop, deck.pillBgBottom)))
                .border(0.75.dp, deck.pillBorder, RoundedCornerShape(CielRadii.Pill)),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = label,
                fontFamily = GeistFontFamily,
                fontWeight = FontWeight.Bold,
                fontSize = 12.sp,
                color = if (enabled) deck.onDeck else deck.onDeckMuted.copy(alpha = 0.55f),
                maxLines = 1,
            )
        }
    }
}

@Composable
private fun DeckGoCtaPill(
    enabled: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val deck = Ciel.tokens.cielDeck
    Box(
        modifier = modifier
            .defaultMinSize(minHeight = 48.dp)
            .clickable(
                enabled = enabled,
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                role = Role.Button,
                onClick = onClick,
            ),
        contentAlignment = Alignment.Center,
    ) {
        Surface(
            shape = RoundedCornerShape(CielRadii.Pill),
            color = if (enabled) deck.ctaBg else deck.ctaBg.copy(alpha = 0.55f),
            shadowElevation = if (enabled) 5.dp else 0.dp,
            modifier = Modifier
                .fillMaxWidth()
                .height(36.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.Navigation,
                    contentDescription = null,
                    tint = deck.ctaText,
                    modifier = Modifier.size(14.dp),
                )
                Spacer(Modifier.width(4.dp))
                Text(
                    text = "Go",
                    fontFamily = GeistFontFamily,
                    fontWeight = FontWeight.ExtraBold,
                    fontSize = 12.5.sp,
                    color = deck.ctaText,
                    maxLines = 1,
                )
            }
        }
    }
}
