package app.ciel.drive.feature.nav

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DirectionsCar
import androidx.compose.material.icons.outlined.Map
import androidx.compose.material.icons.outlined.Route
import androidx.compose.material.icons.rounded.DirectionsCar
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.MyLocation
import androidx.compose.material.icons.rounded.Route
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.ciel.drive.core.design.Ciel
import app.ciel.drive.core.design.CielMotion
import app.ciel.drive.core.design.CielRadii
import app.ciel.drive.core.design.GeistFontFamily
import app.ciel.drive.core.design.cielFrostedChrome
import dev.chrisbanes.haze.HazeState

enum class MainNavTab(
    val label: String,
    val filledIcon: ImageVector,
    val outlinedIcon: ImageVector,
) {
    MAP("Map", Icons.Rounded.Map, Icons.Outlined.Map),
    TRIPS("Trips", Icons.Rounded.Route, Icons.Outlined.Route),
    GARAGE("Garage", Icons.Rounded.DirectionsCar, Icons.Outlined.DirectionsCar),
}

/**
 * Horizon Deck bottom chrome row:
 * - Frosted glass 3-tab floating pill (`60dp` height) with sliding Sky Glass Lens and drag-to-switch.
 * - Optional detached circular Follow-Car FAB (`56dp`) beside the pill when on the Map tab.
 */
