// Upload bộ đề bằng 2 file: file đề + file bảng đáp án.
//  - File đề: PDF (có chữ hoặc bản scan), Word .docx, ảnh. Một file có thể chứa nhiều bộ đề
//    ("BỘ ĐỀ SỐ 01", "BỘ ĐỀ SỐ 02"... hoặc đánh lại từ "Câu 1").
//  - File đáp án: PDF (có chữ hoặc scan), Word, Excel, .txt, ảnh chụp bảng đáp án.
// Hệ thống ghép đáp án theo số thứ tự câu, theo từng bộ đề.
import { parseParagraphs, docxParagraphs, docxLines } from './docxParser';

const ext = (f) => (f.name.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
const IMG = ['png', 'jpg', 'jpeg', 'webp', 'bmp'];

// "BỘ ĐỀ THI SỐ 02" (chấp nhận lỗi dấu do OCR: ĐÈ, SÓ, THỊ...)
const HEAD_RE = /B[ỘOÔỒỐỔƠ]\s*Đ[ỀÈÉÊEẺẸỂ]\s.*?S[ỐÓÔOỒỔ]\s*:?\s*(\d{1,3})/iu;
const headingNo = (line) => { const m = line.match(HEAD_RE); return m ? Number(m[1]) : null; };
const JUNK_RE = /^(họ\s*(và\s*)?tên|đơn\s*v[iịì]|trắc\s*nghiệm|bảng\s*đáp|thời\s*gian\s*làm)/i;

// ---------- PDF ----------
async function openPdf(file) {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  // wasmUrl: bộ giải mã ảnh JBIG2/JPEG2000 (máy scan Xerox, Canon... hay dùng)
  return pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), wasmUrl: '/pdfjs/wasm/' }).promise;
}

// Ghép chữ trong trang PDF thành từng dòng theo tọa độ
function textLines(items) {
  const rows = [];
  for (const it of items) {
    if (!it.str) continue;
    const x = it.transform[4];
    const y = it.transform[5];
    const h = Math.abs(it.transform[3]) || it.height || 10;
    let row = rows.find((r) => Math.abs(r.y - y) <= Math.max(2, h * 0.4));
    if (!row) rows.push((row = { y, h, items: [] }));
    row.items.push({ x, w: it.width, s: it.str });
  }
  rows.sort((a, b) => b.y - a.y);
  const lines = [];
  for (const r of rows) {
    r.items.sort((a, b) => a.x - b.x);
    let text = '';
    let end = null;
    for (const it of r.items) {
      if (end !== null && it.x - end > r.h * 0.15 && !/\s$/.test(text) && !/^\s/.test(it.s)) text += ' ';
      text += it.s;
      end = it.x + it.w;
    }
    if (text.trim()) lines.push(text.replace(/\s+/g, ' ').trim());
  }
  return lines;
}

// Duyệt từng trang: trang có chữ thì đọc chữ, trang scan thì OCR. onPage(canvas|null, lines, i, n)
async function eachPdfPage(file, onProgress, handle) {
  const pdf = await openPdf(file);
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const lines = textLines((await page.getTextContent()).items);
    if (lines.length >= 3) await handle({ lines });
    else {
      onProgress?.(`Đang nhận dạng chữ (OCR) trang ${p}/${pdf.numPages}…`);
      const { pdfPageToCanvas } = await import('./ocr');
      await handle({ canvas: await pdfPageToCanvas(page) });
    }
  }
}

// Sửa lỗi OCR hay gặp ở đầu dòng phương án: "Á," → "A.", "8." → "B.", "Ð." → "D."
const OCR_LETTER = { Á: 'A', À: 'A', Ả: 'A', Ã: 'A', Ạ: 'A', Â: 'A', Ă: 'A', Ấ: 'A', '8': 'B', Ð: 'D', Đ: 'D', É: 'E', È: 'E', Ê: 'E' };
export function fixOcrLine(line) {
  return line.replace(/^\s*([ÁÀẢÃẠÂĂẤ8ÐĐÉÈÊ])\s*([.,])\s*/u, (m, ch) => `${OCR_LETTER[ch]}. `);
}

