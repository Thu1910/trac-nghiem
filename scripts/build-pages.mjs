// Chuẩn bị thư mục dist cho Cloudflare Pages (chế độ "advanced": dist/_worker.js).
// Chạy sau "vite build":  npm run build:pages
// - Chép worker/index.js thành dist/_worker.js (API /api/*, D1 = DB, R2 = FILES).
// - Ghi dist/_routes.json: chỉ /api/* đi qua worker, file tĩnh do Pages phục vụ trực tiếp
//   (không tốn lượt gọi hàm; Pages tự trả index.html cho đường dẫn SPA vì không có 404.html).
import { copyFileSync, writeFileSync, existsSync } from 'node:fs';

if (!existsSync('dist/index.html')) {
  console.error('Chưa có dist/index.html — hãy chạy "vite build" trước.');
  process.exit(1);
}
copyFileSync('worker/index.js', 'dist/_worker.js');
writeFileSync('dist/_routes.json', JSON.stringify({ version: 1, include: ['/api/*'], exclude: [] }, null, 2));
console.log('Đã tạo dist/_worker.js và dist/_routes.json cho Cloudflare Pages.');
