package app.ciel.drive.feature.map

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.Shader
import app.ciel.drive.core.domain.VehicleLiveState

object MapMarkerBitmaps {
    const val ICON_MOVING = "ciel-medallion-moving"
    const val ICON_PARKED = "ciel-medallion-parked"
    const val ICON_ACC = "ciel-medallion-acc"
    const val ICON_ALERT = "ciel-medallion-alert"
    const val ICON_OFFLINE = "ciel-medallion-offline"
    const val ICON_HEADING = "ciel-orbital-heading"

    fun iconIdForState(state: VehicleLiveState): String = when (state) {
        VehicleLiveState.MOVING -> ICON_MOVING
        VehicleLiveState.PARKED -> ICON_PARKED
        VehicleLiveState.ACC_BRAKE, VehicleLiveState.DOOR_OPEN -> ICON_ACC
        VehicleLiveState.FUEL_CUT -> ICON_ALERT
        VehicleLiveState.OFFLINE -> ICON_OFFLINE
    }

    fun buildAll(context: Context, isDark: Boolean): Map<String, Bitmap> {
        val density = context.resources.displayMetrics.density
        return mapOf(
            ICON_MOVING to drawMedallion(
                density = density,
                coreColor = Color.parseColor(if (isDark) "#4ADE9A" else "#0C7D55"),
                isDark = isDark,
            ),
            ICON_PARKED to drawMedallion(
                density = density,
                coreColor = Color.parseColor(if (isDark) "#60A5FA" else "#2563EB"),
                isDark = isDark,
            ),
            ICON_ACC to drawMedallion(
                density = density,
                coreColor = Color.parseColor(if (isDark) "#F2BE54" else "#D99B26"),
                isDark = isDark,
            ),
            ICON_ALERT to drawMedallion(
                density = density,
                coreColor = Color.parseColor(if (isDark) "#F4728A" else "#C81E45"),
                isDark = isDark,
            ),
            ICON_OFFLINE to drawMedallion(
                density = density,
                coreColor = Color.parseColor(if (isDark) "#94A3B8" else "#64748B"),
                isDark = isDark,
            ),
            ICON_HEADING to drawHeadingChevron(
                density = density,
                fillColor = Color.parseColor(if (isDark) "#60A5FA" else "#2563EB"),
            ),
        )
    }

    private fun drawMedallion(density: Float, coreColor: Int, isDark: Boolean): Bitmap {
        val sizePx = (44f * density).toInt().coerceAtLeast(60)
        val bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val cx = sizePx / 2f
        val cy = sizePx / 2f

        // Soft ambient aura
        val auraPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            shader = RadialGradient(
                cx,
                cy,
                sizePx * 0.46f,
                intArrayOf(
                    Color.argb(if (isDark) 82 else 64, Color.red(coreColor), Color.green(coreColor), Color.blue(coreColor)),
                    Color.TRANSPARENT,
                ),
                floatArrayOf(0.28f, 1f),
                Shader.TileMode.CLAMP,
            )
        }
        canvas.drawCircle(cx, cy, sizePx * 0.46f, auraPaint)

        // Subtle drop shadow under glacier halo
        val shadowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb(if (isDark) 110 else 65, 5, 10, 22)
        }
        canvas.drawCircle(cx, cy + 1.5f * density, 14.8f * density, shadowPaint)

        // Crisp 1.5dp glacier halo (#E8F3FF)
        val haloRadius = 14.5f * density
        val haloPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#E8F3FF")
        }
        canvas.drawCircle(cx, cy, haloRadius, haloPaint)

        // Semantic core circle (12.5dp)
        val coreRadius = 12.5f * density
        val corePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = coreColor
        }
        canvas.drawCircle(cx, cy, coreRadius, corePaint)

        // Crisp white navigation delta glyph
        val glyphPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            style = Paint.Style.FILL
        }
        val r = 5.6f * density
        val path = Path().apply {
            moveTo(cx, cy - r)
            lineTo(cx + r * 0.78f, cy + r * 0.78f)
            lineTo(cx, cy + r * 0.36f)
            lineTo(cx - r * 0.78f, cy + r * 0.78f)
            close()
        }
        canvas.drawPath(path, glyphPaint)

        return bitmap
    }

    private fun drawHeadingChevron(density: Float, fillColor: Int): Bitmap {
        val sizePx = (52f * density).toInt().coerceAtLeast(68)
        val bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val cx = sizePx / 2f
        val tipY = 3.0f * density
        val wingW = 5.0f * density
        val baseH = 7.8f * density

        val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#081830")
            style = Paint.Style.STROKE
            strokeWidth = 2.2f * density
            strokeJoin = Paint.Join.ROUND
        }
        val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = fillColor
            style = Paint.Style.FILL
        }

        val chevron = Path().apply {
            moveTo(cx, tipY)
            lineTo(cx + wingW, tipY + baseH)
            lineTo(cx, tipY + baseH * 0.65f)
            lineTo(cx - wingW, tipY + baseH)
            close()
        }
        canvas.drawPath(chevron, strokePaint)
        canvas.drawPath(chevron, fillPaint)
        return bitmap
    }
}