// Tách các phương án nằm chung một dòng: "A. xxx   B. yyy   C. zzz"
export function splitInlineOptions(line) {
  const m = line.match(/^\s*\*?\s*([A-Z])\s*[.),]\s+/);
  if (!m) return [line];
  const out = [];
  let rest = line;
  let next = String.fromCharCode(m[1].charCodeAt(0) + 1);
  for (;;) {
    const k = rest.search(new RegExp(`\\s(\\*?${next}\\s*[.)]\\s+)`));
    if (k < 0) break;
    out.push(rest.slice(0, k).trim());
    rest = rest.slice(k + 1);
    next = String.fromCharCode(next.charCodeAt(0) + 1);
  }
  out.push(rest.trim());
  return out;
}

// ---------- File đề → các bộ đề ----------
async function questionParas(file, onProgress) {
  const e = ext(file);
  if (e === 'docx') return docxParagraphs(file);
  let lines = [];
  if (e === 'pdf') {
    await eachPdfPage(file, onProgress, async ({ lines: l, canvas }) => {
      if (canvas) lines.push(...(await (await import('./ocr')).ocrLines(canvas)));
      else lines.push(...l);
    });
  } else if (IMG.includes(e)) {
    onProgress?.('Đang nhận dạng chữ (OCR)…');
    const ocr = await import('./ocr');
    lines = await ocr.ocrLines(await ocr.imageToCanvas(file, 1600));
  } else throw new Error('File đề phải là .pdf, .docx hoặc ảnh');
  if (!lines.length) throw new Error('Không đọc được chữ trong file đề');
  return lines
    .filter((l) => !/^(trang\s*)?\d+(\s*\/\s*\d+)?$/i.test(l)) // số trang
    .map(fixOcrLine)
    .flatMap(splitInlineOptions)
    .map((text) => ({ text }));
}

// Chia đoạn văn thành từng bộ đề: theo tiêu đề "BỘ ĐỀ SỐ ..." hoặc khi đánh số lại từ Câu 1
export function splitSections(paras) {
  const sections = [];
  let cur = null;
  let hasQ = false;
  const open = (so) => { cur = { so, paras: [] }; sections.push(cur); hasQ = false; };
  for (const p of paras) {
    const t = p.text.trim();
    if (!t) continue;
    const so = headingNo(t);
    if (so != null) { open(so); continue; }
    if (JUNK_RE.test(t) || /\.{6,}/.test(t)) { if (cur) cur.paras.push({ text: '' }); continue; }
    const qm = t.match(/^C[âa]u\s*(\d+)\s*(?:[.:),;”"'’`]|\s)/i);
    if (qm && Number(qm[1]) === 1 && hasQ) open(null);
    if (!cur) open(null);
    if (qm) hasQ = true;
    cur.paras.push(p);
  }
  return sections.filter((s) => s.paras.length);
}

export async function readQuestionFile(file, onProgress) {
  const sections = splitSections(await questionParas(file, onProgress));
  return sections
    .map((s) => ({ so: s.so, ...parseParagraphs(s.paras, { requireKey: false }) }))
    .filter((s) => s.questions.length || s.errors.length);
}

// ---------- File đáp án → bảng đáp án của từng bộ đề ----------
// Nhận các dạng: "1 C", "1. C", "1-C", "1C", "Câu 1: C" (bảng nhiều cột cũng được)
export function pairsOf(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    let m = t.match(/^(\d{1,4})[.:)\-]?([A-Za-z])$/);
    if (m) { out.push([+m[1], m[2].toUpperCase()]); continue; }
    m = t.match(/^(\d{1,4})[.:)\-]?$/);
    if (m && /^[A-Za-z]\.?$/.test(tokens[i + 1] || '')) { out.push([+m[1], tokens[i + 1][0].toUpperCase()]); i++; }
  }
  return out;
}
const tok = (line) => line.split(/[\s,;|]+/).filter(Boolean);

