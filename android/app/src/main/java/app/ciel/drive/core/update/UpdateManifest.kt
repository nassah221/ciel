package app.ciel.drive.core.update

import kotlinx.serialization.Serializable

@Serializable
data class UpdateManifest(
    val versionCode: Int,
    val versionName: String,
    val apkUrl: String,
    val sha256: String,
    val sizeBytes: Long = 0L,
    val minSupportedVersionCode: Int = 1,
    val releasedAt: String = "",
    val changelog: List<String> = emptyList(),
)
