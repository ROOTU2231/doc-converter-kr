// HWPX(한글 XML 문서) → DOCX(워드) 변환기.
// 본 제품은 한글과컴퓨터의 한/글 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다.
// 개방형 워드프로세서 마크업 언어(OWPML) 문서 구조 KS X 6101 을 참고하였습니다.
// SPDX-License-Identifier: GPL-3.0-or-later
//
// 한글 문서(HWPX) — 한컴 HWPX 파일, 또는 rhwp 가 HWP·PDF 를 HWPX 로 저장한 결과 — 를 읽어서
// 문단·글자 모양(굵게/기울임/밑줄/크기/색/글꼴)·정렬·표(병합 칸 포함)·그림을 워드 문서로 옮긴다.
// JSZip(전역 JSZip)을 사용한다.

const HWP_PER_TWIP = 5;            // HWPUNIT(1/7200인치) → twip(1/1440인치)
const EMU_PER_HWP = 127;           // HWPUNIT → EMU(1/914400인치)

const local = (el) => el.localName;
const kids = (el, name) => [...el.children].filter((c) => !name || local(c) === name);
const kid = (el, name) => kids(el, name)[0];
const desc = (el, name) => [...el.getElementsByTagNameNS('*', name)];

const xmlEsc = (s) => s
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** HWPX 바이트 → DOCX 바이트 */
export async function hwpxToDocx(hwpxBytes) {
  const zip = await JSZip.loadAsync(hwpxBytes);
  const read = async (path) => {
    const f = zip.file(path);
    return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null;
  };

  const header = await read('Contents/header.xml');
  const styles = readStyles(header);
  const manifest = await readManifest(zip, read);

  const sectionPaths = Object.keys(zip.files)
    .filter((p) => /^Contents\/section\d+\.xml$/.test(p))
    .sort((a, b) => parseInt(a.match(/\d+/)[0]) - parseInt(b.match(/\d+/)[0]));

  const ctx = { styles, manifest, zip, media: [], page: null, bounds: null };

  // 1단계: 구역(쪽)마다 일반 흐름 내용과 '위치가 고정된 개체'(글상자·그림·표)를 모은다.
  //   PDF 에서 가져온 문서는 글이 낱말 단위 글상자로 흩어져 있는 경우가 많다.
  const sections = [];
  for (const path of sectionPaths) sections.push((await read(path)).documentElement);
  // 글상자 속 글이 일반 문단 글보다 많으면 'PDF에서 온 문서'로 보고 좌표로 다시 짠다
  const positioned = boxTextShare(sections) > 0.5;
  const pages = [];
  for (const sec of sections) pages.push(await collectSection(sec, ctx, positioned));

  // 2단계: 좌표로 줄·문단을 다시 만든다(reflow).
  if (positioned) ctx.bounds = textBounds(pages);

  const body = [];
  pages.forEach((pg, i) => {
    const blocks = positioned ? [...pg.flow.filter(hasContent), ...reflowPage(pg.items, ctx)] : pg.flow;
    if (positioned && i > 0 && blocks.length) blocks[0] = pageBreakBefore(blocks[0]);
    body.push(...blocks);
  });
  if (!body.length || !body[body.length - 1].startsWith('<w:p')) body.push('<w:p/>');

  return buildDocx(body.join(''), ctx);
}

const hasContent = (xml) => xml.includes('<w:r') || xml.startsWith('<w:tbl');

function pageBreakBefore(block) {
  if (block.startsWith('<w:p>')) return block.replace('<w:pPr>', '<w:pPr><w:pageBreakBefore/>');
  return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' + block;
}

// ------------------------------------------------------------------ 글자·문단 모양

