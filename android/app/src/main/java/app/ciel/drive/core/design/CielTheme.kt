package app.ciel.drive.core.design

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.provider.Settings
import android.view.WindowManager
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.ciel.drive.R
import dev.chrisbanes.haze.HazePerformanceMode
import dev.chrisbanes.haze.LocalHazePerformanceMode
import dev.chrisbanes.haze.blur.HazeBlurStyle
import dev.chrisbanes.haze.blur.LocalHazeBlurStyle
import java.util.function.Consumer

val GeistFontFamily = FontFamily(
    Font(R.font.geist_regular, FontWeight.Normal),
    Font(R.font.geist_medium, FontWeight.Medium),
    Font(R.font.geist_semibold, FontWeight.SemiBold),
    Font(R.font.geist_bold, FontWeight.Bold),
    Font(R.font.geist_extrabold, FontWeight.ExtraBold),
)

/**
 * Concentric radius ladder (`R_inner = max(0, R_outer - P)`) + Horizon Deck hero radii.
 */
object CielRadii {
    val HeroDeck = 28.dp
    val HeroCard = 26.dp
    val SectionCard = 22.dp
    val Card = 16.dp
    val RefuelBanner = 14.dp
    val SegmentedOuter = 14.dp
    val Control = 12.dp
    val SegmentedInner = 10.dp
    val Well = 8.dp
    val Pill = 999.dp
}

val LocalCielTokens = staticCompositionLocalOf { DarkCielTokens }
val LocalGlassEnabled = staticCompositionLocalOf { false }
val LocalReducedMotion = staticCompositionLocalOf { false }

object Ciel {
    val tokens: CielTokens
        @Composable get() = LocalCielTokens.current

    val glassEnabled: Boolean
        @Composable get() = LocalGlassEnabled.current

    val reducedMotion: Boolean
        @Composable get() = LocalReducedMotion.current
}

fun TextStyle.tabularNums(): TextStyle = copy(fontFeatureSettings = "tnum")

private val CielShapes = Shapes(
    extraSmall = RoundedCornerShape(4.dp),
    small = RoundedCornerShape(8.dp),
    medium = RoundedCornerShape(12.dp),
    large = RoundedCornerShape(16.dp),
    extraLarge = RoundedCornerShape(28.dp),
)

private fun buildTypography() = Typography(
    headlineSmall = TextStyle(
        fontFamily = GeistFontFamily,
        fontWeight = FontWeight.ExtraBold,
        fontSize = 22.sp,
        lineHeight = 28.sp,
        letterSpacing = (-0.4).sp,
    ),
    titleLarge = TextStyle(
        fontFamily = GeistFontFamily,
        fontWeight = FontWeight.ExtraBold,
        fontSize = 20.sp,
        lineHeight = 26.sp,
        letterSpacing = (-0.35).sp,
    ),
    titleMedium = TextStyle(
        fontFamily = GeistFontFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 16.sp,
        lineHeight = 22.sp,
        letterSpacing = (-0.25).sp,
    ),
    titleSmall = TextStyle(
        fontFamily = GeistFontFamily,
        fontWeight = FontWeight.ExtraBold,
        fontSize = 13.5.sp,
        lineHeight = 18.sp,
        letterSpacing = (-0.15).sp,
    ),
    bodyMedium = TextStyle(
        fontFamily = GeistFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp,
    ),
    bodySmall = TextStyle(
        fontFamily = GeistFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp,
    ),
    labelMedium = TextStyle(
        fontFamily = GeistFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 11.5.sp,
        lineHeight = 15.sp,
    ),
)

@Composable
private fun rememberSystemBlurEnabled(): Boolean {
    val context = LocalContext.current
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return false
    val wm = remember(context) {
        context.getSystemService(Context.WINDOW_SERVICE) as? WindowManager
    } ?: return false
    var enabled by remember(wm) { mutableStateOf(wm.isCrossWindowBlurEnabled) }
    DisposableEffect(wm) {
        val listener = Consumer<Boolean> { enabled = it }
        wm.addCrossWindowBlurEnabledListener(listener)
        onDispose { wm.removeCrossWindowBlurEnabledListener(listener) }
    }
    return enabled
}

@Composable
private fun rememberSystemReducedMotion(): Boolean {
    val context = LocalContext.current
    return remember(context) {
        val scale = runCatching {
            Settings.Global.getFloat(
                context.contentResolver,
                Settings.Global.ANIMATOR_DURATION_SCALE,
                1f,
            )
        }.getOrDefault(1f)
        scale == 0f
    }
}

@Composable
fun CielTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    reduceBlur: Boolean = false,
    content: @Composable () -> Unit,
) {
    val context = LocalContext.current
    val tokens = if (darkTheme) DarkCielTokens else LightCielTokens
    val systemBlurEnabled = rememberSystemBlurEnabled()
    val glassEnabled = systemBlurEnabled && !reduceBlur
    val reducedMotion = rememberSystemReducedMotion()

    val performanceMode = remember(context) {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        if (am?.isLowRamDevice == true) HazePerformanceMode.Performance else HazePerformanceMode.Default
    }
    val blurStyle = remember {
        HazeBlurStyle {
            blurEnabled(true)
            blurRadius(22.dp)
            noiseFactor(0.06f)
        }
    }

    val colorScheme = if (darkTheme) {
        darkColorScheme(
            primary = tokens.accent.solid,
            onPrimary = tokens.accent.onSolid,
            primaryContainer = tokens.accent.soft,
            onPrimaryContainer = tokens.accent.text,
            background = tokens.surface.page,
            onBackground = tokens.text.primary,
            surface = tokens.surface.deck,
            onSurface = tokens.text.primary,
            surfaceVariant = tokens.surface.well,
            onSurfaceVariant = tokens.text.secondary,
            surfaceContainerLowest = tokens.surface.well,
            surfaceContainerLow = tokens.surface.deck,
            surfaceContainer = tokens.surface.deckSoft,
            surfaceContainerHigh = tokens.surface.raised,
            surfaceContainerHighest = tokens.surface.control,
            outline = tokens.surface.hairlineStrong,
            outlineVariant = tokens.surface.hairline,
            error = tokens.crimson.solid,
            onError = tokens.crimson.onSolid,
        )
    } else {
        lightColorScheme(
            primary = tokens.accent.solid,
            onPrimary = tokens.accent.onSolid,
            primaryContainer = tokens.accent.soft,
            onPrimaryContainer = tokens.accent.text,
            background = tokens.surface.page,
            onBackground = tokens.text.primary,
            surface = tokens.surface.deck,
            onSurface = tokens.text.primary,
            surfaceVariant = tokens.surface.well,
            onSurfaceVariant = tokens.text.secondary,
            surfaceContainerLowest = tokens.surface.deck,
            surfaceContainerLow = tokens.surface.deckSoft,
            surfaceContainer = tokens.surface.control,
            surfaceContainerHigh = tokens.surface.well,
            surfaceContainerHighest = tokens.surface.input,
            outline = tokens.surface.hairlineStrong,
            outlineVariant = tokens.surface.hairline,
            error = tokens.crimson.solid,
            onError = tokens.crimson.onSolid,
        )
    }

    CompositionLocalProvider(
        LocalCielTokens provides tokens,
        LocalGlassEnabled provides glassEnabled,
        LocalReducedMotion provides reducedMotion,
        LocalHazePerformanceMode provides performanceMode,
        LocalHazeBlurStyle provides blurStyle,
    ) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = buildTypography(),
            shapes = CielShapes,
            content = content,
        )
    }
}
