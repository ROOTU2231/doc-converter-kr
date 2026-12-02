// HWPX(한글 XML 문서) → DOCX(워드) 변환기.
//
// rhwp 가 PDF 를 "편집하기 쉬운" 한글 문서로 가져온 결과(HWPX)를 읽어서
// 문단·글자 모양(굵게/기울임/밑줄/크기/색/글꼴)·정렬·표(병합 칸 포함)·그림을 워드 문서로 옮긴다.
// JSZip(전역 JSZip)을 사용한다.

const HWP_PER_TWIP = 5;            // HWPUNIT(1/7200인치) → twip(1/1440인치)
const EMU_PER_HWP = 127;           // HWPUNIT → EMU(1/914400인치)

const local = (el) => el.localName;
const kids = (el, name) => [...el.children].filter((c) => !name || local(c) === name);
const kid = (el, name) => kids(el, name)[0];
const desc = (el, name) => [...el.getElementsByTagNameNS('*', name)];

const xmlEsc = (s) => s
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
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

  const ctx = { styles, manifest, zip, media: [], page: null };
  const body = [];
  for (const path of sectionPaths) {
    const sec = (await read(path)).documentElement;
    for (const p of kids(sec, 'p')) body.push(...(await paragraphBlocks(p, ctx)));
  }
  if (!body.length || !body[body.length - 1].startsWith('<w:p')) body.push('<w:p/>');

  return buildDocx(body.join(''), ctx);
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

/** 한글 문단 하나 → 워드 블록(문단·표) 목록. 표는 문단을 나눠서 그 자리에 넣는다. */
async function paragraphBlocks(p, ctx) {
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
  const pg = ctx.page || { w: 11906, h: 16838, top: 1134, bottom: 850, left: 1701, right: 1701, header: 850, footer: 850 };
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