@Composable
fun FloatingBottomNav(
    selectedTab: MainNavTab,
    socketDisconnected: Boolean,
    pendingRefuelCount: Int,
    hazeState: HazeState?,
    onSelectTab: (MainNavTab) -> Unit,
    modifier: Modifier = Modifier,
    showFollowFab: Boolean = false,
    followMode: Boolean = false,
    onToggleFollow: () -> Unit = {},
) {
    val tok = Ciel.tokens
    val reducedMotion = Ciel.reducedMotion
    val haptics = LocalHapticFeedback.current
    val density = LocalDensity.current
    val tabs = MainNavTab.entries
    val selectedIndex = tabs.indexOf(selectedTab).coerceAtLeast(0)

    var dragAccumulatedPx by remember { mutableFloatStateOf(0f) }

    Row(
        modifier = modifier
            .widthIn(max = 390.dp)
            .fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        val pillShape = RoundedCornerShape(CielRadii.Pill)

        // Frosted Glass Navigation Pill
        BoxWithConstraints(
            modifier = Modifier
                .weight(1f)
                .height(60.dp)
                .cielFrostedChrome(
                    hazeState = hazeState,
                    shape = pillShape,
                    strong = true,
                    elevation = 14.dp,
                )
                .padding(5.dp)
                .pointerInput(selectedIndex) {
                    val thresholdPx = with(density) { 42.dp.toPx() }
                    detectHorizontalDragGestures(
                        onDragStart = { dragAccumulatedPx = 0f },
                        onHorizontalDrag = { _, dragAmount ->
                            dragAccumulatedPx += dragAmount
                        },
                        onDragEnd = {
                            if (dragAccumulatedPx > thresholdPx && selectedIndex < tabs.lastIndex) {
                                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                onSelectTab(tabs[selectedIndex + 1])
                            } else if (dragAccumulatedPx < -thresholdPx && selectedIndex > 0) {
                                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                onSelectTab(tabs[selectedIndex - 1])
                            }
                            dragAccumulatedPx = 0f
                        },
                    )
                },
        ) {
            val slotWidth = maxWidth / tabs.size
            val lensOffset by animateDpAsState(
                targetValue = slotWidth * selectedIndex,
                animationSpec = CielMotion.dpFast(reducedMotion),
                label = "navLensSlide",
            )

            // Sliding Sky Glass Lens
            Box(
                modifier = Modifier
                    .offset(x = lensOffset)
                    .width(slotWidth)
                    .fillMaxHeight()
                    .clip(pillShape)
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(
                                tok.surface.skyGlassLensTop,
                                tok.surface.skyGlassLensBottom,
                            ),
                        ),
                    )
                    .border(0.75.dp, tok.surface.skyGlassLensRim, pillShape)
                    .drawBehind {
                        drawLine(
                            color = Color.White.copy(alpha = if (tok.isDark) 0.24f else 0.90f),
                            start = Offset(size.height * 0.42f, 1.dp.toPx()),
                            end = Offset(size.width - size.height * 0.42f, 1.dp.toPx()),
                            strokeWidth = 1.dp.toPx(),
                        )
                    },
            )

            Row(
                modifier = Modifier.fillMaxSize(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                tabs.forEach { tab ->
                    val active = tab == selectedTab
                    val contentColor by animateColorAsState(
                        targetValue = if (active) tok.text.onSkyGlassLens else tok.text.tertiary,
                        animationSpec = CielMotion.colorEffects(reducedMotion),
                        label = "navItemTint",
                    )
                    val dotColor: Color? = when {
                        tab == MainNavTab.MAP && socketDisconnected -> tok.crimson.solid
                        tab == MainNavTab.GARAGE && pendingRefuelCount > 0 -> tok.amber.solid
                        else -> null
                    }

                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .clip(pillShape)
                            .clickable(
                                interactionSource = remember { MutableInteractionSource() },
                                indication = null,
                                role = Role.Tab,
                                onClick = {
                                    if (!active) {
                                        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        onSelectTab(tab)
                                    }
                                },
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Box {
                                Icon(
                                    imageVector = if (active) tab.filledIcon else tab.outlinedIcon,
                                    contentDescription = tab.label,
                                    tint = contentColor,
                                    modifier = Modifier.size(20.dp),
                                )
                                if (dotColor != null) {
                                    Box(
                                        modifier = Modifier
                                            .align(Alignment.TopEnd)
                                            .offset(x = 3.dp, y = (-1).dp)
                                            .size(7.dp)
                                            .clip(CircleShape)
                                            .background(dotColor)
                                            .border(1.5.dp, tok.surface.deck, CircleShape),
                                    )
                                }
                            }
                            Text(
                                text = tab.label,
                                fontFamily = GeistFontFamily,
                                fontWeight = FontWeight.Bold,
                                fontSize = 10.5.sp,
                                letterSpacing = (-0.1).sp,
                                color = contentColor,
                                maxLines = 1,
                            )
                        }
                    }
                }
            }
        }

        // Detached Circular Follow-Car FAB (solid Sky Azure when following, frosted when detached)
        if (showFollowFab) {
            val fabTint by animateColorAsState(
                targetValue = if (followMode) tok.accent.onSolid else tok.text.primary,
                animationSpec = CielMotion.colorEffects(reducedMotion),
                label = "followFabTint",
            )
            val fabModifier = if (followMode) {
                Modifier
                    .size(56.dp)
                    .shadow(
                        elevation = 12.dp,
                        shape = CircleShape,
                        ambientColor = Color(0x702563EB),
                        spotColor = Color(0x702563EB),
                    )
                    .clip(CircleShape)
                    .background(tok.accent.solid)
                    .drawBehind {
                        drawRect(
                            brush = Brush.verticalGradient(
                                0f to Color.White.copy(alpha = 0.28f),
                                0.36f to Color.Transparent,
                            ),
                        )
                    }
                    .border(0.75.dp, tok.accent.border, CircleShape)
            } else {
                Modifier
                    .size(56.dp)
                    .cielFrostedChrome(
                        hazeState = hazeState,
                        shape = CircleShape,
                        strong = true,
                        elevation = 12.dp,
                    )
            }

            Box(
                modifier = fabModifier.clickable(
                    role = Role.Button,
                    onClick = {
                        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        onToggleFollow()
                    },
                ),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.MyLocation,
                    contentDescription = if (followMode) "Following vehicle" else "Center on vehicle",
                    tint = fabTint,
                    modifier = Modifier.size(20.dp),
                )
            }
        }
    }
}
