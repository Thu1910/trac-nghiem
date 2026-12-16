// Xuất bài làm ra Word (theo từng người) và kết quả theo đơn vị ra Excel
import { Document, Packer, Paragraph, TextRun, AlignmentType, UnderlineType, Table, TableRow, TableCell, WidthType, BorderStyle } from 'docx';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';
import { buildTemplateDoc } from './template';
import { fmtDate, fmtScore } from './api';

const FONT = 'Times New Roman';
const run = (text, o = {}) => new TextRun({ text, font: FONT, size: 26, ...o });
const safe = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^\w-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');

export async function downloadTemplate() {
  const blob = await Packer.toBlob(buildTemplateDoc());
  saveAs(blob, 'Mau_bo_de_trac_nghiem.docx');
}

function infoRow(label, value) {
  const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const borders = { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder };
  return new TableRow({
    children: [
      new TableCell({ borders, width: { size: 30, type: WidthType.PERCENTAGE }, children: [new Paragraph({ children: [run(label, { bold: true })] })] }),
      new TableCell({ borders, width: { size: 70, type: WidthType.PERCENTAGE }, children: [new Paragraph({ children: [run(String(value ?? ''))] })] }),
    ],
  });
}

// a: bài làm đầy đủ (cau_hoi, tra_loi, ho_ten, don_vi, ...)
export function buildAttemptDoc(a) {
  const children = [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 80 }, children: [run('BÀI KIỂM TRA TRẮC NGHIỆM', { bold: true, size: 30 })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 }, children: [run(a.ten_bai_thi, { bold: true, size: 28 })] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        infoRow('Họ và tên:', a.ho_ten),
        infoRow('Tên đăng nhập:', a.ten_dang_nhap),
        infoRow('Đơn vị:', a.don_vi),
        ...(a.chuc_vu ? [infoRow('Chức vụ:', a.chuc_vu)] : []),
        infoRow('Bắt đầu / Nộp bài:', `${fmtDate(a.bat_dau)}  —  ${fmtDate(a.nop_luc)}`),
        infoRow('Số câu đúng:', `${a.so_dung} / ${a.tong_cau}`),
        infoRow('Điểm (thang 100):', fmtScore(a.diem)),
      ],
    }),
    new Paragraph({ spacing: { after: 120 }, children: [] }),
    new Paragraph({ spacing: { after: 160 }, children: [run('Ghi chú: phương án gạch chân là đáp án đúng; [x] là phương án người thi đã chọn.', { italics: true, size: 22 })] }),
  ];
  a.cau_hoi.forEach((q, i) => {
    const chosen = a.tra_loi[q.id];
    const ok = chosen && chosen === q.dap_an;
    children.push(new Paragraph({
      alignment: AlignmentType.JUSTIFIED, spacing: { before: 120, after: 60 }, keepNext: true,
      children: [run(`Câu ${i + 1}. `, { bold: true }), run(q.noi_dung, { bold: true }),
        run(chosen ? (ok ? '  (Đúng)' : '  (Sai)') : '  (Không trả lời)', { italics: true, color: ok ? '059669' : 'DC2626' })],
    }));
    q.lua_chon.forEach((o) => {
      const isKey = o.key === q.dap_an;
      const isChosen = o.key === chosen;
      children.push(new Paragraph({
        alignment: AlignmentType.JUSTIFIED, indent: { firstLine: 567 }, spacing: { after: 40 },
        children: [
          run(isChosen ? '[x] ' : '[  ] ', { bold: isChosen }),
          run(`${o.key}.`, { bold: true, underline: isKey ? { type: UnderlineType.SINGLE } : undefined }),
          run(` ${o.text}`, { bold: isChosen }),
        ],
      }));
    });
  });
  return new Document({
    styles: { default: { document: { run: { font: FONT, size: 26 } } } },
    sections: [{ properties: { page: { margin: { top: 1134, bottom: 1134, left: 1418, right: 1134 } } }, children }],
  });
}

const attemptFileName = (a) => `${safe(a.don_vi) || 'KhongDonVi'}_${safe(a.ho_ten)}_${safe(a.ten_bai_thi)}_${a.id}.docx`;

export async function exportAttemptWord(a) {
  saveAs(await Packer.toBlob(buildAttemptDoc(a)), attemptFileName(a));
}

