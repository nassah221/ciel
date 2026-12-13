package app.ciel.drive.core.network

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.ListSerializer
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.FormBody
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import java.io.IOException
import java.net.URLEncoder
import java.time.Instant
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

sealed class LoginResult {
    data class Success(val user: TraccarUser, val sessionToken: String?) : LoginResult()
    data object TotpRequired : LoginResult()
    data object InvalidCredentials : LoginResult()
    data class Error(val message: String) : LoginResult()
}

class UnauthorizedException : IOException("Session expired (HTTP 401)")

class TraccarClient {
    private val cookieStore = ConcurrentHashMap<String, MutableMap<String, Cookie>>()

    private val cookieJar = object : CookieJar {
        override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
            val hostMap = cookieStore.getOrPut(url.host) { ConcurrentHashMap() }
            val now = System.currentTimeMillis()
            cookies.forEach { cookie ->
                if (cookie.expiresAt < now) {
                    hostMap.remove(cookie.name)
                } else {
                    hostMap[cookie.name] = cookie
                }
            }
        }

        override fun loadForRequest(url: HttpUrl): List<Cookie> {
            val hostMap = cookieStore[url.host] ?: return emptyList()
            val now = System.currentTimeMillis()
            val valid = mutableListOf<Cookie>()
            val expiredKeys = mutableListOf<String>()
            hostMap.forEach { (name, cookie) ->
                if (cookie.expiresAt < now) {
                    expiredKeys += name
                } else if (cookie.matches(url)) {
                    valid += cookie
                }
            }
            expiredKeys.forEach { hostMap.remove(it) }
            return valid
        }
    }

    val okHttpClient: OkHttpClient = OkHttpClient.Builder()
        .cookieJar(cookieJar)
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(20, TimeUnit.SECONDS)
        .pingInterval(25, TimeUnit.SECONDS)
        .build()

    fun clearCookies() {
        cookieStore.clear()
    }

    suspend fun loginWithPassword(
        serverUrl: String,
        email: String,
        password: String,
        totpCode: String? = null,
    ): LoginResult = withContext(Dispatchers.IO) {
        val base = SessionStore.normalizeServerUrl(serverUrl)
        if (base.isEmpty()) return@withContext LoginResult.Error("Enter your server URL")

        try {
            val formBuilder = FormBody.Builder()
                .add("email", email.trim())
                .add("password", password)
            if (!totpCode.isNullOrBlank()) {
                formBuilder.add("code", totpCode.trim())
            }

            val req = Request.Builder()
                .url("$base/api/session")
                .header("Accept", "application/json")
                .post(formBuilder.build())
                .build()

            okHttpClient.newCall(req).execute().use { res ->
                if (res.code == 401) {
                    val authHeader = res.header("WWW-Authenticate").orEmpty()
                    return@withContext if (authHeader.equals("TOTP", ignoreCase = true)) {
                        LoginResult.TotpRequired
                    } else {
                        LoginResult.InvalidCredentials
                    }
                }
                if (!res.isSuccessful) {
                    val bodyErr = res.body?.string()?.take(200).orEmpty()
                    return@withContext LoginResult.Error(bodyErr.ifBlank { "HTTP ${res.code}" })
                }
                val body = res.body?.string() ?: return@withContext LoginResult.Error("Empty response")
                val user = TraccarJson.decodeFromString(TraccarUser.serializer(), body)
                val token = generateSessionToken(base)
                LoginResult.Success(user = user, sessionToken = token)
            }
        } catch (e: Exception) {
            LoginResult.Error(e.message ?: "Unable to connect to server")
        }
    }

    suspend fun loginWithToken(serverUrl: String, token: String): Result<TraccarUser> =
        withContext(Dispatchers.IO) {
            runCatching {
                val base = SessionStore.normalizeServerUrl(serverUrl)
                val encoded = URLEncoder.encode(token, Charsets.UTF_8.name())
                val req = Request.Builder()
                    .url("$base/api/session?token=$encoded")
                    .header("Accept", "application/json")
                    .get()
                    .build()
                okHttpClient.newCall(req).execute().use { res ->
                    if (res.code == 401) throw UnauthorizedException()
                    if (!res.isSuccessful) throw IOException("HTTP ${res.code}")
                    val body = res.body?.string() ?: throw IOException("Empty response")
                    TraccarJson.decodeFromString(TraccarUser.serializer(), body)
                }
            }
        }

    suspend fun logout(serverUrl: String) = withContext(Dispatchers.IO) {
        runCatching {
            val base = SessionStore.normalizeServerUrl(serverUrl)
            if (base.isNotEmpty()) {
                val req = Request.Builder().url("$base/api/session").delete().build()
                okHttpClient.newCall(req).execute().close()
            }
        }
        clearCookies()
    }

    private fun generateSessionToken(baseUrl: String): String? = runCatching {
        val expiration = DateTimeFormatter.ISO_INSTANT.format(Instant.now().plus(180, ChronoUnit.DAYS))
        val body = FormBody.Builder().add("expiration", expiration).build()
        val req = Request.Builder().url("$baseUrl/api/session/token").post(body).build()
        okHttpClient.newCall(req).execute().use { res ->
            if (res.isSuccessful) res.body?.string()?.trim()?.takeIf { it.isNotEmpty() } else null
        }
    }.getOrNull()

    suspend fun fetchDevices(serverUrl: String): List<TraccarDevice> =
        getList(serverUrl, "/api/devices", ListSerializer(TraccarDevice.serializer()))

    suspend fun fetchPositions(serverUrl: String): List<TraccarPosition> =
        getList(serverUrl, "/api/positions", ListSerializer(TraccarPosition.serializer()))

    suspend fun fetchGeofences(serverUrl: String): List<TraccarGeofence> =
        getList(serverUrl, "/api/geofences", ListSerializer(TraccarGeofence.serializer()))

    suspend fun fetchTrips(
        serverUrl: String,
        deviceId: Long,
        fromIso: String,
        toIso: String,
    ): List<TraccarTrip> {
        val path = "/api/reports/trips?deviceId=$deviceId&from=${enc(fromIso)}&to=${enc(toIso)}"
        return getList(serverUrl, path, ListSerializer(TraccarTrip.serializer()))
    }

    suspend fun fetchSummary(
        serverUrl: String,
        deviceId: Long,
        fromIso: String,
        toIso: String,
    ): List<TraccarSummary> {
        val path = "/api/reports/summary?deviceId=$deviceId&from=${enc(fromIso)}&to=${enc(toIso)}"
        return getList(serverUrl, path, ListSerializer(TraccarSummary.serializer()))
    }

    suspend fun fetchEvents(
        serverUrl: String,
        deviceId: Long,
        fromIso: String,
        toIso: String,
    ): List<TraccarEvent> {
        val path = "/api/reports/events?deviceId=$deviceId&from=${enc(fromIso)}&to=${enc(toIso)}"
        return getList(serverUrl, path, ListSerializer(TraccarEvent.serializer()))
    }

    fun openWebSocket(serverUrl: String, listener: WebSocketListener): WebSocket? {
        val base = SessionStore.normalizeServerUrl(serverUrl)
        val parsed = base.toHttpUrlOrNull() ?: return null
        val wsScheme = if (parsed.isHttps) "wss" else "ws"
        val portSuffix = if ((parsed.isHttps && parsed.port == 443) || (!parsed.isHttps && parsed.port == 80)) {
            ""
        } else {
            ":${parsed.port}"
        }
        val pathPrefix = parsed.encodedPath.trimEnd('/')
        val wsUrl = "$wsScheme://${parsed.host}$portSuffix$pathPrefix/api/socket"
        val req = Request.Builder().url(wsUrl).build()
        return okHttpClient.newWebSocket(req, listener)
    }

    private suspend fun <T> getList(
        serverUrl: String,
        pathAndQuery: String,
        serializer: kotlinx.serialization.KSerializer<List<T>>,
    ): List<T> = withContext(Dispatchers.IO) {
        val base = SessionStore.normalizeServerUrl(serverUrl)
        val req = Request.Builder()
            .url("$base$pathAndQuery")
            .header("Accept", "application/json")
            .get()
            .build()
        okHttpClient.newCall(req).execute().use { res ->
            if (res.code == 401) throw UnauthorizedException()
            if (!res.isSuccessful) throw IOException("HTTP ${res.code} on $pathAndQuery")
            val body = res.body?.string() ?: return@withContext emptyList()
            TraccarJson.decodeFromString(serializer, body)
        }
    }

    private fun enc(value: String): String = URLEncoder.encode(value, Charsets.UTF_8.name())
}
