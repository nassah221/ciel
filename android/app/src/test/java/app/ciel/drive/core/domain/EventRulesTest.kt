package app.ciel.drive.core.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class EventRulesTest {
    @Test
    fun `silent RCONF readbacks and initial Park Watch geofenceEnter are suppressed`() {
        assertTrue(EventRules.isSilentConfigReadback("commandResult", "ID:12345678 MODE:GPRS", null))
        assertNull(EventRules.formatEventDisplay("commandResult", resultText = "ID:12345678"))
        assertNull(EventRules.formatEventDisplay("geofenceEnter", geofenceKind = "parkWatch"))
    }

    @Test
    fun `stripEmoji removes pictographs cleanly`() {
        assertEquals("Fuel Cut", EventRules.stripEmoji("🛑 Fuel Cut"))
        assertEquals("Engine started", EventRules.stripEmoji("🚗 Engine started"))
    }

    @Test
    fun `formatEventDisplay maps security alarms, ignition, and parkWatchExit`() {
        val watchExit = EventRules.formatEventDisplay(
            eventType = "geofenceExit",
            geofenceKind = "parkWatch",
            location = "Clifton Block 4",
        )
        assertNotNull(watchExit)
        assertEquals("Park Watch Alert", watchExit?.badge)
        assertEquals(EventSeverity.ERROR, watchExit?.severity)

        val powerCut = EventRules.formatEventDisplay(
            eventType = "alarm",
            alarmKey = "powerCut",
        )
        assertEquals("Battery Unplugged", powerCut?.badge)
        assertEquals(EventSeverity.ERROR, powerCut?.severity)

        val ignOn = EventRules.formatEventDisplay(eventType = "ignitionOn")
        assertEquals("Engine Started", ignOn?.badge)
        assertEquals(EventSeverity.SUCCESS, ignOn?.severity)
    }
}
