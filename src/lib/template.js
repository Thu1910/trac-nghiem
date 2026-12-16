// Tạo file Word mẫu bộ đề (dùng được cả trên trình duyệt và Node)
import { Document, Paragraph, TextRun, AlignmentType, UnderlineType } from 'docx';

const FONT = 'Times New Roman';
const SIZE = 26; // 13pt

const SAMPLE = [
  {
    q: 'Đặt trong yêu cầu phát triển đất nước ở kỷ nguyên mới, nhận thức nào phản ánh đầy đủ nhất vị trí và yêu cầu đối với công tác xây dựng, chỉnh đốn Đảng?',
    opts: [
      'Đây là nhiệm vụ then chốt, thường xuyên, quyết định thành công của sự nghiệp xây dựng và bảo vệ Tổ quốc trong kỷ nguyên mới.',
      'Đây là nhiệm vụ trọng tâm trong giai đoạn kiện toàn tổ chức bộ máy; kết quả chủ yếu thể hiện ở sự hoàn chỉnh về tổ chức, quy chế và đội ngũ.',
      'Đây là nhiệm vụ tập trung vào phát hiện, xử lý vi phạm và tăng cường kỷ luật, qua đó củng cố sức chiến đấu và giữ vững sự ổn định của tổ chức đảng.',
    ],
    ans: 0,
  },
  {
    q: 'Quan hệ giữa “kiên định” và “đổi mới” được thể hiện như thế nào trong tư duy chỉ đạo của Nghị quyết?',
    opts: [
      'Kiên định mục tiêu và nguyên tắc là nền tảng; đổi mới chỉ cần đặt ra ở cách tổ chức thực hiện, không nhất thiết phát triển nhận thức và lý luận.',
      'Đổi mới phải đi trước để đáp ứng thực tiễn; khi yêu cầu phát triển thay đổi có thể chủ động điều chỉnh các nguyên tắc nền tảng.',
      'Kiên định và vận dụng, phát triển sáng tạo chủ nghĩa Mác-Lênin, tư tưởng Hồ Chí Minh, lý luận về đường lối đổi mới; trên nền tảng đó, không ngừng đổi mới tư duy, phát triển lý luận.',
    ],
    ans: 2,
  },
  {
    q: 'Ví dụ câu hỏi có 5 phương án (A–E). Thủ đô của Việt Nam là thành phố nào?',
    opts: ['Thành phố Hồ Chí Minh.', 'Đà Nẵng.', 'Hải Phòng.', 'Hà Nội.', 'Cần Thơ.'],
    ans: 3,
  },
];

const run = (text, o = {}) => new TextRun({ text, font: FONT, size: SIZE, ...o });

export function buildTemplateDoc() {
  const children = [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: [run('BỘ ĐỀ TRẮC NGHIỆM MẪU', { bold: true, size: 30 })] }),
    new Paragraph({
      spacing: { after: 60 },
      children: [run('HƯỚNG DẪN: ', { bold: true, italics: true }), run('Mỗi câu bắt đầu bằng "Câu 1.", "Câu 2." ... Mỗi phương án bắt đầu bằng "A.", "B.", "C." ... (có thể có thêm D, E, F...). ', { italics: true }),
        run('Đáp án đúng: GẠCH CHÂN chữ cái của phương án đúng (ví dụ ', { italics: true }), run('A.', { italics: true, bold: true, underline: { type: UnderlineType.SINGLE } }), run('). Mỗi câu chỉ có một đáp án đúng. Có thể xóa phần hướng dẫn này, hệ thống chỉ đọc từ dòng "Câu 1." trở đi.', { italics: true })],
    }),
    new Paragraph({ spacing: { after: 200 }, children: [] }),
  ];
  SAMPLE.forEach((s, i) => {
    children.push(new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { before: 120, after: 60 }, children: [run(`Câu ${i + 1}. ${s.q}`, { bold: true })] }));
    s.opts.forEach((t, j) => {
      const letter = String.fromCharCode(65 + j);
      children.push(new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        indent: { firstLine: 567 },
        spacing: { after: 60 },
        children: [
          run(`${letter}.`, { bold: true, underline: j === s.ans ? { type: UnderlineType.SINGLE } : undefined }),
          run(` ${t}`),
        ],
      }));
    });
  });
  return new Document({
    styles: { default: { document: { run: { font: FONT, size: SIZE } } } },
    sections: [{ properties: { page: { margin: { top: 1134, bottom: 1134, left: 1418, right: 1134 } } }, children }],
  });
}
