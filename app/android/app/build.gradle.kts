import java.util.Properties

plugins {
    id("com.android.application")
    id("kotlin-android")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// Release signing: android/key.properties (git-ignored; CI writes it from secrets). Without it, release builds
// fall back to the debug key so `flutter build apk` still works on any machine.
val keyProps = Properties().apply {
    val f = rootProject.file("key.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

android {
    namespace = "com.corestreamng.sharkshorts"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = JavaVersion.VERSION_17.toString()
    }

    defaultConfig {
        applicationId = "com.corestreamng.sharkshorts"
        // SHARK_SAAS=1 builds the hosted-service app beside the self-host one (see scripts/build-saas.sh).
        val saas = System.getenv("SHARK_SAAS") == "1"
        if (saas) applicationId = "com.corestreamng.sharkshorts.cloud"
        manifestPlaceholders["appLabel"] = if (saas) "Shark Shorts" else "Shark Shorts Studio"
        manifestPlaceholders["cleartext"] = (!saas).toString()
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
        if (project.findProperty("split-per-abi")?.toString() != "true" && project.findProperty("target-platform") == null) {
            ndk {
                abiFilters += listOf("armeabi-v7a", "arm64-v8a", "x86_64")
            }
        }
    }

    // fvp is only switched on for Linux and Windows. Android plays video with its own player, so the
    // plugin's decoder (about 50 MB across processor types) is left out of the app.
    packaging {
        jniLibs {
            excludes += listOf("**/libmdk*.so", "**/libffmpeg.so", "**/libfvp.so", "**/libass.so")
        }
    }

    signingConfigs {
        if (keyProps.getProperty("storeFile") != null) {
            create("release") {
                storeFile = file(keyProps.getProperty("storeFile"))
                storePassword = keyProps.getProperty("storePassword")
                keyAlias = keyProps.getProperty("keyAlias")
                keyPassword = keyProps.getProperty("keyPassword")
                enableV1Signing = true
                enableV2Signing = true
                enableV3Signing = true
            }
        }
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
        }
    }
}

flutter {
    source = "../.."
}