async function keyEvents(file, onProgress) {
  const e = ext(file);
  const ev = []; // { head: so } | { tokens: [] }
  const pushLines = (lines) => {
    for (const l of lines) {
      const so = headingNo(l);
      if (so != null) ev.push({ head: so });
      else ev.push({ tokens: tok(l) });
    }
  };
  const fromCanvas = async (canvas) => {
    const ocr = await import('./ocr');
    const table = await ocr.ocrAnswerTable(canvas);
    const lines = await ocr.ocrLines(canvas);
    if (table) {
      const so = lines.map(headingNo).find((x) => x != null);
      if (so != null) ev.push({ head: so });
      ev.push({ tokens: table });
    } else pushLines(lines);
  };
  if (e === 'pdf') {
    await eachPdfPage(file, onProgress, async ({ lines, canvas }) => (canvas ? fromCanvas(canvas) : pushLines(lines)));
  } else if (IMG.includes(e)) {
    onProgress?.('Đang nhận dạng bảng đáp án (OCR)…');
    await fromCanvas(await (await import('./ocr')).imageToCanvas(file));
  } else if (e === 'docx') pushLines(await docxLines(file));
  else if (['xlsx', 'xls', 'csv'].includes(e)) {
    const XLSX = await import('xlsx');
    const wb = XLSX.read(await file.arrayBuffer());
    pushLines(wb.SheetNames.flatMap((n) => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '' }).map((r) => r.join(' '))));
  } else if (e === 'txt') pushLines((await file.text()).split(/\r?\n/));
  else throw new Error('File đáp án phải là .pdf, .docx, .xlsx, .txt hoặc ảnh');
  return ev;
}

export async function readAnswerKey(file, onProgress) {
  const ev = await keyEvents(file, onProgress);
  const sections = [];
  let cur = null;
  const open = (so) => { cur = { so, map: new Map() }; sections.push(cur); };
  // gom token liên tiếp để bắt được cặp "số" + "chữ" nằm ở 2 dòng
  let buf = [];
  const flush = () => {
    for (const [n, k] of pairsOf(buf)) {
      if (!cur) open(null);
      if (cur.map.has(n)) open(null); // đánh số lại → bảng của bộ đề tiếp theo
      cur.map.set(n, k);
    }
    buf = [];
  };
  for (const x of ev) {
    if (x.head != null) { flush(); if (!cur || cur.map.size || cur.so != null) open(x.head); else cur.so = x.head; }
    else buf.push(...x.tokens);
  }
  flush();
  const out = sections.filter((s) => s.map.size);
  if (!out.length) throw new Error('Không đọc được bảng đáp án. Bảng cần có số câu và chữ cái đáp án (vd: 1 C, 2 A ...)');
  return out;
}

// Ghép đáp án vào câu hỏi theo số thứ tự câu
export function applyAnswerKey(parsed, key) {
  const questions = [];
  const errors = [...parsed.errors];
  for (const q of parsed.questions) {
    const k = key.get(q.stt);
    if (!k) {
      if (q.dap_an) questions.push(q); // giữ đáp án gạch chân trong file Word (nếu có)
      else errors.push(`Câu ${q.stt}: bảng đáp án không có câu này`);
      continue;
    }
    if (!q.lua_chon.some((o) => o.key === k)) {
      errors.push(`Câu ${q.stt}: đáp án "${k}" không có trong các phương án (${q.lua_chon.map((o) => o.key).join(', ')})`);
      continue;
    }
    questions.push({ ...q, dap_an: k });
  }
  const stts = new Set(parsed.questions.map((q) => q.stt));
  const extra = [...key.keys()].filter((n) => !stts.has(n));
  if (extra.length) errors.push(`Bảng đáp án có ${extra.length} câu không thấy trong đề: ${extra.slice(0, 15).join(', ')}${extra.length > 15 ? '…' : ''}`);
  return { questions, errors };
}

// Ghép bộ đề với bảng đáp án: theo số bộ đề nếu hai bên đều có số, không thì theo thứ tự
export function matchSections(qSecs, kSecs) {
  const used = new Set();
  const take = (k) => { if (k) used.add(k); return k || null; };
  return qSecs.map((q, i) => {
    let k = q.so != null ? kSecs.find((x) => !used.has(x) && x.so === q.so) : null;
    if (!k && qSecs.length === kSecs.length) k = !used.has(kSecs[i]) ? kSecs[i] : null;
    if (!k && kSecs.length === 1 && qSecs.length === 1) k = kSecs[0];
    return { q, k: take(k) };
  });
}
