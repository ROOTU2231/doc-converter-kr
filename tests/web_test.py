"""웹 버전 전체 테스트: 만든 사이트(_site)를 실제 Chromium 에서 열고 파일을 올려 변환·다운로드까지 해 본다.

GitHub Pages 처럼 특별한 헤더 없이 제공해서 coi-serviceworker 경로도 함께 확인한다.
결과 파일을 검사하고, 첫 쪽 미리보기를 로그로 출력한다.

사용법: python tests/web_test.py <site 폴더> <샘플 폴더> <출력 폴더>
"""

import base64
import http.server
import io
import json
import subprocess
import sys
import tempfile
import threading
import zipfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

site, samples, out = (Path(a) for a in sys.argv[1:4])
out.mkdir(parents=True, exist_ok=True)


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(site), **k)

    def log_message(self, *a):
        pass


H.extensions_map.update({".js": "text/javascript", ".wasm": "application/wasm", ".json": "application/json"})
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = f"http://localhost:{srv.server_port}"

FONT = "/usr/share/fonts/truetype/nanum/NanumGothicBold.ttf"


def pdf_png(pdf, page=1):
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(["pdftoppm", "-r", "50", "-png", "-f", str(page), "-l", str(page), "-singlefile", str(pdf), f"{d}/p"],
                       check=True, capture_output=True)
        return Image.open(f"{d}/p.png").convert("RGB")


def office_png(path):
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(["soffice", "--headless", "--convert-to", "pdf", "--outdir", d, str(path)],
                       check=True, capture_output=True, timeout=240)
        return pdf_png(Path(d) / (path.stem + ".pdf"))


def emit(name, images, labels):
    h = 640
    images = [i.resize((max(1, int(i.width * h / i.height)), h)) for i in images]
    w = sum(i.width for i in images) + 16 * (len(images) - 1)
    c = Image.new("RGB", (w, h + 34), "white")
    dr = ImageDraw.Draw(c)
    try:
        font = ImageFont.truetype(FONT, 22)
    except OSError:
        font = ImageFont.load_default()
    x = 0
    for img, lab in zip(images, labels):
        c.paste(img, (x, 34))
        dr.rectangle([x, 34, x + img.width - 1, 34 + h - 1], outline="#999")
        dr.text((x + 4, 4), lab, fill="black", font=font)
        x += img.width + 16
    c.save(out / f"{name}.png")
    c.thumbnail((1400, 1400))
    buf = io.BytesIO()
    c.save(buf, "JPEG", quality=62)
    enc = base64.b64encode(buf.getvalue()).decode()
    print(f"PREVIEW_BEGIN {name}", flush=True)
    for i in range(0, len(enc), 4000):
        print(enc[i:i + 4000])
    print("PREVIEW_END", flush=True)


failures = []


def wait_js(page, fn, arg=None, timeout=600):
    """page.wait_for_function 대신: 사이트의 CSP 가 eval 을 막으므로 evaluate 로 직접 확인한다"""
    import time
    end = time.time() + timeout
    while time.time() < end:
        try:
            if (page.evaluate(fn, arg) if arg is not None else page.evaluate(fn)):
                return
        except Exception as e:
            if "Execution context was destroyed" not in str(e) and "navigat" not in str(e):
                raise
        time.sleep(0.5)
    raise TimeoutError("기다리는 상태가 되지 않음: " + fn[:120])


def check(cond, msg):
    print(("✓ " if cond else "✗ ") + msg, flush=True)
    if not cond:
        failures.append(msg)


