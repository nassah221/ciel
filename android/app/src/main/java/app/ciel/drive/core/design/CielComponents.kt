package app.ciel.drive.core.design

import android.annotation.SuppressLint
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.DirectionsCar
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.ciel.drive.core.domain.VehiclePreset
import dev.chrisbanes.haze.HazeInput
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.blur.HazeBlurStyle
import dev.chrisbanes.haze.blur.hazeBlur

/**
 * Tier-1 frosted glass chrome modifier backed by Haze 2.0.1 with an automatic, zero-layer
 * opaque surface fallback when blur is unavailable or reduced transparency is enabled.
 */
fun Modifier.cielFrostedChrome(
    hazeState: HazeState?,
    shape: Shape,
    strong: Boolean = true,
    elevation: Dp = 10.dp,
    borderColor: Color? = null,
    tintOverride: Color? = null,
    opaqueOverride: Color? = null,
): Modifier = composed {
    val tok = Ciel.tokens
    val activeHaze = if (Ciel.glassEnabled) hazeState else null
    val glassOn = activeHaze != null
    val radius = if (strong) 26.dp else 20.dp
    val style = remember(radius) {
        HazeBlurStyle {
            blurEnabled(true)
            blurRadius(radius)
            noiseFactor(0.05f)
        }
    }
    val tint = tintOverride ?: if (strong) tok.surface.frostStrong else tok.surface.frostBg
    val opaque = opaqueOverride ?: tok.surface.frostOpaque
    val stroke = borderColor ?: if (glassOn) tok.surface.frostBorder else tok.surface.hairlineStrong

    val base = this
        .shadow(
            elevation = elevation,
            shape = shape,
            ambientColor = tok.surface.frostRimOuter,
            spotColor = tok.surface.frostRimOuter,
        )
        .clip(shape)

    val blurred = if (activeHaze != null) {
        base
            .hazeBlur(
                input = HazeInput.Backdrop(activeHaze),
                style = style,
            )
            .background(tint, shape)
    } else {
        base.background(opaque, shape)
    }

    blurred
        .drawBehind {
            drawRect(
                brush = Brush.verticalGradient(
                    0f to tok.surface.glassSheenTop.copy(alpha = if (tok.isDark) 0.14f else 0.55f),
                    0.34f to Color.Transparent,
                ),
            )
        }
        .border(0.75.dp, stroke, shape)
}

/**
 * Clean zero-bleed studio vehicle cutout with a soft elliptical tire grounding shadow.
 * No synthetic headlight beams, wheel rotors, or glowing canvas effects.
 */
@SuppressLint("DiscouragedApi")
@Composable
fun CielVehicleCutout(
    preset: VehiclePreset?,
    contentDescription: String,
    modifier: Modifier = Modifier,
    showGroundingShadow: Boolean = true,
) {
    val tok = Ciel.tokens
    val context = LocalContext.current
    val drawableId = remember(preset?.drawableName) {
        preset?.drawableName?.let { name ->
            context.resources.getIdentifier(name, "drawable", context.packageName)
        } ?: 0
    }

    Box(modifier = modifier, contentAlignment = Alignment.Center) {
        if (showGroundingShadow) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val shadowW = size.width * 0.78f
                val shadowH = (size.height * 0.16f).coerceAtLeast(10.dp.toPx())
                val cx = size.width * 0.50f
                val cy = size.height * 0.87f
                drawOval(
                    brush = Brush.radialGradient(
                        colors = listOf(
                            tok.surface.carShadow,
                            tok.surface.carShadow.copy(alpha = tok.surface.carShadow.alpha * 0.36f),
                            Color.Transparent,
                        ),
                        center = Offset(cx, cy),
                        radius = shadowW * 0.55f,
                    ),
                    topLeft = Offset(cx - shadowW / 2f, cy - shadowH / 2f),
                    size = Size(shadowW, shadowH),
                )
            }
        }

        if (drawableId != 0) {
            Image(
                painter = painterResource(id = drawableId),
                contentDescription = contentDescription,
                contentScale = ContentScale.Fit,
                modifier = Modifier.fillMaxSize(),
            )
        } else {
            Icon(
                imageVector = Icons.Rounded.DirectionsCar,
                contentDescription = contentDescription,
                tint = tok.accent.solid,
                modifier = Modifier.size(40.dp),
            )
        }
    }
}

