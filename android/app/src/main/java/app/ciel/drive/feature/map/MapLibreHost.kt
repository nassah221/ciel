package app.ciel.drive.feature.map

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import app.ciel.drive.core.data.LatLonPoint
import app.ciel.drive.core.domain.MapZoomPolicy
import app.ciel.drive.core.domain.TelemetryFormatter
import app.ciel.drive.core.domain.getDoorOpen
import app.ciel.drive.core.network.TraccarDevice
import app.ciel.drive.core.network.TraccarPosition
import app.ciel.drive.core.network.bool
import app.ciel.drive.core.network.lng
import app.ciel.drive.core.network.str
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapLibreMapOptions
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.expressions.Expression.get
import org.maplibre.android.style.layers.LineLayer
import org.maplibre.android.style.layers.Property
import org.maplibre.android.style.layers.PropertyFactory.iconAllowOverlap
import org.maplibre.android.style.layers.PropertyFactory.iconIgnorePlacement
import org.maplibre.android.style.layers.PropertyFactory.iconImage
import org.maplibre.android.style.layers.PropertyFactory.iconRotate
import org.maplibre.android.style.layers.PropertyFactory.iconRotationAlignment
import org.maplibre.android.style.layers.PropertyFactory.lineCap
import org.maplibre.android.style.layers.PropertyFactory.lineColor
import org.maplibre.android.style.layers.PropertyFactory.lineJoin
import org.maplibre.android.style.layers.PropertyFactory.lineOpacity
import org.maplibre.android.style.layers.PropertyFactory.lineWidth
import org.maplibre.android.style.layers.PropertyFactory.textAllowOverlap
import org.maplibre.android.style.layers.PropertyFactory.textColor
import org.maplibre.android.style.layers.PropertyFactory.textField
import org.maplibre.android.style.layers.PropertyFactory.textHaloColor
import org.maplibre.android.style.layers.PropertyFactory.textHaloWidth
import org.maplibre.android.style.layers.PropertyFactory.textOffset
import org.maplibre.android.style.layers.PropertyFactory.textSize
import org.maplibre.android.style.layers.SymbolLayer
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.geojson.Feature
import org.maplibre.geojson.FeatureCollection
import org.maplibre.geojson.LineString
import org.maplibre.geojson.Point

private const val SRC_TRAIL = "ciel-trail-source"
private const val SRC_HEADING = "ciel-heading-source"
private const val SRC_VEHICLES = "ciel-vehicles-source"

private const val LAYER_TRAIL_CASING = "ciel-trail-casing-layer"
private const val LAYER_TRAIL = "ciel-trail-layer"
private const val LAYER_HEADING = "ciel-heading-layer"
private const val LAYER_VEHICLES = "ciel-vehicles-layer"

