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
        versionCode = 4
        versionName = "1.1.0"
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
val rhwpDir = layout.projectDirectory.dir("src/main/assets/web/vendor")

val fetchRhwp by tasks.registering {
    description = "rhwp WebAssembly 엔진을 assets/web/vendor 로 내려받는다"
    val versionFile = rhwpDir.file("VERSION").asFile
    inputs.property("version", rhwpVersion)
    outputs.dir(rhwpDir)
    onlyIf { !versionFile.exists() || versionFile.readText().trim() != rhwpVersion }
    doLast {
        val dir = rhwpDir.asFile
        dir.mkdirs()
        for (name in listOf("rhwp.js", "rhwp_bg.wasm", "LICENSE")) {
            val url = "https://cdn.jsdelivr.net/npm/@rhwp/core@$rhwpVersion/$name"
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
        versionFile.writeText(rhwpVersion)
    }
}

tasks.named("preBuild") { dependsOn(fetchRhwp) }