/**
 * Primary Ciel opaque content card container (`22dp` / `16dp` radius, subtle top sheen,
 * optional semantic rim accent for active Park Watch or Fuel Cut alerts).
 */
@Composable
fun CielDeckCard(
    modifier: Modifier = Modifier,
    cornerRadius: Dp = CielRadii.SectionCard,
    ambientRimColor: Color? = null,
    contentPadding: PaddingValues = PaddingValues(16.dp),
    content: @Composable ColumnScope.() -> Unit,
) {
    val tok = Ciel.tokens
    val reducedMotion = Ciel.reducedMotion
    val shape = RoundedCornerShape(cornerRadius)
    val animatedRim by animateColorAsState(
        targetValue = ambientRimColor ?: Color.Transparent,
        animationSpec = CielMotion.colorEffects(reducedMotion),
        label = "deckAmbientRim",
    )

    Box(
        modifier = modifier
            .fillMaxWidth()
            .shadow(
                elevation = if (tok.isDark) 10.dp else 6.dp,
                shape = shape,
                ambientColor = tok.surface.frostRimOuter,
                spotColor = tok.surface.frostRimOuter,
            )
            .clip(shape)
            .background(tok.surface.deck)
            .drawBehind {
                val radiusPx = cornerRadius.toPx()
                drawRect(
                    brush = Brush.verticalGradient(
                        0f to tok.surface.glassSheenTop.copy(alpha = if (tok.isDark) 0.08f else 0.40f),
                        0.26f to Color.Transparent,
                    ),
                )
                if (animatedRim.alpha > 0.01f) {
                    drawRoundRect(
                        color = animatedRim.copy(alpha = 0.58f),
                        cornerRadius = CornerRadius(radiusPx, radiusPx),
                        style = Stroke(width = 1.5.dp.toPx()),
                    )
                }
            }
            .border(0.75.dp, tok.surface.hairline, shape)
            .padding(contentPadding),
    ) {
        Column(modifier = Modifier.fillMaxWidth(), content = content)
    }
}

/**
 * Recessed instrument well (`14dp` / `8dp` radius) nested inside a Deck card.
 */
@Composable
fun CielInstrumentWell(
    modifier: Modifier = Modifier,
    cornerRadius: Dp = CielRadii.Control,
    padding: PaddingValues = PaddingValues(12.dp),
    content: @Composable ColumnScope.() -> Unit,
) {
    val tok = Ciel.tokens
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(cornerRadius))
            .background(tok.surface.well)
            .border(0.5.dp, tok.surface.hairline, RoundedCornerShape(cornerRadius))
            .padding(padding),
        content = content,
    )
}

/**
 * Tonal selection chip (`34dp` visual height, `48dp` touch target wrapper).
 */
