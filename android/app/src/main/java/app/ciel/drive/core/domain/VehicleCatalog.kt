package app.ciel.drive.core.domain

data class VehiclePreset(
    val id: String,
    val make: String,
    val model: String,
    val year: Int,
    val colorName: String,
    val swatchHex: Long,
    val subtitle: String,
    val shortLabel: String,
    val tankLiters: Double,
    val avgKmPerL: Double,
    val drawableName: String,
    val isMotorcycle: Boolean = false,
)

object VehicleCatalog {
    val presets: List<VehiclePreset> = listOf(
        VehiclePreset(
            id = "passo-2017-xls-red",
            make = "Toyota",
            model = "Passo XLS",
            year = 2017,
            colorName = "Crimson Red",
            swatchHex = 0xFFB91C1C,
            subtitle = "Passo XLS · 2017 · Crimson Red",
            shortLabel = "Passo XLS",
            tankLiters = 36.0,
            avgKmPerL = 15.1,
            drawableName = "vehicle_passo_2017_xls_red",
        ),
        VehiclePreset(
            id = "passo-2014-hana-mauve",
            make = "Toyota",
            model = "Passo +Hana C",
            year = 2014,
            colorName = "Pearlescent Mauve",
            swatchHex = 0xFF7E5A7B,
            subtitle = "Passo +Hana C · 2014 · Mauve",
            shortLabel = "Passo +Hana C",
            tankLiters = 38.0,
            avgKmPerL = 14.6,
            drawableName = "vehicle_passo_2014_hana_mauve",
        ),
        VehiclePreset(
            id = "honda-city-2017-gray",
            make = "Honda",
            model = "City",
            year = 2017,
            colorName = "Modern Steel Gray",
            swatchHex = 0xFF5A6472,
            subtitle = "Honda City · 2017 · Modern Steel",
            shortLabel = "Honda City",
            tankLiters = 40.0,
            avgKmPerL = 13.8,
            drawableName = "vehicle_honda_city_2017_gray",
        ),
        VehiclePreset(
            id = "honda-city-2014-silver",
            make = "Honda",
            model = "City",
            year = 2014,
            colorName = "Alabaster Silver",
            swatchHex = 0xFFA6B0BD,
            subtitle = "Honda City · 2014 · Alabaster Silver",
            shortLabel = "Honda City",
            tankLiters = 42.0,
            avgKmPerL = 13.5,
            drawableName = "vehicle_honda_city_2014_silver",
        ),
        VehiclePreset(
            id = "toyota-corolla-2017-white",
            make = "Toyota",
            model = "Corolla Altis",
            year = 2017,
            colorName = "Super White",
            swatchHex = 0xFFEEF2F6,
            subtitle = "Toyota Corolla Altis · 2017 · Super White",
            shortLabel = "Corolla Altis",
            tankLiters = 55.0,
            avgKmPerL = 12.5,
            drawableName = "vehicle_toyota_corolla_2017_white",
        ),
        VehiclePreset(
            id = "toyota-corolla-2012-white",
            make = "Toyota",
            model = "Corolla GLi",
            year = 2012,
            colorName = "Super White",
            swatchHex = 0xFFEEF2F6,
            subtitle = "Toyota Corolla GLi · 2012 · Super White",
            shortLabel = "Corolla GLi",
            tankLiters = 55.0,
            avgKmPerL = 12.2,
            drawableName = "vehicle_toyota_corolla_2012_white",
        ),
        VehiclePreset(
            id = "suzuki-alto-vxl-white",
            make = "Suzuki",
            model = "Alto VXL",
            year = 2022,
            colorName = "Pearl White",
            swatchHex = 0xFFE8EEF5,
            subtitle = "Suzuki Alto VXL · 660cc · Pearl White",
            shortLabel = "Suzuki Alto",
            tankLiters = 27.0,
            avgKmPerL = 20.5,
            drawableName = "vehicle_suzuki_alto_vxl_white",
        ),
        VehiclePreset(
            id = "suzuki-alto-2012-silver",
            make = "Suzuki",
            model = "Alto VXR",
            year = 2012,
            colorName = "Silky Silver",
            swatchHex = 0xFFB4BCC6,
            subtitle = "Suzuki Alto VXR · 2012 · Silky Silver",
            shortLabel = "Suzuki Alto VXR",
            tankLiters = 35.0,
            avgKmPerL = 14.5,
            drawableName = "vehicle_suzuki_alto_2012_silver",
        ),
        VehiclePreset(
            id = "suzuki-gr-150",
            make = "Suzuki",
            model = "GR 150",
            year = 2023,
            colorName = "Jet Black",
            swatchHex = 0xFF1E242B,
            subtitle = "Suzuki GR 150 · 150cc · Jet Black",
            shortLabel = "Suzuki GR 150",
            tankLiters = 12.5,
            avgKmPerL = 42.0,
            drawableName = "vehicle_suzuki_gr_150",
            isMotorcycle = true,
        ),
        VehiclePreset(
            id = "united-crr-150-grey",
            make = "United",
            model = "CRR 150",
            year = 2024,
            colorName = "Gunmetal Grey",
            swatchHex = 0xFF4B525A,
            subtitle = "United CRR 150 · 150cc · Gunmetal Grey",
            shortLabel = "United CRR 150",
            tankLiters = 13.0,
            avgKmPerL = 38.0,
            drawableName = "vehicle_united_crr_150_grey",
            isMotorcycle = true,
        ),
    )

