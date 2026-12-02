// 브라우저 안에서 HWP/HWPX → PDF 변환 (서버 없음)
// 안드로이드 앱과 GitHub Pages 웹 버전이 이 파일을 함께 쓴다.
//
// 1. 파일 내용을 받는다. (앱: /input 주소, 웹: 사용자가 고른 파일)
// 2. rhwp(WebAssembly)로 각 페이지를 SVG 로 그린다.
// 3. SVG 를 캔버스에 그려 JPEG 로 만들고, 직접 만든 작은 PDF 작성기로 묶는다.
// 4. 완성된 PDF 를 전달한다. (앱: 조각내 보내면 다운로드 폴더에 저장, 웹: 바로 내려받기)

import init, { HwpDocument } from './vendor/rhwp.js';

const SCALE = 2;          // 해상도 배율 (96dpi 기준 2배 ≈ 192dpi)
const JPEG_QUALITY = 0.88;
const CHUNK = 3 * 170 * 1024; // 앱으로 보낼 때 조각 크기 (3의 배수여야 base64 를 이어 붙여도 안전)

// 결과를 받는 쪽. 앱은 window.Android, 웹 페이지는 window.hwpBridge 를 준비해 둔다.
const bridge = window.Android ?? window.hwpBridge ?? {
  // 브라우저에서 단독 테스트할 때 쓰는 대체 구현 (tests/engine_test.py)
  onReady() { window.__engineState = 'ready'; },
  onProgress(done, total) { console.log(`page ${done}/${total}`); },
  begin(name) { this._parts = []; this._name = name; },
  append(b64) { this._parts.push(b64); },
  finish() { window.__lastPdf = this._parts.join(''); },
  onError(msg) {
    console.error(msg);
    if (window.__engineState === undefined) window.__engineState = 'error: ' + msg;
    window.__lastError = msg;
  },
};

// rhwp 가 글자 폭을 잴 때 쓰는 함수
const measureCtx = document.createElement('canvas').getContext('2d');
globalThis.measureTextWidth = (font, text) => {
  measureCtx.font = font;
  return measureCtx.measureText(text).width;
};

let ready = false;

async function start() {
  try {
    await init({ module_or_path: new URL('./vendor/rhwp_bg.wasm', import.meta.url) });
    ready = true;
    bridge.onReady();
  } catch (e) {
    bridge.onError('변환 엔진을 불러오지 못했어요: ' + errText(e));
  }
}

/** 앱이 호출: /input 에 있는 파일을 PDF 로 변환 */
window.convertCurrent = async function (fileName) {
  try {
    const res = await fetch('/input?t=' + Date.now());
    if (!res.ok) throw new Error('파일을 읽지 못했어요.');
    await window.convertBytes(new Uint8Array(await res.arrayBuffer()), fileName);
  } catch (e) {
    bridge.onError(errText(e));
  }
};

/** 파일 내용(bytes)을 PDF 로 변환해 bridge 로 전달. 실패하면 bridge.onError */
window.convertBytes = async function (bytes, fileName) {
  if (!ready) { bridge.onError('변환 엔진이 아직 준비되지 않았어요.'); return; }
  let doc;
  try {
    try {
      doc = new HwpDocument(bytes);
    } catch (e) {
      throw new Error('한글 파일을 열 수 없어요. 손상됐거나 암호·배포용 문서일 수 있어요. (' + errText(e) + ')');
    }

    const total = doc.pageCount();
    if (!total) throw new Error('페이지가 없는 문서예요.');

    const pages = [];
    for (let i = 0; i < total; i++) {
      pages.push(await renderPage(doc, i));
      bridge.onProgress(i + 1, total);
    }

    const pdf = buildPdf(pages);
    const pdfName = fileName.replace(/\.hwpx?$/i, '') + '.pdf';
    if (bridge.deliver) bridge.deliver(pdf, pdfName);   // 웹: 바이트 그대로
    else sendToApp(pdf, pdfName);                       // 앱: base64 조각
  } catch (e) {
    bridge.onError(errText(e));
  } finally {
    try { doc?.free(); } catch {}
  }
};

