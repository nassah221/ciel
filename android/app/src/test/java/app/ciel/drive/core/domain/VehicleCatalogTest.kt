package app.ciel.drive.core.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class VehicleCatalogTest {
    @Test
    fun `all 10 vehicle presets have unique ids and valid drawable names`() {
        assertEquals(10, VehicleCatalog.presets.size)
        val ids = VehicleCatalog.presets.map { it.id }.toSet()
        assertEquals(10, ids.size)

        val validResName = Regex("^vehicle_[a-z0-9_]+$")
        VehicleCatalog.presets.forEach { preset ->
            assertTrue("Invalid drawable name: ${preset.drawableName}", validResName.matches(preset.drawableName))
            assertTrue(preset.tankLiters > 0.0)
            assertTrue(preset.avgKmPerL > 0.0)
        }
    }

    @Test
    fun `resolveVehiclePreset matches smart fleet defaults and overrides`() {
        assertEquals("passo-2017-xls-red", VehicleCatalog.resolveVehiclePreset("My Passo")?.id)
        assertEquals("suzuki-gr-150", VehicleCatalog.resolveVehiclePreset("GR-150")?.id)
        assertEquals("passo-2014-hana-mauve", VehicleCatalog.resolveVehiclePreset("Member2 Passo")?.id)
        assertEquals("honda-city-2014-silver", VehicleCatalog.resolveVehiclePreset("Member3")?.id)
        assertEquals("suzuki-alto-vxl-white", VehicleCatalog.resolveVehiclePreset("Member4")?.id)
        assertEquals(
            "suzuki-alto-2012-silver",
            VehicleCatalog.resolveVehiclePreset("Alto", userKey = "member5@traccar.local")?.id,
        )

        // Explicit user preference overrides device name and device attribute
        val overridden = VehicleCatalog.resolveVehiclePreset(
            deviceName = "My Passo",
            deviceModelAttr = "honda-city-2017-gray",
            userModelPref = "toyota-corolla-2017-white",
        )
        assertNotNull(overridden)
        assertEquals("toyota-corolla-2017-white", overridden?.id)

        // "none" disables vehicle cutout
        assertNull(VehicleCatalog.resolveVehiclePreset("My Passo", userModelPref = "none"))
    }
}
