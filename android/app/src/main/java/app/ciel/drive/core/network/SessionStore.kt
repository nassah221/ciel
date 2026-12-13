package app.ciel.drive.core.network

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import app.ciel.drive.BuildConfig
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

enum class ThemeModePref {
    SYSTEM,
    DARK,
    LIGHT,
}

/**
 * Persists session server URL, user JSON, UI preferences, and Android Keystore AES-GCM
 * encrypted Traccar 6-month API token.
 */
class SessionStore(context: Context) {
    private val prefs = context.getSharedPreferences("ciel_session_prefs", Context.MODE_PRIVATE)

    var serverUrl: String
        get() = prefs.getString(KEY_SERVER_URL, "")?.takeIf { it.isNotBlank() }
            ?: BuildConfig.DEFAULT_SERVER_URL
        set(value) {
            prefs.edit().putString(KEY_SERVER_URL, normalizeServerUrl(value)).apply()
        }

    var selectedDeviceId: Long?
        get() = if (prefs.contains(KEY_SELECTED_DEVICE_ID)) {
            prefs.getLong(KEY_SELECTED_DEVICE_ID, -1L).takeIf { it > 0L }
        } else {
            null
        }
        set(value) {
            prefs.edit().apply {
                if (value == null) remove(KEY_SELECTED_DEVICE_ID) else putLong(KEY_SELECTED_DEVICE_ID, value)
            }.apply()
        }

    var mapStyleId: String
        get() = prefs.getString(KEY_MAP_STYLE, "googleRoad") ?: "googleRoad"
        set(value) {
            prefs.edit().putString(KEY_MAP_STYLE, value).apply()
        }

    var autoNightMap: Boolean
        get() = prefs.getBoolean(KEY_AUTO_NIGHT_MAP, true)
        set(value) {
            prefs.edit().putBoolean(KEY_AUTO_NIGHT_MAP, value).apply()
        }

    var themeMode: ThemeModePref
        get() = runCatching {
            ThemeModePref.valueOf(prefs.getString(KEY_THEME_MODE, ThemeModePref.SYSTEM.name) ?: ThemeModePref.SYSTEM.name)
        }.getOrDefault(ThemeModePref.SYSTEM)
        set(value) {
            prefs.edit().putString(KEY_THEME_MODE, value.name).apply()
        }

    var reduceBlur: Boolean
        get() = prefs.getBoolean(KEY_REDUCE_BLUR, false)
        set(value) {
            prefs.edit().putBoolean(KEY_REDUCE_BLUR, value).apply()
        }

    fun getCachedUser(): TraccarUser? {
        val raw = prefs.getString(KEY_USER_JSON, null) ?: return null
        return runCatching { TraccarJson.decodeFromString(TraccarUser.serializer(), raw) }.getOrNull()
    }

    fun saveCachedUser(user: TraccarUser?) {
        prefs.edit().apply {
            if (user == null) {
                remove(KEY_USER_JSON)
            } else {
                putString(KEY_USER_JSON, TraccarJson.encodeToString(TraccarUser.serializer(), user))
            }
        }.apply()
    }

    fun saveAuthToken(token: String) {
        val encrypted = encryptToken(token) ?: return
        prefs.edit().putString(KEY_AUTH_TOKEN_ENC, encrypted).apply()
    }

    fun getAuthToken(): String? {
        val raw = prefs.getString(KEY_AUTH_TOKEN_ENC, null) ?: return null
        val decrypted = decryptToken(raw)
        if (decrypted == null) {
            prefs.edit().remove(KEY_AUTH_TOKEN_ENC).apply()
        }
        return decrypted
    }

    fun clearAuth() {
        prefs.edit()
            .remove(KEY_AUTH_TOKEN_ENC)
            .remove(KEY_USER_JSON)
            .apply()
    }

    private fun getOrCreateKey(): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        val existing = (keyStore.getEntry(KEY_ALIAS, null) as? KeyStore.SecretKeyEntry)?.secretKey
        if (existing != null) return existing

        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        val spec = KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        generator.init(spec)
        return generator.generateKey()
    }

    private fun encryptToken(plain: String): String? = runCatching {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        val iv = cipher.iv
        val ciphertext = cipher.doFinal(plain.toByteArray(Charsets.UTF_8))
        val combined = ByteArray(1 + iv.size + ciphertext.size)
        combined[0] = iv.size.toByte()
        System.arraycopy(iv, 0, combined, 1, iv.size)
        System.arraycopy(ciphertext, 0, combined, 1 + iv.size, ciphertext.size)
        Base64.encodeToString(combined, Base64.NO_WRAP)
    }.getOrNull()

    private fun decryptToken(encoded: String): String? = runCatching {
        val combined = Base64.decode(encoded, Base64.NO_WRAP)
        if (combined.size < 14) return null
        val ivLen = combined[0].toInt() and 0xFF
        if (combined.size <= 1 + ivLen) return null
        val iv = combined.copyOfRange(1, 1 + ivLen)
        val ciphertext = combined.copyOfRange(1 + ivLen, combined.size)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(128, iv))
        String(cipher.doFinal(ciphertext), Charsets.UTF_8)
    }.getOrNull()

    companion object {
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val KEY_ALIAS = "ciel_session_key"
        private const val TRANSFORMATION = "AES/GCM/NoPadding"

        private const val KEY_SERVER_URL = "server_url"
        private const val KEY_AUTH_TOKEN_ENC = "auth_token_enc"
        private const val KEY_USER_JSON = "user_json"
        private const val KEY_SELECTED_DEVICE_ID = "selected_device_id"
        private const val KEY_MAP_STYLE = "map_style_id"
        private const val KEY_AUTO_NIGHT_MAP = "auto_night_map"
        private const val KEY_THEME_MODE = "theme_mode"
        private const val KEY_REDUCE_BLUR = "reduce_blur"

        fun normalizeServerUrl(input: String): String {
            var trimmed = input.trim().trimEnd('/')
            if (trimmed.isEmpty()) return ""
            if (!trimmed.startsWith("http://", ignoreCase = true) &&
                !trimmed.startsWith("https://", ignoreCase = true)
            ) {
                trimmed = "https://$trimmed"
            }
            return trimmed
        }
    }
}
