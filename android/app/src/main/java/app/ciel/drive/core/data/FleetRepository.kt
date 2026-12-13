package app.ciel.drive.core.data

import app.ciel.drive.core.db.CielLocalDb
import app.ciel.drive.core.domain.EventRules
import app.ciel.drive.core.network.LoginResult
import app.ciel.drive.core.network.SessionStore
import app.ciel.drive.core.network.SocketPayload
import app.ciel.drive.core.network.ThemeModePref
import app.ciel.drive.core.network.TraccarClient
import app.ciel.drive.core.network.TraccarDevice
import app.ciel.drive.core.network.TraccarEvent
import app.ciel.drive.core.network.TraccarGeofence
import app.ciel.drive.core.network.TraccarJson
import app.ciel.drive.core.network.TraccarPosition
import app.ciel.drive.core.network.TraccarSummary
import app.ciel.drive.core.network.TraccarTrip
import app.ciel.drive.core.network.TraccarUser
import app.ciel.drive.core.network.UnauthorizedException
import app.ciel.drive.core.network.str
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.builtins.ListSerializer
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import kotlin.math.abs

enum class AuthStage {
    BOOTING,
    SIGNED_OUT,
    TOTP_REQUIRED,
    AUTHENTICATED,
}

data class LatLonPoint(
    val latitude: Double,
    val longitude: Double,
)

data class FleetUiState(
    val authStage: AuthStage = AuthStage.BOOTING,
    val serverUrl: String = "",
    val user: TraccarUser? = null,
    val devices: Map<Long, TraccarDevice> = emptyMap(),
    val positions: Map<Long, TraccarPosition> = emptyMap(),
    val geofences: Map<Long, TraccarGeofence> = emptyMap(),
    val events: List<TraccarEvent> = emptyList(),
    val todayTripsByDevice: Map<Long, List<TraccarTrip>> = emptyMap(),
    val todayDistanceKmByDevice: Map<Long, Double> = emptyMap(),
    val liveTrailByDevice: Map<Long, List<LatLonPoint>> = emptyMap(),
    val selectedDeviceId: Long? = null,
    val followMode: Boolean = true,
    val socketConnected: Boolean? = null,
    val isLoggingIn: Boolean = false,
    val authError: String? = null,
    val lastSyncError: String? = null,
    val mapStyleId: String = "googleRoad",
    val autoNightMap: Boolean = true,
    val themeMode: ThemeModePref = ThemeModePref.SYSTEM,
    val reduceBlur: Boolean = false,
) {
    val activeDevice: TraccarDevice?
        get() = selectedDeviceId?.let { devices[it] } ?: pickDefaultDevice(devices.values)

    val activePosition: TraccarPosition?
        get() = activeDevice?.let { positions[it.id] }

    companion object {
        fun pickDefaultDevice(items: Collection<TraccarDevice>): TraccarDevice? =
            items.firstOrNull { it.name.contains("my passo", ignoreCase = true) }
                ?: items.minByOrNull { it.id }
    }
}

