package app.ciel.drive.core.domain

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlin.math.max
import kotlin.math.roundToInt

data class RibbonTripInput(
    val startTimeIso: String,
    val endTimeIso: String?,
    val distanceMeters: Double,
    val maxSpeedKnots: Double,
)

data class RibbonBarSegment(
    val index: Int,
    val startMs: Long,
    val endMs: Long,
    val durationMs: Long,
    val weight: Float,
    val label: String,
)

data class ActivityRibbonSummary(
    val bars: List<RibbonBarSegment>,
    val firstStartLabel: String,
    val lastEndLabel: String,
    val totalDriveDurationMs: Long,
    val defaultSummaryText: String,
)

object ActivityRibbonMath {
    private val TIME_SHORT_FMT = DateTimeFormatter.ofPattern("HH:mm")

    fun computeTodayRibbon(
        trips: List<RibbonTripInput>,
        totalTodayKm: Double,
        timeZoneId: String = "Asia/Karachi",
        nowMs: Long = System.currentTimeMillis(),
    ): ActivityRibbonSummary? {
        if (trips.isEmpty()) return null
        val zone = runCatching { ZoneId.of(timeZoneId) }.getOrElse { ZoneId.of("Asia/Karachi") }

        val parsed = trips.mapIndexedNotNull { idx, trip ->
            val startMs = runCatching { Instant.parse(trip.startTimeIso).toEpochMilli() }.getOrNull()
                ?: return@mapIndexedNotNull null
            val rawEndMs = trip.endTimeIso
                ?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() }
                ?: nowMs
            val endMs = max(startMs + 60_000L, rawEndMs)
            Triple(idx, trip, startMs to endMs)
        }.sortedBy { it.third.first }

        if (parsed.isEmpty()) return null

        val bars = parsed.map { (idx, trip, times) ->
            val (sMs, eMs) = times
            val durationMs = max(60_000L, eMs - sMs)
            val km = (trip.distanceMeters / 1000.0).coerceAtLeast(0.0)
            val topKmh = if (trip.maxSpeedKnots > 0.0) {
                TelemetryFormatter.knotsToKmh(trip.maxSpeedKnots).roundToInt()
            } else {
                0
            }
            val weight = max(0.5f, if (km > 0.0) km.toFloat() else max(1f, durationMs / 60_000f) / 10f)
            val startStr = formatTimeShort(sMs, zone)
            val endStr = formatTimeShort(eMs, zone)
            val topSuffix = if (topKmh > 0) " · Top $topKmh km/h" else ""
            val label = "$startStr–$endStr · ${"%.1f".format(km)} km$topSuffix"
            RibbonBarSegment(
                index = idx,
                startMs = sMs,
                endMs = eMs,
                durationMs = durationMs,
                weight = weight,
                label = label,
            )
        }

        val firstMs = bars.first().startMs
        val lastMs = bars.maxOf { it.endMs }
        val totalDriveMs = bars.sumOf { it.durationMs }
        val tripWord = if (bars.size == 1) "trip" else "trips"
        val defaultSummary = "${bars.size} $tripWord · ${"%.1f".format(totalTodayKm.coerceAtLeast(0.0))} km"

        return ActivityRibbonSummary(
            bars = bars,
            firstStartLabel = formatTimeShort(firstMs, zone),
            lastEndLabel = formatTimeShort(lastMs, zone),
            totalDriveDurationMs = totalDriveMs,
            defaultSummaryText = defaultSummary,
        )
    }

    private fun formatTimeShort(epochMs: Long, zone: ZoneId): String =
        Instant.ofEpochMilli(epochMs).atZone(zone).format(TIME_SHORT_FMT)
}
