// 문서 변환기 화면
//
// 파일을 받으면 종류에 따라:
//   한글(hwp/hwpx)            → PDF 또는 워드 중 선택 (engine/hwp-pdf.js, engine/hwp-docx.js)
//   워드·PPT·엑셀 등          → PDF  (engine/office.js, LibreOffice WebAssembly)
//   PDF                        → 사용자가 고른 형식 (engine/pdf-to.js)
// 엔진은 처음 쓸 때만 불러오고, 변환은 한 번에 하나씩 차례로 한다.

const REPO = 'https://github.com/ROOTU2231/doc-converter-kr';

const HWP = /\.(hwp|hwpx)$/i;
const OFFICE = /\.(doc|docx|ppt|pptx|xls|xlsx|odt|odp|ods|rtf)$/i;
const PDF = /\.pdf$/i;

const HWP_TARGETS = {
  pdf: { label: 'PDF', ext: 'pdf', mime: 'application/pdf' },
  docx: { label: '워드 (DOCX)', ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
};

const TARGETS = {
  hwp: { label: '한글 (HWP)', ext: 'hwp', mime: 'application/x-hwp' },
  hwpx: { label: '한글 (HWPX)', ext: 'hwpx', mime: 'application/hwp+zip' },
  docx: { label: '워드 (DOCX)', ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  pptx: { label: '파워포인트 (PPTX)', ext: 'pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
};

const drop = document.getElementById('drop');
const pick = document.getElementById('pick');
const list = document.getElementById('list');

let queue = Promise.resolve();   // 변환을 차례로
const enqueue = (job) => (queue = queue.then(job, job));

['dragenter', 'dragover'].forEach((e) => drop.addEventListener(e, (ev) => { ev.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((e) => drop.addEventListener(e, (ev) => { ev.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', (ev) => addFiles(ev.dataTransfer.files));
pick.addEventListener('change', () => { addFiles(pick.files); pick.value = ''; });

function addFiles(files) {
  for (const file of files) {
    const row = makeRow(file.name);
    if (HWP.test(file.name)) {
      showHwpChoices(file, row);
    } else if (OFFICE.test(file.name)) {
      row.state('대기 중');
      enqueue(() => toPdf(file, row));
    } else if (PDF.test(file.name)) {
      showPdfChoices(file, row);
    } else {
      row.fail('지원하지 않는 파일이에요. (한글·워드·PPT·엑셀·PDF만 가능)', file.name, false);
    }
  }
}

// ------------------------------------------------------------------ 변환

async function toPdf(file, row, keep = false) {
  row.busy(true);
  row.clearError();
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let pdf;
    if (HWP.test(file.name)) {
      row.state('한글 엔진 준비 중…');
      const { hwpToPdf } = await import('./engine/hwp-pdf.js');
      row.state('변환 중…');
      pdf = await hwpToPdf(bytes, { onProgress: (d, t) => { row.state(`변환 중… ${d} / ${t}쪽`); row.progress(d / t); } });
    } else {
      const { officeToPdf, officeSupport } = await import('./engine/office.js');
      const support = officeSupport();
      if (!support.ok) throw new Error(support.reason);
      pdf = await officeToPdf(bytes, file.name, (done, total, label) => {
        row.state(`${label}… ${Math.floor((done / total) * 100)}% (처음 한 번만 받아요)`);
        row.progress(done / total);
      });
    }
    row.done(new Blob([pdf], { type: 'application/pdf' }), stem(file.name) + '.pdf', 'PDF 받기', keep);
  } catch (e) {
    row.fail(message(e), file.name);
  }
}

function showHwpChoices(file, row) {
  row.state('어떤 형식으로 바꿀까요?');
  const box = document.createElement('div');
  box.className = 'choices';
  for (const [key, t] of Object.entries(HWP_TARGETS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = t.label;
    b.addEventListener('click', () => {
      b.disabled = true;
      row.state('대기 중');
      enqueue(() => fromHwp(file, row, key).finally(() => { b.disabled = false; }));
    });
    box.append(b);
  }
  row.li.append(box);
}

async function fromHwp(file, row, key) {
  if (key === 'pdf') return toPdf(file, row, true);
  const t = HWP_TARGETS[key];
  row.busy(true);
  row.clearError();
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    row.state('워드로 바꾸는 중…');
    await nextFrame();
    const { hwpToDocx } = await import('./engine/hwp-docx.js');
    const out = await hwpToDocx(bytes);
    row.done(new Blob([out], { type: t.mime }), stem(file.name) + '.' + t.ext, t.label + ' 받기', true);
  } catch (e) {
    row.fail(message(e), file.name);
  }
}

function showPdfChoices(file, row) {
  row.state('어떤 형식으로 바꿀까요?');
  const box = document.createElement('div');
  box.className = 'choices';

  const optLabel = document.createElement('label');
  optLabel.className = 'opt';
  const editable = document.createElement('input');
  editable.type = 'checkbox';
  optLabel.append(editable, '한글로 바꿀 때 "편집하기 쉽게" (원본 배치 대신 문단으로 흐르게)');

  for (const [key, t] of Object.entries(TARGETS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = t.label;
    b.addEventListener('click', () => {
      b.disabled = true;
      row.state('대기 중');
      enqueue(() => fromPdf(file, row, key, editable.checked).finally(() => { b.disabled = false; }));
    });
    box.append(b);
  }
  box.append(optLabel);
  row.li.append(box);
}

async function fromPdf(file, row, key, editable) {
  const t = TARGETS[key];
  row.busy(true);
  row.clearError();
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    row.state('엔진 준비 중…');
    const engine = await import('./engine/pdf-to.js');
    row.state(`${t.label}(으)로 바꾸는 중… (쪽이 많으면 시간이 걸려요)`);
    await nextFrame();
    let out;
    if (key === 'hwp' || key === 'hwpx') {
      out = await engine.pdfToHwp(bytes, { format: key, layout: editable ? 'editable' : 'fidelity' });
    } else if (key === 'docx') {
      out = await engine.pdfToDocx(bytes);
    } else {
      out = await engine.pdfToPptx(bytes, { onProgress: (d, n) => { row.state(`슬라이드 만드는 중… ${d} / ${n}`); row.progress(d / n); } });
    }
    row.done(new Blob([out], { type: t.mime }), stem(file.name) + '.' + t.ext, t.label + ' 받기', true);
  } catch (e) {
    row.fail(message(e), file.name);
  }
}

// ------------------------------------------------------------------ 목록 한 줄

function makeRow(name) {
  const li = document.createElement('li');
  li.className = 'row';
  const top = document.createElement('div'); top.className = 'top';
  const n = document.createElement('span'); n.className = 'name'; n.textContent = name;
  top.append(n);
  const st = document.createElement('div'); st.className = 'state';
  const bar = document.createElement('div'); bar.className = 'bar'; bar.append(document.createElement('i'));
  const links = document.createElement('div'); links.className = 'links';
  li.append(top, st, bar, links);
  list.prepend(li);

  let errorLink = null;
  return {
    li,
    state(text) { st.textContent = text; },
    progress(f) { bar.firstChild.style.width = Math.round(Math.min(1, f) * 100) + '%'; },
    busy(on) { li.classList.toggle('busy', on); if (on) { li.classList.remove('err'); this.progress(0); } },
    clearError() { errorLink?.remove(); errorLink = null; },
    done(blob, fileName, label, keep = false) {
      li.classList.remove('busy', 'err');
      li.classList.add('ok');
      st.textContent = '완료';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = fileName;
      a.textContent = `${label} (${size(blob.size)})`;
      if (!keep) links.replaceChildren();
      links.append(a);
    },
    fail(msg, fileName, report = true) {
      li.classList.remove('busy', 'ok');
      li.classList.add('err');
      st.textContent = msg;
      if (report && fileName) {
        this.clearError();
        errorLink = document.createElement('a');
        errorLink.href = issueUrl('bug_report.yml', {
          title: '[버그] 변환 실패: ' + ext(fileName) + ' 파일',
          'what-happened': `파일(${ext(fileName)})을 변환하려고 했는데 실패했어요.\n\n오류 메시지:\n${msg}`,
        });
        errorLink.target = '_blank'; errorLink.rel = 'noopener';
        errorLink.textContent = '신고(GitHub)';
        links.append(errorLink);
        const mail = document.createElement('a');
        mail.href = mailUrl('[문서 변환기] 변환 실패 신고', `파일(${ext(fileName)})을 변환하려고 했는데 실패했어요.\n\n오류 메시지:\n${msg}`);
        mail.textContent = '신고(이메일)';
        links.append(mail);
        const prev = errorLink;
        errorLink = { remove() { prev.remove(); mail.remove(); } };
      }
    },
  };
}

// ------------------------------------------------------------------ 도우미

const stem = (name) => name.replace(/\.[^.]+$/, '');
const ext = (name) => (name.match(/\.[^.]+$/) || [''])[0].toLowerCase();
const size = (n) => n > 1e6 ? (n / 1e6).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1e3)) + 'KB';
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const message = (e) => String((e && e.message) || e).replace(/^Error:\s*/, '');

function issueUrl(template, fields = {}) {
  const q = new URLSearchParams({ template, platform: '웹 버전', environment: environment(), ...fields });
  return `${REPO}/issues/new?` + q.toString();
}

// GitHub 계정이 없는 사람을 위한 이메일 신고 (메일 앱이 열리고, 보내기 전에 직접 고칠 수 있다)
const EMAIL = 'khyoo0102@gmail.com';
function mailUrl(subject, what = '') {
  const body = `무슨 일이 있었나요? (버그 / 기능 요청):\n${what}\n\n` +
    `---- 아래는 자동으로 채운 정보예요. 빼고 싶으면 지워도 돼요 ----\n사용 환경: ${environment()}\n`;
  return `mailto:${EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function environment() {
  const ua = navigator.userAgent;
  const os = /Android [\d.]+/.exec(ua)?.[0] || /iPhone OS [\d_]+/.exec(ua)?.[0]?.replace(/_/g, '.') ||
             /Windows NT [\d.]+/.exec(ua)?.[0] || /Mac OS X [\d_]+/.exec(ua)?.[0]?.replace(/_/g, '.') || (/Linux/.test(ua) ? 'Linux' : '');
  const br = /(Edg|SamsungBrowser|Whale|Firefox|Chrome|Version)\/[\d.]+/.exec(ua)?.[0] || '';
  return `웹 버전 / ${os} / ${br.replace('Version/', 'Safari ')}\n${ua}`;
}

document.getElementById('report-bug').href = issueUrl('bug_report.yml');
document.getElementById('report-feature').href = issueUrl('feature_request.yml');
document.getElementById('report-email').href = mailUrl('[문서 변환기] 문의');

// 테스트용: 자동 테스트가 화면 없이 엔진을 부를 수 있게
window.__app = { toPdf, fromPdf, fromHwp, makeRow };
