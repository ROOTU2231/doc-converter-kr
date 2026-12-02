plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "io.github.hwp2pdf"
    compileSdk = 35

    defaultConfig {
        applicationId = "io.github.hwp2pdf"
        minSdk = 29          // Android 10+ (다운로드 폴더 저장에 MediaStore 사용)
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}
// 외부 라이브러리 없이 안드로이드 기본 API만 사용합니다.
