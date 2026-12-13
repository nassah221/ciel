import java.io.File
import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.compose.compiler)
    alias(libs.plugins.kotlin.serialization)
}

val syncVehicleAssets by tasks.registering(Copy::class) {
    val sourceDir = rootProject.file("../public/vehicles")
    val targetDir = layout.projectDirectory.dir("src/main/res/drawable-nodpi")
    from(sourceDir) {
        include("*.webp")
        rename { fileName ->
            "vehicle_" + fileName.lowercase().replace("-", "_")
        }
    }
    into(targetDir)
    duplicatesStrategy = DuplicatesStrategy.INCLUDE
}

tasks.named("preBuild").configure {
    dependsOn(syncVehicleAssets)
}

android {
    namespace = "app.ciel.drive"
    compileSdk {
        version = release(37) {
            minorApiLevel = 0
        }
    }

    defaultConfig {
        applicationId = "app.ciel.drive"
        minSdk = 26
        targetSdk = 36
        versionCode = 3
        versionName = "0.1.1"

        val localProps = Properties().apply {
            val f = rootProject.file("local.properties")
            if (f.exists()) f.inputStream().use(::load)
        }
        val defaultServerUrl = (
            localProps.getProperty("CIEL_DEFAULT_SERVER_URL")
                ?: System.getenv("CIEL_DEFAULT_SERVER_URL")
                ?: ""
            ).trim().replace("\"", "\\\"")

        buildConfigField("String", "UPDATE_MANIFEST_PATH", "\"/app/latest.json\"")
        buildConfigField("String", "DEFAULT_SERVER_URL", "\"$defaultServerUrl\"")
    }

    val keystorePath = System.getenv("CIEL_KEYSTORE_PATH")?.takeIf { it.isNotBlank() }
    val keystoreFile = keystorePath?.let { file ->
        val candidate = File(file)
        if (candidate.isAbsolute) candidate else rootProject.file(file)
    }?.takeIf { it.exists() }

    signingConfigs {
        if (keystoreFile != null) {
            create("release") {
                storeFile = keystoreFile
                storePassword = System.getenv("CIEL_KEYSTORE_PASSWORD") ?: ""
                keyAlias = System.getenv("CIEL_KEY_ALIAS") ?: ""
                keyPassword = System.getenv("CIEL_KEY_PASSWORD") ?: ""
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            if (keystoreFile != null) {
                signingConfig = signingConfigs.getByName("release")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        buildConfig = true
        aidl = false
        shaders = false
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

kotlin {
    jvmToolchain(17)
}

dependencies {
    val composeBom = platform(libs.androidx.compose.bom)
    implementation(composeBom)

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)

    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material.icons.extended)
    debugImplementation(libs.androidx.compose.ui.tooling)
    implementation(libs.haze)
    implementation(libs.haze.blur)
    implementation(libs.haze.blur.materials)
    implementation(libs.haze.blur.material3)

    implementation(libs.okhttp)
    implementation(libs.maplibre.android)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.kotlinx.coroutines.android)

    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
}
