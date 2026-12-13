package app.ciel.drive.core.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class ActivityRibbonMathTest {
    @Test
    fun `computeTodayRibbon returns null when empty and sorts trips chronologically`() {
        assertNull(ActivityRibbonMath.computeTodayRibbon(emptyList(), 0.0))

        val trips = listOf(
            RibbonTripInput(
                startTimeIso = "2026-12-04T09:00:00Z",
                endTimeIso = "2026-12-04T09:30:00Z",
                distanceMeters = 12_400.0,
                maxSpeedKnots = 32.0,
            ),
            RibbonTripInput(
                startTimeIso = "2026-12-04T03:00:00Z",
                endTimeIso = "2026-12-04T03:20:00Z",
                distanceMeters = 6_200.0,
                maxSpeedKnots = 25.0,
            ),
        )
        val summary = ActivityRibbonMath.computeTodayRibbon(
            trips = trips,
            totalTodayKm = 18.6,
            timeZoneId = "Asia/Karachi",
        )
        assertNotNull(summary)
        assertEquals(2, summary!!.bars.size)
        // Earlier trip (index 1 in input, 08:00 PKT) must sort first
        assertEquals(1, summary.bars[0].index)
        assertEquals("08:00", summary.firstStartLabel)
        assertEquals("14:30", summary.lastEndLabel)
        assertEquals("2 trips · 18.6 km", summary.defaultSummaryText)
    }
}
