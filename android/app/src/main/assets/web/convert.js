// 안드로이드 앱용 연결 코드: 앱(Kotlin) ↔ 변환 엔진(hwp-pdf.js)
// 본 제품은 한글과컴퓨터의 한/글 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// 1. 앱이 고른 파일을 /input 주소로 넘겨 준다.
// 2. hwp-pdf.js 가 PDF 로, hwp-docx.js 가 워드(DOCX)로 바꾼다.
// 3. 완성된 파일을 조각내 앱으로 보내면 앱이 다운로드 폴더에 저장한다.

import { initEngine, hwpToPdf, errText, setSafeMode } from './hwp-pdf.js';

// 앱이 엔진을 다시 띄울 때 ?safe=1 을 붙이면 안전 모드로 그린다
setSafeMode(new URLSearchParams(location.search).get('safe') === '1');

export { buildPdf } from './hwp-pdf.js';

const CHUNK = 3 * 170 * 1024; // 앱으로 보낼 때 조각 크기 (3의 배수여야 base64 를 이어 붙여도 안전)

// 결과를 받는 쪽. 앱은 window.Android 를 준비해 둔다.
const bridge = window.Android ?? {
  // 브라우저에서 단독 테스트할 때 쓰는 대체 구현 (tests/engine_test.py)
  onReady() { window.__engineState = 'ready'; },
  onProgress(done, total) {
    // 시험용: 변환 중 가장 많이 쓴 JS 메모리 기록 (Chromium 전용)
    const used = performance.memory?.usedJSHeapSize || 0;
    window.__peakHeap = Math.max(window.__peakHeap || 0, used);
  },
  begin(name) { this._parts = []; this._name = name; },
  append(b64) { this._parts.push(b64); },
  finish() { window.__lastPdf = this._parts.join(''); },
  onError(msg) {
    console.error(msg);
    if (window.__engineState === undefined) window.__engineState = 'error: ' + msg;
    window.__lastError = msg;
  },
};

let ready = false;

async function start() {
  try {
    await initEngine();
    ready = true;
    bridge.onReady();
  } catch (e) {
    bridge.onError('변환 엔진을 불러오지 못했어요: ' + errText(e));
  }
}

/** 앱이 호출: /input 에 있는 파일을 변환. format 은 'pdf'(기본) 또는 'docx' */
window.convertCurrent = async function (fileName, format = 'pdf') {
  try {
    const res = await fetch('/input?t=' + Date.now());
    if (!res.ok) throw new Error('파일을 읽지 못했어요.');
    await window.convertBytes(new Uint8Array(await res.arrayBuffer()), fileName, format);
  } catch (e) {
    bridge.onError(errText(e));
  }
};

/** 파일 내용(bytes)을 변환해 bridge 로 전달. 실패하면 bridge.onError */
window.convertBytes = async function (bytes, fileName, format = 'pdf') {
  if (!ready) { bridge.onError('변환 엔진이 아직 준비되지 않았어요.'); return; }
  const stem = fileName.replace(/\.hwpx?$/i, '');
  try {
    if (format === 'docx') {
      const { hwpToDocx } = await import('./hwp-docx.js');
      sendToApp(await hwpToDocx(bytes), stem + '.docx');
    } else {
      // PDF 는 쪽마다 바로 앱으로 보내서 메모리에 쌓지 않는다
      const out = new ChunkSender();
      bridge.begin(stem + '.pdf');
      await hwpToPdf(bytes, { onProgress: (d, t) => bridge.onProgress(d, t), onData: (b) => out.push(b) });
      out.flush();
      bridge.finish();
    }
  } catch (e) {
    bridge.onError(errText(e));
  }
};

/** 완성된 PDF 를 base64 조각으로 앱에 전달 */
function sendToApp(pdf, name) {
  bridge.begin(name);
  for (let i = 0; i < pdf.length; i += CHUNK) {
    bridge.append(toBase64(pdf.subarray(i, i + CHUNK)));
  }
  bridge.finish();
}

/** 조각을 모아 CHUNK 크기(3의 배수)로 base64 로 바꿔 앱에 보낸다 */
class ChunkSender {
  constructor() { this.buf = new Uint8Array(CHUNK); this.len = 0; }
  push(bytes) {
    let i = 0;
    while (i < bytes.length) {
      const n = Math.min(CHUNK - this.len, bytes.length - i);
      this.buf.set(bytes.subarray(i, i + n), this.len);
      this.len += n; i += n;
      if (this.len === CHUNK) { bridge.append(toBase64(this.buf)); this.len = 0; }
    }
  }
  flush() {
    if (this.len) bridge.append(toBase64(this.buf.subarray(0, this.len)));
    this.len = 0;
  }
}

function toBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

start();