function readStyles(header) {
  const fonts = {};   // HANGUL 글꼴 id → 이름
  const latinFonts = {};
  for (const ff of desc(header, 'fontface')) {
    const lang = ff.getAttribute('lang');
    for (const f of kids(ff, 'font')) {
      if (lang === 'HANGUL') fonts[f.getAttribute('id')] = f.getAttribute('face');
      if (lang === 'LATIN') latinFonts[f.getAttribute('id')] = f.getAttribute('face');
    }
  }
  const chars = {};
  for (const cp of desc(header, 'charPr')) {
    const ref = kid(cp, 'fontRef');
    const underline = kid(cp, 'underline');
    chars[cp.getAttribute('id')] = {
      size: parseInt(cp.getAttribute('height') || '1000') / 100,   // pt
      color: (cp.getAttribute('textColor') || '#000000').replace('#', ''),
      bold: !!kid(cp, 'bold'),
      italic: !!kid(cp, 'italic'),
      underline: !!underline && (underline.getAttribute('type') || 'NONE') !== 'NONE',
      strike: !!kid(cp, 'strikeout') && (kid(cp, 'strikeout').getAttribute('shape') || 'NONE') !== 'NONE',
      font: ref ? fonts[ref.getAttribute('hangul')] : undefined,
      latin: ref ? latinFonts[ref.getAttribute('latin')] : undefined,
    };
  }
  const paras = {};
  for (const pp of desc(header, 'paraPr')) {
    const align = desc(pp, 'align')[0];
    paras[pp.getAttribute('id')] = {
      align: { CENTER: 'center', RIGHT: 'right', JUSTIFY: 'both', DISTRIBUTE: 'distribute' }[align?.getAttribute('horizontal')] || 'left',
    };
  }
  return { chars, paras };
}

async function readManifest(zip, read) {
  const map = {};
  const hpf = await read('Contents/content.hpf');
  if (hpf) {
    for (const item of desc(hpf, 'item')) map[item.getAttribute('id')] = item.getAttribute('href');
  }
  return map;
}

// ------------------------------------------------------------------ 본문

/** 한글 문단 하나 → 워드 블록(문단·표) 목록. 표는 문단을 나눠서 그 자리에 넣는다. skip 에 든 개체는 건너뛴다. */
async function paragraphBlocks(p, ctx, skip = null) {
  const blocks = [];
  const pPr = ctx.styles.paras[p.getAttribute('paraPrIDRef')] || { align: 'left' };
  let runs = [];
  const flush = (force = false) => {
    if (runs.length || force) blocks.push(paragraphXml(pPr, runs));
    runs = [];
  };
  let sawContent = false;

  for (const run of kids(p, 'run')) {
    const cs = ctx.styles.chars[run.getAttribute('charPrIDRef')] || {};
    for (const node of run.children) {
      const name = local(node);
      if (skip?.has(node)) continue;
      if (name === 't') {
        sawContent = true;
        for (const part of node.childNodes) {
          if (part.nodeType === 3) runs.push(runXml(cs, `<w:t xml:space="preserve">${xmlEsc(part.nodeValue)}</w:t>`));
          else if (part.localName === 'lineBreak') runs.push(runXml(cs, '<w:br/>'));
          else if (part.localName === 'tab') runs.push(runXml(cs, '<w:tab/>'));
          else if (part.localName === 'nbSpace' || part.localName === 'fwSpace') runs.push(runXml(cs, '<w:t xml:space="preserve"> </w:t>'));
        }
      } else if (name === 'tbl') {
        sawContent = true;
        flush();
        blocks.push(await tableXml(node, ctx));
      } else if (name === 'pic') {
        sawContent = true;
        const drawing = await pictureXml(node, ctx);
        if (drawing) runs.push(`<w:r>${drawing}</w:r>`);
      } else if (name === 'secPr') {
        ctx.page ??= pageSetup(node);
      } else if (name === 'ctrl') {
        // 머리말·꼬리말·쪽 번호 등은 옮기지 않는다
      } else {
        // 글상자·도형 안의 글(drawText) → 일반 문단으로 꺼내기
        const subs = desc(node, 'drawText').map((dt) => kid(dt, 'subList')).filter(Boolean);
        if (subs.length) {
          flush();
          for (const sub of subs) for (const sp of kids(sub, 'p')) blocks.push(...(await paragraphBlocks(sp, ctx)));
          sawContent = true;
        }
        // 도형 안 그림
        for (const pic of desc(node, 'pic')) {
          const drawing = await pictureXml(pic, ctx);
          if (drawing) runs.push(`<w:r>${drawing}</w:r>`);
        }
      }
    }
  }
  flush(!blocks.length && !sawContent);   // 빈 문단도 줄 간격 유지를 위해 남긴다
  return blocks;
}

