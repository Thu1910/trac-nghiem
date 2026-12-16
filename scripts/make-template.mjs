// Tạo file mẫu public/Mau_bo_de_trac_nghiem.docx
import { writeFileSync } from 'node:fs';
import { Packer } from 'docx';
import { buildTemplateDoc } from '../src/lib/template.js';

const buf = await Packer.toBuffer(buildTemplateDoc());
writeFileSync(new URL('../public/Mau_bo_de_trac_nghiem.docx', import.meta.url), buf);
console.log('Đã tạo public/Mau_bo_de_trac_nghiem.docx');
