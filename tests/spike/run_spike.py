"""브라우저 안 변환 실험: LibreOffice WASM 과 rhwp 를 헤드리스 Chromium 에서 실행.

사용법: python run_spike.py <site 폴더> <출력 폴더>
site/ 구성: lo/ (browser.js, browser.worker.global.js), wasm/ (soffice.*), fonts/, rhwp/, samples/
"""

import base64
import http.server
import io
import json
import subprocess
import sys
import tempfile
import threading
import time
import zipfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

site, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)

PAGE = r"""<!doctype html><meta charset="utf-8"><script type="module">
import { WorkerBrowserConverter, createWasmPaths } from '/lo/browser.js';
import initRhwp, { HwpDocument } from '/rhwp/rhwp.js';

const toB64 = (u8) => { let s=''; for (let i=0;i<u8.length;i+=0x8000) s+=String.fromCharCode.apply(null,u8.subarray(i,i+0x8000)); return btoa(s); };
const get = async (p) => new Uint8Array(await (await fetch(p)).arrayBuffer());
const ctx = document.createElement('canvas').getContext('2d');
globalThis.measureTextWidth = (f, t) => { ctx.font = f; return ctx.measureText(t).width; };

const svgToPng = async (svg) => {
  const img = new Image();
  await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = URL.createObjectURL(new Blob([svg], {type:'image/svg+xml'})); });
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d'); g.fillStyle='#fff'; g.fillRect(0,0,c.width,c.height); g.drawImage(img,0,0);
  return c.toDataURL('image/png');
};

window.spike = {
  isolated: () => crossOriginIsolated,
  async initLO() {
    const fonts = [];
    for (const f of ['NanumGothic.ttf', 'NanumMyeongjo.ttf', 'NanumGothicBold.ttf'])
      fonts.push({ filename: f, data: await get('/fonts/' + f) });
    const t = performance.now();
    const conv = new WorkerBrowserConverter({
      ...createWasmPaths('/wasm/'), browserWorkerJs: '/lo/browser.worker.global.js', fonts,
      onProgress: (p) => console.log('[lo] ' + JSON.stringify(p)),
    });
    await conv.initialize();
    window.conv = conv;
    return Math.round(performance.now() - t);
  },
  async lo(name, outputFormat) {
    const bytes = await get('/samples/' + encodeURIComponent(name));
    const t = performance.now();
    const r = await window.conv.convert(bytes, { outputFormat }, name);
    return { ms: Math.round(performance.now() - t), b64: toB64(r.data) };
  },
  async rhwp(name) {
    await initRhwp({ module_or_path: '/rhwp/rhwp_bg.wasm' });
    const res = { supports: HwpDocument.supportsPdfImport() };
    const bytes = await get('/samples/' + encodeURIComponent(name));
    const t = performance.now();
    const doc = HwpDocument.importPdf(bytes, {});
    res.importMs = Math.round(performance.now() - t);
    res.pages = doc.pageCount();
    try { res.diag = JSON.parse(doc.getPdfImportDiagnostics()); } catch (e) { res.diag = String(e); }
    const hwp = doc.exportHwp(), hwpx = doc.exportHwpx();
    res.hwp = toB64(hwp); res.hwpx = toB64(hwpx);
    for (const [k, data] of [['hwp', hwp], ['hwpx', hwpx]]) {
      const d2 = new HwpDocument(data);
      res[k + 'Reopen'] = d2.pageCount();
      res[k + 'Png'] = await svgToPng(d2.renderPageSvg(0));
      d2.free();
    }
    res.importPng = await svgToPng(doc.renderPageSvg(0));
    doc.free();
    return res;
  },
};
window.__ready = true;
</script>"""


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(site), **k)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        super().end_headers()

    def do_GET(self):
        if self.path.split("?")[0] == "/spike.html":
            body = PAGE.encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()


H.extensions_map.update({".js": "text/javascript", ".wasm": "application/wasm", ".data": "application/octet-stream"})
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{srv.server_port}"


def font(size=22):
    try:
        return ImageFont.truetype("/usr/share/fonts/truetype/nanum/NanumGothicBold.ttf", size)
    except OSError:
        return ImageFont.load_default()


def pdf_png(pdf: Path, page=1):
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(["pdftoppm", "-r", "60", "-png", "-f", str(page), "-l", str(page), "-singlefile", str(pdf), f"{d}/p"],
                       check=True, capture_output=True)
        return Image.open(f"{d}/p.png").convert("RGB")


def office_png(path: Path, page=1):
    """docx/pptx 를 네이티브 LibreOffice 로 PDF 로 바꿔 미리보기 (출력 문서가 열리는지 확인용)"""
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(["soffice", "--headless", "--convert-to", "pdf", "--outdir", d, str(path)],
                       check=True, capture_output=True, timeout=180)
        return pdf_png(Path(d) / (path.stem + ".pdf"), page)


def data_png(url):
    return Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1]))).convert("RGB")


def emit(name, images, labels):
    h = 700
    images = [i.resize((max(1, int(i.width * h / i.height)), h)) for i in images]
    w = sum(i.width for i in images) + 16 * (len(images) - 1)
    c = Image.new("RGB", (w, h + 34), "white")
    dr = ImageDraw.Draw(c)
    x = 0
    for img, lab in zip(images, labels):
        c.paste(img, (x, 34))
        dr.rectangle([x, 34, x + img.width - 1, 34 + h - 1], outline="#999")
        dr.text((x + 4, 4), lab, fill="black", font=font())
        x += img.width + 16
    c.save(out / f"{name}.png")
    c.thumbnail((1400, 1400))
    buf = io.BytesIO()
    c.save(buf, "JPEG", quality=65)
    enc = base64.b64encode(buf.getvalue()).decode()
    print(f"PREVIEW_BEGIN {name}", flush=True)
    for i in range(0, len(enc), 4000):
        print(enc[i:i + 4000])
    print("PREVIEW_END", flush=True)


