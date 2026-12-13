package app.ciel.drive.core.domain

import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.roundToInt
import kotlin.math.roundToLong

enum class VehicleLiveState(val label: String) {
    MOVING("Moving"),
    ACC_BRAKE("ACC On"),
    PARKED("Parked"),
    FUEL_CUT("Fuel Cut"),
    DOOR_OPEN("Door Open"),
    OFFLINE("Offline"),
}

object TelemetryFormatter {
    private val COMPASS_WINDS = listOf(
        "↑ N",
        "↗ NE",
        "→ E",
        "↘ SE",
        "↓ S",
        "↙ SW",
        "← W",
        "↖ NW",
    )

    private val COMPASS_FULL = listOf(
        "North",
        "North-East",
        "East",
        "South-East",
        "South",
        "South-West",
        "West",
        "North-West",
    )

    fun isFuelCutPosition(
        protocol: String?,
        blockedAttr: Boolean?,
        statusBitmask: Long?,
        statusText: String?,
    ): Boolean {
        if (blockedAttr == true) return true
        if (statusText?.contains("FUEL CUT", ignoreCase = true) == true) return true
        if (statusBitmask == null) return false

        val proto = protocol.orEmpty().lowercase()
        return if (proto == "jt808" || proto == "huabao" || proto == "gt06") {
            (statusBitmask and 1024L) != 0L
        } else {
            (statusBitmask and 134217728L) == 0L
        }
    }

    fun knotsToKmh(knots: Double): Double =
        if (knots.isFinite() && knots > 0.0) knots * 1.852 else 0.0

    fun formatCoursePill(degrees: Double): String {
        val index = compassIndex(degrees)
        return COMPASS_WINDS[index]
    }

    fun formatCourseFull(degrees: Double): String {
        val index = compassIndex(degrees)
        val rounded = (((degrees % 360.0) + 360.0) % 360.0).roundToInt()
        return "${COMPASS_FULL[index]} ($rounded°)"
    }

    private fun compassIndex(degrees: Double): Int {
        if (!degrees.isFinite()) return 0
        var normalized = (degrees + 22.5) % 360.0
        if (normalized < 0.0) normalized += 360.0
        return floor(normalized / 45.0).toInt().coerceIn(0, 7)
    }

    fun formatAgeShort(epochMs: Long?, nowMs: Long = System.currentTimeMillis()): String {
        if (epochMs == null || epochMs <= 0L) return ""
        val sec = ((nowMs - epochMs) / 1000.0).roundToLong().coerceAtLeast(0L)
        if (sec < 15L) return "just now"
        if (sec < 60L) return "${sec}s ago"
        val min = (sec / 60.0).roundToLong()
        if (min < 60L) return "${min}m ago"
        val hr = (min / 60.0).roundToLong()
        if (hr < 24L) return "${hr}h ago"
        val days = (hr / 24.0).roundToLong().coerceAtLeast(1L)
        return "${days}d ago"
    }

    fun formatDurationCompact(durationMs: Long): String {
        val safeMs = durationMs.coerceAtLeast(0L)
        val totalMin = (safeMs / 60_000.0).roundToLong().coerceAtLeast(1L)
        val hours = totalMin / 60L
        val mins = totalMin % 60L
        return when {
            hours == 0L -> "${mins}m"
            mins == 0L -> "${hours}h"
            else -> "${hours}h ${mins}m"
        }
    }

    fun formatCoordinatePair(lat: Double, lon: Double): String {
        val latDir = if (lat >= 0) "N" else "S"
        val lonDir = if (lon >= 0) "E" else "W"
        return "%.5f° %s, %.5f° %s".format(abs(lat), latDir, abs(lon), lonDir)
    }

    fun resolveVehicleLiveState(
        deviceStatus: String?,
        ignition: Boolean?,
        speedKmh: Double,
        isFuelCut: Boolean,
        isDoorOpen: Boolean?,
        hasActiveAlarm: Boolean = false,
    ): VehicleLiveState {
        if (isFuelCut) return VehicleLiveState.FUEL_CUT
        if (deviceStatus.equals("offline", ignoreCase = true) ||
            deviceStatus.equals("unknown", ignoreCase = true)
        ) {
            return VehicleLiveState.OFFLINE
        }
        if (isDoorOpen == true) return VehicleLiveState.DOOR_OPEN
        if (speedKmh > 2.5) return VehicleLiveState.MOVING
        if (ignition == true) return VehicleLiveState.ACC_BRAKE
        if (hasActiveAlarm) return VehicleLiveState.FUEL_CUT
        return VehicleLiveState.PARKED
    }
}
