package app.ciel.drive.core.network

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.longOrNull
import java.time.Instant

val TraccarJson: Json = Json {
    ignoreUnknownKeys = true
    isLenient = true
    coerceInputValues = true
}

@Serializable
data class TraccarUser(
    val id: Long,
    val name: String = "",
    val email: String = "",
    val administrator: Boolean = false,
    val attributes: JsonObject = JsonObject(emptyMap()),
)

@Serializable
data class TraccarDevice(
    val id: Long,
    val name: String,
    val uniqueId: String = "",
    val status: String = "unknown",
    val lastUpdate: String? = null,
    val positionId: Long? = null,
    val category: String? = null,
    val model: String? = null,
    val attributes: JsonObject = JsonObject(emptyMap()),
)

@Serializable
data class TraccarPosition(
    val id: Long = 0L,
    val deviceId: Long,
    val protocol: String? = null,
    val deviceTime: String? = null,
    val fixTime: String? = null,
    val serverTime: String? = null,
    val valid: Boolean = true,
    val latitude: Double = 0.0,
    val longitude: Double = 0.0,
    val altitude: Double = 0.0,
    val speed: Double = 0.0,
    val course: Double = 0.0,
    val address: String? = null,
    val accuracy: Double = 0.0,
    val attributes: JsonObject = JsonObject(emptyMap()),
)

@Serializable
data class TraccarGeofence(
    val id: Long,
    val name: String = "",
    val area: String = "",
    val attributes: JsonObject = JsonObject(emptyMap()),
)

@Serializable
data class TraccarEvent(
    val id: Long = 0L,
    val deviceId: Long = 0L,
    val type: String = "",
    val eventTime: String? = null,
    val positionId: Long? = null,
    val geofenceId: Long? = null,
    val attributes: JsonObject = JsonObject(emptyMap()),
)

@Serializable
data class TraccarTrip(
    val deviceId: Long = 0L,
    val distance: Double = 0.0,
    val averageSpeed: Double = 0.0,
    val maxSpeed: Double = 0.0,
    val duration: Long = 0L,
    val startTime: String = "",
    val endTime: String = "",
    val startAddress: String? = null,
    val endAddress: String? = null,
    val startLat: Double = 0.0,
    val startLon: Double = 0.0,
    val endLat: Double = 0.0,
    val endLon: Double = 0.0,
)

@Serializable
data class TraccarSummary(
    val deviceId: Long = 0L,
    val distance: Double = 0.0,
    val averageSpeed: Double = 0.0,
    val maxSpeed: Double = 0.0,
    val engineHours: Long = 0L,
)

@Serializable
data class SocketPayload(
    val devices: List<TraccarDevice>? = null,
    val positions: List<TraccarPosition>? = null,
    val events: List<TraccarEvent>? = null,
)

fun JsonObject.str(key: String): String? {
    val el = this[key] as? JsonPrimitive ?: return null
    return if (el.isString) el.content else el.content
}

fun JsonObject.bool(key: String): Boolean? = (this[key] as? JsonPrimitive)?.booleanOrNull

fun JsonObject.dbl(key: String): Double? = (this[key] as? JsonPrimitive)?.doubleOrNull

fun JsonObject.lng(key: String): Long? = (this[key] as? JsonPrimitive)?.longOrNull

fun TraccarUser.vehicleModelPrefForDevice(deviceId: Long): String? {
    val raw: JsonElement = attributes["vehicleModels"] ?: return null
    val obj = when (raw) {
        is JsonObject -> raw
        is JsonPrimitive if raw.isString -> runCatching {
            TraccarJson.parseToJsonElement(raw.content).jsonObject
        }.getOrNull()
        else -> null
    } ?: return null
    return obj.str(deviceId.toString())
}

fun TraccarDevice.pendingRefuelCount(): Int {
    val ledger = attributes["fuelLedger"] as? JsonObject ?: return 0
    val pending = ledger["pending"] as? JsonArray ?: return 0
    return pending.size
}

data class PendingRefuelInfo(
    val stationName: String,
    val distanceSinceLastKm: Double?,
)

data class FuelLedgerEntryInfo(
    val stationName: String,
    val liters: Double,
    val totalPkr: Double?,
    val kmPerLiter: Double?,
    val loggedAt: String?,
    val gpsOdometerKm: Double?,
)

data class FuelLedgerSnapshot(
    val pending: List<PendingRefuelInfo> = emptyList(),
    val entries: List<FuelLedgerEntryInfo> = emptyList(),
)

fun TraccarDevice.fuelLedgerSnapshot(): FuelLedgerSnapshot {
    val ledger = attributes["fuelLedger"] as? JsonObject ?: return FuelLedgerSnapshot()
    val pendingList = (ledger["pending"] as? JsonArray).orEmpty().mapNotNull { el ->
        val obj = el as? JsonObject ?: return@mapNotNull null
        val station = obj.str("stationName")?.takeIf { it.isNotBlank() } ?: "Fuel Stop"
        PendingRefuelInfo(
            stationName = station,
            distanceSinceLastKm = obj.dbl("distanceSinceLastKm"),
        )
    }
    val entriesList = (ledger["entries"] as? JsonArray).orEmpty().mapNotNull { el ->
        val obj = el as? JsonObject ?: return@mapNotNull null
        val liters = obj.dbl("liters") ?: return@mapNotNull null
        FuelLedgerEntryInfo(
            stationName = obj.str("stationName")?.takeIf { it.isNotBlank() } ?: "Fuel Refill",
            liters = liters,
            totalPkr = obj.dbl("totalPkr"),
            kmPerLiter = obj.dbl("kmPerLiter"),
            loggedAt = obj.str("loggedAt"),
            gpsOdometerKm = obj.dbl("gpsOdometerKm"),
        )
    }
    return FuelLedgerSnapshot(pending = pendingList, entries = entriesList)
}

fun parseIsoEpochMs(iso: String?): Long? {
    if (iso.isNullOrBlank()) return null
    return runCatching { Instant.parse(iso).toEpochMilli() }.getOrNull()
}
