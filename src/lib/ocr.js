// Nhận dạng chữ (OCR) cho PDF scan và ảnh, chạy ngay trên trình duyệt bằng tesseract.js.
// Bảng đáp án có kẻ ô: tìm lưới ô rồi đọc từng ô (chính xác hơn đọc cả trang).
import { findGrid, inkBox } from './grid';

let workers = {};
async function worker(lang) {
  if (!workers[lang]) {
    const { createWorker } = await import('tesseract.js');
    workers[lang] = createWorker(lang);
  }
  return workers[lang];
}
export async function closeOcr() {
  const ws = Object.values(workers);
  workers = {};
  for (const w of ws) (await w).terminate();
}

export function grayOf(canvas) {
  const { width: w, height: h } = canvas;
  const d = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const g = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = (d[i * 4] * 299 + d[i * 4 + 1] * 587 + d[i * 4 + 2] * 114) / 1000;
  return g;
}

// Ảnh (png/jpg) → canvas, phóng to cho đủ nét
export async function imageToCanvas(file, minWidth = 1800) {
  const bmp = await createImageBitmap(file);
  const scale = Math.max(1, Math.round(minWidth / bmp.width));
  const c = document.createElement('canvas');
  c.width = bmp.width * scale; c.height = bmp.height * scale;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  return c;
}

export async function pdfPageToCanvas(page, dpi = 200) {
  const viewport = page.getViewport({ scale: dpi / 72 });
  const c = document.createElement('canvas');
  c.width = Math.ceil(viewport.width); c.height = Math.ceil(viewport.height);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return c;
}

// OCR cả trang tiếng Việt → các dòng chữ
export async function ocrLines(canvas) {
  const w = await worker('vie');
  await w.setParameters({ tessedit_pageseg_mode: '3', tessedit_char_whitelist: '' });
  const { data } = await w.recognize(canvas);
  return data.text.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

const TO_DIGIT = { O: '0', D: '0', Q: '0', I: '1', L: '1', '|': '1', Z: '2', S: '5', B: '8', G: '6' };
const TO_LETTER = { 8: 'B', 0: 'D', 4: 'A', 6: 'G' };

// Sửa số câu đọc sai dựa vào quy luật của bảng (số tăng đều theo hàng/cột)
function fixNumbers(cells) {
  const pts = cells.filter((c) => c.n != null);
  if (pts.length < 4) return;
  const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
  const at = new Map(pts.map((c) => [`${c.r},${c.p}`, c.n]));
  const dr = [], dp = [];
  for (const c of pts) {
    if (at.has(`${c.r + 1},${c.p}`)) dr.push(at.get(`${c.r + 1},${c.p}`) - c.n);
    if (at.has(`${c.r},${c.p + 1}`)) dp.push(at.get(`${c.r},${c.p + 1}`) - c.n);
  }
  const a = median(dr), b = median(dp);
  const k = median(pts.map((c) => c.n - a * c.r - b * c.p));
  const fit = pts.filter((c) => c.n === a * c.r + b * c.p + k).length;
  if (fit < pts.length * 0.7) return; // bảng không theo quy luật rõ ràng → giữ nguyên
  for (const c of cells) {
    const want = a * c.r + b * c.p + k;
    if (want >= 1) c.n = want;
  }
}

// Đọc bảng đáp án có kẻ ô → danh sách "số chữ" theo thứ tự; null nếu không thấy bảng
export async function ocrAnswerTable(canvas) {
  const gray = grayOf(canvas);
  const grid = findGrid(gray, canvas.width, canvas.height);
  if (!grid) return null;
  const w = await worker('eng');
  await w.setParameters({ tessedit_pageseg_mode: '8', tessedit_char_whitelist: '0123456789ABCDEFGH' });
  const read = [];
  for (let r = 0; r < grid.rows.length; r++) {
    for (let c = 0; c < grid.cols.length; c++) {
      const b = inkBox(gray, canvas.width, grid.rows[r], grid.cols[c]);
      if (!b) continue;
      const cell = document.createElement('canvas');
      cell.width = b.w + 40; cell.height = b.h + 40;
      const ctx = cell.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cell.width, cell.height);
      ctx.drawImage(canvas, b.x, b.y, b.w, b.h, 20, 20, b.w, b.h);
      const t = (await w.recognize(cell)).data.text.replace(/\s+/g, '').toUpperCase();
      if (t) read.push({ r, c, t });
    }
  }
  // Cột số hay cột chữ: theo đa số các ô trong cột
  const isNumCol = {};
  for (let c = 0; c < grid.cols.length; c++) {
    const col = read.filter((x) => x.c === c);
    isNumCol[c] = col.filter((x) => /^\d+$/.test(x.t)).length >= col.length / 2;
  }
  const numCols = Object.keys(isNumCol).filter((c) => isNumCol[c]).map(Number);
  const cells = read.map((x) => {
    if (isNumCol[x.c]) {
      const s = x.t.split('').map((ch) => TO_DIGIT[ch] ?? ch).join('');
      return { ...x, kind: 'n', n: /^\d{1,4}$/.test(s) ? Number(s) : null, p: numCols.indexOf(x.c) };
    }
    const ch = TO_LETTER[x.t[0]] ?? x.t[0];
    return { ...x, kind: 'l', l: /^[A-H]$/.test(x.t) || TO_LETTER[x.t] ? ch : null };
  });
  // hàng tiêu đề (Câu/ĐA) không có số → bỏ; sửa số theo quy luật bảng
  const numCells = cells.filter((x) => x.kind === 'n' && x.n != null);
  const firstRow = numCells.length ? Math.min(...numCells.map((x) => x.r)) : 0;
  const nc = cells.filter((x) => x.kind === 'n' && x.r >= firstRow).map((x) => ({ ...x, r: x.r - firstRow }));
  fixNumbers(nc);
  const fixed = new Map(nc.map((x) => [`${x.r + firstRow},${x.c}`, x.n]));
  const tokens = [];
  for (const x of cells) {
    if (x.r < firstRow) continue;
    if (x.kind === 'n') tokens.push(String(fixed.get(`${x.r},${x.c}`) ?? x.t));
    else if (x.l) tokens.push(x.l);
  }
  return tokens;
}
