package io.github.hwp2pdf

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.ProgressBar
import android.widget.RadioGroup
import android.widget.TextView
import android.widget.Toast
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.IOException
import java.io.OutputStream

/**
 * 휴대폰 안에서 HWP/HWPX → PDF 변환.
 *
 * 보이지 않는 WebView 에서 rhwp(WebAssembly)가 페이지를 그리고 PDF 를 만든다.
 * 파일은 휴대폰 밖으로 나가지 않는다. (WebView 의 외부 네트워크 요청은 모두 차단)
 */
class MainActivity : Activity() {

    private lateinit var engine: WebView
    private lateinit var pickButton: Button
    private lateinit var openButton: Button
    private lateinit var progress: ProgressBar
    private lateinit var status: TextView

    private var engineReady = false
    private var bridge: Bridge? = null
    private var safeMode = false          // 엔진이 한 번 멈춘 뒤에는 다른 그리기 방식으로
    private var pending: Uri? = null      // 엔진 준비 전에 들어온 파일
    @Volatile private var currentInput: Uri? = null
    private var currentName = ""
    @Volatile private var outputName = ""
    @Volatile private var outputMime = MIME_PDF
    private var busy = false
    private var lastFile: Uri? = null
    private var lastMime = MIME_PDF
    private lateinit var formatGroup: RadioGroup
    private var lastError: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        engine = findViewById(R.id.engine)
        pickButton = findViewById(R.id.pick)
        openButton = findViewById(R.id.open)
        progress = findViewById(R.id.progress)
        status = findViewById(R.id.status)

