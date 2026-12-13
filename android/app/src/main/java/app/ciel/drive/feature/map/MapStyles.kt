package app.ciel.drive.feature.map

import java.net.URLEncoder

enum class MapStyleOption(val id: String, val label: String) {
    GOOGLE_ROAD("googleRoad", "Google Road"),
    DARK_VECTOR("locationIqDark", "Dark Vector"),
    GOOGLE_HYBRID("googleHybrid", "Hybrid"),
    GOOGLE_SATELLITE("googleSatellite", "Satellite"),
}

object MapStyles {
    /**
     * Exact server-side Google Maps Night Mode `apistyle` from `src/map/core/useMapStyles.js`.
     * Zero client-side raster inversion.
     */
    private val GOOGLE_NIGHT_APISTYLE: String = URLEncoder.encode(
        listOf(
            "s.e:g|p.c:#ff131924",
            "s.e:l.t.f|p.c:#ff94a3b8",
            "s.e:l.t.s|p.c:#ff0b0f17",
            "s.t:5|s.e:g|p.c:#ff111722",
            "s.t:2|s.e:g|p.c:#ff182130",
            "s.t:2|s.e:l.t.f|p.c:#ff8496ad",
            "s.t:2|s.e:l.t.s|p.c:#ff0b0f17",
            "s.t:3|s.e:g.f|p.c:#ff283548",
            "s.t:3|s.e:g.s|p.c:#ff161f2e",
            "s.t:3|s.e:l.t.f|p.c:#ffe2e8f0",
            "s.t:3|s.e:l.t.s|p.c:#ff0b0f17",
            "s.t:49|s.e:g.f|p.c:#ff33445c",
            "s.t:49|s.e:g.s|p.c:#ff1c2838",
            "s.t:4|s.e:g|p.c:#ff1e293b",
            "s.t:6|s.e:g|p.c:#ff090d16",
            "s.t:6|s.e:l.t.f|p.c:#ff475569",
        ).joinToString(","),
        Charsets.UTF_8.name(),
    )

    private const val DARK_MATTER_VECTOR_URL =
        "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json"

    private const val POSITRON_VECTOR_URL =
        "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json"

    sealed class ResolvedStyle {
        data class Uri(val url: String) : ResolvedStyle()
        data class Json(val styleJson: String) : ResolvedStyle()
    }

    fun resolve(
        styleId: String,
        isDark: Boolean,
        autoNightMap: Boolean,
    ): ResolvedStyle {
        val useNight = isDark && autoNightMap
        return when (styleId) {
            MapStyleOption.DARK_VECTOR.id -> ResolvedStyle.Uri(
                if (isDark || autoNightMap) DARK_MATTER_VECTOR_URL else POSITRON_VECTOR_URL,
            )

            MapStyleOption.GOOGLE_SATELLITE.id -> ResolvedStyle.Json(
                rasterStyleJson(
                    tiles = (0..3).map { i ->
                        "https://mt$i.google.com/vt/lyrs=s&hl=en&x={x}&y={y}&z={z}&s=Ga"
                    },
                    maxZoom = 20,
                    attribution = "© Google",
                ),
            )

            MapStyleOption.GOOGLE_HYBRID.id -> ResolvedStyle.Json(
                rasterStyleJson(
                    tiles = (0..3).map { i ->
                        "https://mt$i.google.com/vt/lyrs=y&hl=en&x={x}&y={y}&z={z}&scale=2&s=Ga"
                    },
                    maxZoom = 20,
                    attribution = "© Google",
                ),
            )

            else -> ResolvedStyle.Json(
                rasterStyleJson(
                    tiles = (0..3).map { i ->
                        val nightParam = if (useNight) "&apistyle=$GOOGLE_NIGHT_APISTYLE" else ""
                        "https://mt$i.google.com/vt/lyrs=m&hl=en&x={x}&y={y}&z={z}&scale=2&s=Ga$nightParam"
                    },
                    maxZoom = 20,
                    attribution = "© Google",
                ),
            )
        }
    }

    private fun rasterStyleJson(
        tiles: List<String>,
        maxZoom: Int,
        attribution: String,
    ): String {
        val tileArray = tiles.joinToString(",") { "\"$it\"" }
        return """
            {
              "version": 8,
              "sources": {
                "basemap": {
                  "type": "raster",
                  "tiles": [$tileArray],
                  "tileSize": 256,
                  "maxzoom": $maxZoom,
                  "attribution": "$attribution"
                }
              },
              "glyphs": "https://cdn.traccar.com/map/fonts/{fontstack}/{range}.pbf",
              "layers": [
                {
                  "id": "basemap-layer",
                  "type": "raster",
                  "source": "basemap"
                }
              ]
            }
        """.trimIndent()
    }
}
