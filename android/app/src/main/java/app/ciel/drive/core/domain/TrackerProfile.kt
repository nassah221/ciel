package app.ciel.drive.core.domain

/**
 * Hardware protocol & capability registry — Kotlin parity with `src/common/util/trackerProfiles.js`.
 */
enum class TrackerFamily {
    H02,
    MICODUS,
}

data class TrackerProfile(
    val id: String,
    val family: TrackerFamily,
    val protocol: String,
    val supportsRconf: Boolean,
    val supportsDoor: Boolean,
    val supportsArmed: Boolean,
    val supportsMovement: Boolean,
    val supportsSos: Boolean,
)

private val MICODUS_PROTOCOLS = setOf("jt808", "huabao", "gt06")
private val MICODUS_MODEL_REGEX = Regex("mv710|mv810|m710|m810|micodus|jt808|huabao", RegexOption.IGNORE_CASE)
private val MV810_MODEL_REGEX = Regex("mv810|m810", RegexOption.IGNORE_CASE)

fun resolveTrackerProfile(
    protocol: String?,
    deviceModel: String? = null,
    trackerProtocolAttr: String? = null,
    trackerModelAttr: String? = null,
): TrackerProfile {
    val explicitProto = trackerProtocolAttr.orEmpty().trim().lowercase()
    val posProto = protocol.orEmpty().trim().lowercase()
    val rawProto = explicitProto.ifEmpty { posProto }
    val normalizedProto = if (rawProto == "huabao") "jt808" else rawProto
    val modelHint = listOfNotNull(trackerModelAttr, deviceModel)
        .filter { it.isNotBlank() }
        .joinToString(" ")

    if (normalizedProto in MICODUS_PROTOCOLS || MICODUS_MODEL_REGEX.containsMatchIn(modelHint)) {
        val isMv810 = MV810_MODEL_REGEX.containsMatchIn(modelHint)
        return TrackerProfile(
            id = if (isMv810) "mv810g" else "mv710g",
            family = TrackerFamily.MICODUS,
            protocol = normalizedProto.ifEmpty { "jt808" },
            supportsRconf = false,
            supportsDoor = true,
            supportsArmed = true,
            supportsMovement = true,
            supportsSos = isMv810,
        )
    }

    return TrackerProfile(
        id = "st906l",
        family = TrackerFamily.H02,
        protocol = normalizedProto.ifEmpty { "h02" },
        supportsRconf = true,
        supportsDoor = false,
        supportsArmed = false,
        supportsMovement = false,
        supportsSos = false,
    )
}

fun getDoorOpen(
    protocol: String?,
    doorAttr: Boolean?,
    statusBitmask: Long?,
): Boolean? {
    if (doorAttr != null) return doorAttr
    val proto = protocol.orEmpty().lowercase()
    if ((proto == "jt808" || proto == "huabao") && statusBitmask != null) {
        return (statusBitmask and 65536L) != 0L
    }
    return null
}

fun getArmedState(
    protocol: String?,
    armedAttr: Boolean?,
    statusBitmask: Long?,
): Boolean? {
    if (armedAttr != null) return armedAttr
    val proto = protocol.orEmpty().lowercase()
    if ((proto == "jt808" || proto == "huabao") && statusBitmask != null) {
        return (statusBitmask and 64L) != 0L
    }
    return null
}
