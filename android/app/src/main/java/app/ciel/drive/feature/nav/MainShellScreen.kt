package app.ciel.drive.feature.nav

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.ciel.drive.core.data.FleetUiState
import app.ciel.drive.core.design.Ciel
import app.ciel.drive.core.design.CielDeckCard
import app.ciel.drive.core.design.CielInstrumentWell
import app.ciel.drive.core.design.CielPrimaryButton
import app.ciel.drive.core.design.CielRadii
import app.ciel.drive.core.design.CielStatePill
import app.ciel.drive.core.design.CielVehicleCutout
import app.ciel.drive.core.design.GeistFontFamily
import app.ciel.drive.core.design.tabularNums
import app.ciel.drive.core.domain.ActivityRibbonMath
import app.ciel.drive.core.domain.RibbonTripInput
import app.ciel.drive.core.domain.TelemetryFormatter
import app.ciel.drive.core.domain.VehicleCatalog
import app.ciel.drive.core.domain.VehicleLiveState
import app.ciel.drive.core.domain.getArmedState
import app.ciel.drive.core.domain.getDoorOpen
import app.ciel.drive.core.domain.resolveTrackerProfile
import app.ciel.drive.core.network.bool
import app.ciel.drive.core.network.dbl
import app.ciel.drive.core.network.fuelLedgerSnapshot
import app.ciel.drive.core.network.lng
import app.ciel.drive.core.network.parseIsoEpochMs
import app.ciel.drive.core.network.pendingRefuelCount
import app.ciel.drive.core.network.str
import app.ciel.drive.core.network.vehicleModelPrefForDevice
import app.ciel.drive.feature.map.ActivityRibbon
import app.ciel.drive.feature.map.MapScreen
import app.ciel.drive.feature.map.TelemetryWellCell
import app.ciel.drive.feature.map.formatBatterySub
import app.ciel.drive.feature.showcase.DesignShowcaseScreen
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlin.math.roundToInt

private val TRIP_TIME_FMT = DateTimeFormatter.ofPattern("HH:mm")
private val LEDGER_DATE_FMT = DateTimeFormatter.ofPattern("MMM d")

private enum class GarageDeckMode(val label: String) {
    SECURITY("Security"),
    FUEL("Fuel"),
    RELAY("Relay"),
}

