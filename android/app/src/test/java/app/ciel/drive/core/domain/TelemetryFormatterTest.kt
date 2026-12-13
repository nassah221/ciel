package app.ciel.drive.core.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TelemetryFormatterTest {
    @Test
    fun `isFuelCutPosition detects h02 bit27 clear, jt808 bit10 set, blocked, and status string`() {
        // h02 normal (bit 27 set) vs cut (bit 27 clear)
        assertFalse(TelemetryFormatter.isFuelCutPosition("h02", null, 134217728L, null))
        assertTrue(TelemetryFormatter.isFuelCutPosition("h02", null, 0L, null))

        // jt808 normal (bit 10 clear) vs cut (bit 10 set)
        assertFalse(TelemetryFormatter.isFuelCutPosition("jt808", null, 0L, null))
        assertTrue(TelemetryFormatter.isFuelCutPosition("jt808", null, 1024L, null))

        // Explicit blocked or Status text
        assertTrue(TelemetryFormatter.isFuelCutPosition("h02", true, 134217728L, null))
        assertTrue(TelemetryFormatter.isFuelCutPosition("h02", null, 134217728L, "FUEL CUT · ACC OFF"))
    }

    @Test
    fun `formatCoursePill covers all 8 compass winds accurately`() {
        assertEquals("↑ N", TelemetryFormatter.formatCoursePill(0.0))
        assertEquals("↗ NE", TelemetryFormatter.formatCoursePill(45.0))
        assertEquals("→ E", TelemetryFormatter.formatCoursePill(90.0))
        assertEquals("↘ SE", TelemetryFormatter.formatCoursePill(135.0))
        assertEquals("↓ S", TelemetryFormatter.formatCoursePill(180.0))
        assertEquals("↙ SW", TelemetryFormatter.formatCoursePill(225.0))
        assertEquals("← W", TelemetryFormatter.formatCoursePill(270.0))
        assertEquals("↖ NW", TelemetryFormatter.formatCoursePill(315.0))
        assertEquals("↑ N", TelemetryFormatter.formatCoursePill(355.0))
    }

    @Test
    fun `knotsToKmh, formatAgeShort, and formatDurationCompact match fleet formatting`() {
        assertEquals(0.0, TelemetryFormatter.knotsToKmh(-1.0), 0.001)
        assertEquals(18.52, TelemetryFormatter.knotsToKmh(10.0), 0.001)

        val now = 1_000_000_000L
        assertEquals("just now", TelemetryFormatter.formatAgeShort(now - 5_000L, now))
        assertEquals("30s ago", TelemetryFormatter.formatAgeShort(now - 30_000L, now))
        assertEquals("5m ago", TelemetryFormatter.formatAgeShort(now - 300_000L, now))
        assertEquals("3h ago", TelemetryFormatter.formatAgeShort(now - 10_800_000L, now))
        assertEquals("2d ago", TelemetryFormatter.formatAgeShort(now - 172_800_000L, now))

        assertEquals("12m", TelemetryFormatter.formatDurationCompact(12 * 60_000L))
        assertEquals("7h 52m", TelemetryFormatter.formatDurationCompact((7 * 60 + 52) * 60_000L))
    }

    @Test
    fun `TrackerProfile and bitmasks differentiate h02 and jt808 devices`() {
        val h02 = resolveTrackerProfile(protocol = "h02", deviceModel = "ST-906L")
        assertEquals(TrackerFamily.H02, h02.family)
        assertTrue(h02.supportsRconf)
        assertFalse(h02.supportsDoor)
        assertNull(getDoorOpen("h02", null, 65536L))

        val jt808 = resolveTrackerProfile(protocol = "jt808", deviceModel = "MV710G")
        assertEquals(TrackerFamily.MICODUS, jt808.family)
        assertFalse(jt808.supportsRconf)
        assertTrue(jt808.supportsDoor)
        assertTrue(jt808.supportsArmed)
        assertEquals(true, getDoorOpen("jt808", null, 65536L))
        assertEquals(false, getDoorOpen("jt808", null, 0L))
        assertEquals(true, getArmedState("jt808", null, 64L))
    }

    @Test
    fun `resolveVehicleLiveState prioritizes fuelCut, offline, doorOpen, moving, acc, parked`() {
        assertEquals(
            VehicleLiveState.FUEL_CUT,
            TelemetryFormatter.resolveVehicleLiveState("online", true, 50.0, isFuelCut = true, isDoorOpen = true),
        )
        assertEquals(
            VehicleLiveState.OFFLINE,
            TelemetryFormatter.resolveVehicleLiveState("offline", false, 0.0, isFuelCut = false, isDoorOpen = false),
        )
        assertEquals(
            VehicleLiveState.DOOR_OPEN,
            TelemetryFormatter.resolveVehicleLiveState("online", false, 0.0, isFuelCut = false, isDoorOpen = true),
        )
        assertEquals(
            VehicleLiveState.MOVING,
            TelemetryFormatter.resolveVehicleLiveState("online", true, 42.0, isFuelCut = false, isDoorOpen = false),
        )
        assertEquals(
            VehicleLiveState.ACC_BRAKE,
            TelemetryFormatter.resolveVehicleLiveState("online", true, 0.5, isFuelCut = false, isDoorOpen = false),
        )
        assertEquals(
            VehicleLiveState.PARKED,
            TelemetryFormatter.resolveVehicleLiveState("online", false, 0.0, isFuelCut = false, isDoorOpen = false),
        )
    }
}