/** 한 페이지를 JPEG 로 */
async function renderPage(doc, index) {
  const svgText = doc.renderPageSvg(index);
  const { width, height } = svgSize(svgText);

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * SCALE);
  canvas.height = Math.round(height * SCALE);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  let jpeg;
  try {
    const img = await loadSvg(svgText);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    jpeg = await canvasToJpeg(canvas);
  } catch (e) {
    // SVG 를 이미지로 그리지 못하면 rhwp 의 캔버스 렌더러로 다시 시도
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    doc.renderPageToCanvas(index, canvas, SCALE);
    jpeg = await canvasToJpeg(canvas);
  }

  return {
    jpeg,
    pxW: canvas.width,
    pxH: canvas.height,
    ptW: width * 72 / 96,   // CSS px(96dpi) → PDF pt(72dpi)
    ptH: height * 72 / 96,
  };
}

/** SVG 문자열에서 페이지 크기(px)를 읽는다 */
function svgSize(svgText) {
  const head = svgText.slice(0, 2000);
  const num = (name) => {
    const m = head.match(new RegExp(`\\s${name}="([\\d.]+)(px)?"`));
    return m ? parseFloat(m[1]) : NaN;
  };
  let width = num('width'), height = num('height');
  if (!(width > 0 && height > 0)) {
    const vb = head.match(/viewBox="[\d.\-]+[\s,]+[\d.\-]+[\s,]+([\d.]+)[\s,]+([\d.]+)"/);
    if (vb) { width = parseFloat(vb[1]); height = parseFloat(vb[2]); }
  }
  if (!(width > 0 && height > 0)) { width = 794; height = 1123; } // A4
  return { width, height };
}

function loadSvg(svgText) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml' }));
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('SVG 이미지 변환 실패')); };
    img.src = url;
  });
}

function canvasToJpeg(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) { reject(new Error('이미지 생성 실패')); return; }
      resolve(new Uint8Array(await blob.arrayBuffer()));
    }, 'image/jpeg', JPEG_QUALITY);
  });
}

/** JPEG 페이지들로 PDF 파일을 만든다 (외부 라이브러리 없이) */
export function buildPdf(pages) {
  const enc = new TextEncoder();
  const parts = [];
  const offsets = [];
  let length = 0;
  const push = (data) => {
    const bytes = typeof data === 'string' ? enc.encode(data) : data;
    parts.push(bytes);
    length += bytes.length;
  };
  const startObj = (id) => { offsets[id] = length; push(`${id} 0 obj\n`); };

  // 객체 번호: 1 카탈로그, 2 페이지 목록, 그 뒤로 페이지마다 (페이지, 내용, 이미지) 3개씩
  const pageIds = pages.map((_, i) => 3 + i * 3);
  const fmt = (n) => (Math.round(n * 100) / 100).toString();

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  startObj(1);
  push('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  startObj(2);
  push(`<< /Type /Pages /Count ${pages.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>\nendobj\n`);

  pages.forEach((p, i) => {
    const pageId = pageIds[i], contentId = pageId + 1, imageId = pageId + 2;
    const w = fmt(p.ptW), h = fmt(p.ptH);

    startObj(pageId);
    push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] ` +
         `/Resources << /XObject << /Im${i} ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`);

    const content = `q\n${w} 0 0 ${h} 0 0 cm\n/Im${i} Do\nQ\n`;
    startObj(contentId);
    push(`<< /Length ${enc.encode(content).length} >>\nstream\n${content}endstream\nendobj\n`);

    startObj(imageId);
    push(`<< /Type /XObject /Subtype /Image /Width ${p.pxW} /Height ${p.pxH} ` +
         `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
    push(p.jpeg);
    push('\nendstream\nendobj\n');
  });

  const objCount = 3 + pages.length * 3;
  const xrefStart = length;
  let xref = `xref\n0 ${objCount}\n0000000000 65535 f \n`;
  for (let id = 1; id < objCount; id++) {
    xref += String(offsets[id]).padStart(10, '0') + ' 00000 n \n';
  }
  push(xref);
  push(`trailer\n<< /Size ${objCount} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let pos = 0;
  for (const part of parts) { out.set(part, pos); pos += part.length; }
  return out;
}

/** 완성된 PDF 를 base64 조각으로 앱에 전달 */
function sendToApp(pdf, name) {
  bridge.begin(name);
  for (let i = 0; i < pdf.length; i += CHUNK) {
    bridge.append(toBase64(pdf.subarray(i, i + CHUNK)));
  }
  bridge.finish();
}

function toBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function errText(e) {
  return (e && (e.message || e.toString())) || String(e);
}

start();
