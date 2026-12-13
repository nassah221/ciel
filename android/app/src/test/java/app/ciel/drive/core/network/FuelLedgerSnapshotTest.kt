package app.ciel.drive.core.network

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class FuelLedgerSnapshotTest {
    @Test
    fun `parses PWA fuelLedger wire schema including totalPkr and pending stops`() {
        val deviceJson = """
            {
              "id": 7,
              "name": "My Passo",
              "attributes": {
                "fuelLedger": {
                  "lastPricePerLiter": 275,
                  "pending": [
                    {
                      "id": "p1",
                      "stationName": "Tauheed Commercial Station",
                      "distanceSinceLastKm": 286.4
                    }
                  ],
                  "entries": [
                    {
                      "id": "fl_1",
                      "loggedAt": "2026-12-01T10:15:00Z",
                      "stationName": "PSO Clifton",
                      "totalPkr": 5200,
                      "liters": 18.8,
                      "kmPerLiter": 15.2,
                      "gpsOdometerKm": 14820.5
                    }
                  ]
                }
              }
            }
        """.trimIndent()

        val device = TraccarJson.decodeFromString(TraccarDevice.serializer(), deviceJson)
        val snap = device.fuelLedgerSnapshot()

        assertEquals(1, snap.pending.size)
        assertEquals("Tauheed Commercial Station", snap.pending[0].stationName)
        assertEquals(286.4, snap.pending[0].distanceSinceLastKm!!, 0.001)

        assertEquals(1, snap.entries.size)
        assertEquals("PSO Clifton", snap.entries[0].stationName)
        assertEquals(18.8, snap.entries[0].liters, 0.001)
        assertEquals(5200.0, snap.entries[0].totalPkr!!, 0.001)
        assertEquals(15.2, snap.entries[0].kmPerLiter!!, 0.001)
        assertEquals(14820.5, snap.entries[0].gpsOdometerKm!!, 0.001)
    }

    @Test
    fun `returns empty snapshot when fuelLedger attribute is absent`() {
        val device = TraccarDevice(id = 1, name = "My Passo")
        val snap = device.fuelLedgerSnapshot()
        assertEquals(0, snap.pending.size)
        assertEquals(0, snap.entries.size)
        assertNull(snap.entries.firstOrNull())
    }
}
