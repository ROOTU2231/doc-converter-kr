import java.net.URI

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
        versionCode = 5
        versionName = "1.2.0"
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

    // .wasm 파일이 압축되지 않도록
    androidResources {
        noCompress += "wasm"
    }
}
// 외부 라이브러리 없이 안드로이드 기본 API만 사용합니다.

// ---------------------------------------------------------------------------
// 변환 엔진 rhwp (MIT, https://github.com/edwardkim/rhwp) 를 빌드할 때 내려받는다.
// 버전을 올리려면 rhwpVersion 만 바꾸면 된다.
// ---------------------------------------------------------------------------
val rhwpVersion = "0.9.1"
val jszipVersion = "3.10.1"   // 한글 → 워드 변환에 쓰는 압축 라이브러리 (MIT)
val rhwpDir = layout.projectDirectory.dir("src/main/assets/web/vendor")

val fetchRhwp by tasks.registering {
    description = "rhwp WebAssembly 엔진과 JSZip 을 assets/web/vendor 로 내려받는다"
    val versionFile = rhwpDir.file("VERSION").asFile
    val stamp = "rhwp $rhwpVersion, jszip $jszipVersion"
    inputs.property("version", stamp)
    outputs.dir(rhwpDir)
    onlyIf { !versionFile.exists() || versionFile.readText().trim() != stamp }
    doLast {
        val dir = rhwpDir.asFile
        dir.mkdirs()
        val files = listOf(
            "rhwp.js" to "https://cdn.jsdelivr.net/npm/@rhwp/core@$rhwpVersion/rhwp.js",
            "rhwp_bg.wasm" to "https://cdn.jsdelivr.net/npm/@rhwp/core@$rhwpVersion/rhwp_bg.wasm",
            "LICENSE" to "https://cdn.jsdelivr.net/npm/@rhwp/core@$rhwpVersion/LICENSE",
            "jszip.min.js" to "https://cdn.jsdelivr.net/npm/jszip@$jszipVersion/dist/jszip.min.js",
        )
        for ((name, url) in files) {
            try {
                URI(url).toURL().openStream().use { input ->
                    dir.resolve(name).outputStream().use { input.copyTo(it) }
                }
            } catch (e: Exception) {
                if (name == "LICENSE") {
                    dir.resolve(name).writeText("rhwp $rhwpVersion — MIT License, Copyright (c) Edward Kim\nhttps://github.com/edwardkim/rhwp\n")
                } else {
                    throw GradleException("rhwp 엔진을 내려받지 못했습니다: $url", e)
                }
            }
        }
        versionFile.writeText(stamp)
    }
}

tasks.named("preBuild") { dependsOn(fetchRhwp) }