@Composable
fun MapLibreHost(
    devices: Map<Long, TraccarDevice>,
    positions: Map<Long, TraccarPosition>,
    selectedDeviceId: Long?,
    liveTrail: List<LatLonPoint>,
    followMode: Boolean,
    mapStyleId: String,
    isDark: Boolean,
    autoNightMap: Boolean,
    bottomPaddingPx: Int,
    topPaddingPx: Int,
    onSelectDevice: (Long) -> Unit,
    onUserPan: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    val mapView = remember {
        val options = MapLibreMapOptions.createFromAttributes(context).textureMode(true)
        MapView(context, options)
    }
    var mapInstance by remember { mutableStateOf<MapLibreMap?>(null) }
    var hasInitialCamera by remember { mutableStateOf(false) }
    var lastSelectedIdForCamera by remember { mutableStateOf<Long?>(null) }
    var prevFollowMode by remember { mutableStateOf(followMode) }

    val latestOnSelectDevice by rememberUpdatedState(onSelectDevice)
    val latestOnUserPan by rememberUpdatedState(onUserPan)
    val latestDevices by rememberUpdatedState(devices)
    val latestPositions by rememberUpdatedState(positions)
    val latestTrail by rememberUpdatedState(liveTrail)

    DisposableEffect(lifecycleOwner, mapView) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> mapView.onStart()
                Lifecycle.Event.ON_RESUME -> mapView.onResume()
                Lifecycle.Event.ON_PAUSE -> mapView.onPause()
                Lifecycle.Event.ON_STOP -> mapView.onStop()
                Lifecycle.Event.ON_DESTROY -> mapView.onDestroy()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            mapView.onDestroy()
        }
    }

    // Apply style whenever theme / map style / auto-night changes
    LaunchedEffect(mapInstance, mapStyleId, isDark, autoNightMap) {
        val map = mapInstance ?: return@LaunchedEffect
        val resolved = MapStyles.resolve(mapStyleId, isDark, autoNightMap)
        val builder = when (resolved) {
            is MapStyles.ResolvedStyle.Uri -> Style.Builder().fromUri(resolved.url)
            is MapStyles.ResolvedStyle.Json -> Style.Builder().fromJson(resolved.styleJson)
        }
        map.setStyle(builder) { style ->
            ensureOverlayLayers(context, style, isDark)
            pushGeoJsonUpdates(style, latestDevices.values, latestPositions, latestTrail)
        }
    }

    // Push live device/position/trail updates to the loaded style
    LaunchedEffect(mapInstance, devices, positions, liveTrail, isDark) {
        val style = mapInstance?.style ?: return@LaunchedEffect
        if (!style.isFullyLoaded) return@LaunchedEffect
        if (style.getSource(SRC_VEHICLES) == null) {
            ensureOverlayLayers(context, style, isDark)
        }
        pushGeoJsonUpdates(style, devices.values, positions, liveTrail)
    }

    // Keep camera padding synced with measured sheet + bottom nav height
    LaunchedEffect(mapInstance, bottomPaddingPx, topPaddingPx) {
        val map = mapInstance ?: return@LaunchedEffect
        map.moveCamera(
            CameraUpdateFactory.paddingTo(
                0.0,
                topPaddingPx.toDouble(),
                0.0,
                bottomPaddingPx.toDouble(),
            ),
        )
    }

    // Follow camera using MapZoomPolicy: open at z16 street context, never ratchet to z20
    val selectedPos = selectedDeviceId?.let { positions[it] }
    LaunchedEffect(
        mapInstance,
        followMode,
        selectedDeviceId,
        selectedPos?.latitude,
        selectedPos?.longitude,
    ) {
        val map = mapInstance ?: return@LaunchedEffect
        val pos = selectedPos ?: return@LaunchedEffect
        if (pos.latitude == 0.0 && pos.longitude == 0.0) {
            prevFollowMode = followMode
            return@LaunchedEffect
        }

        val followJustReengaged = !prevFollowMode && followMode
        prevFollowMode = followMode

        if (!followMode && hasInitialCamera && lastSelectedIdForCamera == selectedDeviceId) {
            return@LaunchedEffect
        }

        val isSwitch = lastSelectedIdForCamera != selectedDeviceId
        val targetZoom = when {
            !hasInitialCamera || isSwitch -> MapZoomPolicy.MAP_ZOOM_CONTEXT
            followJustReengaged -> MapZoomPolicy.followZoom(map.cameraPosition.zoom).coerceAtLeast(15.0)
            else -> MapZoomPolicy.followZoom(map.cameraPosition.zoom)
        }

        val cameraPos = CameraPosition.Builder()
            .target(LatLng(pos.latitude, pos.longitude))
            .zoom(targetZoom)
            .padding(0.0, topPaddingPx.toDouble(), 0.0, bottomPaddingPx.toDouble())
            .build()

        if (!hasInitialCamera) {
            map.moveCamera(CameraUpdateFactory.newCameraPosition(cameraPos))
            hasInitialCamera = true
        } else {
            map.easeCamera(CameraUpdateFactory.newCameraPosition(cameraPos), 550)
        }
        lastSelectedIdForCamera = selectedDeviceId
    }

    AndroidView(
        modifier = modifier,
        factory = {
            mapView.getMapAsync { map ->
                map.uiSettings.isCompassEnabled = false
                map.uiSettings.isLogoEnabled = false
                map.uiSettings.isAttributionEnabled = false
                map.setMinZoomPreference(MapZoomPolicy.MAP_ZOOM_MIN)
                map.setMaxZoomPreference(MapZoomPolicy.MAP_ZOOM_MAX)

                // Default opening camera (Karachi) before first position arrives
                map.moveCamera(
                    CameraUpdateFactory.newLatLngZoom(
                        LatLng(24.8607, 67.0011),
                        MapZoomPolicy.MAP_ZOOM_CONTEXT,
                    ),
                )

                map.addOnCameraMoveStartedListener { reason ->
                    if (reason == MapLibreMap.OnCameraMoveStartedListener.REASON_API_GESTURE) {
                        latestOnUserPan()
                    }
                }

                map.addOnMapClickListener { latLng ->
                    val screenPt = map.projection.toScreenLocation(latLng)
                    val hits = map.queryRenderedFeatures(screenPt, LAYER_VEHICLES)
                    val tappedId = hits.firstOrNull()?.getNumberProperty("deviceId")?.toLong()
                    if (tappedId != null) {
                        latestOnSelectDevice(tappedId)
                        true
                    } else {
                        false
                    }
                }

                mapInstance = map
            }
            mapView
        },
    )
}

