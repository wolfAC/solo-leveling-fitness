import java.io.FileInputStream
import java.util.Properties

plugins {
    id("com.android.application")
    id("dev.flutter.flutter-gradle-plugin")
}

val keystoreProperties = Properties()
val keystorePropertiesFile = rootProject.file("key.properties")

// Release signing reads android/key.properties (gitignored) pointing at the
// app's keystore in android/keystore/. Without key.properties,
// debug/profile builds still work and release builds are produced UNSIGNED
// (never debug-signed) — see README "Release signing".
val hasReleaseKeystore = keystorePropertiesFile.exists()

if (hasReleaseKeystore) {
    FileInputStream(keystorePropertiesFile).use { keystoreProperties.load(it) }
} else {
    logger.warn("key.properties not found: Solo Leveling Arise release builds will be unsigned.")
}

fun keystoreProperty(name: String): String =
    keystoreProperties.getProperty(name)?.takeUnless { it.isBlank() }
        ?: throw GradleException("android/key.properties is missing '$name'.")

android {
    namespace = "io.github.wolfac.sololeveling"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        // flutter_local_notifications uses java.time on older Android versions.
        isCoreLibraryDesugaringEnabled = true
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        applicationId = "io.github.wolfac.sololeveling"
        minSdk = 29
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    flavorDimensions += "environment"

    // app_name / applicationId / deep_link_host are written by
    // create_shell.dart. A deep_link_host on the reserved `.invalid` TLD means
    // App Links aren't configured (it never resolves, so nothing verifies).
    // Keep them in sync with AppValues in lib/core/config/app_values.dart.
    productFlavors {
        create("prod") {
            dimension = "environment"
            applicationId = "io.github.wolfac.sololeveling"
            resValue("string", "app_name", "Solo Leveling Arise")
            resValue("string", "deep_link_host", "sololeveling.invalid")
        }

        create("dev") {
            dimension = "environment"
            applicationIdSuffix = ".dev"
            versionNameSuffix = "-dev"
            resValue("string", "app_name", "Solo Leveling Arise - Dev")
            resValue("string", "deep_link_host", "dev.sololeveling.invalid")
        }

        create("uat") {
            dimension = "environment"
            applicationIdSuffix = ".uat"
            versionNameSuffix = "-uat"
            resValue("string", "app_name", "Solo Leveling Arise - UAT")
            resValue("string", "deep_link_host", "uat.sololeveling.invalid")
        }
    }

    signingConfigs {
        if (hasReleaseKeystore) {
            create("release") {
                keyAlias = keystoreProperty("keyAlias")
                keyPassword = keystoreProperty("keyPassword")
                storePassword = keystoreProperty("storePassword")

                // Resolved relative to android/, e.g. keystore/release.jks.
                storeFile = rootProject.file(keystoreProperty("storeFile"))
            }
        }
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.findByName("release")

            isMinifyEnabled = true
            isShrinkResources = true

            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}
dependencies {
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.5")
}
