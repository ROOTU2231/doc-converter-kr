// 워드·파워포인트·엑셀 → PDF (LibreOffice 를 WebAssembly 로 컴파일한 엔진, 브라우저 안에서 실행)
//
// 엔진 파일이 커서(압축 약 80MB) 처음 쓸 때만 내려받고, 브라우저 저장소(Cache Storage)에 보관한다.
// 큰 파일은 gzip 으로 압축한 뒤 여러 조각으로 나눠 두었다(lo/manifest.json).
// SharedArrayBuffer 가 필요해서 페이지가 cross-origin isolated 상태여야 한다(coi-serviceworker).

const BASE = new URL('../lo/', import.meta.url).href;
const FONTS = new URL('../fonts/', import.meta.url).href;
const FONT_FILES = ['NanumGothic.ttf', 'NanumGothicBold.ttf', 'NanumMyeongjo.ttf', 'NanumMyeongjoBold.ttf'];

let converter = null;
let loading = null;

/** 이 브라우저에서 워드·PPT 변환이 가능한지 */
export function officeSupport() {
  if (!('DecompressionStream' in window)) return { ok: false, reason: '브라우저가 너무 오래됐어요.' };
  if (!window.crossOriginIsolated || typeof SharedArrayBuffer === 'undefined')
    return { ok: false, reason: '이 브라우저에서는 워드·PPT 변환을 할 수 없어요. PC의 Chrome·Edge·Firefox에서 열어 주세요.' };
  return { ok: true };
}

/** 엔진 준비. onProgress(받은 바이트, 전체 바이트, 단계 설명) */
export function initOffice(onProgress) {
  if (!loading) {
    loading = load(onProgress).catch((e) => { loading = null; throw e; });
  }
  return loading;
}

async function load(onProgress) {
  const support = officeSupport();
  if (!support.ok) throw new Error(support.reason);

  const manifest = await (await fetch(BASE + 'manifest.json')).json();
  const total = manifest.wasm.bytes + manifest.data.bytes;
  let done = 0;
  const tick = (n) => { done += n; onProgress?.(done, total, '변환 엔진 내려받는 중'); };

  const cache = 'caches' in window ? await caches.open('lo-' + manifest.version) : null;
  const [wasmUrl, dataUrl] = await Promise.all([
    assemble(manifest.wasm, 'application/wasm', cache, tick),
    assemble(manifest.data, 'application/octet-stream', cache, tick),
  ]);
  cleanOldCaches(manifest.version);

  onProgress?.(total, total, '한글 글꼴 준비 중');
  const fonts = await Promise.all(FONT_FILES.map(async (filename) => {
    const res = await fetch(FONTS + filename);
    if (!res.ok) throw new Error('글꼴을 불러오지 못했어요: ' + filename);
    return { filename, data: new Uint8Array(await res.arrayBuffer()) };
  }));

  onProgress?.(total, total, '변환 엔진 시작 중');
  const { WorkerBrowserConverter } = await import(BASE + 'browser.js');
  const conv = new WorkerBrowserConverter({
    sofficeJs: BASE + 'soffice.js',
    sofficeWasm: wasmUrl,
    sofficeData: dataUrl,
    sofficeWorkerJs: BASE + 'soffice.worker.js',
    browserWorkerJs: BASE + 'browser.worker.global.js',
    fonts,
  });
  await conv.initialize();
  converter = conv;
  return conv;
}

/** 조각(.gz.partNN)을 받아 이어 붙이고 압축을 풀어 blob: 주소로 */
async function assemble(entry, type, cache, tick) {
  const pieces = [];
  for (const part of entry.parts) {
    const url = BASE + part.name;
    let res = cache && (await cache.match(url));
    if (!res) {
      res = await fetch(url);
      if (!res.ok) throw new Error('변환 엔진을 내려받지 못했어요. 인터넷 연결을 확인해 주세요.');
      if (cache) {
        try { await cache.put(url, res.clone()); } catch { /* 저장 공간 부족 등: 다음에 다시 받음 */ }
      }
    }
    pieces.push(await res.blob());
    tick(part.bytes);
  }
  const stream = new Blob(pieces).stream().pipeThrough(new DecompressionStream('gzip'));
  const blob = await new Response(stream).blob();
  return URL.createObjectURL(new Blob([blob], { type }));
}

async function cleanOldCaches(version) {
  try {
    for (const name of await caches.keys()) if (name.startsWith('lo-') && name !== 'lo-' + version) await caches.delete(name);
  } catch {}
}

/** 문서 → PDF */
export async function officeToPdf(bytes, fileName, onProgress) {
  const conv = await initOffice(onProgress);
  try {
    const result = await conv.convert(bytes, { outputFormat: 'pdf' }, fileName);
    return result.data;
  } catch (e) {
    const msg = (e && e.message) || String(e);
    if (/password/i.test(msg)) throw new Error('암호가 걸린 문서는 변환할 수 없어요.');
    throw new Error('문서를 변환하지 못했어요. 손상됐거나 지원하지 않는 형식일 수 있어요. (' + msg.slice(0, 160) + ')');
  }
}
