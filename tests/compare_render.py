"""렌더링 방식 비교: 한컴 원본 PDF | SVG→그림 방식 | rhwp 캔버스 렌더러

같은 쪽을 세 가지로 그려 나란히 붙인 그림을 만든다. (개발용 진단 도구)

사용법: python tests/compare_render.py <web 폴더> <출력 폴더> <hwp파일>:<원본pdf>:<쪽번호,...> ...
"""

import base64
import http.server
import io
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

web_dir, out_dir, *jobs = sys.argv[1:]
out = Path(out_dir)
out.mkdir(parents=True, exist_ok=True)
current = {"path": None}
SCALE = 1.5   # 96dpi × 1.5 = 144dpi

PAGE_JS = """
import init, { HwpDocument } from './vendor/rhwp.js';
const ctx = document.createElement('canvas').getContext('2d');
globalThis.measureTextWidth = (font, text) => { ctx.font = font; return ctx.measureText(text).width; };
await init({ module_or_path: new URL('./vendor/rhwp_bg.wasm', import.meta.url) });

const white = (src) => {
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(src, 0, 0);
  return c.toDataURL('image/png');
};

window.renderBoth = async (pages, scale) => {
  const bytes = new Uint8Array(await (await fetch('/input?' + Date.now())).arrayBuffer());
  const doc = new HwpDocument(bytes);
  const result = [];
  for (const p of pages) {
    if (p >= doc.pageCount()) continue;
    // 1) SVG → 그림
    const svg = doc.renderPageSvg(p);
    const img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no;
      img.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); });
    const c1 = document.createElement('canvas');
    c1.width = Math.round(img.naturalWidth * scale); c1.height = Math.round(img.naturalHeight * scale);
    c1.getContext('2d').drawImage(img, 0, 0, c1.width, c1.height);
    // 2) 캔버스 렌더러
    const c2 = document.createElement('canvas');
    doc.renderPageToCanvas(p, c2, scale);
    result.push({ page: p, svg: white(c1), canvas: white(c2) });
  }
  doc.free();
  return result;
};
window.__ready = true;
"""


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=web_dir, **k)

    def log_message(self, *a):
        pass

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/input":
            data = Path(current["path"]).read_bytes()
            self.send_response(200)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        elif path == "/compare.html":
            body = f'<!doctype html><meta charset="utf-8"><script type="module">{PAGE_JS}</script>'.encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(body)
        else:
            super().do_GET()


Handler.extensions_map.update({".js": "text/javascript", ".wasm": "application/wasm"})
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()


def data_url_image(url):
    return Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1]))).convert("RGB")


def reference(pdf, page):
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(["pdftoppm", "-r", str(int(96 * SCALE)), "-png", "-f", str(page + 1), "-l", str(page + 1),
                        "-singlefile", pdf, f"{d}/ref"], check=True)
        return Image.open(f"{d}/ref.png").convert("RGB")


def side_by_side(images, labels):
    h = max(i.height for i in images)
    images = [i.resize((int(i.width * h / i.height), h)) for i in images]
    gap, top = 16, 40
    w = sum(i.width for i in images) + gap * (len(images) - 1)
    canvas = Image.new("RGB", (w, h + top), "white")
    draw = ImageDraw.Draw(canvas)
    try:
        font = ImageFont.truetype("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", 26)
    except OSError:
        font = ImageFont.load_default()
    x = 0
    for img, label in zip(images, labels):
        canvas.paste(img, (x, top))
        draw.rectangle([x, top, x + img.width - 1, top + h - 1], outline="#999")
        draw.text((x + 6, 4), label, fill="black", font=font)
        x += img.width + gap
    return canvas


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(f"http://127.0.0.1:{server.server_port}/compare.html")
    page.wait_for_function("window.__ready === true", timeout=60_000)

    for job in jobs:
        hwp, pdf, pages = job.split(":")
        current["path"] = hwp
        nums = [int(n) - 1 for n in pages.split(",")]
        for r in page.evaluate("([p, s]) => window.renderBoth(p, s)", [nums, SCALE]):
            n = r["page"]
            combo = side_by_side(
                [reference(pdf, n), data_url_image(r["svg"]), data_url_image(r["canvas"])],
                ["한컴 원본", "현재 방식 (SVG→그림)", "캔버스 렌더러"],
            )
            name = f"{Path(hwp).stem}-p{n + 1}"
            combo.save(out / f"{name}.png")
            small = combo.copy()
            small.thumbnail((1400, 1400))
            buf = io.BytesIO()
            small.save(buf, "JPEG", quality=70)
            # 로그 한 줄이 너무 길면 잘리므로 나눠서 출력
            encoded = base64.b64encode(buf.getvalue()).decode()
            print(f"PREVIEW_BEGIN {name}", flush=True)
            for i in range(0, len(encoded), 4000):
                print(encoded[i:i + 4000])
            print("PREVIEW_END", flush=True)

    browser.close()
server.shutdown()
if errors:
    print("page errors:", *errors, sep="\n")