private fun ensureOverlayLayers(
    context: android.content.Context,
    style: Style,
    isDark: Boolean,
) {
    MapMarkerBitmaps.buildAll(context, isDark).forEach { (id, bmp) ->
        if (style.getImage(id) == null) {
            style.addImage(id, bmp)
        }
    }

    if (style.getSource(SRC_TRAIL) == null) {
        style.addSource(GeoJsonSource(SRC_TRAIL))
    }
    if (style.getSource(SRC_HEADING) == null) {
        style.addSource(GeoJsonSource(SRC_HEADING))
    }
    if (style.getSource(SRC_VEHICLES) == null) {
        style.addSource(GeoJsonSource(SRC_VEHICLES))
    }

    if (style.getLayer(LAYER_TRAIL_CASING) == null) {
        style.addLayer(
            LineLayer(LAYER_TRAIL_CASING, SRC_TRAIL).withProperties(
                lineColor("#0B111E"),
                lineWidth(7.5f),
                lineOpacity(0.45f),
                lineCap(Property.LINE_CAP_ROUND),
                lineJoin(Property.LINE_JOIN_ROUND),
            ),
        )
    }

    if (style.getLayer(LAYER_TRAIL) == null) {
        style.addLayer(
            LineLayer(LAYER_TRAIL, SRC_TRAIL).withProperties(
                lineColor(if (isDark) "#60A5FA" else "#2563EB"),
                lineWidth(4.5f),
                lineOpacity(0.90f),
                lineCap(Property.LINE_CAP_ROUND),
                lineJoin(Property.LINE_JOIN_ROUND),
            ),
        )
    }

    if (style.getLayer(LAYER_HEADING) == null) {
        style.addLayer(
            SymbolLayer(LAYER_HEADING, SRC_HEADING).withProperties(
                iconImage(MapMarkerBitmaps.ICON_HEADING),
                iconRotate(get("course")),
                iconRotationAlignment(Property.ICON_ROTATION_ALIGNMENT_MAP),
                iconAllowOverlap(true),
                iconIgnorePlacement(true),
            ),
        )
    }

    if (style.getLayer(LAYER_VEHICLES) == null) {
        style.addLayer(
            SymbolLayer(LAYER_VEHICLES, SRC_VEHICLES).withProperties(
                iconImage(get("icon")),
                iconAllowOverlap(true),
                iconIgnorePlacement(true),
                textField(get("name")),
                textSize(12f),
                textOffset(arrayOf(0f, 1.65f)),
                textColor(if (isDark) "#F4F8FF" else "#0B111E"),
                textHaloColor(if (isDark) "#0C1322" else "#FFFFFF"),
                textHaloWidth(1.4f),
                textAllowOverlap(false),
            ),
        )
    }
}

private fun pushGeoJsonUpdates(
    style: Style,
    devices: Collection<TraccarDevice>,
    positions: Map<Long, TraccarPosition>,
    liveTrail: List<LatLonPoint>,
) {
    val trailSource = style.getSourceAs<GeoJsonSource>(SRC_TRAIL)
    if (trailSource != null) {
        if (liveTrail.size >= 2) {
            val pts = liveTrail.map { Point.fromLngLat(it.longitude, it.latitude) }
            trailSource.setGeoJson(FeatureCollection.fromFeature(Feature.fromGeometry(LineString.fromLngLats(pts))))
        } else {
            trailSource.setGeoJson(FeatureCollection.fromFeatures(emptyList()))
        }
    }

    val vehicleFeatures = mutableListOf<Feature>()
    val headingFeatures = mutableListOf<Feature>()

    devices.forEach { device ->
        val pos = positions[device.id] ?: return@forEach
        if (pos.latitude == 0.0 && pos.longitude == 0.0) return@forEach

        val attrs = pos.attributes
        val statusBitmask = attrs.lng("status")
        val isFuelCut = TelemetryFormatter.isFuelCutPosition(
            protocol = pos.protocol,
            blockedAttr = attrs.bool("blocked"),
            statusBitmask = statusBitmask,
            statusText = attrs.str("Status"),
        )
        val doorOpen = getDoorOpen(pos.protocol, attrs.bool("door"), statusBitmask)
        val speedKmh = TelemetryFormatter.knotsToKmh(pos.speed)
        val liveState = TelemetryFormatter.resolveVehicleLiveState(
            deviceStatus = device.status,
            ignition = attrs.bool("ignition"),
            speedKmh = speedKmh,
            isFuelCut = isFuelCut,
            isDoorOpen = doorOpen,
        )

        val pt = Point.fromLngLat(pos.longitude, pos.latitude)
        val feature = Feature.fromGeometry(pt).apply {
            addNumberProperty("deviceId", device.id)
            addStringProperty("name", device.name)
            addStringProperty("icon", MapMarkerBitmaps.iconIdForState(liveState))
        }
        vehicleFeatures += feature

        if (speedKmh > 1.5 || pos.course > 0.0) {
            headingFeatures += Feature.fromGeometry(pt).apply {
                addNumberProperty("course", pos.course)
            }
        }
    }

    style.getSourceAs<GeoJsonSource>(SRC_VEHICLES)
        ?.setGeoJson(FeatureCollection.fromFeatures(vehicleFeatures))
    style.getSourceAs<GeoJsonSource>(SRC_HEADING)
        ?.setGeoJson(FeatureCollection.fromFeatures(headingFeatures))
}
