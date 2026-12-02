// PC용 변환기 화면
const drop = document.getElementById('drop');
const pick = document.getElementById('pick');
const list = document.getElementById('list');

['dragenter','dragover'].forEach(e => drop.addEventListener(e, ev => { ev.preventDefault(); drop.classList.add('over'); }));
['dragleave','drop'].forEach(e => drop.addEventListener(e, ev => { ev.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', ev => handle(ev.dataTransfer.files));
pick.addEventListener('change', () => { handle(pick.files); pick.value = ''; });

function handle(files) {
  // 서버 부담을 줄이려고 순서대로 하나씩 변환
  let chain = Promise.resolve();
  for (const f of files) chain = chain.then(() => convert(f));
}

async function convert(file) {
  const li = document.createElement('li');
  const name = document.createElement('span'); name.className = 'name'; name.textContent = file.name;
  const state = document.createElement('span'); state.className = 'state'; state.textContent = '변환 중…';
  li.append(name, state); list.prepend(li);

  if (!/\.(hwpx?|docx?|pptx?|xlsx?|odt|odp|ods|rtf)$/i.test(file.name)) { fail(li, state, '한글·워드·PPT·엑셀 파일만 가능해요'); return; }

  const to = document.querySelector('input[name=to]:checked').value;
  const body = new FormData(); body.append('file', file); body.append('to', to);
  try {
    // 전용 헤더: 다른 웹사이트가 이 변환기를 몰래 부르지 못하게 서버가 확인한다
    const res = await fetch('api/convert', { method: 'POST', body, headers: { 'X-Doc-Converter': '1' } });
    if (!res.ok) {
      let msg = `오류 (${res.status})`;
      try { msg = (await res.json()).detail || msg; } catch {}
      fail(li, state, msg); return;
    }
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = file.name.replace(/\.[^.]+$/, '') + '.' + to;
    a.textContent = to === 'docx' ? '워드 받기' : 'PDF 받기';
    li.classList.add('ok'); state.textContent = '완료'; li.append(a);
  } catch (e) {
    fail(li, state, '서버에 연결할 수 없어요');
  }
}

function fail(li, state, msg) { li.classList.add('err'); state.textContent = msg; }
