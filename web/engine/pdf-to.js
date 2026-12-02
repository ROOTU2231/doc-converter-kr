// PDF → 한글(HWP/HWPX)·워드(DOCX)·파워포인트(PPTX)
// 본 제품은 한글과컴퓨터의 한/글 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// - HWP/HWPX: rhwp 의 PDF 가져오기로 한글 문서를 만든다.
//     layout 'fidelity' = 원본 모양 그대로(글상자 배치), 'editable' = 문단으로 흐르게(고치기 쉬움)
// - DOCX: rhwp 로 한글 문서(HWPX, 쪽마다 구역)를 만든 뒤, 글상자 좌표로 줄·문단을 다시 짜서 워드 문서로 옮긴다.
// - PPTX: 각 쪽을 고해상도 그림으로 만들어 슬라이드 한 장씩 넣는다.

import { initEngine, HwpDocument, renderPageImage, errText } from './hwp-pdf.js';
import { loadScript } from './util.js';

const JSZIP = new URL('./vendor/jszip.min.js', import.meta.url).href;
const PPTXGEN = new URL('./vendor/pptxgen.bundle.js', import.meta.url).href;

/** PDF 바이트 → rhwp 문서 */
function importPdf(bytes, layout) {
  try {
    return HwpDocument.importPdf(bytes, { layout });
  } catch (e) {
    const msg = errText(e);
    if (/PASSWORD|ENCRYPT|암호/i.test(msg)) throw new Error('암호가 걸린 PDF는 아직 변환할 수 없어요.');
    if (/RESOURCE_LIMIT|TOO_LARGE|LIMIT/i.test(msg)) throw new Error('PDF가 너무 커서 변환할 수 없어요. (최대 64MB, 1,024쪽)');
    throw new Error('PDF를 읽을 수 없어요. 손상된 파일일 수 있어요. (' + msg.slice(0, 200) + ')');
  }
}

/** PDF → HWP 또는 HWPX */
export async function pdfToHwp(bytes, { format = 'hwp', layout = 'fidelity' } = {}) {
  await initEngine();
  const doc = importPdf(bytes, layout);
  try {
    return format === 'hwpx' ? doc.exportHwpx() : doc.exportHwp();
  } finally {
    try { doc.free(); } catch {}
  }
}

/** PDF → DOCX */
export async function pdfToDocx(bytes) {
  await initEngine();
  await loadScript(JSZIP);
  const { hwpxToDocx } = await import('./hwpx-to-docx.js');   // 앱과 공용 (android/app/src/main/assets/web/)
  const doc = importPdf(bytes, 'fidelity');   // 쪽마다 구역이 나뉘어 좌표를 쪽별로 다룰 수 있다
  let hwpx;
  try {
    hwpx = doc.exportHwpx();
  } finally {
    try { doc.free(); } catch {}
  }
  return hwpxToDocx(hwpx);
}

/** PDF → PPTX (쪽마다 그림 한 장) */
export async function pdfToPptx(bytes, { onProgress } = {}) {
  await initEngine();
  await loadScript(PPTXGEN);
  const doc = importPdf(bytes, 'fidelity');
  try {
    const total = doc.pageCount();
    if (!total) throw new Error('페이지가 없는 PDF예요.');
    const pres = new PptxGenJS();
    let layoutSet = false;
    for (let i = 0; i < total; i++) {
      const img = await renderPageImage(doc, i, { scale: 2, type: 'image/jpeg' });
      if (!layoutSet) {
        // 첫 쪽 크기를 슬라이드 크기로 (인치)
        pres.defineLayout({ name: 'PDF', width: img.ptW / 72, height: img.ptH / 72 });
        pres.layout = 'PDF';
        layoutSet = true;
      }
      const slide = pres.addSlide();
      slide.addImage({ data: 'image/jpeg;base64,' + toBase64(img.bytes), x: 0, y: 0, w: '100%', h: '100%' });
      onProgress?.(i + 1, total);
    }
    return await pres.write({ outputType: 'uint8array', compression: true });
  } finally {
    try { doc.free(); } catch {}
  }
}

function toBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