// Nhiều bài làm -> 1 file ZIP, mỗi người một file Word, chia thư mục theo đơn vị
export async function exportAttemptsZip(list, name = 'Bai_lam') {
  const zip = new JSZip();
  for (const a of list) {
    const folder = zip.folder(safe(a.don_vi) || 'KhongDonVi');
    folder.file(attemptFileName(a), await Packer.toBlob(buildAttemptDoc(a)));
  }
  saveAs(await zip.generateAsync({ type: 'blob' }), `${safe(name)}.zip`);
}

// Excel kết quả theo đơn vị: sheet Tổng hợp + mỗi đơn vị một sheet
export function exportUnitExcel(rows, { title = 'KẾT QUẢ THI TRẮC NGHIỆM', bestOnly = true, fileName = 'Ket_qua_theo_don_vi' } = {}) {
  let data = rows;
  if (bestOnly) {
    const best = new Map();
    for (const r of rows) {
      const k = `${r.user_id}_${r.bai_thi_id}`;
      const cur = best.get(k);
      if (!cur || r.diem > cur.diem) best.set(k, r);
    }
    data = [...best.values()];
  }
  const units = {};
  for (const r of data) (units[r.don_vi || '(Chưa có đơn vị)'] ||= []).push(r);
  const unitNames = Object.keys(units).sort((a, b) => a.localeCompare(b, 'vi'));

  const wb = XLSX.utils.book_new();
  const summary = [[title], [`Xuất lúc: ${new Date().toLocaleString('vi-VN', { hour12: false })}${bestOnly ? ' — lấy điểm cao nhất của mỗi người/bài thi' : ' — tất cả lượt làm'}`], [],
    ['STT', 'Đơn vị', 'Số bài', 'Điểm TB', 'Cao nhất', 'Thấp nhất', 'Đạt ≥ 50', 'Tỷ lệ đạt (%)']];
  unitNames.forEach((u, i) => {
    const s = units[u].map((r) => r.diem);
    const pass = s.filter((x) => x >= 50).length;
    summary.push([i + 1, u, s.length, round(s.reduce((a, b) => a + b, 0) / s.length), Math.max(...s), Math.min(...s), pass, round((pass * 100) / s.length)]);
  });
  const all = data.map((r) => r.diem);
  if (all.length) summary.push(['', 'TOÀN BỘ', all.length, round(all.reduce((a, b) => a + b, 0) / all.length), Math.max(...all), Math.min(...all), all.filter((x) => x >= 50).length, round((all.filter((x) => x >= 50).length * 100) / all.length)]);
  const ws = XLSX.utils.aoa_to_sheet(summary);
  ws['!cols'] = [{ wch: 6 }, { wch: 32 }, { wch: 9 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 13 }];
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 7 } }, { s: { r: 1, c: 0 }, e: { r: 1, c: 7 } }];
  XLSX.utils.book_append_sheet(wb, ws, 'Tổng hợp');

  const used = new Set(['Tổng hợp']);
  for (const u of unitNames) {
    const list = units[u].sort((a, b) => a.ho_ten.localeCompare(b.ho_ten, 'vi'));
    const aoa = [[`${title} — ĐƠN VỊ: ${u.toUpperCase()}`], [],
      ['STT', 'Họ và tên', 'Tên đăng nhập', 'Chức vụ', 'Bài thi', 'Số câu đúng', 'Tổng số câu', 'Điểm (100)', 'Thời gian nộp']];
    list.forEach((r, i) => aoa.push([i + 1, r.ho_ten, r.ten_dang_nhap, r.chuc_vu || '', r.ten_bai_thi, r.so_dung, r.tong_cau, r.diem, fmtDate(r.nop_luc)]));
    const s = XLSX.utils.aoa_to_sheet(aoa);
    s['!cols'] = [{ wch: 6 }, { wch: 28 }, { wch: 16 }, { wch: 16 }, { wch: 34 }, { wch: 12 }, { wch: 12 }, { wch: 11 }, { wch: 20 }];
    s['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 8 } }];
    let name = u.replace(/[\\/?*[\]:]/g, ' ').slice(0, 28) || 'Don vi';
    let n = 2;
    while (used.has(name)) name = `${name.slice(0, 25)} ${n++}`;
    used.add(name);
    XLSX.utils.book_append_sheet(wb, s, name);
  }
  XLSX.writeFile(wb, `${safe(fileName)}.xlsx`);
}

const round = (n) => Math.round(n * 100) / 100;
