# Thi trắc nghiệm

Web app thi trắc nghiệm miễn phí trên **Cloudflare**: upload bộ đề Word (đáp án gạch chân), tạo bài thi, chấm điểm thang 100, bảng xếp hạng Top 10, xuất bài làm Word và kết quả Excel theo đơn vị.

## 🚀 Tự triển khai cho đơn vị của bạn (miễn phí)

**Fork** kho này về GitHub của bạn → tạo dự án **Cloudflare Pages** nối với kho fork → gắn D1 (`DB`) và R2 (`FILES`) →
mở app, **người đầu tiên tạo tài khoản Quản trị viên**.

👉 Xem từng bước: **[HUONG-DAN-TRIEN-KHAI.md](HUONG-DAN-TRIEN-KHAI.md)**

| Cài đặt Pages | Giá trị |
|---|---|
| Build command | `npm run build:pages` |
| Build output directory | `dist` |
| Bindings | D1 → `DB` (bắt buộc), R2 → `FILES` (không bắt buộc) |

Kỹ thuật: React + Vite (giao diện) chạy trên **Cloudflare Pages** (API ở `dist/_worker.js`), dữ liệu lưu ở **Cloudflare D1** (user, bộ đề, câu hỏi, bài thi, bài làm), file Word gốc của bộ đề lưu ở **Cloudflare R2** (không bắt buộc). Worker tự tạo bảng và khóa bảo mật ở lần chạy đầu.

## Chức năng

**Quản trị viên** (menu *Quản trị*)
- **Người dùng**: thêm/sửa/xóa, khóa tài khoản, đặt lại mật khẩu, phân quyền, nhập danh sách từ Excel (có file mẫu).
- **Bộ đề**: upload nhiều file Word (.docx) cùng lúc, mỗi file là một bộ đề. Xem trước câu hỏi và đáp án đọc được, báo lỗi từng câu (thiếu đáp án, nhiều đáp án...). Tải file mẫu, tải lại file gốc.
- **Bài thi**: chọn bộ đề + số câu cần làm, thời gian, số lần được làm, mở/đóng, có cho xem đáp án hay không. Mỗi người nhận ngẫu nhiên N câu từ bộ đề. **Thang điểm 100 chia đều cho số câu.**
- **Bài làm**: lọc theo bài thi / đơn vị / tên; xem chi tiết; **xuất Word theo từng người** (hoặc ZIP tất cả, chia thư mục theo đơn vị); **xuất Excel kết quả theo đơn vị** (sheet Tổng hợp + mỗi đơn vị một sheet).

**Người thi**: đăng ký (họ tên, đơn vị, chức vụ), làm bài có đồng hồ đếm ngược, tự lưu câu trả lời (tải lại trang không mất bài), tự nộp khi hết giờ, xem kết quả và tải bài làm Word.
- **Cài như ứng dụng (PWA)**: nút *Cài ứng dụng* trên thanh trên cùng và trang đăng nhập — Android/Chrome/Edge cài một chạm; iPhone/iPad hiện hướng dẫn (Safari → Chia sẻ → Thêm vào MH chính). Giao diện tối ưu cho điện thoại.

## Quy cách file Word bộ đề

```
Câu 1. Nội dung câu hỏi ...
A. Phương án A          ← chữ "A." được GẠCH CHÂN = đáp án đúng
B. Phương án B
C. Phương án C
Câu 2. ...
A. ...  B. ...  C. ...  D. ...  E. ...  F. ...   (số phương án tùy ý, theo thứ tự)
```
- Câu hỏi bắt đầu bằng `Câu <số>.` (hoặc `Câu <số>:`); nội dung có thể xuống nhiều dòng.
- Phương án bắt đầu bằng `A.` `B.` `C.` ... theo thứ tự.
- Đáp án đúng: **gạch chân chữ cái** của phương án (có thể gạch chân cả dòng). Dự phòng: viết `*B.` hoặc thêm dòng `Đáp án: B`.
- Chỉ đọc file `.docx`. File `.doc` cũ: mở bằng Word → *Lưu thành* → `.docx`.
- File mẫu: `public/Mau_bo_de_trac_nghiem.docx` (hoặc nút *Tải file mẫu* trong app).

## Chạy thử trên máy (cho lập trình viên)

```powershell
npm install
npm run build
npx wrangler dev --port 8787
```
Mở http://127.0.0.1:8787 — lần đầu sẽ hiện màn hình **tạo tài khoản quản trị viên**. Bảng D1 tự được tạo.
(Khi sửa giao diện: chạy thêm `npm run dev` rồi mở http://localhost:5173, Vite tự chuyển `/api` sang wrangler.)

## Triển khai (bản tracnghiemonline.icu103.pro.vn)

```powershell
npm run deploy
```
`wrangler.toml` trỏ tới D1 `thi_trac_nghiem`, R2 `thi-trac-nghiem-files` và tên miền `tracnghiemonline.icu103.pro.vn`.

## Cấu trúc

```
worker/index.js        API (đăng nhập, user, bộ đề, bài thi, bài làm) — chạy trên Cloudflare Workers
schema.sql             Bảng D1 (tham khảo; Worker tự tạo bảng)
src/lib/docxParser.js  Đọc file Word, nhận đáp án gạch chân
src/lib/exporters.js   Xuất Word bài làm, Excel theo đơn vị
src/lib/template.js    Tạo file Word mẫu
src/pages/             Trang người thi (Home, ExamRoom, Result) và quản trị (admin/*)
```
