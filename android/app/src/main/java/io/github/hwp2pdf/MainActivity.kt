package io.github.hwp2pdf

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import org.json.JSONObject
import java.io.DataOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import kotlin.concurrent.thread

class MainActivity : Activity() {

    private lateinit var serverInput: EditText
    private lateinit var pickButton: Button
    private lateinit var openButton: Button
    private lateinit var progress: ProgressBar
    private lateinit var status: TextView

    private var lastPdf: Uri? = null
    private var busy = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        serverInput = findViewById(R.id.server)
        pickButton = findViewById(R.id.pick)
        openButton = findViewById(R.id.open)
        progress = findViewById(R.id.progress)
        status = findViewById(R.id.status)

        serverInput.setText(prefs().getString(KEY_SERVER, ""))

        pickButton.setOnClickListener {
            val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "*/*"
            }
            startActivityForResult(intent, REQ_PICK)
        }
        openButton.setOnClickListener { lastPdf?.let(::openPdf) }

        if (savedInstanceState == null) handleIncoming(intent)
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
        uri?.let(::startConversion)
    }

    private fun startConversion(source: Uri) {
        if (busy) {
            toast("이미 변환 중이에요.")
            return
        }
        val server = normalizeServer(serverInput.text.toString())
        if (server == null) {
            setStatus("변환 서버 주소를 먼저 입력하세요. (예: http://192.168.0.10:8000)")
            serverInput.requestFocus()
            return
        }
        prefs().edit().putString(KEY_SERVER, server).apply()
        serverInput.setText(server)

        val name = displayName(source) ?: "document.hwp"
        val lower = name.lowercase()
        if (!lower.endsWith(".hwp") && !lower.endsWith(".hwpx")) {
            setStatus("hwp 또는 hwpx 파일만 변환할 수 있어요.\n선택한 파일: $name")
            return
        }

        setBusy(true)
        setStatus("변환 중… $name")
        openButton.visibility = View.GONE

        thread {
            val result = runCatching { upload(server, source, name) }
            runOnUiThread {
                setBusy(false)
                result.onSuccess { pdf ->
                    lastPdf = pdf
                    setStatus("완료! 다운로드 폴더에 저장했어요.\n${pdfName(name)}")
                    openButton.visibility = View.VISIBLE
                    openPdf(pdf)
                }.onFailure { e ->
                    setStatus("변환 실패: ${e.message ?: e.javaClass.simpleName}")
                }
            }
        }
    }

    /** 서버로 파일을 보내고, 받은 PDF를 다운로드 폴더에 저장해 그 Uri를 돌려준다. */
    private fun upload(server: String, source: Uri, name: String): Uri {
        val boundary = "----hwp2pdf" + UUID.randomUUID().toString().replace("-", "")
        val conn = (URL("$server/api/convert").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            connectTimeout = 15_000
            readTimeout = 180_000
            setChunkedStreamingMode(64 * 1024)
            setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
        }

        try {
            DataOutputStream(conn.outputStream).use { out ->
                val safeName = name.replace("\"", "_")
                out.write("--$boundary\r\n".toByteArray())
                out.write(
                    "Content-Disposition: form-data; name=\"file\"; filename=\"$safeName\"\r\n"
                        .toByteArray(Charsets.UTF_8)
                )
                out.write("Content-Type: application/octet-stream\r\n\r\n".toByteArray())
                contentResolver.openInputStream(source).use { input ->
                    input ?: throw IOException("파일을 열 수 없어요.")
                    input.copyTo(out, 64 * 1024)
                }
                out.write("\r\n--$boundary--\r\n".toByteArray())
            }

            val code = conn.responseCode
            if (code != HttpURLConnection.HTTP_OK) {
                val body = conn.errorStream?.bufferedReader()?.use { it.readText() }.orEmpty()
                val detail = runCatching { JSONObject(body).getString("detail") }.getOrNull()
                throw IOException(detail ?: "서버 오류 ($code)")
            }

            return saveToDownloads(pdfName(name)) { out ->
                conn.inputStream.use { it.copyTo(out, 64 * 1024) }
            }
        } catch (e: java.net.ConnectException) {
            throw IOException("서버에 연결할 수 없어요. 주소와 네트워크를 확인하세요.")
        } catch (e: java.net.SocketTimeoutException) {
            throw IOException("서버 응답이 너무 늦어요.")
        } finally {
            conn.disconnect()
        }
    }

    private fun saveToDownloads(fileName: String, write: (java.io.OutputStream) -> Unit): Uri {
        val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, fileName)
            put(MediaStore.Downloads.MIME_TYPE, "application/pdf")
            put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/HWP2PDF")
            put(MediaStore.Downloads.IS_PENDING, 1)
        }
        val resolver = contentResolver
        val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
            ?: throw IOException("다운로드 폴더에 저장할 수 없어요.")
        try {
            resolver.openOutputStream(uri).use { out ->
                out ?: throw IOException("다운로드 폴더에 저장할 수 없어요.")
                write(out)
            }
            values.clear()
            values.put(MediaStore.Downloads.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
            return uri
        } catch (e: Exception) {
            resolver.delete(uri, null, null)
            throw e
        }
    }

    private fun openPdf(uri: Uri) {
        val view = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/pdf")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        try {
            startActivity(view)
        } catch (e: ActivityNotFoundException) {
            toast("PDF를 열 수 있는 앱이 없어요. 다운로드 폴더에서 확인하세요.")
        }
    }

    private fun displayName(uri: Uri): String? {
        if (uri.scheme == "file") return uri.lastPathSegment
        return runCatching {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) c.getString(0) else null
            }
        }.getOrNull() ?: uri.lastPathSegment
    }

    private fun normalizeServer(raw: String): String? {
        var s = raw.trim().trimEnd('/')
        if (s.isEmpty()) return null
        if (!s.startsWith("http://") && !s.startsWith("https://")) s = "http://$s"
        return s
    }

    private fun pdfName(name: String) = name.replace(Regex("\\.hwpx?$", RegexOption.IGNORE_CASE), "") + ".pdf"

    private fun setBusy(value: Boolean) {
        busy = value
        progress.visibility = if (value) View.VISIBLE else View.GONE
        pickButton.isEnabled = !value
    }

    private fun setStatus(text: String) {
        status.text = text
    }

    private fun toast(text: String) = Toast.makeText(this, text, Toast.LENGTH_LONG).show()

    private fun prefs() = getSharedPreferences("settings", MODE_PRIVATE)

    companion object {
        private const val REQ_PICK = 1
        private const val KEY_SERVER = "server"
    }
}
