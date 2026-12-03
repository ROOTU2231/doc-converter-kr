import java.net.URI
import java.security.MessageDigest

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "io.github.hwp2pdf"
    compileSdk = 35

    defaultConfig {
        applicationId = "io.github.hwp2pdf"   // 설치된 앱을 업데이트할 수 있도록 처음 이름을 유지
        minSdk = 29          // Android 10+ (다운로드 폴더 저장에 MediaStore 사용)
        targetSdk = 35
        versionCode = 11
        versionName = "1.2.6"
    }

    // 배포용 서명: CI 가 환경 변수로 키를 넘겨 준다 (.github/workflows/android.yml)
    signingConfigs {
        create("release") {
            System.getenv("ANDROID_KEYSTORE")?.let { path ->
                storeFile = file(path)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            isDebuggable = false
            if (System.getenv("ANDROID_KEYSTORE") != null) signingConfig = signingConfigs.getByName("release")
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
// 변환 엔진 rhwp (MIT, https://github.com/edwardkim/rhwp) 와 JSZip (MIT) 을 빌드할 때 내려받는다.
// 내려받은 파일은 저장소의 vendor-checksums.txt 에 적힌 SHA-256 값과 맞는지 확인한다(공급망 공격 방지).
// 버전을 올리면 vendor-checksums.txt 도 함께 고쳐야 한다.
// ---------------------------------------------------------------------------
val rhwpVersion = "0.9.1"
val jszipVersion = "3.10.1"   // 한글 → 워드 변환에 쓰는 압축 라이브러리 (MIT)
val rhwpDir = layout.projectDirectory.dir("src/main/assets/web/vendor")
val checksumFile = rootProject.layout.projectDirectory.file("../vendor-checksums.txt")

val fetchRhwp by tasks.registering {
    description = "rhwp WebAssembly 엔진과 JSZip 을 assets/web/vendor 로 내려받는다 (SHA-256 확인)"
    val versionFile = rhwpDir.file("VERSION").asFile
    val stamp = "rhwp $rhwpVersion, jszip $jszipVersion"
    inputs.property("version", stamp)
    inputs.file(checksumFile)
    outputs.dir(rhwpDir)
    onlyIf { !versionFile.exists() || versionFile.readText().trim() != stamp }
    doLast {
        val pinned = checksumFile.asFile.readLines()
            .map { it.trim() }.filter { it.isNotEmpty() && !it.startsWith("#") }
            .associate { line -> line.split(Regex("\\s+"), limit = 2).let { it[1] to it[0].lowercase() } }
        val dir = rhwpDir.asFile
        dir.mkdirs()
        val files = listOf(
            Triple("rhwp.js", "@rhwp/core@$rhwpVersion/rhwp.js", "rhwp@$rhwpVersion/rhwp.js"),
            Triple("rhwp_bg.wasm", "@rhwp/core@$rhwpVersion/rhwp_bg.wasm", "rhwp@$rhwpVersion/rhwp_bg.wasm"),
            Triple("LICENSE-rhwp.txt", "@rhwp/core@$rhwpVersion/LICENSE", "rhwp@$rhwpVersion/LICENSE"),
            Triple("jszip.min.js", "jszip@$jszipVersion/dist/jszip.min.js", "jszip@$jszipVersion/dist/jszip.min.js"),
            Triple("LICENSE-jszip.md", "jszip@$jszipVersion/LICENSE.markdown", "jszip@$jszipVersion/LICENSE.markdown"),
        )
        for ((name, path, id) in files) {
            val url = "https://cdn.jsdelivr.net/npm/$path"
            val bytes = try {
                URI(url).toURL().openStream().use { it.readBytes() }
            } catch (e: Exception) {
                throw GradleException("엔진 파일을 내려받지 못했습니다: $url", e)
            }
            val sha = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
            val expected = pinned[id]
            if (expected == null) {
                throw GradleException("vendor-checksums.txt 에 '$id' 항목이 없습니다. 내려받은 파일의 SHA-256: $sha")
            }
            if (expected != sha) {
                throw GradleException("체크섬이 맞지 않습니다: $id\n  기대값: $expected\n  실제값: $sha\n파일이 바뀌었거나 변조됐을 수 있어요.")
            }
            dir.resolve(name).writeBytes(bytes)
        }
        dir.resolve("LICENSE").delete()   // 예전 버전이 남긴 파일 정리
        versionFile.writeText(stamp)
    }
}

tasks.named("preBuild") { dependsOn(fetchRhwp) }