// ------------------------------------------------------------------ 위치 고정 개체 → 줄·문단 다시 만들기

const isPositioned = (node) => {
  const pos = kid(node, 'pos');
  return !!pos && pos.getAttribute('treatAsChar') !== '1' && /^(PAPER|PAGE)$/.test(pos.getAttribute('vertRelTo') || '');
};

/** 위치 고정 글상자 속 글자 수 / 전체 글자 수 */
function boxTextShare(sections) {
  let box = 0, all = 0;
  for (const sec of sections) {
    for (const t of desc(sec, 't')) {
      const n = t.textContent.trim().length;
      all += n;
      let el = t.parentElement, inBox = false;
      while (el && el !== sec) {
        if (local(el) === 'drawText') { const shape = el.parentElement; if (shape && isPositioned(shape)) inBox = true; break; }
        if (local(el) === 'tbl') break;
        el = el.parentElement;
      }
      if (inBox) box += n;
    }
  }
  return all ? box / all : 0;
}

/** 구역 하나: { flow: 일반 블록들, items: 위치 고정 개체들 } */
async function collectSection(sec, ctx, reflow) {
  const flow = [], items = [];
  if (!reflow) {
    for (const p of kids(sec, 'p')) {
      for (const run of kids(p, 'run')) for (const node of run.children) if (local(node) === 'secPr') ctx.page ??= pageSetup(node);
      flow.push(...(await paragraphBlocks(p, ctx)));
    }
    return { flow, items };
  }
  for (const p of kids(sec, 'p')) {
    const fixed = new Set();
    for (const run of kids(p, 'run')) {
      for (const node of run.children) {
        if (local(node) === 'secPr') ctx.page ??= pageSetup(node);
        else if (isPositioned(node)) fixed.add(node);
      }
    }
    flow.push(...(await paragraphBlocks(p, ctx, fixed)));
    for (const node of fixed) items.push(...(await positionedItems(node, ctx)));
  }
  return { flow, items };
}

