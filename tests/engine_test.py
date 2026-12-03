"""안드로이드 앱 변환 엔진(assets/web) 실제 동작 테스트.

헤드리스 Chromium 에서 앱과 똑같은 convert.html 을 띄우고
샘플 HWP/HWPX 파일을 PDF 로 바꿔 본다. GitHub Actions 에서 실행된다.

사용법: python tests/engine_test.py <web 폴더> <출력 폴더> <샘플 파일...>
"""

import base64
import http.server
import re
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

web_dir, out_dir, *samples = sys.argv[1:]
out = Path(out_dir)
out.mkdir(parents=True, exist_ok=True)
current = {"path": None}


class Handler(http.server.SimpleHTTPRequestHandler):
    """앱의 shouldInterceptRequest 와 같은 역할: /web/* 은 assets, /input 은 고른 파일"""

    def __init__(self, *a, **k):
        super().__init__(*a, directory=web_dir, **k)

    def log_message(self, *a):
        pass

    def translate_path(self, path):
        path = path.split("?", 1)[0]
        if path.startswith("/web/"):
            path = path[len("/web"):]
        return super().translate_path(path)

    def do_GET(self):
        if self.path.startswith("/input"):
            data = Path(current["path"]).read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        super().do_GET()


Handler.extensions_map.update({".js": "text/javascript", ".wasm": "application/wasm"})
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_port}"

failed = 0
with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page()
    logs = []
    page.on("console", lambda m: logs.append(m.text))
    page.on("pageerror", lambda e: logs.append(f"PAGE ERROR {e}"))
    # ENGINE_SAFE=1 이면 앱이 엔진을 다시 띄울 때의 안전 모드(?safe=1)로 시험
    page.goto(f"{base}/web/convert.html" + ("?safe=1" if __import__("os").environ.get("ENGINE_SAFE") else ""))
    page.wait_for_function("() => window.__engineState !== undefined", timeout=60_000)
    state = page.evaluate("window.__engineState")
    if state != "ready":
        print("엔진 로드 실패:", state, *logs, sep="\n")
        sys.exit(1)

    for sample, fmt in [(s, f) for s in samples for f in ("pdf", "docx")]:
        current["path"] = sample
        name = Path(sample).name
        page.evaluate("() => { window.__lastPdf = undefined; window.__lastError = undefined; window.__peakHeap = 0; }")
        page.evaluate("([n, f]) => window.convertCurrent(n, f)", [name, fmt])
        page.wait_for_function("() => window.__lastPdf !== undefined || window.__lastError !== undefined",
                               timeout=300_000)
        err = page.evaluate("window.__lastError")
        if err:
            print(f"✗ {name} → {fmt}: {err}")
            failed += 1
            continue
        pdf = base64.b64decode(page.evaluate("window.__lastPdf"))
        if fmt == "docx":
            target = out / (Path(name).stem + ".docx")
            target.write_bytes(pdf)
            import zipfile, io as _io
            try:
                ok = "word/document.xml" in zipfile.ZipFile(_io.BytesIO(pdf)).namelist()
            except zipfile.BadZipFile:
                ok = False
            print(f"{'✓' if ok else '✗'} {name} → DOCX {len(pdf) // 1024}KB → {target}")
            failed += 0 if ok else 1
            continue
        pages = len(re.findall(rb"/Type /Page\b", pdf))
        target = out / (Path(name).stem + ".pdf")
        target.write_bytes(pdf)
        ok = pdf.startswith(b"%PDF-") and pages > 0
        peak = page.evaluate("window.__peakHeap || 0")
        print(f"{'✓' if ok else '✗'} {name}: {pages}쪽, {len(pdf) // 1024}KB → {target} (변환 중 최대 JS 메모리 {peak // (1024 * 1024)}MB)")
        failed += 0 if ok else 1

    # 보호된 문서(암호·배포용·DRM)는 변환하지 않는지: 샘플 HWP 의 FileHeader 속성 비트를 켜서 시험
    hwp5 = next((s for s in samples if Path(s).read_bytes()[:4] == bytes.fromhex("d0cf11e0")), None)
    if hwp5:
        raw = bytearray(Path(hwp5).read_bytes())
        at = raw.find(b"HWP Document File", 512)
        for bit, label in [(1, "암호"), (2, "배포용"), (4, "DRM")]:
            flipped = bytearray(raw)
            flipped[at + 36 + bit // 8] |= 1 << (bit % 8)
            tmp = out / f"protected-{bit}.hwp"
            tmp.write_bytes(flipped)
            current["path"] = str(tmp)
            page.evaluate("() => { window.__lastPdf = undefined; window.__lastError = undefined; }")
            page.evaluate("([n, f]) => window.convertCurrent(n, f)", [tmp.name, "pdf"])
            page.wait_for_function("() => window.__lastPdf !== undefined || window.__lastError !== undefined", timeout=60_000)
            err = page.evaluate("window.__lastError") or ""
            ok = label in err and "변환하지 않아요" in err
            print(f"{'✓' if ok else '✗'} {label} 문서는 변환하지 않음: {err[:60]}")
            failed += 0 if ok else 1
    browser.close()

server.shutdown()
if logs:
    print("--- console ---", *logs[-30:], sep="\n")
sys.exit(1 if failed else 0)
