package app.ciel.drive.feature.map

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.Layers
import androidx.compose.material.icons.rounded.LightMode
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.ciel.drive.core.data.FleetUiState
import app.ciel.drive.core.design.Ciel
import app.ciel.drive.core.design.CielRadii
import app.ciel.drive.core.design.CielVehicleCutout
import app.ciel.drive.core.design.GeistFontFamily
import app.ciel.drive.core.design.cielFrostedChrome
import app.ciel.drive.core.design.tabularNums
import app.ciel.drive.core.domain.TelemetryFormatter
import app.ciel.drive.core.domain.VehicleCatalog
import app.ciel.drive.core.domain.VehicleLiveState
import app.ciel.drive.core.domain.getDoorOpen
import app.ciel.drive.core.network.TraccarDevice
import app.ciel.drive.core.network.TraccarPosition
import app.ciel.drive.core.network.TraccarUser
import app.ciel.drive.core.network.bool
import app.ciel.drive.core.network.dbl
import app.ciel.drive.core.network.lng
import app.ciel.drive.core.network.str
import app.ciel.drive.core.network.vehicleModelPrefForDevice
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource
import kotlin.math.roundToInt

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MapScreen(
    state: FleetUiState,
    isDark: Boolean,
    bottomNavClearance: Dp,
    hazeState: HazeState,
    onSelectDevice: (Long) -> Unit,
    onSetFollowMode: (Boolean) -> Unit,
    onSelectMapStyle: (String) -> Unit,
    onToggleAutoNightMap: () -> Unit,
    onToggleTheme: () -> Unit,
    onToggleReduceBlur: () -> Unit,
    onRefreshNow: () -> Unit,
    onOpenTrips: () -> Unit,
    onOpenGarage: () -> Unit,
    onOpenShowcase: () -> Unit,
    onSignOut: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val tok = Ciel.tokens
    val context = LocalContext.current
    val density = LocalDensity.current

    var detent by remember { mutableStateOf(SheetDetent.DEFAULT) }
    var stageHeightPx by remember { mutableIntStateOf(0) }
    var showVehiclePicker by remember { mutableStateOf(false) }
    var showEventsSheet by remember { mutableStateOf(false) }
    var showDetailsSheet by remember { mutableStateOf(false) }
    var showStyleMenu by remember { mutableStateOf(false) }
    var showOverflowMenu by remember { mutableStateOf(false) }

    val activeDevice = state.activeDevice
    val activePos = state.activePosition
    val topBarPx = with(density) { 96.dp.roundToPx() }
    val mistLeadPx = with(density) { 44.dp.roundToPx() }

    val activePreset = remember(activeDevice?.id, activeDevice?.name, activeDevice?.attributes, state.user) {
        activeDevice?.let { dev ->
            VehicleCatalog.resolveVehiclePreset(
                deviceName = dev.name,
                deviceModelAttr = dev.attributes.str("vehicleModel"),
                userModelPref = state.user?.vehicleModelPrefForDevice(dev.id),
                userKey = listOfNotNull(state.user?.email, state.user?.name).joinToString(" "),
            )
        }
    }

    Box(modifier = modifier.fillMaxSize()) {
        // Full-bleed MapLibre Native host — Haze source (strict sibling of all frosted chrome)
        MapLibreHost(
            devices = state.devices,
            positions = state.positions,
            selectedDeviceId = activeDevice?.id,
            liveTrail = activeDevice?.id?.let { state.liveTrailByDevice[it] }.orEmpty(),
            followMode = state.followMode,
            mapStyleId = state.mapStyleId,
            isDark = isDark,
            autoNightMap = state.autoNightMap,
            bottomPaddingPx = (stageHeightPx - mistLeadPx).coerceAtLeast(0),
            topPaddingPx = topBarPx,
            onSelectDevice = { id ->
                onSelectDevice(id)
                onSetFollowMode(true)
            },
            onUserPan = { onSetFollowMode(false) },
            modifier = Modifier
                .fillMaxSize()
                .hazeSource(hazeState),
        )

        // Subtle top status-bar edge scrim so clock/icons stay legible over bright tiles
        Box(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .height(98.dp)
                .background(
                    Brush.verticalGradient(
                        0f to tok.surface.headerEdgeFade,
                        0.55f to tok.surface.headerEdgeFade.copy(alpha = 0.28f),
                        1f to Color.Transparent,
                    ),
                ),
        )

        // Top Floating Frosted Chrome: Vehicle Selector Pill + Grouped Action Cluster
        Row(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            // Frosted Vehicle Selector Pill with mini studio cutout thumb
            Row(
                modifier = Modifier
                    .widthIn(max = 228.dp)
                    .height(44.dp)
                    .cielFrostedChrome(
                        hazeState = hazeState,
                        shape = RoundedCornerShape(CielRadii.Pill),
                        strong = true,
                    )
                    .clickable(role = Role.Button) { showVehiclePicker = true }
                    .padding(start = 6.dp, end = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Box(
                    modifier = Modifier
                        .width(34.dp)
                        .height(24.dp)
                        .clip(RoundedCornerShape(CielRadii.Pill))
                        .background(tok.surface.well),
                    contentAlignment = Alignment.Center,
                ) {
                    CielVehicleCutout(
                        preset = activePreset,
                        contentDescription = "",
                        showGroundingShadow = false,
                        modifier = Modifier
                            .width(32.dp)
                            .height(20.dp),
                    )
                }

                val dotColor = when (state.socketConnected) {
                    true -> tok.emerald.solid
                    false -> tok.crimson.solid
                    null -> tok.amber.solid
                }
                Box(
                    modifier = Modifier
                        .size(7.dp)
                        .clip(CircleShape)
                        .background(dotColor),
                )
                Text(
                    text = activeDevice?.name ?: "Select Vehicle",
                    fontFamily = GeistFontFamily,
                    fontWeight = FontWeight.Bold,
                    fontSize = 13.5.sp,
                    letterSpacing = (-0.2).sp,
                    color = tok.text.primary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                Icon(
                    imageVector = Icons.Rounded.KeyboardArrowDown,
                    contentDescription = "Switch vehicle",
                    tint = tok.text.tertiary,
                    modifier = Modifier.size(16.dp),
                )
            }

            // Grouped Frosted Action Cluster (Layers · Theme · Overflow)
            Row(
                modifier = Modifier
                    .height(44.dp)
                    .cielFrostedChrome(
                        hazeState = hazeState,
                        shape = RoundedCornerShape(CielRadii.Pill),
                        strong = true,
                    )
                    .padding(horizontal = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Box {
                    TopClusterButton(
                        icon = Icons.Rounded.Layers,
                        contentDescription = "Map style",
                        active = state.mapStyleId != "googleRoad",
                        onClick = { showStyleMenu = true },
                    )
                    DropdownMenu(
                        expanded = showStyleMenu,
                        onDismissRequest = { showStyleMenu = false },
                        containerColor = tok.surface.deck,
                    ) {
                        MapStyleOption.entries.forEach { option ->
                            val selected = option.id == state.mapStyleId
                            DropdownMenuItem(
                                text = {
                                    Text(
                                        text = option.label,
                                        fontFamily = GeistFontFamily,
                                        fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                        color = if (selected) tok.accent.text else tok.text.primary,
                                    )
                                },
                                onClick = {
                                    onSelectMapStyle(option.id)
                                    showStyleMenu = false
                                },
                            )
                        }
                        DropdownMenuItem(
                            text = {
                                Text(
                                    text = if (state.autoNightMap) "Auto Night Map: On" else "Auto Night Map: Off",
                                    fontFamily = GeistFontFamily,
                                    color = tok.text.secondary,
                                )
                            },
                            onClick = {
                                onToggleAutoNightMap()
                                showStyleMenu = false
                            },
                        )
                    }
                }

                TopClusterButton(
                    icon = if (isDark) Icons.Rounded.LightMode else Icons.Rounded.DarkMode,
                    contentDescription = if (isDark) "Switch to Light Mode" else "Switch to Dark Mode",
                    onClick = onToggleTheme,
                )

                Box {
                    TopClusterButton(
                        icon = Icons.Rounded.MoreVert,
                        contentDescription = "More options",
                        onClick = { showOverflowMenu = true },
                    )
                    DropdownMenu(
                        expanded = showOverflowMenu,
                        onDismissRequest = { showOverflowMenu = false },
                        containerColor = tok.surface.deck,
                    ) {
                        DropdownMenuItem(
                            leadingIcon = {
                                Icon(Icons.Rounded.Refresh, null, tint = tok.accent.text)
                            },
                            text = { Text("Refresh Fleet", fontFamily = GeistFontFamily, color = tok.text.primary) },
                            onClick = {
                                showOverflowMenu = false
                                onRefreshNow()
                            },
                        )
                        DropdownMenuItem(
                            text = {
                                Text(
                                    text = if (state.reduceBlur) "Frosted Blur: Reduced" else "Frosted Blur: On",
                                    fontFamily = GeistFontFamily,
                                    color = tok.text.primary,
                                )
                            },
                            onClick = {
                                showOverflowMenu = false
                                onToggleReduceBlur()
                            },
                        )
                        DropdownMenuItem(
                            text = { Text("Design Showcase", fontFamily = GeistFontFamily, color = tok.text.secondary) },
                            onClick = {
                                showOverflowMenu = false
                                onOpenShowcase()
                            },
                        )
                        DropdownMenuItem(
                            text = { Text("Sign Out", fontFamily = GeistFontFamily, color = tok.crimson.text) },
                            onClick = {
                                showOverflowMenu = false
                                onSignOut()
                            },
                        )
                    }
                }
            }
        }

        // Bottom Horizon Deck Stage (mist smoothly underpins both hero + floating nav)
        if (activeDevice != null) {
            StatusSheet(
                device = activeDevice,
                position = activePos,
                user = state.user,
                geofences = state.geofences,
                todayTrips = state.todayTripsByDevice[activeDevice.id].orEmpty(),
                todayDistanceKm = state.todayDistanceKmByDevice[activeDevice.id],
                detent = detent,
                bottomNavClearance = bottomNavClearance,
                hazeState = hazeState,
                onDetentChange = { detent = it },
                onHeightPxChanged = { stageHeightPx = it },
                onNavigate = { lat, lon, label -> openNavigation(context, lat, lon, label) },
                onShareLocation = { lat, lon, label, address ->
                    shareLocationIntent(context, lat, lon, label, address)
                },
                onOpenEvents = { showEventsSheet = true },
                onOpenTrips = onOpenTrips,
                onOpenGarage = onOpenGarage,
                onOpenDetails = { showDetailsSheet = true },
                modifier = Modifier.align(Alignment.BottomCenter),
            )
        }
    }

    if (showVehiclePicker) {
        ModalBottomSheet(
            onDismissRequest = { showVehiclePicker = false },
            shape = RoundedCornerShape(topStart = CielRadii.HeroDeck, topEnd = CielRadii.HeroDeck),
            containerColor = tok.surface.deck,
            contentColor = tok.text.primary,
        ) {
            VehiclePickerSheetContent(
                devices = state.devices.values.sortedBy { it.id },
                positions = state.positions,
                user = state.user,
                selectedId = activeDevice?.id,
                onSelect = { id ->
                    onSelectDevice(id)
                    onSetFollowMode(true)
                    showVehiclePicker = false
                },
            )
        }
    }

    if (showEventsSheet) {
        EventsSheet(
            events = state.events,
            devices = state.devices,
            geofences = state.geofences,
            onSelectDevice = { id ->
                onSelectDevice(id)
                onSetFollowMode(true)
            },
            onDismiss = { showEventsSheet = false },
        )
    }

    if (showDetailsSheet && activeDevice != null) {
        TelemetryDetailsSheet(
            device = activeDevice,
            position = activePos,
            todayTrips = state.todayTripsByDevice[activeDevice.id].orEmpty(),
            todayDistanceKm = state.todayDistanceKmByDevice[activeDevice.id],
            onOpenGarage = onOpenGarage,
            onDismiss = { showDetailsSheet = false },
        )
    }
}

@Composable
private fun TopClusterButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    contentDescription: String,
    onClick: () -> Unit,
    active: Boolean = false,
) {
    val tok = Ciel.tokens
    Box(
        modifier = Modifier
            .size(36.dp)
            .clip(CircleShape)
            .background(if (active) tok.accent.soft else Color.Transparent)
            .clickable(role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDescription,
            tint = if (active) tok.accent.solid else tok.text.primary,
            modifier = Modifier.size(18.dp),
        )
    }
}

@Composable
private fun VehiclePickerSheetContent(
    devices: List<TraccarDevice>,
    positions: Map<Long, TraccarPosition>,
    user: TraccarUser?,
    selectedId: Long?,
    onSelect: (Long) -> Unit,
) {
    val tok = Ciel.tokens
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp)
            .padding(bottom = 24.dp),
    ) {
        Text(
            text = "Select Vehicle",
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.ExtraBold,
            color = tok.text.primary,
        )
        Spacer(Modifier.height(12.dp))
        LazyColumn(
            verticalArrangement = Arrangement.spacedBy(6.dp),
            contentPadding = PaddingValues(bottom = 8.dp),
        ) {
            items(devices, key = { it.id }) { dev ->
                val isSelected = dev.id == selectedId
                val pos = positions[dev.id]
                val attrs = pos?.attributes
                val statusMask = attrs?.lng("status")
                val isFuelCut = TelemetryFormatter.isFuelCutPosition(
                    protocol = pos?.protocol,
                    blockedAttr = attrs?.bool("blocked"),
                    statusBitmask = statusMask,
                    statusText = attrs?.str("Status"),
                )
                val speedKmh = TelemetryFormatter.knotsToKmh(pos?.speed ?: 0.0)
                val liveState = TelemetryFormatter.resolveVehicleLiveState(
                    deviceStatus = dev.status,
                    ignition = attrs?.bool("ignition"),
                    speedKmh = speedKmh,
                    isFuelCut = isFuelCut,
                    isDoorOpen = getDoorOpen(pos?.protocol, attrs?.bool("door"), statusMask),
                )
                val voltageVal = attrs?.dbl("power") ?: attrs?.dbl("io7")?.let { it / 10.0 }
                val preset = remember(dev.id, dev.name, dev.attributes, user) {
                    VehicleCatalog.resolveVehiclePreset(
                        deviceName = dev.name,
                        deviceModelAttr = dev.attributes.str("vehicleModel"),
                        userModelPref = user?.vehicleModelPrefForDevice(dev.id),
                        userKey = listOfNotNull(user?.email, user?.name).joinToString(" "),
                    )
                }

                val dotColor = when (liveState) {
                    VehicleLiveState.MOVING -> tok.emerald.solid
                    VehicleLiveState.FUEL_CUT, VehicleLiveState.ACC_BRAKE -> tok.crimson.solid
                    VehicleLiveState.DOOR_OPEN -> tok.amber.solid
                    VehicleLiveState.OFFLINE -> tok.neutral.solid
                    VehicleLiveState.PARKED -> tok.accent.solid
                }

                val shape = RoundedCornerShape(18.dp)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(shape)
                        .background(if (isSelected) tok.accent.soft else Color.Transparent)
                        .then(
                            if (isSelected) Modifier.border(1.dp, tok.accent.border, shape)
                            else Modifier,
                        )
                        .clickable { onSelect(dev.id) }
                        .padding(horizontal = 11.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    CielVehicleCutout(
                        preset = preset,
                        contentDescription = dev.name,
                        showGroundingShadow = false,
                        modifier = Modifier
                            .width(64.dp)
                            .height(38.dp),
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = dev.name,
                            fontFamily = GeistFontFamily,
                            fontWeight = FontWeight.Bold,
                            fontSize = 14.sp,
                            letterSpacing = (-0.2).sp,
                            color = if (isSelected) tok.accent.text else tok.text.primary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        val sub = buildString {
                            if (liveState == VehicleLiveState.MOVING) {
                                append("Moving ${speedKmh.roundToInt()} km/h")
                            } else {
                                append(liveState.label)
                            }
                            voltageVal?.let { append(" · %.1f V".format(it)) }
                            pos?.address?.takeIf { it.isNotBlank() }?.let {
                                append(" · ${it.substringBefore(',')}")
                            }
                        }
                        Text(
                            text = sub,
                            style = MaterialTheme.typography.bodySmall.tabularNums(),
                            fontSize = 11.5.sp,
                            color = tok.text.tertiary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Box(
                        modifier = Modifier
                            .size(8.dp)
                            .clip(CircleShape)
                            .background(dotColor),
                    )
                }
            }
        }
    }
}

private fun openNavigation(context: Context, lat: Double, lon: Double, label: String) {
    val navUri = Uri.parse("google.navigation:q=$lat,$lon")
    val navIntent = Intent(Intent.ACTION_VIEW, navUri).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    if (navIntent.resolveActivity(context.packageManager) != null) {
        context.startActivity(navIntent)
        return
    }
    val geoUri = Uri.parse("geo:$lat,$lon?q=$lat,$lon(${Uri.encode(label)})")
    val geoIntent = Intent(Intent.ACTION_VIEW, geoUri).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    context.startActivity(geoIntent)
}

private fun shareLocationIntent(
    context: Context,
    lat: Double,
    lon: Double,
    label: String,
    address: String,
) {
    val mapsUrl = "https://maps.google.com/?q=$lat,$lon"
    val body = buildString {
        append(label)
        if (address.isNotBlank()) append(" · $address")
        append("\n$mapsUrl")
    }
    val intent = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_SUBJECT, "$label Location")
        putExtra(Intent.EXTRA_TEXT, body)
    }
    context.startActivity(Intent.createChooser(intent, "Share location"))
}
