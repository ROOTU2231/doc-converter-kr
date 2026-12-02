// 한글(HWP/HWPX) → 워드(DOCX) — 안드로이드 앱과 웹 버전이 함께 쓴다.
// 본 제품은 한글과컴퓨터의 한/글 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// - HWPX: 파일 안의 XML 을 그대로 읽어 워드 문서로 옮긴다.
// - HWP : rhwp 로 열어 HWPX 로 바꾼 뒤 같은 방법으로 옮긴다.

import { initEngine, openHwp, errText } from './hwp-pdf.js';
import { hwpxToDocx } from './hwpx-to-docx.js';

const JSZIP = new URL('./vendor/jszip.min.js', import.meta.url).href;
let jszipLoading = null;

function loadJSZip() {
  if (globalThis.JSZip) return Promise.resolve();
  jszipLoading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = JSZIP;
    s.onload = resolve;
    s.onerror = () => { jszipLoading = null; reject(new Error('구성 요소를 불러오지 못했어요: jszip')); };
    document.head.append(s);
  });
  return jszipLoading;
}

const isZip = (b) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;

/** 한글 파일(bytes) → DOCX(Uint8Array) */
export async function hwpToDocx(bytes) {
  await loadJSZip();
  if (isZip(bytes)) {
    // HWPX: 원본 XML 을 바로 읽는 쪽이 글자 모양을 가장 잘 살린다. 실패하면 rhwp 로 다시 저장해서 시도.
    try {
      return await hwpxToDocx(bytes);
    } catch (e) {
      console.warn('HWPX 직접 변환 실패, rhwp 로 다시 시도:', errText(e));
    }
  }
  await initEngine();
  const doc = openHwp(bytes);
  let hwpx;
  try {
    hwpx = doc.exportHwpx();
  } catch (e) {
    throw new Error('한글 문서를 워드로 옮기지 못했어요. (' + errText(e).slice(0, 160) + ')');
  } finally {
    try { doc.free(); } catch {}
  }
  return hwpxToDocx(hwpx);
}
