plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "io.stillm8.rtsengine"
    compileSdk = 36
    ndkVersion = "27.2.12479018"

    buildFeatures {
        buildConfig = true
    }

    defaultConfig {
        applicationId = "io.stillm8.rtsengine"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "0.0.1"

        manifestPlaceholders["allowCleartext"] = "false"

        ndk {
            abiFilters += listOf("arm64-v8a", "x86_64")
        }
        externalNativeBuild {
            cmake {
                arguments += listOf(
                    "-DANDROID_STL=c++_shared",
                    "-DRA2_VERSION=0.0.1+native",
                    // One compile at a time inside the native build: main.cpp is
                    // a large single translation unit, and parallel clang jobs
                    // plus the Gradle daemon exceed small build machines.
                    "-DCMAKE_JOB_POOLS=ra2=1",
                    "-DCMAKE_JOB_POOL_COMPILE=ra2",
                    "-DCMAKE_JOB_POOL_LINK=ra2",
                )
            }
        }
    }

    externalNativeBuild {
        cmake {
            // Native ra2-engine campaign module (C++17 + SDL2).
            path = file("../../native/ra2engine/android/app/jni/CMakeLists.txt")
        }
    }

    sourceSets {
        getByName("main") {
            // Native engine Java sources (org.ra2.engine + org.libsdl.app).
            java.srcDirs("src/main/java", "../../native/ra2engine/android/app/src/main/java")
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
            manifestPlaceholders["allowCleartext"] = "true"
        }
        release {
            isMinifyEnabled = false
            manifestPlaceholders["allowCleartext"] = "false"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}
