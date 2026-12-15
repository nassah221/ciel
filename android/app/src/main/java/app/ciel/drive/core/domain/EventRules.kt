package app.ciel.drive.core.domain

enum class EventSeverity {
    INFO,
    SUCCESS,
    WARNING,
    ERROR,
}

data class EventDisplay(
    val badge: String,
    val subtitle: String,
    val severity: EventSeverity,
)

object EventRules {
    private val EMOJI_REGEX = Regex(
        """(?:[\uD83C-\uDBFF\uDC00-\uDFFF]+|[\u2190-\u27BF\u2B00-\u2BFF]|\uFE0F|\u200D)""",
    )
    private val MULTI_SPACE_REGEX = Regex("""\s{2,}""")

    private val ALARM_BADGES = mapOf(
        "powerCut" to "Battery Unplugged",
        "powerOff" to "Battery Unplugged",
        "vibration" to "Shock Alarm",
        "tampering" to "Shock Alarm",
        "shock" to "Shock Alarm",
        "lowBattery" to "Backup Battery Low",
        "lowPower" to "Car Battery Weak",
        "door" to "Door Opened",
        "movement" to "Movement Alert",
        "tow" to "Movement Alert",
        "sos" to "SOS Emergency",
        "accident" to "Collision Alert",
        "gpsAntennaCut" to "GPS Antenna Tamper",
        "removing" to "Tamper Alarm",
    )

    fun stripEmoji(text: String?): String {
        if (text.isNullOrBlank()) return ""
        return EMOJI_REGEX.replace(text, "")
            .replace(MULTI_SPACE_REGEX, " ")
            .trim()
    }

    fun isSilentConfigReadback(
        eventType: String,
        resultText: String?,
        messageText: String?,
    ): Boolean {
        if (eventType != "commandResult") return false
        val res = resultText.orEmpty()
        val msg = messageText.orEmpty()
        return res.contains("ID:") ||
            res.contains("MODE:") ||
            msg.contains("ID:") ||
            msg.contains("MODE:") ||
            msg.contains("Config Readback") ||
            msg.contains("Settings Synced")
    }

    fun isSuppressedParkWatchEnter(
        eventType: String,
        geofenceKind: String?,
    ): Boolean = eventType == "geofenceEnter" && geofenceKind == "parkWatch"

    fun isDisplayableVehicleEvent(eventType: String, messageText: String?): Boolean {
        if (eventType in setOf(
                "ignitionOn",
                "ignitionOff",
                "deviceOverspeed",
                "alarm",
                "geofenceEnter",
                "geofenceExit",
            )
        ) {
            return true
        }
        return eventType == "commandResult" && !messageText.isNullOrBlank()
    }

    fun formatEventDisplay(
        eventType: String,
        alarmKey: String? = null,
        resultText: String? = null,
        messageText: String? = null,
        geofenceName: String? = null,
        geofenceKind: String? = null,
        location: String? = null,
    ): EventDisplay? {
        if (isSilentConfigReadback(eventType, resultText, messageText)) return null
        if (isSuppressedParkWatchEnter(eventType, geofenceKind)) return null
        if (!isDisplayableVehicleEvent(eventType, messageText)) return null

        val cleanMsg = stripEmoji(messageText)
        val badge: String
        val severity: EventSeverity
        val baseSubtitle: String

        when (eventType) {
            "ignitionOn" -> {
                badge = "Engine Started"
                severity = EventSeverity.SUCCESS
                baseSubtitle = "Engine started"
            }
            "ignitionOff" -> {
                badge = "Vehicle Parked"
                severity = EventSeverity.INFO
                baseSubtitle = "Engine switched off"
            }
            "deviceOverspeed" -> {
                badge = "Speed Limit"
                severity = EventSeverity.WARNING
                baseSubtitle = "Speed limit exceeded"
            }
            "geofenceEnter" -> {
                badge = "Zone Entered"
                severity = EventSeverity.SUCCESS
                baseSubtitle = if (!geofenceName.isNullOrBlank()) "Arrived at $geofenceName" else "Arrived at saved zone"
            }
            "geofenceExit" -> {
                val isWatch = geofenceKind == "parkWatch"
                badge = if (isWatch) "Park Watch Alert" else "Zone Exited"
                severity = if (isWatch) EventSeverity.ERROR else EventSeverity.WARNING
                baseSubtitle = when {
                    isWatch -> "Vehicle left parked zone"
                    !geofenceName.isNullOrBlank() -> "Left $geofenceName"
                    else -> "Left saved zone"
                }
            }
            "alarm" -> {
                val key = alarmKey.orEmpty()
                badge = ALARM_BADGES[key] ?: "Security Alert"
                severity = if (key == "lowBattery" || key == "lowPower") {
                    EventSeverity.WARNING
                } else {
                    EventSeverity.ERROR
                }
                baseSubtitle = badge
            }
            "commandResult" -> {
                val res = resultText.orEmpty()
                badge = when {
                    res.contains("FUEL CUT") -> "Fuel Relay"
                    res.contains("S20,OK") -> "Fuel Relay"
                    res.contains("SET OK") -> "Setting Saved"
                    res.contains("SYSTEM RESET OK") -> "Tracker Rebooted"
                    else -> "Command Reply"
                }
                severity = if (res.contains("FUEL CUT")) EventSeverity.ERROR else EventSeverity.INFO
                baseSubtitle = cleanMsg.ifBlank { badge }
            }
            else -> return null
        }

        val subtitle = when {
            cleanMsg.isNotBlank() && eventType != "commandResult" -> cleanMsg
            !location.isNullOrBlank() -> "$baseSubtitle · $location"
            else -> baseSubtitle
        }

        return EventDisplay(badge = badge, subtitle = subtitle, severity = severity)
    }
}
