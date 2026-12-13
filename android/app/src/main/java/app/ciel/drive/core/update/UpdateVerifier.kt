package app.ciel.drive.core.update

import kotlinx.serialization.json.Json
import java.io.File
import java.io.InputStream
import java.security.MessageDigest

/**
 * Pure JVM update manifest parser and SHA-256 verification utility.
 */
object UpdateVerifier {
    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
    }

    private val hexRegex = Regex("^[0-9a-fA-F]{64}$")

    fun parseManifest(rawJson: String): UpdateManifest =
        json.decodeFromString(UpdateManifest.serializer(), rawJson)

    fun isUpdateAvailable(currentVersionCode: Int, manifest: UpdateManifest): Boolean =
        manifest.versionCode > currentVersionCode

    fun sha256Hex(bytes: ByteArray): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
        return digest.joinToString("") { "%02x".format(it) }
    }

    fun sha256Hex(input: InputStream): String {
        val md = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(8192)
        while (true) {
            val read = input.read(buffer)
            if (read <= 0) break
            md.update(buffer, 0, read)
        }
        return md.digest().joinToString("") { "%02x".format(it) }
    }

    fun verifySha256(bytes: ByteArray, expectedHex: String): Boolean {
        val normalized = expectedHex.trim()
        if (!hexRegex.matches(normalized)) return false
        return sha256Hex(bytes).equals(normalized, ignoreCase = true)
    }

    fun verifySha256(file: File, expectedHex: String): Boolean {
        if (!file.exists() || !file.isFile) return false
        val normalized = expectedHex.trim()
        if (!hexRegex.matches(normalized)) return false
        return file.inputStream().use { sha256Hex(it) }.equals(normalized, ignoreCase = true)
    }
}
