package app.ciel.drive.core.design

import androidx.compose.animation.core.FiniteAnimationSpec
import androidx.compose.animation.core.SpringSpec
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.spring
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp

/**
 * M3 Expressive spring physics matching `docs/ui-design-system.md` §2.2,
 * with instant `snap()` fallbacks when system reduced motion is enabled.
 */
object CielMotion {
    fun <T> expressiveSpatialDefault(): SpringSpec<T> = spring(
        dampingRatio = 0.8f,
        stiffness = 380f,
    )

    fun <T> expressiveSpatialFast(): SpringSpec<T> = spring(
        dampingRatio = 0.6f,
        stiffness = 800f,
    )

    fun <T> standardSpatialDefault(): SpringSpec<T> = spring(
        dampingRatio = 0.9f,
        stiffness = 700f,
    )

    fun <T> standardSpatialFast(): SpringSpec<T> = spring(
        dampingRatio = 0.9f,
        stiffness = 1400f,
    )

    fun effectsDefault(): SpringSpec<Color> = spring(
        dampingRatio = 1.0f,
        stiffness = 1600f,
    )

    fun effectsFast(): SpringSpec<Float> = spring(
        dampingRatio = 1.0f,
        stiffness = 3800f,
    )

    fun dpStandardFast(): SpringSpec<Dp> = spring(
        dampingRatio = 0.9f,
        stiffness = 1400f,
    )

    fun <T> spatialDefault(reducedMotion: Boolean): FiniteAnimationSpec<T> =
        if (reducedMotion) snap() else expressiveSpatialDefault()

    fun <T> spatialFast(reducedMotion: Boolean): FiniteAnimationSpec<T> =
        if (reducedMotion) snap() else standardSpatialFast()

    fun dpFast(reducedMotion: Boolean): FiniteAnimationSpec<Dp> =
        if (reducedMotion) snap() else dpStandardFast()

    fun colorEffects(reducedMotion: Boolean): FiniteAnimationSpec<Color> =
        if (reducedMotion) snap() else effectsDefault()

    const val PRESS_CARD = 0.99f
    const val PRESS_BUTTON = 0.97f
    const val PRESS_ICON = 0.92f
}
