# Kotlinx Serialization runtime
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt

-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}

# OTA Update manifest & Traccar DTOs
-keep class app.ciel.drive.core.update.UpdateManifest { *; }
-keepclassmembers class app.ciel.drive.core.update.UpdateManifest { *; }
-keepclasseswithmembers class app.ciel.drive.core.update.UpdateManifest$* { *; }

-keep class app.ciel.drive.core.network.** { *; }
-keepclassmembers class app.ciel.drive.core.network.** { *; }
-keepclasseswithmembers class app.ciel.drive.core.network.**$* { *; }

# MapLibre Native JNI
-keep class org.maplibre.android.** { *; }
-dontwarn org.maplibre.android.**