@Composable
fun MainShellScreen(
    state: FleetUiState,
    isDark: Boolean,
    onSelectDevice: (Long) -> Unit,
    onSetFollowMode: (Boolean) -> Unit,
    onSelectMapStyle: (String) -> Unit,
    onToggleAutoNightMap: () -> Unit,
    onToggleTheme: () -> Unit,
    onToggleReduceBlur: () -> Unit,
    onRefreshNow: () -> Unit,
    onSignOut: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val tok = Ciel.tokens
    var selectedTab by rememberSaveable { mutableStateOf(MainNavTab.MAP) }
    var showShowcase by rememberSaveable { mutableStateOf(false) }

    if (showShowcase) {
        Box(modifier = modifier.fillMaxSize()) {
            DesignShowcaseScreen(
                isDark = isDark,
                onToggleTheme = onToggleTheme,
            )
            Box(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = 24.dp, start = 16.dp, end = 16.dp),
            ) {
                CielPrimaryButton(
                    label = "Back to Live Map",
                    onClick = { showShowcase = false },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
        return
    }

    val hazeState = rememberHazeState()
    val navInsetBottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
    val bottomNavClearance = navInsetBottom + 86.dp
    val totalPending = state.devices.values.sumOf { it.pendingRefuelCount() }

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(tok.surface.page),
    ) {
        when (selectedTab) {
            MainNavTab.MAP -> MapScreen(
                state = state,
                isDark = isDark,
                bottomNavClearance = bottomNavClearance,
                hazeState = hazeState,
                onSelectDevice = onSelectDevice,
                onSetFollowMode = onSetFollowMode,
                onSelectMapStyle = onSelectMapStyle,
                onToggleAutoNightMap = onToggleAutoNightMap,
                onToggleTheme = onToggleTheme,
                onToggleReduceBlur = onToggleReduceBlur,
                onRefreshNow = onRefreshNow,
                onOpenTrips = { selectedTab = MainNavTab.TRIPS },
                onOpenGarage = { selectedTab = MainNavTab.GARAGE },
                onOpenShowcase = { showShowcase = true },
                onSignOut = onSignOut,
            )

            MainNavTab.TRIPS -> TripsTabScreen(
                state = state,
                bottomNavClearance = bottomNavClearance,
                hazeState = hazeState,
                onBackToMap = { selectedTab = MainNavTab.MAP },
            )

            MainNavTab.GARAGE -> GarageTabScreen(
                state = state,
                bottomNavClearance = bottomNavClearance,
                hazeState = hazeState,
                onToggleReduceBlur = onToggleReduceBlur,
                onOpenShowcase = { showShowcase = true },
                onSignOut = onSignOut,
            )
        }

        // Sibling of hazeSource — samples map/scroll content behind it cleanly
        FloatingBottomNav(
            selectedTab = selectedTab,
            socketDisconnected = state.socketConnected == false,
            pendingRefuelCount = totalPending,
            hazeState = hazeState,
            onSelectTab = { selectedTab = it },
            showFollowFab = selectedTab == MainNavTab.MAP,
            followMode = state.followMode,
            onToggleFollow = { onSetFollowMode(!state.followMode) },
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(horizontal = 14.dp)
                .padding(bottom = navInsetBottom + 14.dp),
        )
    }
}

@Composable
private fun TripsTabScreen(
    state: FleetUiState,
    bottomNavClearance: Dp,
    hazeState: HazeState,
    onBackToMap: () -> Unit,
) {
    val tok = Ciel.tokens
    val device = state.activeDevice
    val trips = device?.let { state.todayTripsByDevice[it.id] }.orEmpty()
    val totalKm = device?.let { state.todayDistanceKmByDevice[it.id] }
        ?: (trips.sumOf { it.distance } / 1000.0)
    val timeZoneId = device?.attributes?.str("timezone") ?: "Asia/Karachi"
    val zone = remember(timeZoneId) {
        runCatching { ZoneId.of(timeZoneId) }.getOrElse { ZoneId.of("Asia/Karachi") }
    }
    val summary = remember(trips, totalKm, timeZoneId) {
        ActivityRibbonMath.computeTodayRibbon(
            trips = trips.map {
                RibbonTripInput(
                    startTimeIso = it.startTime,
                    endTimeIso = it.endTime.takeIf { end -> end.isNotBlank() },
                    distanceMeters = it.distance,
                    maxSpeedKnots = it.maxSpeed,
                )
            },
            totalTodayKm = totalKm,
            timeZoneId = timeZoneId,
        )
    }
    val totalDriveMs = trips.sumOf { it.duration }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .hazeSource(hazeState)
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 14.dp, vertical = 14.dp)
            .padding(bottom = bottomNavClearance),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "TRIPS · TODAY",
                    fontFamily = GeistFontFamily,
                    fontWeight = FontWeight.Bold,
                    fontSize = 11.sp,
                    letterSpacing = 0.45.sp,
                    color = tok.accent.text,
                )
                Text(
                    text = device?.name ?: "Fleet",
                    style = MaterialTheme.typography.headlineSmall,
                    fontSize = 26.sp,
                    color = tok.text.primary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            CielStatePill(
                label = "${trips.size} ${if (trips.size == 1) "trip" else "trips"}",
                tone = tok.accent,
            )
        }

        // Hero Summary Card with 3 recessed instrument wells
        CielDeckCard(cornerRadius = CielRadii.HeroCard) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                TelemetryWellCell(
                    label = "Distance",
                    value = "%.1f km".format(totalKm),
                    modifier = Modifier.weight(1f),
                )
                TelemetryWellCell(
                    label = "Drive Time",
                    value = if (totalDriveMs > 0L) TelemetryFormatter.formatDurationCompact(totalDriveMs) else "0m",
                    modifier = Modifier.weight(1f),
                )
                TelemetryWellCell(
                    label = "First Trip",
                    value = summary?.firstStartLabel ?: "—",
                    modifier = Modifier.weight(1f),
                )
            }
        }

        if (trips.isNotEmpty()) {
            CielDeckCard(cornerRadius = CielRadii.SectionCard) {
                ActivityRibbon(
                    trips = trips,
                    totalTodayKm = totalKm,
                    timeZoneId = timeZoneId,
                    onDeck = false,
                )
            }
        }

        // Trips Today List Card
        CielDeckCard(cornerRadius = CielRadii.SectionCard) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "TRIPS TODAY",
                    fontFamily = GeistFontFamily,
                    fontWeight = FontWeight.Bold,
                    fontSize = 11.sp,
                    letterSpacing = 0.4.sp,
                    color = tok.text.tertiary,
                )
                Text(
                    text = "%.1f km".format(totalKm),
                    style = MaterialTheme.typography.labelMedium.tabularNums(),
                    color = tok.text.secondary,
                )
            }
            Spacer(Modifier.height(10.dp))

            if (trips.isEmpty()) {
                CielInstrumentWell(cornerRadius = 14.dp, padding = PaddingValues(16.dp)) {
                    Text(
                        text = "No completed trips recorded today yet.",
                        style = MaterialTheme.typography.bodySmall,
                        color = tok.text.secondary,
                    )
                }
                Spacer(Modifier.height(12.dp))
                CielPrimaryButton(
                    label = "Back to Live Map",
                    onClick = onBackToMap,
                    modifier = Modifier.fillMaxWidth(),
                )
            } else {
                trips.forEachIndexed { idx, trip ->
                    if (idx > 0) {
                        HorizontalDivider(thickness = 0.5.dp, color = tok.surface.hairline)
                    }
                    val startLabel = parseIsoEpochMs(trip.startTime)?.let {
                        Instant.ofEpochMilli(it).atZone(zone).format(TRIP_TIME_FMT)
                    } ?: "—"
                    val endLabel = parseIsoEpochMs(trip.endTime)?.let {
                        Instant.ofEpochMilli(it).atZone(zone).format(TRIP_TIME_FMT)
                    } ?: "Live"
                    val title = buildString {
                        val s = trip.startAddress?.substringBefore(',')?.trim()
                        val e = trip.endAddress?.substringBefore(',')?.trim()
                        when {
                            !s.isNullOrBlank() && !e.isNullOrBlank() && s != e -> append("$s → $e")
                            !e.isNullOrBlank() -> append(e)
                            !s.isNullOrBlank() -> append(s)
                            else -> append("Trip #${idx + 1}")
                        }
                    }
                    val km = (trip.distance / 1000.0).coerceAtLeast(0.0)
                    val maxKmh = TelemetryFormatter.knotsToKmh(trip.maxSpeed).roundToInt()

                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = title,
                                fontFamily = GeistFontFamily,
                                fontWeight = FontWeight.Bold,
                                fontSize = 13.sp,
                                color = tok.text.primary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            val sub = buildString {
                                append("$startLabel–$endLabel")
                                if (trip.duration > 0L) {
                                    append(" · ${TelemetryFormatter.formatDurationCompact(trip.duration)}")
                                }
                                if (maxKmh > 0) {
                                    append(" · Max $maxKmh km/h")
                                }
                            }
                            Text(
                                text = sub,
                                style = MaterialTheme.typography.bodySmall.tabularNums(),
                                fontSize = 11.sp,
                                color = tok.text.tertiary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Surface(
                            shape = RoundedCornerShape(CielRadii.Pill),
                            color = tok.accent.soft,
                        ) {
                            Text(
                                text = "%.1f km".format(km),
                                style = MaterialTheme.typography.labelMedium.tabularNums(),
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 11.sp,
                                color = tok.accent.text,
                                modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun GarageTabScreen(
    state: FleetUiState,
    bottomNavClearance: Dp,
    hazeState: HazeState,
    onToggleReduceBlur: () -> Unit,
    onOpenShowcase: () -> Unit,
    onSignOut: () -> Unit,
) {
    val tok = Ciel.tokens
    val deck = tok.cielDeck
    val device = state.activeDevice
    val pos = state.activePosition
    var deckMode by rememberSaveable { mutableStateOf(GarageDeckMode.SECURITY) }

    val attrs = pos?.attributes
    val statusMask = attrs?.lng("status")
    val isFuelCut = TelemetryFormatter.isFuelCutPosition(
        protocol = pos?.protocol,
        blockedAttr = attrs?.bool("blocked"),
        statusBitmask = statusMask,
        statusText = attrs?.str("Status"),
    )
    val ignition = attrs?.bool("ignition")
    val speedKmh = TelemetryFormatter.knotsToKmh(pos?.speed ?: 0.0)
    val doorOpen = getDoorOpen(pos?.protocol, attrs?.bool("door"), statusMask)
    val armedState = getArmedState(pos?.protocol, attrs?.bool("armed"), statusMask)
    val trackerProfile = resolveTrackerProfile(
        protocol = pos?.protocol,
        deviceModel = device?.model,
        trackerProtocolAttr = device?.attributes?.str("trackerProtocol"),
        trackerModelAttr = device?.attributes?.str("trackerModel"),
    )
    val liveState = TelemetryFormatter.resolveVehicleLiveState(
        deviceStatus = device?.status,
        ignition = ignition,
        speedKmh = speedKmh,
        isFuelCut = isFuelCut,
        isDoorOpen = doorOpen,
    )

    val preset = remember(device?.id, device?.name, device?.attributes, state.user) {
        device?.let { dev ->
            VehicleCatalog.resolveVehiclePreset(
                deviceName = dev.name,
                deviceModelAttr = dev.attributes.str("vehicleModel"),
                userModelPref = state.user?.vehicleModelPrefForDevice(dev.id),
                userKey = listOfNotNull(state.user?.email, state.user?.name).joinToString(" "),
            )
        }
    }

    val ledger = remember(device?.attributes) {
        device?.fuelLedgerSnapshot() ?: app.ciel.drive.core.network.FuelLedgerSnapshot()
    }
    val parkWatchGeofence = remember(state.geofences, device?.id) {
        device?.let { dev ->
            state.geofences.values.firstOrNull { gf ->
                gf.attributes.str("kind") == "parkWatch" && gf.attributes.lng("deviceId") == dev.id
            }
        }
    }

    val voltageVal = attrs?.dbl("power") ?: attrs?.dbl("io7")?.let { it / 10.0 }
    val batteryPct = attrs?.dbl("batteryLevel") ?: attrs?.dbl("io8")
    val isPowerCut = app.ciel.drive.feature.map.isPowerCutPosition(
        protocol = pos?.protocol,
        voltageVal = voltageVal,
        alarm = attrs?.str("alarm"),
        statusMask = statusMask,
    )
    val totalDistKm = attrs?.dbl("totalDistance")?.let { it / 1000.0 }
    val satCount = attrs?.lng("sat") ?: attrs?.lng("io5")
    val rssi = attrs?.lng("rssi") ?: attrs?.lng("io6")

    // Estimated remaining fuel range from synced fuelLedger + preset tank capacity
    val latestFill = ledger.entries.firstOrNull()
    val kmSinceFill = if (totalDistKm != null && latestFill?.gpsOdometerKm != null) {
        (totalDistKm - latestFill.gpsOdometerKm).coerceAtLeast(0.0)
    } else {
        null
    }
    val estTankKm = preset?.let { it.tankLiters * (latestFill?.kmPerLiter ?: it.avgKmPerL) }
    val estRemainingKm = if (estTankKm != null && kmSinceFill != null) {
        (estTankKm - kmSinceFill).coerceAtLeast(0.0)
    } else {
        null
    }
    val estPct = if (estTankKm != null && estTankKm > 0.0 && estRemainingKm != null) {
        ((estRemainingKm / estTankKm) * 100.0).roundToInt().coerceIn(0, 100)
    } else {
        null
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .hazeSource(hazeState)
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 14.dp, vertical = 14.dp)
            .padding(bottom = bottomNavClearance),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Garage Vehicle Hero Card (26dp radius)
        CielDeckCard(
            cornerRadius = CielRadii.HeroCard,
            contentPadding = PaddingValues(18.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Top,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = (preset?.subtitle ?: device?.model ?: "Vehicle").uppercase(),
                        fontFamily = GeistFontFamily,
                        fontWeight = FontWeight.Bold,
                        fontSize = 11.sp,
                        letterSpacing = 0.35.sp,
                        color = tok.text.tertiary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Spacer(Modifier.height(3.dp))
                    if (estRemainingKm != null) {
                        Row(verticalAlignment = Alignment.Bottom) {
                            Text(
                                text = "${estRemainingKm.roundToInt()}",
                                fontFamily = GeistFontFamily,
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 36.sp,
                                lineHeight = 38.sp,
                                letterSpacing = (-1.2).sp,
                                color = tok.text.primary,
                                style = MaterialTheme.typography.headlineSmall.tabularNums(),
                            )
                            Text(
                                text = " km est.",
                                fontFamily = GeistFontFamily,
                                fontWeight = FontWeight.Bold,
                                fontSize = 15.sp,
                                color = tok.text.tertiary,
                                modifier = Modifier.padding(bottom = 5.dp),
                            )
                        }
                        Text(
                            text = "${kmSinceFill?.roundToInt() ?: 0} km since last fill",
                            style = MaterialTheme.typography.bodySmall.tabularNums(),
                            fontSize = 11.5.sp,
                            color = tok.text.secondary,
                        )
                    } else {
                        Text(
                            text = device?.name ?: "Fleet",
                            fontFamily = GeistFontFamily,
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 26.sp,
                            letterSpacing = (-0.7).sp,
                            color = tok.text.primary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            text = buildString {
                                append(liveState.label)
                                if (isPowerCut) {
                                    append(
                                        batteryPct?.let { " · Unplugged · ${it.roundToInt()}%" }
                                            ?: " · Unplugged",
                                    )
                                } else {
                                    voltageVal?.let { append(" · %.1f V".format(it)) }
                                }
                            },
                            style = MaterialTheme.typography.bodySmall.tabularNums(),
                            color = if (isPowerCut) tok.crimson.text else tok.text.secondary,
                        )
                    }
                }
                if (estPct != null) {
                    Text(
                        text = "$estPct%",
                        fontFamily = GeistFontFamily,
                        fontWeight = FontWeight.ExtraBold,
                        fontSize = 18.sp,
                        color = tok.accent.solid,
                        style = MaterialTheme.typography.titleMedium.tabularNums(),
                    )
                }
            }

            Spacer(Modifier.height(8.dp))

            CielVehicleCutout(
                preset = preset,
                contentDescription = preset?.subtitle ?: device?.name ?: "Vehicle",
                modifier = Modifier
                    .fillMaxWidth()
                    .height(132.dp),
            )

            if (estPct != null) {
                Spacer(Modifier.height(8.dp))
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(8.dp)
                        .clip(RoundedCornerShape(CielRadii.Pill))
                        .background(tok.surface.well),
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth(fraction = (estPct / 100f).coerceIn(0.04f, 1f))
                            .fillMaxHeight()
                            .clip(RoundedCornerShape(CielRadii.Pill))
                            .background(
                                Brush.horizontalGradient(
                                    listOf(Color(0xFF2563EB), Color(0xFF60A5FA)),
                                ),
                            ),
                    )
                }
            }

            ledger.pending.firstOrNull()?.let { pending ->
                Spacer(Modifier.height(12.dp))
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(tok.amber.soft)
                        .border(0.75.dp, tok.amber.border, RoundedCornerShape(14.dp))
                        .padding(horizontal = 12.dp, vertical = 9.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = buildString {
                            append("Detected: ${pending.stationName}")
                            pending.distanceSinceLastKm?.takeIf { it > 0.0 }?.let {
                                append(" (${it.roundToInt()} km)")
                            }
                        },
                        fontFamily = GeistFontFamily,
                        fontWeight = FontWeight.Bold,
                        fontSize = 11.5.sp,
                        color = tok.amber.text,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    CielStatePill(label = "${ledger.pending.size} pending", tone = tok.amber)
                }
            }
        }

        // Luminous Sky Azure Command Deck (Security | Fuel | Relay live status)
        val deckShape = RoundedCornerShape(CielRadii.HeroCard)
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .shadow(
                    elevation = if (tok.isDark) 16.dp else 12.dp,
                    shape = deckShape,
                    spotColor = if (tok.isDark) Color(0xCC020610) else Color(0x52183EA8),
                )
                .clip(deckShape)
                .background(
                    Brush.linearGradient(
                        listOf(deck.gradientStart, deck.gradientMid, deck.gradientEnd),
                    ),
                )
                .border(
                    width = if (isFuelCut || parkWatchGeofence != null) 1.5.dp else 1.dp,
                    color = when {
                        isFuelCut -> tok.crimson.solid.copy(alpha = 0.68f)
                        parkWatchGeofence != null -> tok.amber.solid.copy(alpha = 0.58f)
                        else -> deck.border
                    },
                    shape = deckShape,
                )
                .padding(13.dp),
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                // Carved pill segmented switch on Sky Azure deck
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(CielRadii.Pill))
                        .background(Color(0x47060F24))
                        .padding(4.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    GarageDeckMode.entries.forEach { mode ->
                        val active = deckMode == mode
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(34.dp)
                                .clip(RoundedCornerShape(CielRadii.Pill))
                                .background(if (active) Color.White else Color.Transparent)
                                .clickable(
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null,
                                    role = Role.Tab,
                                    onClick = { deckMode = mode },
                                ),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = mode.label,
                                fontFamily = GeistFontFamily,
                                fontWeight = FontWeight.Bold,
                                fontSize = 12.sp,
                                color = if (active) Color(0xFF163B9A) else deck.onDeckMuted,
                                maxLines = 1,
                            )
                        }
                    }
                }

                Spacer(Modifier.height(13.dp))

                when (deckMode) {
                    GarageDeckMode.SECURITY -> {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = if (parkWatchGeofence != null) {
                                    "Park Watch Armed"
                                } else {
                                    "Park Watch Disarmed"
                                },
                                fontFamily = GeistFontFamily,
                                fontWeight = FontWeight.Bold,
                                fontSize = 13.5.sp,
                                color = deck.onDeck,
                            )
                            Text(
                                text = parkWatchGeofence?.name?.takeIf { it.isNotBlank() } ?: "No active ring",
                                fontFamily = GeistFontFamily,
                                fontWeight = FontWeight.Medium,
                                fontSize = 11.5.sp,
                                color = deck.onDeckMuted,
                            )
                        }
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = if (parkWatchGeofence != null) {
                                "Exit perimeter synced with Traccar server."
                            } else {
                                "Park Watch geofence controls sync in Phase 2."
                            },
                            fontFamily = GeistFontFamily,
                            fontSize = 11.5.sp,
                            color = deck.onDeckSubtle,
                        )
                    }

                    GarageDeckMode.FUEL -> {
                        val avgKml = ledger.entries.mapNotNull { it.kmPerLiter }.takeIf { it.isNotEmpty() }?.average()
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = avgKml?.let { "%.1f km/L avg".format(it) }
                                    ?: preset?.let { "%.1f km/L spec".format(it.avgKmPerL) }
                                    ?: "Fuel Ledger",
                                style = MaterialTheme.typography.titleSmall.tabularNums(),
                                color = deck.onDeck,
                            )
                            Text(
                                text = "${ledger.entries.size} logged · ${ledger.pending.size} pending",
                                style = MaterialTheme.typography.labelMedium.tabularNums(),
                                color = deck.onDeckMuted,
                            )
                        }
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = preset?.let { "Tank capacity %.1f L · synced via device attributes.".format(it.tankLiters) }
                                ?: "Fuel history synced from Traccar.",
                            fontFamily = GeistFontFamily,
                            fontSize = 11.5.sp,
                            color = deck.onDeckSubtle,
                        )
                    }

                    GarageDeckMode.RELAY -> {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(7.dp)
                                        .clip(CircleShape)
                                        .background(if (isFuelCut) Color(0xFFFCA5A5) else deck.onDeckSuccess),
                                )
                                Text(
                                    text = if (isFuelCut) "Fuel Relay Open (Cut)" else "Fuel Relay Closed (Normal)",
                                    fontFamily = GeistFontFamily,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 13.5.sp,
                                    color = deck.onDeck,
                                )
                            }
                            Text(
                                text = trackerProfile.protocol.uppercase(),
                                fontFamily = GeistFontFamily,
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 11.5.sp,
                                color = deck.onDeckMuted,
                            )
                        }
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = "Biometric relay cut & restore unlock in Phase 2.",
                            fontFamily = GeistFontFamily,
                            fontSize = 11.5.sp,
                            color = deck.onDeckSubtle,
                        )
                    }
                }
            }
        }

        // Diagnostics & Telemetry Card (extended metrics moved out of map hero)
        CielDeckCard(cornerRadius = CielRadii.SectionCard) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "DIAGNOSTICS & TELEMETRY",
                    fontFamily = GeistFontFamily,
                    fontWeight = FontWeight.Bold,
                    fontSize = 11.sp,
                    letterSpacing = 0.4.sp,
                    color = tok.text.tertiary,
                )
                Text(
                    text = buildString {
                        if (isPowerCut) {
                            append(
                                batteryPct?.let { "Unplugged (${it.roundToInt()}%) · " }
                                    ?: "Unplugged · ",
                            )
                        } else {
                            voltageVal?.let { append("%.1f V · ".format(it)) }
                        }
                        append(if (ignition == true) "ACC On" else "ACC Off")
                    },
                    style = MaterialTheme.typography.labelMedium.tabularNums(),
                    color = if (isPowerCut) tok.crimson.text else tok.text.secondary,
                )
            }
            Spacer(Modifier.height(10.dp))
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
                        value = if (liveState == VehicleLiveState.MOVING && pos != null) {
                            TelemetryFormatter.formatCoursePill(pos.course)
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
                TelemetryWellCell(
                    label = "Battery Health",
                    value = formatBatterySub(
                        voltageVal = voltageVal,
                        ignition = ignition,
                        backupPct = batteryPct,
                        isPowerCut = isPowerCut,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }

        // Synced Refuel Ledger Card
        if (ledger.entries.isNotEmpty()) {
            CielDeckCard(cornerRadius = CielRadii.SectionCard) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "REFUEL LEDGER",
                        fontFamily = GeistFontFamily,
                        fontWeight = FontWeight.Bold,
                        fontSize = 11.sp,
                        letterSpacing = 0.4.sp,
                        color = tok.text.tertiary,
                    )
                    Text(
                        text = "${ledger.entries.size} entries",
                        style = MaterialTheme.typography.labelMedium.tabularNums(),
                        color = tok.text.secondary,
                    )
                }
                Spacer(Modifier.height(6.dp))
                ledger.entries.take(5).forEachIndexed { idx, entry ->
                    if (idx > 0) {
                        HorizontalDivider(thickness = 0.5.dp, color = tok.surface.hairline)
                    }
                    val dateLabel = parseIsoEpochMs(entry.loggedAt)?.let {
                        Instant.ofEpochMilli(it).atZone(ZoneId.systemDefault()).format(LEDGER_DATE_FMT)
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 9.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = entry.stationName,
                                fontFamily = GeistFontFamily,
                                fontWeight = FontWeight.Bold,
                                fontSize = 13.sp,
                                color = tok.text.primary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            val sub = buildString {
                                if (!dateLabel.isNullOrBlank()) append("$dateLabel · ")
                                append("%.1f L".format(entry.liters))
                                entry.totalPkr?.let { append(" · Rs ${it.roundToInt()}") }
                            }
                            Text(
                                text = sub,
                                style = MaterialTheme.typography.bodySmall.tabularNums(),
                                fontSize = 11.sp,
                                color = tok.text.tertiary,
                            )
                        }
                        entry.kmPerLiter?.takeIf { it > 0.0 }?.let { kml ->
                            Surface(
                                shape = RoundedCornerShape(CielRadii.Pill),
                                color = tok.accent.soft,
                            ) {
                                Text(
                                    text = "%.1f km/L".format(kml),
                                    style = MaterialTheme.typography.labelMedium.tabularNums(),
                                    fontWeight = FontWeight.ExtraBold,
                                    fontSize = 11.sp,
                                    color = tok.accent.text,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                )
                            }
                        }
                    }
                }
            }
        }

        // Display & Account Card
        CielDeckCard(cornerRadius = CielRadii.SectionCard) {
            Text(
                text = "DISPLAY & ACCOUNT",
                fontFamily = GeistFontFamily,
                fontWeight = FontWeight.Bold,
                fontSize = 11.sp,
                letterSpacing = 0.4.sp,
                color = tok.text.tertiary,
            )
            Spacer(Modifier.height(8.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Reduce Blur Effects",
                        style = MaterialTheme.typography.titleSmall,
                        color = tok.text.primary,
                    )
                    Text(
                        text = "Use crisp opaque chrome instead of frosted backdrop blur.",
                        style = MaterialTheme.typography.bodySmall,
                        color = tok.text.secondary,
                    )
                }
                Switch(
                    checked = state.reduceBlur,
                    onCheckedChange = { onToggleReduceBlur() },
                    colors = SwitchDefaults.colors(
                        checkedThumbColor = tok.accent.onSolid,
                        checkedTrackColor = tok.accent.solid,
                    ),
                )
            }
            Spacer(Modifier.height(10.dp))
            HorizontalDivider(thickness = 0.5.dp, color = tok.surface.hairline)
            Spacer(Modifier.height(10.dp))
            Text(
                text = state.user?.email ?: "Signed in",
                style = MaterialTheme.typography.titleSmall,
                color = tok.text.primary,
            )
            Spacer(Modifier.height(2.dp))
            Text(
                text = "Server: ${state.serverUrl}",
                style = MaterialTheme.typography.bodySmall,
                color = tok.text.secondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Spacer(Modifier.height(12.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                CielPrimaryButton(
                    label = "Design Showcase",
                    onClick = onOpenShowcase,
                    modifier = Modifier.weight(1f),
                )
                Surface(
                    onClick = onSignOut,
                    shape = RoundedCornerShape(CielRadii.Pill),
                    color = tok.crimson.soft,
                    border = androidx.compose.foundation.BorderStroke(1.dp, tok.crimson.border),
                    modifier = Modifier.height(48.dp),
                ) {
                    Box(
                        modifier = Modifier.padding(horizontal = 18.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = "Sign Out",
                            fontFamily = GeistFontFamily,
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 13.5.sp,
                            color = tok.crimson.text,
                        )
                    }
                }
            }
        }
    }
}
