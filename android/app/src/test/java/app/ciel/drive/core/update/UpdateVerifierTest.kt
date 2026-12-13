package app.ciel.drive.core.update

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class UpdateVerifierTest {
    @Test
    fun `isUpdateAvailable compares versionCode strictly`() {
        val manifest = UpdateManifest(
            versionCode = 12,
            versionName = "0.2.0",
            apkUrl = "ciel-v0.2.0.apk",
            sha256 = "a".repeat(64),
        )
        assertTrue(UpdateVerifier.isUpdateAvailable(11, manifest))
        assertFalse(UpdateVerifier.isUpdateAvailable(12, manifest))
        assertFalse(UpdateVerifier.isUpdateAvailable(13, manifest))
    }

    @Test
    fun `verifySha256 validates matching hash and rejects tampering or malformed hex`() {
        val payload = "ciel-apk-bytes".toByteArray()
        val digest = UpdateVerifier.sha256Hex(payload)

        assertTrue(UpdateVerifier.verifySha256(payload, digest))
        assertTrue(UpdateVerifier.verifySha256(payload, digest.uppercase()))
        assertFalse(UpdateVerifier.verifySha256("tampered-bytes".toByteArray(), digest))
        assertFalse(UpdateVerifier.verifySha256(payload, "not-a-valid-sha256"))
        assertFalse(UpdateVerifier.verifySha256(payload, ""))
    }

    @Test
    fun `parseManifest ignores unknown fields cleanly`() {
        val raw = """
            {
              "versionCode": 42,
              "versionName": "1.0.0",
              "apkUrl": "ciel-v1.0.0.apk",
              "sha256": "${"b".repeat(64)}",
              "sizeBytes": 16420100,
              "extraFutureField": true,
              "changelog": ["Caravan Mode", "Live Updates"]
            }
        """.trimIndent()
        val parsed = UpdateVerifier.parseManifest(raw)
        assertEquals(42, parsed.versionCode)
        assertEquals("1.0.0", parsed.versionName)
        assertEquals(listOf("Caravan Mode", "Live Updates"), parsed.changelog)
    }
}