@Composable
fun CielTonalChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val tok = Ciel.tokens
    val reducedMotion = Ciel.reducedMotion
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed) CielMotion.PRESS_BUTTON else 1f,
        animationSpec = CielMotion.spatialFast(reducedMotion),
        label = "chipPress",
    )
    val bgColor by animateColorAsState(
        targetValue = if (selected) tok.accent.soft else tok.surface.control,
        animationSpec = CielMotion.colorEffects(reducedMotion),
        label = "chipBg",
    )
    val borderColor by animateColorAsState(
        targetValue = if (selected) tok.accent.border else tok.surface.hairline,
        animationSpec = CielMotion.colorEffects(reducedMotion),
        label = "chipBorder",
    )
    val textColor by animateColorAsState(
        targetValue = if (selected) tok.accent.text else tok.text.secondary,
        animationSpec = CielMotion.colorEffects(reducedMotion),
        label = "chipText",
    )

    Box(
        modifier = modifier
            .defaultMinSize(minHeight = 48.dp)
            .clickable(
                interactionSource = interactionSource,
                indication = null,
                role = Role.Tab,
                onClick = onClick,
            ),
        contentAlignment = Alignment.Center,
    ) {
        Surface(
            modifier = Modifier
                .height(34.dp)
                .graphicsLayer {
                    scaleX = scale
                    scaleY = scale
                },
            shape = RoundedCornerShape(CielRadii.Pill),
            color = bgColor,
            border = BorderStroke(1.dp, borderColor),
        ) {
            Box(
                modifier = Modifier.padding(horizontal = 14.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = label,
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                    color = textColor,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

/**
 * Single primary solid Sky Azure CTA (`accent.solid` + `accent.onSolid`).
 */
@Composable
fun CielPrimaryButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    val tok = Ciel.tokens
    val reducedMotion = Ciel.reducedMotion
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed && enabled) CielMotion.PRESS_BUTTON else 1f,
        animationSpec = CielMotion.spatialFast(reducedMotion),
        label = "btnPress",
    )

    Button(
        onClick = onClick,
        enabled = enabled,
        interactionSource = interactionSource,
        shape = RoundedCornerShape(CielRadii.Pill),
        colors = ButtonDefaults.buttonColors(
            containerColor = tok.accent.solid,
            contentColor = tok.accent.onSolid,
        ),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
        modifier = modifier
            .defaultMinSize(minHeight = 48.dp)
            .graphicsLayer {
                scaleX = scale
                scaleY = scale
            },
    ) {
        Text(
            text = label,
            fontFamily = GeistFontFamily,
            fontWeight = FontWeight.ExtraBold,
            fontSize = 13.5.sp,
            maxLines = 1,
        )
    }
}

/**
 * Semantic state pill (`999dp` radius, `tone.soft` + `tone.border` + `tone.text`).
 */
@Composable
fun CielStatePill(
    label: String,
    tone: CielTone,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(CielRadii.Pill),
        color = tone.soft,
        border = BorderStroke(1.dp, tone.border),
    ) {
        Text(
            text = label,
            modifier = Modifier.padding(horizontal = 9.dp, vertical = 3.dp),
            fontFamily = GeistFontFamily,
            fontWeight = FontWeight.Bold,
            fontSize = 11.sp,
            color = tone.text,
            maxLines = 1,
        )
    }
}

/**
 * Carved segmented control following Concentric Border Radius Law:
 * 14dp outer track - 4dp padding = 10dp active pill radius.
 */
@Composable
fun <T> CielCarvedSegmentedDeck(
    options: List<Pair<T, String>>,
    selected: T,
    onSelect: (T) -> Unit,
    modifier: Modifier = Modifier,
) {
    val tok = Ciel.tokens
    val reducedMotion = Ciel.reducedMotion
    val selectedIndex = options.indexOfFirst { it.first == selected }.coerceAtLeast(0)

    BoxWithConstraints(
        modifier = modifier
            .fillMaxWidth()
            .height(44.dp)
            .clip(RoundedCornerShape(CielRadii.SegmentedOuter))
            .background(tok.surface.well)
            .border(1.dp, tok.surface.hairline, RoundedCornerShape(CielRadii.SegmentedOuter))
            .padding(4.dp),
    ) {
        val count = options.size.coerceAtLeast(1)
        val segmentWidth: Dp = maxWidth / count
        val indicatorOffset by animateDpAsState(
            targetValue = segmentWidth * selectedIndex,
            animationSpec = CielMotion.dpFast(reducedMotion),
            label = "segmentSlide",
        )

        Box(
            modifier = Modifier
                .offset(x = indicatorOffset)
                .width(segmentWidth)
                .fillMaxHeight()
                .clip(RoundedCornerShape(CielRadii.SegmentedInner))
                .background(tok.accent.soft)
                .border(1.dp, tok.accent.border, RoundedCornerShape(CielRadii.SegmentedInner)),
        )

        Row(
            modifier = Modifier.fillMaxWidth().fillMaxHeight(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            options.forEach { (value, title) ->
                val isSelected = value == selected
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .clip(RoundedCornerShape(CielRadii.SegmentedInner))
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            role = Role.Tab,
                            onClick = { onSelect(value) },
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = title,
                        fontFamily = GeistFontFamily,
                        fontWeight = if (isSelected) FontWeight.Bold else FontWeight.SemiBold,
                        fontSize = 13.sp,
                        color = if (isSelected) tok.accent.text else tok.text.secondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}
