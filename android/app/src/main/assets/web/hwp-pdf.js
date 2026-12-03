// HWP/HWPX 엔진 (rhwp WebAssembly) 공용 모듈 — 안드로이드 앱과 웹 버전이 함께 쓴다.
// 본 제품은 한글과컴퓨터의 한/글 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// - initEngine(): rhwp 를 한 번만 불러온다.
// - hwpToPdf(): 한글 파일 → PDF (페이지를 그림으로 그려 PDF 로 묶음)
// - renderPageImage(): 문서의 한 쪽을 그림(JPEG/PNG)으로
// - buildPdf(): JPEG 페이지들로 PDF 만들기 (외부 라이브러리 없이)

import init, { HwpDocument } from './vendor/rhwp.js';

export { HwpDocument };

const SCALE = 2;          // 해상도 배율 (96dpi 기준 2배 ≈ 192dpi)
const JPEG_QUALITY = 0.88;
// 한 쪽 그림의 최대 픽셀 수. A4 를 2배로 그리면 약 360만. 아주 큰 쪽은 줄여서 메모리 폭주를 막는다.
const MAX_PIXELS = 4_200_000;
// 메모리가 작은 기기(2GB 이하)는 조금 낮은 해상도로
const LOW_MEMORY = typeof navigator !== 'undefined' && navigator.deviceMemory && navigator.deviceMemory <= 2;

let loading = null;
// 안전 모드: 일부 기기의 WebView 가 SVG 그림 변환 중에 멈추는 경우를 위해,
// rhwp 자체 캔버스 렌더러로 조금 낮은 해상도로 그린다.
let safeMode = false;
export function setSafeMode(on) { safeMode = !!on; }

/** rhwp 엔진 준비 (여러 번 불러도 한 번만 실행) */
export function initEngine() {
  if (!loading) {
    loading = (async () => {
      // rhwp 가 글자 폭을 잴 때 쓰는 함수
      const measureCtx = document.createElement('canvas').getContext('2d');
      globalThis.measureTextWidth = (font, text) => {
        measureCtx.font = font;
        return measureCtx.measureText(text).width;
      };
      await init({ module_or_path: new URL('./vendor/rhwp_bg.wasm', import.meta.url) });
    })();
    loading.catch(() => { loading = null; });   // 실패하면 다음에 다시 시도
  }
  return loading;
}

/**
 * 보호된 한글 문서인지 확인한다. 보호된 문서면 그 이유를, 아니면 null 을 돌려준다.
 * 암호·배포용·DRM 문서는 문서를 만든 사람이 건 보호 조치이므로 변환하지 않는다
 * (저작권법 제104조의2). 공개 문서 「한글 문서 파일 형식 5.0」의 FileHeader 속성 비트를 본다.
 *   bit 1 암호, bit 2 배포용, bit 4 DRM, bit 8 공인 인증서 암호화, bit 10 공인 인증서 DRM
 * FileHeader 스트림(256바이트)은 압축되지 않으므로 파일 안에서 서명 문자열로 찾는다.
 */
export function protectedReason(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u8.length < 8 || u8[0] !== 0xD0 || u8[1] !== 0xCF || u8[2] !== 0x11 || u8[3] !== 0xE0) return null; // HWP 5.x 만
  const sig = [...'HWP Document File'].map((c) => c.charCodeAt(0));
  outer: for (let i = 512; i + 40 <= u8.length; i++) {
    for (let k = 0; k < sig.length; k++) if (u8[i + k] !== sig[k]) continue outer;
    const prop = u8[i + 36] | (u8[i + 37] << 8) | (u8[i + 38] << 16) | (u8[i + 39] << 24);
    if (prop & (1 << 1)) return '암호가 걸린 문서';
    if (prop & (1 << 2)) return '배포용 문서';
    if (prop & ((1 << 4) | (1 << 10))) return 'DRM 으로 보호된 문서';
    if (prop & (1 << 8)) return '인증서로 암호화된 문서';
    return null;
  }
  return null;
}

/** 한글 파일 → 문서 객체 (실패하면 알기 쉬운 오류) */
export function openHwp(bytes) {
  const reason = protectedReason(bytes);
  if (reason) {
    throw new Error(`${reason}는 변환하지 않아요. 문서를 만든 사람이 건 보호 조치는 이 프로그램이 풀지 않아요. ` +
      '변환할 권리가 있다면 문서를 만든 분께 보호가 없는 파일을 받아 주세요.');
  }
  try {
    return new HwpDocument(bytes);
  } catch (e) {
    throw new Error('한글 파일을 열 수 없어요. 손상됐거나 암호·배포용 문서일 수 있어요. (' + errText(e) + ')');
  }
}

/**
 * 한글 파일(bytes) → PDF.
 * onData 를 주면 PDF 를 쪽마다 조금씩 넘겨 주고(메모리 절약) 아무것도 돌려주지 않는다.
 * onData 가 없으면 완성된 PDF(Uint8Array)를 돌려준다.
 */
export async function hwpToPdf(bytes, { onProgress, onData } = {}) {
  await initEngine();
  const doc = openHwp(bytes);
  try {
    return await docToPdf(doc, { onProgress, onData });
  } finally {
    try { doc.free(); } catch {}
  }
}

/** 열린 문서 객체 → PDF. 쪽을 하나씩 그려 바로 PDF 에 쓰고 그림은 버린다. */
export async function docToPdf(doc, { onProgress, onData } = {}) {
  const total = doc.pageCount();
  if (!total) throw new Error('페이지가 없는 문서예요.');
  const writer = new PdfWriter(onData);
  for (let i = 0; i < total; i++) {
    writer.addPage(await renderPageImage(doc, i));
    onProgress?.(i + 1, total);
    await new Promise((r) => setTimeout(r, 0));   // 메모리 정리할 틈을 준다
  }
  return writer.finish();
}