/** 위치 고정 개체 하나 → 글 조각·그림·표 항목들 (좌표는 HWPUNIT, 종이 왼쪽 위 기준) */
async function positionedItems(node, ctx) {
  const pos = kid(node, 'pos');
  const sz = kid(node, 'sz') || kid(node, 'curSz');
  const pg = ctx.page;
  let x = parseInt(pos.getAttribute('horzOffset') || '0');
  let y = parseInt(pos.getAttribute('vertOffset') || '0');
  if (pos.getAttribute('horzRelTo') === 'PAGE' && pg) x += pg.left * HWP_PER_TWIP;
  if (pos.getAttribute('vertRelTo') === 'PAGE' && pg) y += pg.top * HWP_PER_TWIP;
  const w = parseInt(sz?.getAttribute('width') || '0');
  const h = parseInt(sz?.getAttribute('height') || '0');
  const name = local(node);

  if (name === 'tbl') return [{ kind: 'table', x, y, w, h, xml: await tableXml(node, ctx) }];

  if (name === 'pic') {
    // 아주 작은 조각(선·점)은 버린다
    if (Math.max(w, h) < 1417 || Math.min(w, h) < 142) return [];
    const drawing = await pictureXml(node, ctx);
    return drawing ? [{ kind: 'image', x, y, w, h, drawing }] : [];
  }

  // 글상자·도형: 안의 문단마다 한 줄 조각으로
  const out = [];
  const sub = desc(node, 'drawText').map((dt) => kid(dt, 'subList')).find(Boolean);
  if (sub) {
    const paras = kids(sub, 'p');
    paras.forEach((p, i) => {
      const runs = textRuns(p, ctx);
      if (!runs.some((r) => r.text?.trim())) return;
      const size = Math.max(...runs.map((r) => r.cs.size || 10));
      // 줄 위치·높이: 문단의 줄 배치 정보(lineseg)를 쓰고, 없으면 글자 크기로 추정
      const seg = desc(p, 'lineseg')[0];
      const textH = size * 100 * 1.2;
      let py = y + (paras.length > 1 ? (i * h) / paras.length : 0);
      let ph = Math.min(paras.length > 1 ? h / paras.length : h, textH * 1.5);
      let px = x;
      if (seg) {
        const vp = parseInt(seg.getAttribute('vertpos') || 'NaN');
        const vs = parseInt(seg.getAttribute('vertsize') || seg.getAttribute('textheight') || 'NaN');
        const hp = parseInt(seg.getAttribute('horzpos') || '0');
        if (Number.isFinite(vp)) py = y + vp;
        if (Number.isFinite(vs) && vs > 0) ph = Math.min(vs, textH * 1.5);
        if (Number.isFinite(hp)) px = x + hp;
      }
      // 글상자가 글자보다 훨씬 크면(가운데 정렬 등) 글자가 놓인 가로 범위를 추정
      const segW = seg ? parseInt(seg.getAttribute('horzsize') || '0') : 0;
      out.push({ kind: 'text', x: px, y: py, w: segW > 0 ? Math.min(segW, w) : w, h: ph, runs, size, boxW: w });
    });
  }
  for (const pic of desc(node, 'pic')) {
    const drawing = await pictureXml(pic, ctx);
    if (drawing && Math.max(w, h) >= 1417) out.push({ kind: 'image', x, y, w, h, drawing });
  }
  return out;
}

/** 문단 안 글자들 → [{ text | br, cs }] */
function textRuns(p, ctx) {
  const runs = [];
  for (const run of kids(p, 'run')) {
    const cs = ctx.styles.chars[run.getAttribute('charPrIDRef')] || {};
    for (const t of kids(run, 't')) {
      for (const part of t.childNodes) {
        if (part.nodeType === 3) runs.push({ text: part.nodeValue, cs });
        else if (part.localName === 'tab' || part.localName === 'nbSpace' || part.localName === 'fwSpace') runs.push({ text: ' ', cs });
      }
    }
  }
  return runs;
}

/** 문서 전체 글줄의 왼쪽·오른쪽 끝 (워드 쪽 여백을 정하는 데 씀) */
function textBounds(pages) {
  const lefts = [], rights = [], tops = [];
  for (const pg of pages) for (const it of pg.items) if (it.kind === 'text') { lefts.push(it.x); rights.push(it.x + it.w); tops.push(it.y); }
  const q = (arr, f) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(f * s.length))]; };
  const left = q(lefts, 0.03), right = q(rights, 0.97), top = q(tops, 0.02);
  return { left, right, top, width: Math.max(1, right - left) };
}

