package app.ciel.drive.core.domain

/**
 * Zoom policy matching `src/map/core/mapZoom.js`:
 * prevents the camera from ratcheting to z20 building footprints while never yanking wide views inward.
 */
object MapZoomPolicy {
    const val MAP_ZOOM_MIN = 2.0
    const val MAP_ZOOM_MAX = 20.0
    const val MAP_ZOOM_CONTEXT = 16.0
    const val MAP_ZOOM_OPEN_MAX = 16.0
    const val MAP_ZOOM_FOLLOW_MAX = 17.0

    fun clampZoom(zoom: Double?): Double {
        if (zoom == null || !zoom.isFinite()) return MAP_ZOOM_CONTEXT
        return zoom.coerceIn(MAP_ZOOM_MIN, MAP_ZOOM_MAX)
    }

    fun openingZoom(savedZoom: Double?): Double {
        if (savedZoom == null || !savedZoom.isFinite() || savedZoom <= 0.0) {
            return MAP_ZOOM_CONTEXT
        }
        return clampZoom(savedZoom).coerceAtMost(MAP_ZOOM_OPEN_MAX)
    }

    fun followZoom(currentZoom: Double?): Double {
        if (currentZoom == null || !currentZoom.isFinite() || currentZoom <= MAP_ZOOM_MIN) {
            return MAP_ZOOM_CONTEXT
        }
        return currentZoom.coerceAtMost(MAP_ZOOM_FOLLOW_MAX)
    }
}