/**
 * 한 쪽을 그림으로. 결과: { bytes, type, pxW, pxH, ptW, ptH }
 * type 'image/jpeg'(기본) 또는 'image/png'
 */
export async function renderPageImage(doc, index, { scale = SCALE, type = 'image/jpeg' } = {}) {
  const svgText = doc.renderPageSvg(index);
  const { width, height } = svgSize(svgText);
  if (LOW_MEMORY || safeMode) scale = Math.min(scale, 1.5);
  scale = Math.min(scale, Math.sqrt(MAX_PIXELS / (width * height)));

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  const white = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };
  white();

  let bytes;
  try {
    if (safeMode) throw new Error('safe mode');
    const img = await loadSvg(svgText);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    bytes = await canvasBytes(canvas, type);
  } catch (e) {
    // SVG 를 이미지로 그리지 못하면 rhwp 의 캔버스 렌더러로 다시 시도
    doc.renderPageToCanvas(index, canvas, scale);
    const copy = document.createElement('canvas');
    copy.width = canvas.width; copy.height = canvas.height;
    const g = copy.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, copy.width, copy.height);
    g.drawImage(canvas, 0, 0);
    bytes = await canvasBytes(copy, type);
    copy.width = copy.height = 0;
  }

  const result = {
    bytes,
    jpeg: type === 'image/jpeg' ? bytes : undefined,
    type,
    pxW: canvas.width,
    pxH: canvas.height,
    ptW: width * 72 / 96,   // CSS px(96dpi) → PDF pt(72dpi)
    ptH: height * 72 / 96,
  };
  canvas.width = canvas.height = 0;   // 캔버스 메모리를 바로 돌려준다 (모바일 WebView 에서 중요)
  return result;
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
    img.decoding = 'sync';
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('SVG 이미지 변환 실패')); };
    img.src = url;
  });
}

function canvasBytes(canvas, type) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) { reject(new Error('이미지 생성 실패')); return; }
      resolve(new Uint8Array(await blob.arrayBuffer()));
    }, type, JPEG_QUALITY);
  });
}

/**
 * JPEG 페이지들로 PDF 를 만드는 작성기 (외부 라이브러리 없이).
 * onData 가 있으면 쓰는 즉시 조각을 넘기고, 없으면 finish() 가 전체 PDF 를 돌려준다.
 * 객체 번호: 1 카탈로그, 2 페이지 목록(끝에 씀), 쪽마다 (페이지, 내용, 이미지) 3개씩.
 */
export class PdfWriter {
  constructor(onData) {
    this.enc = new TextEncoder();
    this.onData = onData;
    this.parts = onData ? null : [];
    this.length = 0;
    this.offsets = [];
    this.pageIds = [];
    this.next = 3;
    this.push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  }

  push(data) {
    const bytes = typeof data === 'string' ? this.enc.encode(data) : data;
    if (this.onData) this.onData(bytes); else this.parts.push(bytes);
    this.length += bytes.length;
  }

  obj(id) { this.offsets[id] = this.length; this.push(`${id} 0 obj\n`); }

  /** p: { jpeg|bytes, pxW, pxH, ptW, ptH } */
  addPage(p) {
    const fmt = (n) => (Math.round(n * 100) / 100).toString();
    const pageId = this.next, contentId = pageId + 1, imageId = pageId + 2, i = this.pageIds.length;
    this.next += 3;
    this.pageIds.push(pageId);
    const w = fmt(p.ptW), h = fmt(p.ptH);
    const jpeg = p.jpeg ?? p.bytes;

    this.obj(pageId);
    this.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] ` +
      `/Resources << /XObject << /Im${i} ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`);

    const content = `q\n${w} 0 0 ${h} 0 0 cm\n/Im${i} Do\nQ\n`;
    this.obj(contentId);
    this.push(`<< /Length ${this.enc.encode(content).length} >>\nstream\n${content}endstream\nendobj\n`);

    this.obj(imageId);
    this.push(`<< /Type /XObject /Subtype /Image /Width ${p.pxW} /Height ${p.pxH} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
    this.push(jpeg);
    this.push('\nendstream\nendobj\n');
  }

  finish() {
    this.obj(1);
    this.push('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    this.obj(2);
    this.push(`<< /Type /Pages /Count ${this.pageIds.length} /Kids [${this.pageIds.map((id) => `${id} 0 R`).join(' ')}] >>\nendobj\n`);

    const objCount = this.next;
    const xrefStart = this.length;
    let xref = `xref\n0 ${objCount}\n0000000000 65535 f \n`;
    for (let id = 1; id < objCount; id++) xref += String(this.offsets[id]).padStart(10, '0') + ' 00000 n \n';
    this.push(xref);
    this.push(`trailer\n<< /Size ${objCount} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

    if (this.onData) return undefined;
    const out = new Uint8Array(this.length);
    let pos = 0;
    for (const part of this.parts) { out.set(part, pos); pos += part.length; }
    this.parts = null;
    return out;
  }
}

/** JPEG 페이지들로 PDF 파일을 한 번에 만든다 */
export function buildPdf(pages) {
  const w = new PdfWriter();
  for (const p of pages) w.addPage(p);
  return w.finish();
}

export function errText(e) {
  return (e && (e.message || e.toString())) || String(e);
}