class FleetRepository(
    private val sessionStore: SessionStore,
    private val localDb: CielLocalDb,
    private val client: TraccarClient,
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val _uiState = MutableStateFlow(
        FleetUiState(
            serverUrl = sessionStore.serverUrl,
            mapStyleId = sessionStore.mapStyleId,
            autoNightMap = sessionStore.autoNightMap,
            themeMode = sessionStore.themeMode,
            reduceBlur = sessionStore.reduceBlur,
        ),
    )
    val uiState: StateFlow<FleetUiState> = _uiState.asStateFlow()

    private var activeSocket: WebSocket? = null
    private var syncJob: Job? = null
    private var reconnectDelayMs = 2_000L

    init {
        hydrateFromOfflineCache()
    }

    private fun hydrateFromOfflineCache() {
        val token = sessionStore.getAuthToken()
        val cachedUser = sessionStore.getCachedUser()
        val server = sessionStore.serverUrl

        if (token.isNullOrBlank() || server.isBlank()) {
            _uiState.update {
                it.copy(
                    authStage = AuthStage.SIGNED_OUT,
                    serverUrl = server,
                )
            }
            return
        }

        val devicesMap = localDb.readDevices().associateBy { it.id }
        val positionsMap = localDb.readPositions().associateBy { it.deviceId }
        val geofencesMap = localDb.readGeofences().associateBy { it.id }
        val eventsList = localDb.readEvents()
        val savedSelected = sessionStore.selectedDeviceId?.takeIf { devicesMap.containsKey(it) }
            ?: FleetUiState.pickDefaultDevice(devicesMap.values)?.id

        val cachedTrips = savedSelected?.let { id ->
            mapOf(id to localDb.readKvList("today_trips_$id", ListSerializer(TraccarTrip.serializer())))
        } ?: emptyMap()
        val cachedSummary = savedSelected?.let { id ->
            val sum = localDb.readKvList("today_summary_$id", ListSerializer(TraccarSummary.serializer())).firstOrNull()
            if (sum != null) mapOf(id to (sum.distance / 1000.0)) else emptyMap()
        } ?: emptyMap()

        _uiState.update {
            it.copy(
                authStage = AuthStage.AUTHENTICATED,
                serverUrl = server,
                user = cachedUser,
                devices = devicesMap,
                positions = positionsMap,
                geofences = geofencesMap,
                events = eventsList,
                selectedDeviceId = savedSelected,
                todayTripsByDevice = cachedTrips,
                todayDistanceKmByDevice = cachedSummary,
            )
        }

        startSessionSync(server, token)
    }

    fun loginWithPassword(
        serverUrl: String,
        email: String,
        password: String,
        totpCode: String? = null,
    ) {
        val normalizedUrl = SessionStore.normalizeServerUrl(serverUrl)
        _uiState.update {
            it.copy(
                serverUrl = normalizedUrl,
                isLoggingIn = true,
                authError = null,
            )
        }

        scope.launch {
            when (val res = client.loginWithPassword(normalizedUrl, email, password, totpCode)) {
                is LoginResult.Success -> {
                    sessionStore.serverUrl = normalizedUrl
                    sessionStore.saveCachedUser(res.user)
                    res.sessionToken?.let { sessionStore.saveAuthToken(it) }
                    _uiState.update {
                        it.copy(
                            authStage = AuthStage.AUTHENTICATED,
                            user = res.user,
                            isLoggingIn = false,
                            authError = null,
                        )
                    }
                    startSessionSync(normalizedUrl, res.sessionToken)
                }

                LoginResult.TotpRequired -> {
                    _uiState.update {
                        it.copy(
                            authStage = AuthStage.TOTP_REQUIRED,
                            isLoggingIn = false,
                            authError = null,
                        )
                    }
                }

                LoginResult.InvalidCredentials -> {
                    _uiState.update {
                        it.copy(
                            isLoggingIn = false,
                            authError = "Incorrect email or password",
                        )
                    }
                }

                is LoginResult.Error -> {
                    _uiState.update {
                        it.copy(
                            isLoggingIn = false,
                            authError = res.message,
                        )
                    }
                }
            }
        }
    }

    fun signOut() {
        syncJob?.cancel()
        activeSocket?.close(1000, "logout")
        activeSocket = null
        val server = _uiState.value.serverUrl
        sessionStore.clearAuth()
        localDb.clearAll()
        scope.launch { client.logout(server) }
        _uiState.update {
            FleetUiState(
                authStage = AuthStage.SIGNED_OUT,
                serverUrl = server,
                mapStyleId = it.mapStyleId,
                autoNightMap = it.autoNightMap,
                themeMode = it.themeMode,
                reduceBlur = it.reduceBlur,
            )
        }
    }

    fun selectDevice(deviceId: Long, engageFollow: Boolean = true) {
        sessionStore.selectedDeviceId = deviceId
        _uiState.update {
            it.copy(
                selectedDeviceId = deviceId,
                followMode = engageFollow,
            )
        }
        val state = _uiState.value
        if (state.authStage == AuthStage.AUTHENTICATED && state.serverUrl.isNotBlank()) {
            scope.launch { refreshTodayForDevice(state.serverUrl, deviceId) }
        }
    }

    fun setFollowMode(enabled: Boolean) {
        _uiState.update { it.copy(followMode = enabled) }
    }

    fun setThemeMode(mode: ThemeModePref) {
        sessionStore.themeMode = mode
        _uiState.update { it.copy(themeMode = mode) }
    }

    fun setReduceBlur(enabled: Boolean) {
        sessionStore.reduceBlur = enabled
        _uiState.update { it.copy(reduceBlur = enabled) }
    }

    fun setMapStyle(styleId: String) {
        sessionStore.mapStyleId = styleId
        _uiState.update { it.copy(mapStyleId = styleId) }
    }

    fun setAutoNightMap(enabled: Boolean) {
        sessionStore.autoNightMap = enabled
        _uiState.update { it.copy(autoNightMap = enabled) }
    }

    fun refreshNow() {
        val server = _uiState.value.serverUrl
        if (_uiState.value.authStage != AuthStage.AUTHENTICATED || server.isBlank()) return
        scope.launch {
            runCatching {
                syncSnapshot(server)
                _uiState.value.selectedDeviceId?.let { refreshTodayForDevice(server, it) }
            }
        }
    }

    private fun startSessionSync(serverUrl: String, storedToken: String?) {
        syncJob?.cancel()
        reconnectDelayMs = 2_000L
        syncJob = scope.launch {
            if (!storedToken.isNullOrBlank()) {
                val authResult = client.loginWithToken(serverUrl, storedToken)
                authResult.onSuccess { freshUser ->
                    sessionStore.saveCachedUser(freshUser)
                    _uiState.update { it.copy(user = freshUser, lastSyncError = null) }
                }.onFailure { err ->
                    if (err is UnauthorizedException) {
                        handleUnauthorized()
                        return@launch
                    }
                }
            }

            runCatching { syncSnapshot(serverUrl) }.onFailure { err ->
                if (err is UnauthorizedException) {
                    handleUnauthorized()
                    return@launch
                }
                _uiState.update { it.copy(lastSyncError = err.message) }
            }

            _uiState.value.selectedDeviceId?.let { id ->
                runCatching { refreshTodayForDevice(serverUrl, id) }
            }

            connectSocket(serverUrl)
        }
    }

    private suspend fun syncSnapshot(serverUrl: String) {
        val devices = client.fetchDevices(serverUrl)
        val positions = client.fetchPositions(serverUrl)
        val geofences = runCatching { client.fetchGeofences(serverUrl) }.getOrDefault(emptyList())

        localDb.replaceDevices(devices)
        localDb.upsertPositions(positions)
        if (geofences.isNotEmpty()) localDb.replaceGeofences(geofences)

        val devicesMap = devices.associateBy { it.id }
        val positionsMap = positions.associateBy { it.deviceId }
        val geofencesMap = geofences.associateBy { it.id }

        _uiState.update { current ->
            val nextSelected = current.selectedDeviceId?.takeIf { devicesMap.containsKey(it) }
                ?: sessionStore.selectedDeviceId?.takeIf { devicesMap.containsKey(it) }
                ?: FleetUiState.pickDefaultDevice(devices)?.id
            if (nextSelected != null) sessionStore.selectedDeviceId = nextSelected
            current.copy(
                devices = devicesMap,
                positions = positionsMap,
                geofences = geofencesMap.ifEmpty { current.geofences },
                selectedDeviceId = nextSelected,
                lastSyncError = null,
            )
        }
    }

    private suspend fun refreshTodayForDevice(serverUrl: String, deviceId: Long) {
        val zoneId = _uiState.value.devices[deviceId]?.attributes?.str("timezone")
            ?.let { runCatching { ZoneId.of(it) }.getOrNull() }
            ?: ZoneId.of("Asia/Karachi")
        val now = ZonedDateTime.now(zoneId)
        val startOfDay = now.toLocalDate().atStartOfDay(zoneId)
        val fromIso = DateTimeFormatter.ISO_INSTANT.format(startOfDay.toInstant())
        val toIso = DateTimeFormatter.ISO_INSTANT.format(Instant.now())
        val eventsFromIso = DateTimeFormatter.ISO_INSTANT.format(Instant.now().minusSeconds(24 * 3600))

        val trips = runCatching { client.fetchTrips(serverUrl, deviceId, fromIso, toIso) }.getOrNull()
        val summaries = runCatching { client.fetchSummary(serverUrl, deviceId, fromIso, toIso) }.getOrNull()
        val recentEvents = runCatching { client.fetchEvents(serverUrl, deviceId, eventsFromIso, toIso) }.getOrNull()

        if (trips != null) {
            localDb.writeKvList("today_trips_$deviceId", trips, ListSerializer(TraccarTrip.serializer()))
        }
        if (summaries != null) {
            localDb.writeKvList("today_summary_$deviceId", summaries, ListSerializer(TraccarSummary.serializer()))
        }
        if (!recentEvents.isNullOrEmpty()) {
            val filtered = filterIncomingEvents(recentEvents, _uiState.value.geofences)
            localDb.upsertEvents(filtered)
        }

        _uiState.update { state ->
            val nextTrips = if (trips != null) {
                state.todayTripsByDevice + (deviceId to trips)
            } else {
                state.todayTripsByDevice
            }
            val nextDistKm = summaries?.firstOrNull()?.distance?.let { meters ->
                state.todayDistanceKmByDevice + (deviceId to (meters / 1000.0))
            } ?: trips?.sumOf { it.distance }?.let { meters ->
                state.todayDistanceKmByDevice + (deviceId to (meters / 1000.0))
            } ?: state.todayDistanceKmByDevice
            val nextEvents = if (!recentEvents.isNullOrEmpty()) {
                localDb.readEvents()
            } else {
                state.events
            }

            state.copy(
                todayTripsByDevice = nextTrips,
                todayDistanceKmByDevice = nextDistKm,
                events = nextEvents,
            )
        }
    }

    private fun connectSocket(serverUrl: String) {
        activeSocket?.close(1000, "reconnect")
        activeSocket = client.openWebSocket(
            serverUrl,
            object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) {
                    reconnectDelayMs = 2_000L
                    _uiState.update { it.copy(socketConnected = true, lastSyncError = null) }
                    webSocket.send("""{"logs":false}""")
                }

                override fun onMessage(webSocket: WebSocket, text: String) {
                    val payload = runCatching {
                        TraccarJson.decodeFromString(SocketPayload.serializer(), text)
                    }.getOrNull() ?: return
                    handleSocketPayload(payload)
                }

                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                    if (activeSocket !== webSocket) return
                    _uiState.update { it.copy(socketConnected = false) }
                    if (code != 4000 && code != 1000) {
                        scheduleReconnect(serverUrl)
                    }
                }

                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                    if (activeSocket !== webSocket) return
                    _uiState.update {
                        it.copy(
                            socketConnected = false,
                            lastSyncError = t.message,
                        )
                    }
                    if (response?.code == 401) {
                        scope.launch { handleUnauthorized() }
                    } else {
                        scheduleReconnect(serverUrl)
                    }
                }
            },
        )
    }

    private fun handleSocketPayload(payload: SocketPayload) {
        payload.devices?.let { localDb.upsertDevices(it) }
        payload.positions?.let { localDb.upsertPositions(it) }
        val filteredEvents = payload.events
            ?.let { filterIncomingEvents(it, _uiState.value.geofences) }
            .orEmpty()
        if (filteredEvents.isNotEmpty()) localDb.upsertEvents(filteredEvents)

        _uiState.update { current ->
            val nextDevices = if (payload.devices != null) {
                current.devices + payload.devices.associateBy { it.id }
            } else {
                current.devices
            }
            val nextPositions = if (payload.positions != null) {
                current.positions + payload.positions.associateBy { it.deviceId }
            } else {
                current.positions
            }
            val nextTrails = if (payload.positions != null) {
                val updated = current.liveTrailByDevice.toMutableMap()
                payload.positions.forEach { pos ->
                    if (pos.latitude != 0.0 || pos.longitude != 0.0) {
                        val existing = updated[pos.deviceId].orEmpty()
                        val last = existing.lastOrNull()
                        val movedEnough = last == null ||
                            abs(last.latitude - pos.latitude) > 0.00005 ||
                            abs(last.longitude - pos.longitude) > 0.00005
                        if (movedEnough) {
                            updated[pos.deviceId] = (existing + LatLonPoint(pos.latitude, pos.longitude)).takeLast(120)
                        }
                    }
                }
                updated
            } else {
                current.liveTrailByDevice
            }
            val nextEvents = if (filteredEvents.isNotEmpty()) {
                (filteredEvents + current.events)
                    .distinctBy { if (it.id > 0L) it.id else System.identityHashCode(it).toLong() }
                    .take(200)
            } else {
                current.events
            }

            current.copy(
                devices = nextDevices,
                positions = nextPositions,
                liveTrailByDevice = nextTrails,
                events = nextEvents,
            )
        }
    }

    private fun filterIncomingEvents(
        events: List<TraccarEvent>,
        geofences: Map<Long, TraccarGeofence>,
    ): List<TraccarEvent> = events.filter { ev ->
        val resText = ev.attributes.str("result")
        val msgText = ev.attributes.str("message")
        val gfKind = ev.geofenceId?.let { geofences[it]?.attributes?.str("kind") }
        !EventRules.isSilentConfigReadback(ev.type, resText, msgText) &&
            !EventRules.isSuppressedParkWatchEnter(ev.type, gfKind)
    }

    private fun scheduleReconnect(serverUrl: String) {
        val waitMs = reconnectDelayMs
        reconnectDelayMs = (reconnectDelayMs * 2).coerceAtMost(30_000L)
        scope.launch {
            runCatching { syncSnapshot(serverUrl) }.onFailure { err ->
                if (err is UnauthorizedException) {
                    handleUnauthorized()
                    return@launch
                }
            }
            delay(waitMs)
            if (_uiState.value.authStage == AuthStage.AUTHENTICATED) {
                connectSocket(serverUrl)
            }
        }
    }

    private fun handleUnauthorized() {
        syncJob?.cancel()
        activeSocket?.close(4000, "unauthorized")
        activeSocket = null
        sessionStore.clearAuth()
        _uiState.update {
            it.copy(
                authStage = AuthStage.SIGNED_OUT,
                socketConnected = false,
                authError = "Session expired — please sign in again",
            )
        }
    }
}