/** 한 쪽의 위치 고정 항목들 → 워드 블록(문단·그림·표) */
function reflowPage(items, ctx) {
  const B = ctx.bounds;
  // 1) 글 조각 → 줄: 세로로 겹치는 조각끼리 한 줄
  const pieces = items.filter((i) => i.kind === 'text').sort((a, b) => a.y - b.y || a.x - b.x);
  const lines = [];
  for (const pc of pieces) {
    const mid = pc.y + pc.h / 2;
    const line = lines.find((l) => mid > l.top && mid < l.bottom && Math.abs((l.top + l.bottom) / 2 - mid) < Math.max(pc.h, l.bottom - l.top) * 0.5);
    if (line) {
      line.pieces.push(pc);
      line.top = Math.min(line.top, pc.y); line.bottom = Math.max(line.bottom, pc.y + pc.h);
    } else {
      lines.push({ pieces: [pc], top: pc.y, bottom: pc.y + pc.h });
    }
  }
  for (const l of lines) {
    l.pieces.sort((a, b) => a.x - b.x);
    l.left = l.pieces[0].x;
    l.right = Math.max(...l.pieces.map((p) => p.x + p.w));
    l.size = Math.max(...l.pieces.map((p) => p.size));
    l.runs = [];
    l.pieces.forEach((p, i) => {
      if (i > 0) {
        const prev = l.pieces[i - 1];
        const gap = p.x - (prev.x + prev.w);
        const lastText = l.runs[l.runs.length - 1]?.text || '';
        if (gap > l.size * 100 * 0.15 && !/\s$/.test(lastText) && !/^\s/.test(p.runs[0]?.text || '')) l.runs.push({ text: ' ', cs: p.runs[0].cs });
      }
      l.runs.push(...p.runs);
    });
    const center = (l.left + l.right) / 2, mid = B.left + B.width / 2;
    l.align = Math.abs(center - mid) < B.width * 0.03 && l.left > B.left + B.width * 0.08 ? 'center'
      : (Math.abs(l.right - B.right) < B.width * 0.015 && l.left > mid ? 'right' : 'left');
  }

  // 2) 줄·그림·표를 위에서 아래로
  const blocks = [
    ...lines.map((l) => ({ ...l, kind: 'line' })),
    ...items.filter((i) => i.kind !== 'text').map((i) => ({ ...i, top: i.y, bottom: i.y + i.h, left: i.x })),
  ].sort((a, b) => a.top - b.top || a.left - b.left);

  // 3) 이어지는 줄은 한 문단으로
  const out = [];
  let para = null;
  let lastBottom = B.top;
  const flush = () => { if (para) out.push(paraXmlFrom(para, B)); para = null; };
  for (const b of blocks) {
    const gapBefore = Math.max(0, b.top - lastBottom);
    if (b.kind !== 'line') {
      flush();
      const before = Math.min(Math.round(gapBefore / HWP_PER_TWIP), 1400);
      if (b.kind === 'image') {
        const ind = Math.max(0, Math.round((b.left - B.left) / HWP_PER_TWIP));
        out.push(`<w:p><w:pPr><w:spacing w:before="${before}" w:after="0"/><w:ind w:left="${ind}"/></w:pPr><w:r>${b.drawing}</w:r></w:p>`);
      } else {
        out.push(b.xml);
      }
      lastBottom = Math.max(lastBottom, b.bottom);
      continue;
    }
    const charW = b.size * 100;
    if (para) {
      const prev = para.lines[para.lines.length - 1];
      const lh = prev.bottom - prev.top;
      const gap = b.top - prev.bottom;
      const prevFull = prev.right > B.right - 3 * charW;
      const ref = para.lines.length > 1 ? para.lines[1].left : null;
      const sameLeft = ref !== null ? Math.abs(b.left - ref) < 1.5 * charW
        : (b.left >= para.lines[0].left - 1.5 * charW && b.left - para.lines[0].left < 6 * charW);
      if (gap < lh * 0.9 && prevFull && sameLeft && prev.align === 'left' && b.align !== 'center') {
        para.lines.push(b);
        lastBottom = b.bottom;
        continue;
      }
    }
    flush();
    para = { lines: [b], before: Math.min(Math.round(gapBefore / HWP_PER_TWIP), 1400) };
    lastBottom = b.bottom;
  }
  flush();
  return out;
}