    val byId: Map<String, VehiclePreset> = presets.associateBy { it.id }

    /**
     * Exact Kotlin parity with `resolveVehiclePreset` in `src/common/util/vehicleModels.js`.
     */
    fun resolveVehiclePreset(
        deviceName: String?,
        deviceModelAttr: String? = null,
        userModelPref: String? = null,
        userKey: String? = null,
    ): VehiclePreset? {
        if (userModelPref == "none") return null
        if (!userModelPref.isNullOrBlank()) {
            byId[userModelPref]?.let { return it }
        }

        if (deviceModelAttr == "none") return null
        if (!deviceModelAttr.isNullOrBlank()) {
            byId[deviceModelAttr]?.let { return it }
        }

        val name = (deviceName ?: "").lowercase()
        val uKey = (userKey ?: "").lowercase()
        val isGr150 = name.contains("gr-150") || name.contains("gr 150") || name.contains("gr150")

        return when {
            isGr150 -> byId["suzuki-gr-150"]
            name.contains("hana") || (name.contains("member2") && !isGr150) -> byId["passo-2014-hana-mauve"]
            name.contains("member3") -> byId["honda-city-2014-silver"]
            name.contains("member4") -> byId["suzuki-alto-vxl-white"]
            name.contains("member5") || (name.contains("alto") && (name.contains("2012") || uKey.contains("member5"))) ->
                byId["suzuki-alto-2012-silver"]
            name.contains("passo") -> byId["passo-2017-xls-red"]
            name.contains("alto") -> byId["suzuki-alto-vxl-white"]
            name.contains("city") && name.contains("2014") -> byId["honda-city-2014-silver"]
            name.contains("city") -> byId["honda-city-2017-gray"]
            name.contains("corolla") && name.contains("2012") -> byId["toyota-corolla-2012-white"]
            name.contains("corolla") || name.contains("altis") || name.contains("grande") ->
                byId["toyota-corolla-2017-white"]
            name.contains("crr") || name.contains("ccr") || name.contains("united") ->
                byId["united-crr-150-grey"]
            uKey.contains("member2") -> byId["passo-2014-hana-mauve"]
            uKey.contains("member3") -> byId["honda-city-2014-silver"]
            uKey.contains("member4") -> byId["suzuki-alto-vxl-white"]
            uKey.contains("member5") -> byId["suzuki-alto-2012-silver"]
            else -> null
        }
    }
}
