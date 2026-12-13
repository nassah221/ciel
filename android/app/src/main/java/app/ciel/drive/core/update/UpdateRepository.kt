package app.ciel.drive.core.update

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.IOException

sealed class UpdateCheckResult {
    data class Available(val manifest: UpdateManifest) : UpdateCheckResult()
    data object UpToDate : UpdateCheckResult()
    data class Error(val message: String) : UpdateCheckResult()
}

class UpdateRepository(
    private val context: Context,
    private val client: OkHttpClient = OkHttpClient(),
) {
    suspend fun checkForUpdate(
        manifestUrl: String,
        currentVersionCode: Int,
    ): UpdateCheckResult = withContext(Dispatchers.IO) {
        try {
            val request = Request.Builder()
                .url(manifestUrl)
                .header("Cache-Control", "no-cache")
                .build()
            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) {
                    return@withContext UpdateCheckResult.Error("HTTP ${response.code}")
                }
                val body = response.body?.string()
                    ?: return@withContext UpdateCheckResult.Error("Empty manifest")
                val manifest = UpdateVerifier.parseManifest(body)
                if (UpdateVerifier.isUpdateAvailable(currentVersionCode, manifest)) {
                    UpdateCheckResult.Available(manifest)
                } else {
                    UpdateCheckResult.UpToDate
                }
            }
        } catch (e: Exception) {
            UpdateCheckResult.Error(e.message ?: "Update check failed")
        }
    }

    suspend fun downloadVerifiedApk(
        manifestUrl: String,
        manifest: UpdateManifest,
        onProgress: (Float) -> Unit = {},
    ): File = withContext(Dispatchers.IO) {
        val resolvedUrl = resolveApkUrl(manifestUrl, manifest.apkUrl)
        val updatesDir = File(context.cacheDir, "updates").apply { mkdirs() }
        val safeName = manifest.versionName.replace(Regex("[^A-Za-z0-9._-]"), "_")
        val targetFile = File(updatesDir, "ciel-$safeName.apk")
        val tmpFile = File(updatesDir, "ciel-$safeName.apk.part")

        val request = Request.Builder().url(resolvedUrl).build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                throw IOException("Failed to download APK: HTTP ${response.code}")
            }
            val body = response.body ?: throw IOException("Empty APK response")
            val totalBytes = body.contentLength().takeIf { it > 0 } ?: manifest.sizeBytes

            body.byteStream().use { input ->
                tmpFile.outputStream().use { output ->
                    val buffer = ByteArray(16 * 1024)
                    var downloaded = 0L
                    while (true) {
                        val read = input.read(buffer)
                        if (read <= 0) break
                        output.write(buffer, 0, read)
                        downloaded += read
                        if (totalBytes > 0) {
                            onProgress((downloaded.toFloat() / totalBytes.toFloat()).coerceIn(0f, 1f))
                        }
                    }
                }
            }
        }

        if (!UpdateVerifier.verifySha256(tmpFile, manifest.sha256)) {
            tmpFile.delete()
            throw SecurityException("Downloaded APK failed SHA-256 integrity check")
        }

        if (targetFile.exists()) targetFile.delete()
        if (!tmpFile.renameTo(targetFile)) {
            tmpFile.copyTo(targetFile, overwrite = true)
            tmpFile.delete()
        }
        onProgress(1f)
        targetFile
    }

    private fun resolveApkUrl(manifestUrl: String, apkUrl: String): String {
        if (apkUrl.startsWith("http://") || apkUrl.startsWith("https://")) return apkUrl
        val base = manifestUrl.toHttpUrlOrNull() ?: return apkUrl
        return base.resolve(apkUrl)?.toString() ?: apkUrl
    }
}
