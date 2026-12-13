package app.ciel.drive.core.domain

import org.junit.Assert.assertEquals
import org.junit.Test

class MapZoomPolicyTest {
    @Test
    fun `openingZoom caps saved zoom at 16 and defaults invalid values`() {
        assertEquals(16.0, MapZoomPolicy.openingZoom(null), 0.001)
        assertEquals(16.0, MapZoomPolicy.openingZoom(0.0), 0.001)
        assertEquals(16.0, MapZoomPolicy.openingZoom(20.0), 0.001)
        assertEquals(13.5, MapZoomPolicy.openingZoom(13.5), 0.001)
    }

    @Test
    fun `followZoom pulls back z20 ratchet to 17 without yanking wide view inward`() {
        assertEquals(16.0, MapZoomPolicy.followZoom(null), 0.001)
        assertEquals(16.0, MapZoomPolicy.followZoom(1.5), 0.001)
        assertEquals(11.0, MapZoomPolicy.followZoom(11.0), 0.001)
        assertEquals(17.0, MapZoomPolicy.followZoom(20.0), 0.001)
    }
}