def docx_stats(p: Path):
    z = zipfile.ZipFile(p)
    x = z.read("word/document.xml").decode("utf8", "ignore")
    return {"paragraphs": x.count("<w:p>") + x.count("<w:p "), "tables": x.count("<w:tbl>"),
            "textboxes": x.count("txbx"), "drawings": x.count("<w:drawing"), "chars": len(x)}


def pptx_stats(p: Path):
    z = zipfile.ZipFile(p)
    slides = [n for n in z.namelist() if n.startswith("ppt/slides/slide") and n.endswith(".xml")]
    shapes = sum(z.read(n).decode("utf8", "ignore").count("<p:sp>") for n in slides)
    pics = sum(z.read(n).decode("utf8", "ignore").count("<p:pic>") for n in slides)
    return {"slides": len(slides), "textShapes": shapes, "pictures": pics}


report = {}
with sync_playwright() as p:
    browser = p.chromium.launch(args=["--js-flags=--max-old-space-size=4096"])
    page = browser.new_page()
    page.set_default_timeout(600_000)
    logs = []
    page.on("console", lambda m: logs.append(m.text))
    page.on("pageerror", lambda e: logs.append("PAGEERROR " + str(e)))
    page.goto(f"{base}/spike.html")
    page.wait_for_function("window.__ready === true")
    report["crossOriginIsolated"] = page.evaluate("spike.isolated()")
    print("crossOriginIsolated:", report["crossOriginIsolated"], flush=True)

    # ---- rhwp: PDF → HWP/HWPX
    for pdf in ["업무계획.pdf", "발표샘플.pdf"]:
        try:
            r = page.evaluate("(n) => spike.rhwp(n)", pdf)
            stem = Path(pdf).stem
            (out / f"{stem}.from-pdf.hwp").write_bytes(base64.b64decode(r["hwp"]))
            (out / f"{stem}.from-pdf.hwpx").write_bytes(base64.b64decode(r["hwpx"]))
            info = {k: r[k] for k in ["supports", "importMs", "pages", "hwpReopen", "hwpxReopen"]}
            info["hwpKB"] = len(base64.b64decode(r["hwp"])) // 1024
            info["diag"] = json.dumps(r["diag"], ensure_ascii=False)[:600]
            report[f"rhwp {pdf}"] = info
            print(f"rhwp {pdf}:", json.dumps(info, ensure_ascii=False), flush=True)
            emit(f"rhwp-{stem}", [pdf_png(site / "samples" / pdf), data_png(r["hwpPng"]), data_png(r["hwpxPng"])],
                 ["원본 PDF", "→ HWP (다시 열기)", "→ HWPX (다시 열기)"])
        except Exception as e:
            report[f"rhwp {pdf}"] = f"FAIL {e}"
            print(f"rhwp {pdf}: FAIL", str(e)[:500], flush=True)

    # ---- LibreOffice WASM
    t0 = time.time()
    try:
        ms = page.evaluate("spike.initLO()")
        report["lo init ms"] = ms
        print("LO init ms:", ms, flush=True)
    except Exception as e:
        print("LO init FAIL:", str(e)[:800], *logs[-40:], sep="\n", flush=True)
        ms = None

    if ms is not None:
        jobs = [("한글샘플.docx", "pdf"), ("한글샘플.doc", "pdf"), ("발표샘플.pptx", "pdf"), ("발표샘플.ppt", "pdf"),
                ("업무계획.pdf", "docx"), ("업무계획.pdf", "pptx"), ("발표샘플.pdf", "pptx"), ("발표샘플.pdf", "docx")]
        for name, fmt in jobs:
            key = f"lo {name} -> {fmt}"
            try:
                r = page.evaluate("([n, f]) => spike.lo(n, f)", [name, fmt])
                target = out / f"{Path(name).stem}.{Path(name).suffix[1:]}-to.{fmt}"
                target.write_bytes(base64.b64decode(r["b64"]))
                info = {"ms": r["ms"], "KB": target.stat().st_size // 1024}
                if fmt == "docx":
                    info |= docx_stats(target)
                if fmt == "pptx":
                    info |= pptx_stats(target)
                report[key] = info
                print(key, json.dumps(info, ensure_ascii=False), flush=True)
                src = site / "samples" / name
                ref = pdf_png(src) if src.suffix == ".pdf" else office_png(src)
                got = pdf_png(target) if fmt == "pdf" else office_png(target)
                emit(f"lo-{Path(name).stem}-{Path(name).suffix[1:]}-to-{fmt}", [ref, got],
                     ["원본 (네이티브 LibreOffice로 그림)" if src.suffix != ".pdf" else "원본 PDF", f"브라우저 변환 결과 ({fmt})"])
            except Exception as e:
                report[key] = f"FAIL {e}"
                print(key, "FAIL", str(e)[:600], flush=True)

    browser.close()

print("=== REPORT", json.dumps(report, ensure_ascii=False, indent=1), sep="\n")
print("=== last console lines", *[l[:300] for l in logs[-25:]], sep="\n")
srv.shutdown()