with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(accept_downloads=True, viewport={"width": 900, "height": 1200})
    page = ctx.new_page()
    page.set_default_timeout(600_000)
    logs = []
    page.on("console", lambda m: logs.append(f"[{m.type}] {m.text}"))
    page.on("pageerror", lambda e: logs.append("PAGEERROR " + str(e)))

    page.goto(base + "/")
    # coi-serviceworker 가 설치되면 한 번 새로 고침된다
    wait_js(page, "window.crossOriginIsolated === true", timeout=60)
    check(True, "cross-origin isolated (coi-serviceworker 동작)")
    mail = page.get_attribute("#report-email", "href") or ""
    check(mail.startswith("mailto:khyoo0102@gmail.com?subject=") and "body=" in mail, "이메일 신고 링크")

    # ---- 오피스 → PDF (자동)
    to_pdf = ["한글샘플.docx", "한글샘플.doc", "발표샘플.pptx", "발표샘플.ppt"]
    page.set_input_files("#pick", [str(samples / n) for n in to_pdf])
    wait_js(page, f"document.querySelectorAll('.row.ok, .row.err').length >= {len(to_pdf)}")

    def click_and_wait(file_name, label):
        row = page.locator(".row", has_text=file_name)
        n_before = row.locator(".links a").count()
        row.get_by_role("button", name=label).click()
        wait_js(page, "([f, n]) => { const r = [...document.querySelectorAll('.row')].find(x => x.querySelector('.name').textContent === f);"
            " return r && (r.querySelectorAll('.links a').length > n || r.classList.contains('err')); }", [file_name, n_before])

    # ---- 한글 → PDF / 워드 (형식 선택)
    hwp_files = ["2010-01-06.hwp", "보고서양식.hwpx"]
    page.set_input_files("#pick", [str(samples / n) for n in hwp_files])
    for n in hwp_files:
        for label in ["PDF", "워드 (DOCX)"]:
            click_and_wait(n, label)

    # ---- PDF 에서 바꾸기
    page.set_input_files("#pick", [str(samples / "업무계획.pdf")])
    pdf_row = page.locator(".row", has_text="업무계획.pdf")
    for label in ["한글 (HWP)", "한글 (HWPX)", "워드 (DOCX)", "파워포인트 (PPTX)"]:
        n_before = pdf_row.locator(".links a").count()
        pdf_row.get_by_role("button", name=label).click()
        wait_js(page, "([n]) => { const r = [...document.querySelectorAll('.row')].find(x => x.textContent.includes('업무계획.pdf'));"
            " return r && (r.querySelectorAll('.links a').length > n || r.classList.contains('err')); }", [n_before])
        if "err" in (pdf_row.get_attribute("class") or ""):
            break
    # "편집하기 쉽게" HWP
    pdf_row.locator("input[type=checkbox]").check()
    n_before = pdf_row.locator(".links a").count()
    pdf_row.get_by_role("button", name="한글 (HWP)").click()
    wait_js(page, "([n]) => { const r = [...document.querySelectorAll('.row')].find(x => x.textContent.includes('업무계획.pdf'));"
        " return r && (r.querySelectorAll('.links a').length > n || r.classList.contains('err')); }", [n_before])

    page.screenshot(path=str(out / "screen.png"), full_page=True)

    # 진단: PDF → '편집하기 쉽게' HWPX 구조 요약 (DOCX 변환 품질 확인용)
    if __import__("os").environ.get("DEBUG_HWPX"):
        b64 = base64.b64encode((samples / "업무계획.pdf").read_bytes()).decode()
        summary = page.evaluate("""async (b64) => {
            const { pdfToHwp } = await import('./engine/pdf-to.js');
            const { loadScript } = await import('./engine/util.js');
            await loadScript('./engine/vendor/jszip.min.js');
            const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
            const out = {};
            for (const layout of ['editable', 'fidelity']) {
              const hwpx = await pdfToHwp(bytes, { format: 'hwpx', layout });
              const zip = await JSZip.loadAsync(hwpx);
              const names = Object.keys(zip.files);
              const sec = await zip.file('Contents/section0.xml').async('string');
              const count = (t) => (sec.match(new RegExp('<hp:' + t + '[ >]', 'g')) || []).length;
              out[layout] = { files: names.join(','), len: sec.length,
                counts: Object.fromEntries(['p','run','t','tbl','pic','rect','drawText','container','line','ctrl'].map(t => [t, count(t)])),
                head: sec.slice(0, 2500), sample: sec.slice(sec.indexOf('목'), sec.indexOf('목') + 2500) };
            }
            return out;
        }""", b64)
        for layout, s in summary.items():
            print(f"=== HWPX {layout}: files={s['files']} len={s['len']} counts={s['counts']}")
            print("--- head:", s["head"])
            print("--- around 목차:", s["sample"])

    # ---- 결과 받기
    rows = page.locator(".row")
    results = {}
    for i in range(rows.count()):
        row = rows.nth(i)
        name = row.locator(".name").inner_text()
        state = row.locator(".state").inner_text()
        if "err" in (row.get_attribute("class") or ""):
            check(False, f"{name}: {state}")
            continue
        links = row.locator(".links a")
        for j in range(links.count()):
            # 브라우저 다운로드 이벤트는 같은 이름의 파일이 이어지면 가끔 오지 않아서,
            # 링크(blob:)의 내용을 페이지 안에서 직접 읽어 온다.
            fname, b64 = links.nth(j).evaluate("""async (a) => {
                const buf = new Uint8Array(await (await fetch(a.href)).arrayBuffer());
                let s = '';
                for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
                return [a.download, btoa(s)];
            }""")
            target = out / f"{Path(name).stem}__{j}__{fname}"
            target.write_bytes(base64.b64decode(b64))
            results.setdefault(name, []).append(target)
            print(f"  {name} → {fname} ({target.stat().st_size // 1024}KB) [{links.nth(j).inner_text()}]", flush=True)

    # ---- 검사와 미리보기
    def render_hwp(path):
        b64 = base64.b64encode(path.read_bytes()).decode()
        r = page.evaluate("""async (b64) => {
            const { initEngine, openHwp, renderPageImage } = await import('./engine/hwp-pdf.js');
            await initEngine();
            const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
            const doc = openHwp(bytes);
            const n = doc.pageCount();
            const img = await renderPageImage(doc, 0, { scale: 1, type: 'image/png' });
            doc.free();
            let s = ''; for (let i = 0; i < img.bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, img.bytes.subarray(i, i + 0x8000));
            return { n, png: btoa(s) };
        }""", b64)
        return r["n"], Image.open(io.BytesIO(base64.b64decode(r["png"]))).convert("RGB")

    for name, files in results.items():
        src = samples / name
        for f in files:
            kind = f.suffix.lower()
            try:
                if kind == ".pdf":
                    info = subprocess.run(["pdfinfo", str(f)], capture_output=True, text=True).stdout
                    pages = int(next(l.split()[-1] for l in info.splitlines() if l.startswith("Pages")))
                    check(pages > 0, f"{name} → PDF {pages}쪽")
                    ref = office_png(src) if src.suffix.lower() not in (".hwp", ".hwpx") else None
                    imgs = ([ref] if ref else []) + [pdf_png(f)]
                    emit(f"{src.stem}-{src.suffix[1:]}-to-pdf", imgs,
                         (["원본 (데스크톱 LibreOffice)"] if ref else []) + ["웹 변환 결과 PDF"])
                elif kind in (".hwp", ".hwpx"):
                    n, img = render_hwp(f)
                    magic = f.read_bytes()[:4]
                    ok_magic = magic == b"\xd0\xcf\x11\xe0" if kind == ".hwp" else magic == b"PK\x03\x04"
                    check(n > 0 and ok_magic, f"{name} → {kind[1:].upper()} 다시 열기 {n}쪽 ({f.name})")
                    emit(f"{src.stem}-to-{kind[1:]}-{f.name.split('__')[1]}", [pdf_png(src), img], ["원본 PDF", f"→ {kind[1:].upper()} 다시 열기"])
                elif kind == ".docx" and src.suffix.lower() in (".hwp", ".hwpx"):
                    import docx
                    d = docx.Document(str(f))
                    text = " ".join(pp.text for pp in d.paragraphs) + " ".join(c.text for t in d.tables for r in t.rows for c in r.cells)
                    check(len(text.strip()) > 30, f"{name} → DOCX 문단 {len(d.paragraphs)}개, 표 {len(d.tables)}개, 글자 {len(text)}자")
                    ref_pdf = next((x for x in files if x.suffix.lower() == ".pdf"), None)
                    emit(f"{src.stem}-{src.suffix[1:]}-to-docx", ([pdf_png(ref_pdf)] if ref_pdf else []) + [office_png(f)],
                         (["원본 (한글 → PDF)"] if ref_pdf else []) + ["→ DOCX (데스크톱 LibreOffice로 열기)"])
                elif kind == ".docx":
                    import docx
                    d = docx.Document(str(f))
                    text = " ".join(pp.text for pp in d.paragraphs)
                    check(len(text.strip()) > 50, f"{name} → DOCX 문단 {len(d.paragraphs)}개, 표 {len(d.tables)}개, 글자 {len(text)}자")
                    emit(f"{src.stem}-to-docx", [pdf_png(src), office_png(f)], ["원본 PDF", "→ DOCX (데스크톱 LibreOffice로 열기)"])
                    # 표가 있는 본문 쪽도 비교: 원본 4쪽과, 워드 문서에서 같은 글이 있는 쪽
                    with tempfile.TemporaryDirectory() as d:
                        subprocess.run(["soffice", "--headless", "--convert-to", "pdf", "--outdir", d, str(f)], check=True, capture_output=True, timeout=240)
                        wpdf = Path(d) / (f.stem + ".pdf")
                        txt = subprocess.run(["pdftotext", "-layout", str(wpdf), "-"], capture_output=True, text=True).stdout.split("\f")
                        hit = next((i for i, t in enumerate(txt) if "교육 대상 발굴" in t), 3)
                        emit(f"{src.stem}-to-docx-body", [pdf_png(src, 4), pdf_png(wpdf, hit + 1)], ["원본 PDF 4쪽", f"→ DOCX {hit + 1}쪽"])
                elif kind == ".pptx":
                    from pptx import Presentation
                    pr = Presentation(str(f))
                    check(len(pr.slides) > 0, f"{name} → PPTX 슬라이드 {len(pr.slides)}장")
                    emit(f"{src.stem}-to-pptx", [pdf_png(src), office_png(f)], ["원본 PDF", "→ PPTX 첫 슬라이드"])
            except Exception as e:
                check(False, f"{name} → {f.name}: 검사 실패 {e}")

    # ---- 고지·라이선스 파일이 실제로 배포되는지
    for rel in ["licenses.html", "licenses/MPL-2.0.txt", "licenses/rhwp-MIT.txt", "licenses/jszip-MIT.md",
                "licenses/pptxgenjs-MIT.txt", "licenses/coi-serviceworker-MIT.txt", "licenses/Nanum-OFL-1.1.txt",
                "licenses/doc-converter-kr-GPL-3.0.txt", "lo/SOURCE.txt", "fonts/LICENSE-Nanum.txt"]:
        check((site / rel).is_file() and (site / rel).stat().st_size > 100, f"배포 파일: {rel}")
    lic = page.context.new_page()
    lic.goto(base + "/licenses.html")
    check("공개 문서를 참고하여 개발하였습니다" in lic.content(), "한컴 공개 문서 참고 고지 (licenses.html)")
    lic.close()
    check("공개 문서를 참고하여 개발하였습니다" in page.content(), "한컴 공개 문서 참고 고지 (첫 화면)")
    csp = [l for l in logs if "Content Security Policy" in l or "Refused to" in l]
    check(not csp, "보안 정책(CSP) 위반 없음" + (": " + csp[0][:200] if csp else ""))

    expected = {n: 1 for n in to_pdf} | {n: 2 for n in hwp_files} | {"업무계획.pdf": 5}
    for n, cnt in expected.items():
        check(len(results.get(n, [])) == cnt, f"{n}: 결과 파일 {len(results.get(n, []))}/{cnt}개")

    browser.close()

srv.shutdown()
print("--- console (errors/warnings)")
for l in logs:
    if l.startswith(("[error]", "[warning]", "PAGEERROR")):
        print(l[:300])
print(f"=== {'실패 ' + str(len(failures)) + '건' if failures else '모두 통과'}")
sys.exit(1 if failures else 0)
