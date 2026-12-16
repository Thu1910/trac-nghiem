// Đọc file Word (.docx) bộ đề trắc nghiệm ngay trên trình duyệt.
// Quy ước:
//   - Câu hỏi bắt đầu bằng "Câu 1." / "Câu 1:" / "Câu 1)"
//   - Phương án bắt đầu bằng "A." "B." "C." ... (A, B, C, D, E, F ... theo thứ tự)
//   - Đáp án đúng: chữ cái phương án (vd "A.") được GẠCH CHÂN
//     (dự phòng: dấu * trước chữ cái, vd "*B." hoặc dòng "Đáp án: B")
import JSZip from 'jszip';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

function isUnderlined(rPr) {
  if (!rPr) return null;
  const u = rPr.getElementsByTagNameNS(W, 'u')[0];
  if (!u) return null;
  const val = u.getAttributeNS(W, 'val') || u.getAttribute('w:val');
  return val !== 'none';
}

// Lấy danh sách gạch chân theo style ký tự (rStyle) nếu style đó có gạch chân
function styleUnderlineMap(stylesXml) {
  const map = {};
  if (!stylesXml) return map;
  const doc = new DOMParser().parseFromString(stylesXml, 'application/xml');
  for (const s of doc.getElementsByTagNameNS(W, 'style')) {
    const id = s.getAttributeNS(W, 'styleId') || s.getAttribute('w:styleId');
    const rPr = s.getElementsByTagNameNS(W, 'rPr')[0];
    if (id && isUnderlined(rPr)) map[id] = true;
  }
  return map;
}

// Trả về { text, under: boolean[] } cho mỗi đoạn văn
function readParagraph(p, styleMap) {
  let text = '';
  const under = [];
  const pPr = p.getElementsByTagNameNS(W, 'pPr')[0];
  const pStyle = pPr?.getElementsByTagNameNS(W, 'pStyle')[0];
  const paraUnder = pStyle ? !!styleMap[pStyle.getAttributeNS(W, 'val') || pStyle.getAttribute('w:val')] : false;

  for (const r of p.getElementsByTagNameNS(W, 'r')) {
    const rPr = Array.from(r.childNodes).find((n) => n.localName === 'rPr');
    let u = isUnderlined(rPr);
    if (u === null) {
      const rs = rPr?.getElementsByTagNameNS(W, 'rStyle')[0];
      u = rs ? !!styleMap[rs.getAttributeNS(W, 'val') || rs.getAttribute('w:val')] : paraUnder;
    }
    for (const n of r.childNodes) {
      let t = '';
      if (n.localName === 't') t = n.textContent;
      else if (n.localName === 'tab') t = ' ';
      else if (n.localName === 'br') t = ' ';
      else if (n.localName === 'noBreakHyphen') t = '-';
      if (!t) continue;
      text += t;
      for (let i = 0; i < t.length; i++) under.push(u);
    }
  }
  return { text, under };
}

const Q_RE = /^\s*C[âa]u\s*(\d+)\s*(?:[.:),;”"'’`]+\s*|\s+)/i; // chấp nhận lỗi OCR: "Câu 31”", "Câu 5,"
const OPT_RE = /^(\s*)(\*?)\s*([A-Za-z])\s*[.),](?:\s+|(?=\p{Lu}))/u;
const KEY_RE = /^\s*Đáp\s*án\s*(đúng)?\s*[:.]?\s*([A-Za-z])\s*\.?\s*$/i;

// opts.requireKey = false: câu chưa có đáp án vẫn được giữ lại (dap_an = null) để ghép từ bảng đáp án
export function parseParagraphs(paras, opts = {}) {
  const requireKey = opts.requireKey !== false;
  const questions = [];
  const errors = [];
  let cur = null;

  const finish = () => {
    if (!cur) return;
    cur.noi_dung = cur.noi_dung.replace(/\s+/g, ' ').trim();
    cur.lua_chon.forEach((o) => { o.text = o.text.replace(/\s+/g, ' ').trim(); });
    const correct = cur.lua_chon.filter((o) => o.correct);
    if (!cur.noi_dung) errors.push(`Câu ${cur.stt}: thiếu nội dung câu hỏi`);
    else if (cur.lua_chon.length < 2) errors.push(`Câu ${cur.stt}: cần ít nhất 2 phương án`);
    else if (correct.length === 0 && requireKey) errors.push(`Câu ${cur.stt}: chưa gạch chân đáp án đúng`);
    else if (correct.length > 1 && requireKey) errors.push(`Câu ${cur.stt}: có ${correct.length} đáp án được gạch chân (${correct.map((o) => o.key).join(', ')})`);
    else {
      questions.push({
        stt: cur.stt,
        noi_dung: cur.noi_dung,
        lua_chon: cur.lua_chon.map((o) => ({ key: o.key, text: o.text })),
        dap_an: correct.length === 1 ? correct[0].key : null,
      });
    }
    cur = null;
  };

  for (const { text, under = [] } of paras) {
    if (!text.trim()) continue;
    const qm = text.match(Q_RE);
    if (qm) {
      finish();
      cur = { stt: Number(qm[1]), noi_dung: text.slice(qm[0].length), lua_chon: [] };
      continue;
    }
    if (!cur) continue; // bỏ qua tiêu đề, phần mở đầu
    const km = text.match(KEY_RE);
    if (km) {
      const k = km[2].toUpperCase();
      cur.lua_chon.forEach((o) => { o.correct = o.key === k; });
      continue;
    }
    const om = text.match(OPT_RE);
    const expected = String.fromCharCode(65 + cur.lua_chon.length);
    if (om && om[3].toUpperCase() === expected) {
      // Kiểm tra gạch chân trên chữ cái phương án (vd "A" hoặc "A.")
      const letterIdx = om[0].search(/[A-Za-z]/);
      const markIdx = letterIdx + 1 + om[0].slice(letterIdx + 1).search(/[.),]/);
      const correct = !!om[2] || !!under[letterIdx] || !!under[markIdx];
      cur.lua_chon.push({ key: expected, text: text.slice(om[0].length), correct });
      continue;
    }
    // dòng tiếp theo của câu hỏi hoặc của phương án trước
    if (cur.lua_chon.length) cur.lua_chon[cur.lua_chon.length - 1].text += ' ' + text;
    else cur.noi_dung += ' ' + text;
  }
  finish();
  return { questions, errors };
}

export async function docxParagraphs(file) {
  const zip = await JSZip.loadAsync(file);
  const docXml = await zip.file('word/document.xml')?.async('string');
  if (!docXml) throw new Error('File không phải định dạng Word .docx hợp lệ');
  const stylesXml = await zip.file('word/styles.xml')?.async('string');
  const styleMap = styleUnderlineMap(stylesXml);
  const doc = new DOMParser().parseFromString(docXml, 'application/xml');
  return Array.from(doc.getElementsByTagNameNS(W, 'p')).map((p) => readParagraph(p, styleMap));
}

export async function parseDocx(file, opts) {
  return parseParagraphs(await docxParagraphs(file), opts);
}

// Lấy toàn bộ chữ của file Word (mỗi đoạn/ô bảng một dòng) — dùng cho bảng đáp án
export async function docxLines(file) {
  const zip = await JSZip.loadAsync(file);
  const docXml = await zip.file('word/document.xml')?.async('string');
  if (!docXml) throw new Error('File không phải định dạng Word .docx hợp lệ');
  const doc = new DOMParser().parseFromString(docXml, 'application/xml');
  return Array.from(doc.getElementsByTagNameNS(W, 'p')).map((p) => readParagraph(p, {}).text);
}