function paraXmlFrom(para, B) {
  const first = para.lines[0];
  const rest = para.lines[1];
  const align = first.align;
  let ind = '';
  if (align === 'left') {
    const firstLeft = Math.max(0, Math.round((first.left - B.left) / HWP_PER_TWIP));
    if (rest) {
      const restLeft = Math.max(0, Math.round((rest.left - B.left) / HWP_PER_TWIP));
      ind = firstLeft < restLeft ? `<w:ind w:left="${restLeft}" w:hanging="${restLeft - firstLeft}"/>`
        : `<w:ind w:left="${restLeft}" w:firstLine="${firstLeft - restLeft}"/>`;
    } else if (firstLeft > 0) {
      ind = `<w:ind w:left="${firstLeft}"/>`;
    }
  }
  const runs = [];
  para.lines.forEach((l, i) => {
    if (i > 0) {
      const prevText = runs[runs.length - 1]?.text || '';
      if (!/[\s-]$/.test(prevText)) runs.push({ text: ' ', cs: l.runs[0]?.cs || {} });
    }
    runs.push(...l.runs);
  });
  // 같은 모양이 이어지는 조각은 하나로 합친다
  const merged = [];
  for (const r of runs) {
    const last = merged[merged.length - 1];
    if (last && last.cs === r.cs) last.text += r.text; else merged.push({ ...r });
  }
  const jc = align !== 'left' ? `<w:jc w:val="${align}"/>` : '';
  return `<w:p><w:pPr><w:spacing w:before="${para.before}" w:after="0"/>${ind}${jc}</w:pPr>` +
    merged.map((r) => runXml(r.cs, `<w:t xml:space="preserve">${xmlEsc(r.text)}</w:t>`)).join('') + '</w:p>';
}

function paragraphXml(pPr, runs) {
  const jc = pPr.align && pPr.align !== 'left' ? `<w:jc w:val="${pPr.align}"/>` : '';
  return `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/>${jc}</w:pPr>${runs.join('')}</w:p>`;
}

function runXml(cs, inner) {
  const font = cs.font || cs.latin;
  const rPr = [
    font ? `<w:rFonts w:ascii="${xmlEsc(cs.latin || font)}" w:hAnsi="${xmlEsc(cs.latin || font)}" w:eastAsia="${xmlEsc(font)}"/>` : '',
    cs.bold ? '<w:b/>' : '',
    cs.italic ? '<w:i/>' : '',
    cs.strike ? '<w:strike/>' : '',
    cs.underline ? '<w:u w:val="single"/>' : '',
    cs.color && /^[0-9a-fA-F]{6}$/.test(cs.color) && cs.color !== '000000' ? `<w:color w:val="${cs.color}"/>` : '',
    cs.size ? `<w:sz w:val="${Math.round(cs.size * 2)}"/><w:szCs w:val="${Math.round(cs.size * 2)}"/>` : '',
  ].join('');
  return `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}${inner}</w:r>`;
}

function pageSetup(secPr) {
  const pp = kid(secPr, 'pagePr');
  if (!pp) return null;
  const m = kid(pp, 'margin');
  const n = (el, a, d) => Math.round(parseInt(el?.getAttribute(a) ?? d) / HWP_PER_TWIP);
  let w = n(pp, 'width', 59528), h = n(pp, 'height', 84186);
  // landscape="NARROWLY" 는 가로 방향
  if (pp.getAttribute('landscape') === 'NARROWLY' && w < h) [w, h] = [h, w];
  return {
    w, h,
    top: n(m, 'top', 5668), bottom: n(m, 'bottom', 4252), left: n(m, 'left', 8504), right: n(m, 'right', 8504),
    header: n(m, 'header', 4252), footer: n(m, 'footer', 4252),
  };
}

// ------------------------------------------------------------------ 표

