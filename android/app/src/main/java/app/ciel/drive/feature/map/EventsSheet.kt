package app.ciel.drive.feature.map

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.ciel.drive.core.design.Ciel
import app.ciel.drive.core.design.CielRadii
import app.ciel.drive.core.design.CielStatePill
import app.ciel.drive.core.design.GeistFontFamily
import app.ciel.drive.core.design.tabularNums
import app.ciel.drive.core.domain.EventRules
import app.ciel.drive.core.domain.EventSeverity
import app.ciel.drive.core.network.TraccarDevice
import app.ciel.drive.core.network.TraccarEvent
import app.ciel.drive.core.network.TraccarGeofence
import app.ciel.drive.core.network.parseIsoEpochMs
import app.ciel.drive.core.network.str
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private val EVENT_TIME_FMT = DateTimeFormatter.ofPattern("MMM d · h:mm a")

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EventsSheet(
    events: List<TraccarEvent>,
    devices: Map<Long, TraccarDevice>,
    geofences: Map<Long, TraccarGeofence>,
    onSelectDevice: (Long) -> Unit,
    onDismiss: () -> Unit,
) {
    val tok = Ciel.tokens
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    val rows = remember(events, devices, geofences) {
        events.mapNotNull { ev ->
            val geofence = ev.geofenceId?.let { geofences[it] }
            val display = EventRules.formatEventDisplay(
                eventType = ev.type,
                alarmKey = ev.attributes.str("alarm"),
                resultText = ev.attributes.str("result"),
                messageText = ev.attributes.str("message"),
                geofenceName = geofence?.name,
                geofenceKind = geofence?.attributes?.str("kind"),
            ) ?: return@mapNotNull null

            val deviceName = devices[ev.deviceId]?.name ?: "Vehicle"
            val epoch = parseIsoEpochMs(ev.eventTime)
            val timeStr = epoch?.let {
                Instant.ofEpochMilli(it).atZone(ZoneId.systemDefault()).format(EVENT_TIME_FMT)
            }.orEmpty()
            Triple(ev, display, deviceName to timeStr)
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        shape = RoundedCornerShape(topStart = CielRadii.HeroDeck, topEnd = CielRadii.HeroDeck),
        containerColor = tok.surface.deck,
        contentColor = tok.text.primary,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .padding(bottom = 24.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "Recent Alerts",
                    style = MaterialTheme.typography.titleMedium,
                    color = tok.text.primary,
                )
                CielStatePill(label = "${rows.size}", tone = tok.neutral)
            }

            Spacer(Modifier.height(12.dp))

            if (rows.isEmpty()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(CielRadii.Well))
                        .background(tok.surface.well)
                        .padding(20.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "No recent alerts in the last 24 hours.",
                        style = MaterialTheme.typography.bodySmall,
                        color = tok.text.secondary,
                    )
                }
            } else {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 420.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    items(rows, key = { (ev, _, _) -> ev.id.takeIf { it > 0 } ?: ev.hashCode().toLong() }) { (ev, display, meta) ->
                        val (deviceName, timeStr) = meta
                        val tone = when (display.severity) {
                            EventSeverity.SUCCESS -> tok.emerald
                            EventSeverity.WARNING -> tok.amber
                            EventSeverity.ERROR -> tok.crimson
                            EventSeverity.INFO -> tok.accent
                        }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(CielRadii.Control))
                                .background(tok.surface.well)
                                .border(1.dp, tok.surface.hairline, RoundedCornerShape(CielRadii.Control))
                                .clickable {
                                    onSelectDevice(ev.deviceId)
                                    onDismiss()
                                }
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(modifier = Modifier.width(120.dp)) {
                                CielStatePill(label = display.badge, tone = tone)
                            }
                            Spacer(Modifier.width(10.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(
                                        text = deviceName,
                                        fontFamily = GeistFontFamily,
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 12.5.sp,
                                        color = tok.text.primary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f),
                                    )
                                    if (timeStr.isNotBlank()) {
                                        Text(
                                            text = timeStr,
                                            style = MaterialTheme.typography.labelMedium.tabularNums(),
                                            fontSize = 10.5.sp,
                                            color = tok.text.tertiary,
                                        )
                                    }
                                }
                                Text(
                                    text = display.subtitle,
                                    style = MaterialTheme.typography.bodySmall,
                                    fontSize = 11.5.sp,
                                    color = tok.text.secondary,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