        pickButton.setOnClickListener {
            val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "*/*"
            }
            startActivityForResult(intent, REQ_PICK)
        }
        openButton.setOnClickListener { lastFile?.let { openFile(it, lastMime) } }

        // 변환 형식 (PDF / 워드) — 마지막 선택을 기억
        formatGroup = findViewById(R.id.format)
        formatGroup.check(if (prefs().getString(KEY_FORMAT, "pdf") == "docx") R.id.format_docx else R.id.format_pdf)
        formatGroup.setOnCheckedChangeListener { _, id ->
            prefs().edit().putString(KEY_FORMAT, if (id == R.id.format_docx) "docx" else "pdf").apply()
        }
        findViewById<TextView>(R.id.report).setOnClickListener { chooseReport() }
        findViewById<TextView>(R.id.notices).setOnClickListener { showNotices() }

        setupEngine()
        if (savedInstanceState == null) handleIncoming(intent)
        if (!prefs().getBoolean(KEY_NOTICE_SEEN, false)) showFirstRunNotice()
    }

    override fun onDestroy() {
        engine.destroy()
        super.onDestroy()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIncoming(intent)
    }

    @Suppress("OVERRIDE_DEPRECATION", "DEPRECATION")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQ_PICK && resultCode == RESULT_OK) {
            data?.data?.let(::startConversion)
        }
    }

    // ---------------------------------------------------------------- 변환 엔진

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupEngine() {
        engine.settings.apply {
            javaScriptEnabled = true
            allowFileAccess = false
            allowContentAccess = false
        }
        engine.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
                return serveLocal(request.url)
            }

            // 변환 엔진 페이지가 다른 주소로 이동하는 것을 막는다
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                request.url.host != HOST

            // 변환 엔진(WebView)이 메모리 부족 등으로 멈춰도 앱 전체가 꺼지지 않게 한다.
            // (이걸 처리하지 않으면 안드로이드가 앱을 강제로 종료한다)
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                if (view === engine) restartEngine(detail.didCrash())
                return true
            }
        }
        bridge = Bridge().also { engine.addJavascriptInterface(it, "Android") }
        engine.loadUrl("https://$HOST/web/convert.html" + if (safeMode) "?safe=1" else "")
    }

    /** 멈춘 변환 엔진을 버리고 새로 만든다. 변환 중이었다면 쓰다 만 파일을 지우고 안내한다. */
    private fun restartEngine(crashed: Boolean) {
        val wasBusy = busy
        val retry = if (wasBusy && !safeMode) currentInput else null
        bridge?.abort()
        bridge = null
        val old = engine
        val parent = old.parent as ViewGroup
        val index = parent.indexOfChild(old)
        val params = old.layoutParams
        parent.removeView(old)
        old.destroy()
        engine = WebView(this).apply {
            id = R.id.engine
            visibility = View.INVISIBLE
        }
        parent.addView(engine, index, params)
        engineReady = false
        pending = null
        if (retry != null) {
            // 처음 멈춘 경우: 다른 그리기 방식(안전 모드)으로 엔진을 다시 띄우고 자동으로 한 번 더 시도
            safeMode = true
            pending = retry
            setStatus("변환 엔진이 멈춰서 다른 방식으로 다시 변환하는 중… $currentName")
            setupEngine()
            return
        }
        safeMode = true
        setupEngine()
        if (wasBusy) {
            onFailed(
                if (crashed) "변환 엔진에 문제가 생겨 멈췄어요. 다시 시도해 주세요. 계속되면 '문의 · 버그 신고'로 알려 주세요."
                else "기기 메모리가 부족해서 변환이 멈췄어요. 다른 앱을 닫고 다시 해 보거나, 쪽수가 많은 문서는 PC의 웹 버전에서 변환해 주세요."
            )
        }
    }

    /** 앱 내부 가짜 주소(https://appassets.androidplatform.net/...)에 대한 응답. 그 외 요청은 모두 거부. */
    private fun serveLocal(url: Uri): WebResourceResponse {
        if (url.host != HOST) return blocked()
        val path = url.path.orEmpty()
        return try {
            when {
                path == "/input" -> {
                    val src = currentInput ?: return blocked()
                    val stream = contentResolver.openInputStream(src) ?: return blocked()
                    WebResourceResponse("application/octet-stream", null, stream)
                }
                path.startsWith("/web/") && !path.contains("..") -> {
                    val asset = path.removePrefix("/")
                    WebResourceResponse(mimeOf(asset), "utf-8", assets.open(asset))
                }
                else -> blocked()
            }
        } catch (e: IOException) {
            blocked()
        }
    }

    private fun blocked() =
        WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", emptyMap(), ByteArrayInputStream(ByteArray(0)))

    private fun mimeOf(name: String) = when (name.substringAfterLast('.', "")) {
        "html" -> "text/html"
        "js", "mjs" -> "text/javascript"
        "wasm" -> "application/wasm"
        "css" -> "text/css"
        "json" -> "application/json"
        else -> "application/octet-stream"
    }

    /** JS → 앱 통신. JavaBridge 스레드에서 호출된다. */
    private inner class Bridge {
        private var out: OutputStream? = null
        private var outUri: Uri? = null

        @JavascriptInterface
        fun onReady() = runOnUiThread {
            engineReady = true
            pending?.let { pending = null; setBusy(false); startConversion(it) }
        }

        @JavascriptInterface
        fun onProgress(done: Int, total: Int) = runOnUiThread {
            setStatus("변환 중… $currentName\n$done / $total 쪽")
        }

        @JavascriptInterface
        fun begin(name: String) {
            closeQuietly()
            outputName = name
            outputMime = mimeFor(name)
            try {
                val (uri, stream) = createDownload(name)
                outUri = uri
                out = stream
            } catch (e: Exception) {
                onError(e.message ?: "다운로드 폴더에 저장할 수 없어요.")
            }
        }

        @JavascriptInterface
        fun append(base64: String) {
            try {
                out?.write(Base64.decode(base64, Base64.DEFAULT))
            } catch (e: Exception) {
                onError("저장 실패: ${e.message}")
            }
        }

        @JavascriptInterface
        fun finish() {
            val uri = outUri ?: return
            try {
                out?.close()
                out = null
                val values = ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }
                contentResolver.update(uri, values, null, null)
                outUri = null
                runOnUiThread { onConverted(uri) }
            } catch (e: Exception) {
                onError("저장 실패: ${e.message}")
            }
        }

        @JavascriptInterface
        fun onError(message: String) {
            closeQuietly()
            outUri?.let { runCatching { contentResolver.delete(it, null, null) } }
            outUri = null
            runOnUiThread { onFailed(message) }
        }

        /** 엔진이 멈췄을 때: 쓰다 만 파일을 지운다 (JS 에서 부르지 않음) */
        fun abort() {
            closeQuietly()
            outUri?.let { runCatching { contentResolver.delete(it, null, null) } }
            outUri = null
        }

        private fun closeQuietly() {
            runCatching { out?.close() }
            out = null
        }
    }

    // ---------------------------------------------------------------- 변환 흐름

    /** 다른 앱에서 "열기" 또는 "공유"로 들어온 파일 처리 */
    @Suppress("DEPRECATION")
    private fun handleIncoming(intent: Intent?) {
        val uri: Uri? = when (intent?.action) {
            Intent.ACTION_VIEW -> intent.data
            Intent.ACTION_SEND ->
                if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
                else intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
            else -> null
        }
        // 다른 앱이 넘겨준 content:// 주소만 받는다 (file:// 이나 이 앱 자신의 내부 파일은 거부)
        if (uri == null) return
        if (uri.scheme != "content" || uri.authority?.startsWith(packageName) == true) {
            setStatus("이 방식으로 넘어온 파일은 열 수 없어요. '한글 파일 선택' 으로 골라 주세요.")
            return
        }
        startConversion(uri)
    }

    private fun startConversion(source: Uri) {
        if (busy) {
            toast("이미 변환 중이에요.")
            return
        }
        val name = displayName(source) ?: "document.hwp"
        val lower = name.lowercase()
        if (!lower.endsWith(".hwp") && !lower.endsWith(".hwpx")) {
            setStatus("hwp 또는 hwpx 파일만 변환할 수 있어요.\n선택한 파일: $name")
            return
        }
        if (!engineReady) {
            pending = source
            setStatus("변환 엔진을 준비하는 중… $name")
            setBusy(true)
            return
        }

        currentInput = source
        currentName = name
        setBusy(true)
        openButton.visibility = View.GONE
        setStatus("변환 중… $name")
        val format = if (formatGroup.checkedRadioButtonId == R.id.format_docx) "docx" else "pdf"
        engine.evaluateJavascript("window.convertCurrent(${JSONObject.quote(name)}, ${JSONObject.quote(format)})", null)
    }

    private fun onConverted(pdf: Uri) {
        lastError = null
        setBusy(false)
        currentInput = null
        lastFile = pdf
        lastMime = outputMime
        setStatus("완료! 다운로드/HWP2PDF 폴더에 저장했어요.\n$outputName")
        openButton.visibility = View.VISIBLE
        openFile(pdf, outputMime)
    }

    private fun onFailed(message: String) {
        lastError = message
        setBusy(false)
        currentInput = null
        pending = null
        setStatus("변환 실패: $message")
    }

    /** 다운로드/HWP2PDF 폴더에 새 파일을 만들고 쓰기 스트림을 연다 (완료 전까지는 숨김 상태) */
    private fun createDownload(fileName: String): Pair<Uri, OutputStream> {
        val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, fileName)
            put(MediaStore.Downloads.MIME_TYPE, mimeFor(fileName))
            put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/HWP2PDF")
            put(MediaStore.Downloads.IS_PENDING, 1)
        }
        val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
            ?: throw IOException("다운로드 폴더에 저장할 수 없어요.")
        val stream = contentResolver.openOutputStream(uri)
        if (stream == null) {
            contentResolver.delete(uri, null, null)
            throw IOException("다운로드 폴더에 저장할 수 없어요.")
        }
        return uri to stream
    }

    private fun mimeFor(fileName: String) =
        if (fileName.endsWith(".docx", ignoreCase = true)) MIME_DOCX else MIME_PDF

    private fun openFile(uri: Uri, mime: String) {
        val view = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, mime)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        try {
            startActivity(view)
        } catch (e: ActivityNotFoundException) {
            toast(if (mime == MIME_DOCX) "워드 문서를 열 수 있는 앱이 없어요. 다운로드 폴더에서 확인하세요."
                  else "PDF를 열 수 있는 앱이 없어요. 다운로드 폴더에서 확인하세요.")
        }
    }

    /** 신고 방법 고르기: GitHub 계정이 없어도 이메일로 보낼 수 있다 */
    private fun chooseReport() {
        AlertDialog.Builder(this)
            .setTitle("어떻게 알려 주실래요?")
            .setItems(arrayOf(
                "이메일로 보내기 (계정 없이, 내용은 운영자만 봐요)",
                "GitHub 이슈로 올리기 (GitHub 계정 필요, 공개돼요)",
            )) { _, which -> if (which == 0) sendEmail() else openIssue() }
            .setNegativeButton("닫기", null)
            .show()
    }

    private fun reportEnvironment(): String {
        val version = runCatching { packageManager.getPackageInfo(packageName, 0).versionName }.getOrNull() ?: "?"
        return "${Build.MANUFACTURER} ${Build.MODEL} / Android ${Build.VERSION.RELEASE} / 앱 $version"
    }

    /** 메일 앱을 열고 제목·본문(사용 환경, 마지막 오류)을 채워 둔다. 보내기 전에 직접 고칠 수 있다. */
    private fun sendEmail() {
        val error = lastError
        val body = buildString {
            append("무슨 일이 있었나요? (버그 / 기능 요청):\n\n\n")
            append("---- 아래는 자동으로 채운 정보예요. 빼고 싶으면 지워도 돼요 ----\n")
            append("사용 환경: ${reportEnvironment()}\n")
            if (error != null) append("마지막 오류: $error\n")
        }
        val intent = Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:")).apply {
            putExtra(Intent.EXTRA_EMAIL, arrayOf(EMAIL))
            putExtra(Intent.EXTRA_SUBJECT, if (error != null) "[문서 변환기] 변환 실패 신고" else "[문서 변환기] 문의")
            putExtra(Intent.EXTRA_TEXT, body)
        }
        try {
            startActivity(intent)
        } catch (e: ActivityNotFoundException) {
            toast("메일 앱이 없어요. $EMAIL 로 보내 주세요.")
        }
    }

    /** GitHub 이슈 작성 화면 열기. 마지막 변환이 실패했다면 버그 신고에 오류 메시지를 채워 둔다. */
    private fun openIssue() {
        val env = reportEnvironment()
        val error = lastError
        val uri = Uri.parse("$REPO/issues/new").buildUpon()
            .appendQueryParameter("template", "bug_report.yml")
            .appendQueryParameter("platform", "안드로이드 앱")
            .appendQueryParameter("environment", env)
            .apply {
                if (error != null) {
                    appendQueryParameter("title", "[버그] 변환 실패")
                    appendQueryParameter("what-happened", "파일을 변환하려고 했는데 실패했어요.\n\n오류 메시지:\n$error")
                }
            }
            .build()
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (e: ActivityNotFoundException) {
            toast("브라우저를 열 수 없어요. $REPO/issues 에서 신고해 주세요.")
        }
    }

    private fun displayName(uri: Uri): String? {
        return runCatching {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) c.getString(0) else null
            }
        }.getOrNull() ?: uri.lastPathSegment
    }


    private fun setBusy(value: Boolean) {
        busy = value
        progress.visibility = if (value) View.VISIBLE else View.GONE
        pickButton.isEnabled = !value
    }

    private fun setStatus(text: String) {
        status.text = text
    }

    /** 이용 안내 · 개인정보 · 오픈소스 라이선스 (assets/notices.txt + 구성 요소 라이선스 전문) */
    private fun showNotices() {
        val text = buildString {
            append(runCatching { assets.open("notices.txt").bufferedReader().use { it.readText() } }.getOrDefault(""))
            for ((title, file) in listOf("rhwp (MIT)" to "web/vendor/LICENSE-rhwp.txt", "JSZip (MIT)" to "web/vendor/LICENSE-jszip.md")) {
                val body = runCatching { assets.open(file).bufferedReader().use { it.readText() } }.getOrNull() ?: continue
                append("\n\n──────── ").append(title).append(" ────────\n\n").append(body.trim())
            }
        }
        val view = TextView(this).apply {
            setText(text)
            setTextIsSelectable(true)
            textSize = 13f
            val pad = (20 * resources.displayMetrics.density).toInt()
            setPadding(pad, pad, pad, pad)
        }
        AlertDialog.Builder(this)
            .setTitle(R.string.notices)
            .setView(android.widget.ScrollView(this).apply { addView(view) })
            .setPositiveButton(android.R.string.ok, null)
            .show()
    }

    /** 처음 실행할 때 한 번: 꼭 알아야 할 이용 안내를 짧게 보여 준다 (자세한 내용은 '이용 안내' 버튼) */
    private fun showFirstRunNotice() {
        val text = listOf(
            "개인이 무료로 만든 비공식 앱이에요. 한글과컴퓨터·Microsoft 와 관계가 없어요.",
            "파일은 휴대폰 안에서만 변환되고, 원본 파일은 바꾸지 않아요.",
            "변환 결과는 원본과 모양이 다를 수 있어요. 중요한 문서는 꼭 직접 확인하세요. (보증 없음)",
            "변환하고 나눠 줄 권리가 있는 문서만 변환하세요. 암호·배포용·DRM 문서는 변환하지 않아요.",
            "공부·과제 같은 개인적·비상업적 용도로 써 주세요. (라이선스 조건이 아닌 부탁이에요)",
        ).joinToString("\n\n") { "• $it" }
        AlertDialog.Builder(this)
            .setTitle("이용 전에 꼭 읽어 주세요")
            .setMessage(text)
            .setCancelable(false)
            .setPositiveButton("확인했어요") { _, _ -> prefs().edit().putBoolean(KEY_NOTICE_SEEN, true).apply() }
            .setNeutralButton("자세히") { _, _ ->
                prefs().edit().putBoolean(KEY_NOTICE_SEEN, true).apply()
                showNotices()
            }
            .show()
    }

    private fun prefs() = getSharedPreferences("settings", MODE_PRIVATE)

    private fun toast(text: String) = Toast.makeText(this, text, Toast.LENGTH_LONG).show()

    companion object {
        private const val REQ_PICK = 1
        private const val KEY_FORMAT = "format"
        private const val KEY_NOTICE_SEEN = "notice_seen_2026_12_03"   // 안내가 바뀌면 이름을 바꿔 다시 보여 준다
        private const val MIME_PDF = "application/pdf"
        private const val MIME_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        private const val HOST = "appassets.androidplatform.net"
        private const val REPO = "https://github.com/ROOTU2231/doc-converter-kr"
        private const val EMAIL = "khyoo0102@gmail.com"   // 계정 없이 받는 문의·버그 신고
    }
}