async function tableXml(tbl, ctx) {
  const rowCnt = parseInt(tbl.getAttribute('rowCnt') || '0');
  const colCnt = parseInt(tbl.getAttribute('colCnt') || '0');
  const cells = [];
  for (const tr of kids(tbl, 'tr')) {
    for (const tc of kids(tr, 'tc')) {
      const addr = kid(tc, 'cellAddr'), span = kid(tc, 'cellSpan'), sz = kid(tc, 'cellSz');
      cells.push({
        tc,
        row: parseInt(addr?.getAttribute('rowAddr') || '0'),
        col: parseInt(addr?.getAttribute('colAddr') || '0'),
        rs: Math.max(1, parseInt(span?.getAttribute('rowSpan') || '1')),
        cs: Math.max(1, parseInt(span?.getAttribute('colSpan') || '1')),
        w: parseInt(sz?.getAttribute('width') || '0'),
      });
    }
  }
  const rows = Math.max(rowCnt, ...cells.map((c) => c.row + c.rs));
  const cols = Math.max(colCnt, ...cells.map((c) => c.col + c.cs));
  if (!rows || !cols) return '<w:p/>';

  // 열 너비: 한 칸짜리 셀 너비로 추정
  const tblW = parseInt(kid(tbl, 'sz')?.getAttribute('width') || '0') || cols * 8000;
  const colW = new Array(cols).fill(0);
  for (const c of cells) if (c.cs === 1 && c.w) colW[c.col] = Math.max(colW[c.col], c.w);
  const known = colW.reduce((a, b) => a + b, 0), unknown = colW.filter((w) => !w).length;
  for (let i = 0; i < cols; i++) if (!colW[i]) colW[i] = unknown ? Math.max(1000, (tblW - known) / unknown) : tblW / cols;
  const twips = colW.map((w) => Math.max(200, Math.round(w / HWP_PER_TWIP)));

  // 격자: 어느 칸이 어느 셀에 속하는지
  const grid = Array.from({ length: rows }, () => new Array(cols).fill(null));
  for (const c of cells) {
    for (let r = c.row; r < c.row + c.rs && r < rows; r++)
      for (let k = c.col; k < c.col + c.cs && k < cols; k++) grid[r][k] = c;
  }

  const border = '<w:top w:val="single" w:sz="4" w:color="000000"/><w:left w:val="single" w:sz="4" w:color="000000"/>' +
    '<w:bottom w:val="single" w:sz="4" w:color="000000"/><w:right w:val="single" w:sz="4" w:color="000000"/>' +
    '<w:insideH w:val="single" w:sz="4" w:color="000000"/><w:insideV w:val="single" w:sz="4" w:color="000000"/>';
  let xml = `<w:tbl><w:tblPr><w:tblW w:w="${twips.reduce((a, b) => a + b, 0)}" w:type="dxa"/>` +
    `<w:tblBorders>${border}</w:tblBorders><w:tblLayout w:type="fixed"/>` +
    `<w:tblCellMar><w:left w:w="57" w:type="dxa"/><w:right w:w="57" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
    `<w:tblGrid>${twips.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>`;

  for (let r = 0; r < rows; r++) {
    xml += '<w:tr>';
    for (let k = 0; k < cols;) {
      const c = grid[r][k];
      if (!c) { xml += `<w:tc><w:tcPr><w:tcW w:w="${twips[k]}" w:type="dxa"/></w:tcPr><w:p/></w:tc>`; k++; continue; }
      const span = Math.min(c.cs, cols - k);
      const width = twips.slice(k, k + span).reduce((a, b) => a + b, 0);
      const gridSpan = span > 1 ? `<w:gridSpan w:val="${span}"/>` : '';
      const vAlign = '<w:vAlign w:val="center"/>';
      if (c.row === r && c.col === k) {
        const vMerge = c.rs > 1 ? '<w:vMerge w:val="restart"/>' : '';
        const inner = [];
        const sub = kid(c.tc, 'subList');
        if (sub) for (const p of kids(sub, 'p')) inner.push(...(await paragraphBlocks(p, ctx)));
        if (!inner.length || !inner[inner.length - 1].startsWith('<w:p')) inner.push('<w:p/>');
        xml += `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${gridSpan}${vMerge}${vAlign}</w:tcPr>${inner.join('')}</w:tc>`;
      } else {
        // 위 셀과 세로로 합쳐진 칸
        xml += `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${gridSpan}<w:vMerge/>${vAlign}</w:tcPr><w:p/></w:tc>`;
      }
      k += span;
    }
    xml += '</w:tr>';
  }
  return xml + '</w:tbl>';
}

// ------------------------------------------------------------------ 그림

async function pictureXml(pic, ctx) {
  // 글 뒤에 깔린 그림(워터마크·배경)은 워드에서 본문을 가리므로 옮기지 않는다
  if (pic.getAttribute('textWrap') === 'BEHIND_TEXT') return '';
  const img = desc(pic, 'img')[0];
  const ref = img?.getAttribute('binaryItemIDRef');
  const href = ref && ctx.manifest[ref];
  const file = href && (ctx.zip.file(href) || ctx.zip.file('Contents/' + href));
  if (!file) return '';
  const ext = (href.split('.').pop() || 'png').toLowerCase().replace('jpeg', 'jpg');
  if (!['png', 'jpg', 'gif', 'bmp'].includes(ext)) return '';
  const data = await file.async('uint8array');

  let w = parseInt(kid(pic, 'sz')?.getAttribute('width') || '0');
  let h = parseInt(kid(pic, 'sz')?.getAttribute('height') || '0');
  if (!w || !h) { w = 28800; h = 21600; }   // 4×3 인치
  // 쪽 너비를 넘지 않게
  const maxW = ((ctx.page?.w ?? 11906) - (ctx.page?.left ?? 1701) - (ctx.page?.right ?? 1701)) * HWP_PER_TWIP;
  if (w > maxW) { h = Math.round(h * maxW / w); w = maxW; }

  const n = ctx.media.length + 1;
  const name = `image${n}.${ext}`;
  ctx.media.push({ name, data, ext });
  const cx = w * EMU_PER_HWP, cy = h * EMU_PER_HWP;
  return `<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/>` +
    `<wp:docPr id="${n}" name="그림 ${n}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
    `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>` +
    `<pic:nvPicPr><pic:cNvPr id="${n}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="rIdImg${n}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    `</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`;
}

// ------------------------------------------------------------------ DOCX 묶기

async function buildDocx(bodyXml, ctx) {
  const pg = { ...(ctx.page || { w: 11906, h: 16838, top: 1134, bottom: 850, left: 1701, right: 1701, header: 850, footer: 850 }) };
  if (ctx.bounds) {
    // 다시 만든 문단의 들여쓰기 기준 = 글줄의 왼쪽 끝 → 쪽 여백을 거기에 맞춘다
    pg.left = Math.max(360, Math.round(ctx.bounds.left / HWP_PER_TWIP));
    pg.right = Math.max(360, pg.w - Math.round(ctx.bounds.right / HWP_PER_TWIP) - 60);
    pg.top = Math.max(360, Math.min(pg.top, Math.round(ctx.bounds.top / HWP_PER_TWIP)));
  }
  const orient = pg.w > pg.h ? ' w:orient="landscape"' : '';
  const sectPr = `<w:sectPr><w:pgSz w:w="${pg.w}" w:h="${pg.h}"${orient}/>` +
    `<w:pgMar w:top="${pg.top}" w:right="${pg.right}" w:bottom="${pg.bottom}" w:left="${pg.left}" ` +
    `w:header="${pg.header}" w:footer="${pg.footer}" w:gutter="0"/></w:sectPr>`;

  const document = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
    'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    `<w:body>${bodyXml}${sectPr}</w:body></w:document>`;

  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="맑은 고딕" w:hAnsi="맑은 고딕" w:eastAsia="맑은 고딕" w:cs="맑은 고딕"/>' +
    '<w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="en-US" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>' +
    '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/>' +
    '<w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/>' +
    '<w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>';

  const mediaTypes = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp' };
  const usedExt = [...new Set(ctx.media.map((m) => m.ext))];
  const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    usedExt.map((e) => `<Default Extension="${e}" ContentType="${mediaTypes[e]}"/>`).join('') +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
    '</Types>';

  const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
    '</Relationships>';

  const docRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    ctx.media.map((m, i) => `<Relationship Id="rIdImg${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}"/>`).join('') +
    '</Relationships>';

  const core = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
    'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ' +
    'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    '<dc:creator>doc-converter-kr</dc:creator>' +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created>` +
    '</cp:coreProperties>';

  const out = new JSZip();
  out.file('[Content_Types].xml', contentTypes);
  out.file('_rels/.rels', rels);
  out.file('docProps/core.xml', core);
  out.file('word/document.xml', document);
  out.file('word/styles.xml', styles);
  out.file('word/_rels/document.xml.rels', docRels);
  for (const m of ctx.media) out.file(`word/media/${m.name}`, m.data);
  return out.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
