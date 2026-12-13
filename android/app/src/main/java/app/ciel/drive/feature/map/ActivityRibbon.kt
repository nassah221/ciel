package app.ciel.drive.feature.map

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.ciel.drive.core.design.Ciel
import app.ciel.drive.core.design.CielMotion
import app.ciel.drive.core.design.GeistFontFamily
import app.ciel.drive.core.design.tabularNums
import app.ciel.drive.core.domain.ActivityRibbonMath
import app.ciel.drive.core.domain.RibbonTripInput
import app.ciel.drive.core.domain.TelemetryFormatter
import app.ciel.drive.core.network.TraccarTrip

@Composable
fun ActivityRibbon(
    trips: List<TraccarTrip>,
    totalTodayKm: Double,
    timeZoneId: String,
    modifier: Modifier = Modifier,
    onDeck: Boolean = false,
    isMoving: Boolean = false,
) {
    val tok = Ciel.tokens
    val deck = tok.cielDeck
    val reducedMotion = Ciel.reducedMotion

    val summary = remember(trips, totalTodayKm, timeZoneId) {
        ActivityRibbonMath.computeTodayRibbon(
            trips = trips.map {
                RibbonTripInput(
                    startTimeIso = it.startTime,
                    endTimeIso = it.endTime.takeIf { end -> end.isNotBlank() },
                    distanceMeters = it.distance,
                    maxSpeedKnots = it.maxSpeed,
                )
            },
            totalTodayKm = totalTodayKm,
            timeZoneId = timeZoneId,
        )
    } ?: return

    var selectedIdx by remember(trips) { mutableStateOf<Int?>(null) }
    val activeBar = selectedIdx?.let { idx -> summary.bars.firstOrNull { it.index == idx } }

    val titleColor = if (onDeck) deck.onDeck else tok.text.primary
    val metaColor = when {
        onDeck && activeBar != null -> deck.onDeck
        onDeck -> deck.onDeckMuted
        activeBar != null -> tok.accent.text
        else -> tok.text.tertiary
    }
    val footColor = if (onDeck) deck.onDeckSubtle else tok.text.tertiary

    Column(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = "Today's Activity",
                fontFamily = GeistFontFamily,
                fontWeight = FontWeight.Bold,
                fontSize = 12.sp,
                letterSpacing = (-0.15).sp,
                color = titleColor,
            )
            Text(
                text = activeBar?.label ?: summary.defaultSummaryText,
                style = MaterialTheme.typography.bodySmall.tabularNums(),
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                color = metaColor,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }

        Spacer(Modifier.height(7.dp))

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(12.dp),
            horizontalArrangement = Arrangement.spacedBy(3.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            val lastIdx = summary.bars.lastIndex
            summary.bars.forEachIndexed { listPos, bar ->
                val isSelected = selectedIdx == bar.index
                val isDimmed = selectedIdx != null && !isSelected
                val isLiveSegment = isMoving && listPos == lastIdx

                val baseSegmentColor = when {
                    onDeck && isLiveSegment -> deck.ribbonEmerald
                    onDeck -> deck.ribbonTrip
                    isLiveSegment -> tok.emerald.solid
                    else -> tok.accent.solid
                }
                val targetColor = when {
                    isSelected -> baseSegmentColor
                    isDimmed -> baseSegmentColor.copy(alpha = 0.34f)
                    else -> baseSegmentColor
                }
                val barColor by animateColorAsState(
                    targetValue = targetColor,
                    animationSpec = CielMotion.colorEffects(reducedMotion),
                    label = "ribbonSegColor",
                )
                val barHeight by animateDpAsState(
                    targetValue = if (isSelected) 9.dp else 6.dp,
                    animationSpec = CielMotion.dpFast(reducedMotion),
                    label = "ribbonSegHeight",
                )
                Box(
                    modifier = Modifier
                        .weight(bar.weight)
                        .height(barHeight)
                        .clip(RoundedCornerShape(999.dp))
                        .background(barColor)
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = {
                                selectedIdx = if (selectedIdx == bar.index) null else bar.index
                            },
                        ),
                )
            }
        }

        Spacer(Modifier.height(5.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = "First ${summary.firstStartLabel}",
                style = MaterialTheme.typography.labelMedium.tabularNums(),
                fontSize = 10.sp,
                fontWeight = FontWeight.Medium,
                color = footColor,
            )
            Text(
                text = "${TelemetryFormatter.formatDurationCompact(summary.totalDriveDurationMs)} driving",
                style = MaterialTheme.typography.labelMedium.tabularNums(),
                fontSize = 10.sp,
                fontWeight = FontWeight.Medium,
                color = footColor,
            )
            Text(
                text = "Last ${summary.lastEndLabel}",
                style = MaterialTheme.typography.labelMedium.tabularNums(),
                fontSize = 10.sp,
                fontWeight = FontWeight.Medium,
                color = footColor,
            )
        }

        if (onDeck) {
            Spacer(Modifier.height(12.dp))
            HorizontalDivider(thickness = 1.dp, color = deck.hairline)
        }
    }
}
