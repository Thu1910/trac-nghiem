# Hướng dẫn tự triển khai app Thi trắc nghiệm (Fork GitHub → Cloudflare Pages)

Toàn bộ miễn phí. Làm một lần khoảng 15 phút, không cần cài gì lên máy.
Sau khi xong, **người đầu tiên mở app sẽ tạo tài khoản Quản trị viên (admin)**.

Cần có:
- Tài khoản **GitHub**: https://github.com/signup
- Tài khoản **Cloudflare**: https://dash.cloudflare.com/sign-up

---

## Bước 1. Fork mã nguồn về GitHub của bạn

1. Đăng nhập GitHub, mở trang kho gốc: https://github.com/phanduythang/trac-nghiem
2. Bấm nút **Fork** (góc trên bên phải) → **Create fork**.
3. Bạn có bản sao tại `https://github.com/<tên-của-bạn>/trac-nghiem`.

## Bước 2. Tạo cơ sở dữ liệu D1 (bắt buộc)

1. Vào https://dash.cloudflare.com → menu trái **Storage & Databases** → **D1 SQL Database**.
2. Bấm **Create Database** → đặt tên, ví dụ `thi-trac-nghiem-db` → **Create**.

Không cần tạo bảng: app tự tạo khi chạy lần đầu.

## Bước 3. Tạo kho file R2 (không bắt buộc)

R2 dùng để lưu file Word gốc của bộ đề (để tải lại sau). Không có R2 app vẫn chạy bình thường,
chỉ là không tải lại được file gốc.

1. Menu trái **R2 Object Storage**. Lần đầu Cloudflare yêu cầu bật R2 (có thể phải khai báo thẻ thanh toán;
   gói miễn phí 10 GB, không bị trừ tiền nếu dùng trong hạn mức).
2. Bấm **Create bucket** → đặt tên, ví dụ `thi-trac-nghiem-files` → **Create bucket**.

## Bước 4. Tạo dự án Pages nối với GitHub

1. Menu trái **Workers & Pages** → **Create** → tab **Pages** → **Import an existing Git repository**.
2. Bấm **Connect GitHub**, cho phép Cloudflare truy cập kho `trac-nghiem` vừa fork → chọn kho → **Begin setup**.
3. Điền:

   | Mục | Giá trị |
   |---|---|
   | Project name | tên tùy chọn, ví dụ `thi-truong-abc` → địa chỉ app sẽ là `thi-truong-abc.pages.dev` |
   | Production branch | `main` |
   | Framework preset | `None` |
   | Build command | `npm run build:pages` |
   | Build output directory | `dist` |
   | Environment variables | thêm `NODE_VERSION` = `22` |

4. Bấm **Save and Deploy**, chờ 1–2 phút đến khi báo thành công.

## Bước 5. Gắn D1 và R2 vào dự án

Vào dự án Pages vừa tạo → **Settings**:

1. Mục **Bindings** → **Add**:
   - **D1 database** → Variable name: `DB` (viết HOA, đúng như vậy) → chọn database ở Bước 2 → **Save**.
   - **R2 bucket** (nếu có làm Bước 3) → Variable name: `FILES` → chọn bucket ở Bước 3 → **Save**.
2. Mục **Runtime** → **Compatibility date**: đặt `2025-09-01`.
3. Vào tab **Deployments** → ở bản mới nhất bấm **⋯** → **Retry deployment**
   (bắt buộc: thay đổi ở Settings chỉ có hiệu lực từ lần triển khai sau).

## Bước 6. Tạo tài khoản Quản trị viên

1. Mở địa chỉ app: `https://<project-name>.pages.dev`
2. App hiện màn hình **Thiết lập quản trị viên** → nhập họ tên, tên đăng nhập, mật khẩu (tối thiểu 6 ký tự) → xác nhận.
3. Tài khoản này là **admin**. Màn hình thiết lập chỉ xuất hiện một lần; những người đăng ký sau là người thi.

> Hãy tạo tài khoản admin **ngay sau khi triển khai**, trước khi gửi địa chỉ app cho người khác.

Nếu trang đăng nhập báo *"Chưa gắn cơ sở dữ liệu D1"*: làm lại Bước 5 (tên biến phải đúng `DB`) rồi Retry deployment.

## Bước 7 (tùy chọn). Gắn tên miền riêng

Dự án Pages → **Custom domains** → **Set up a custom domain** → nhập tên miền (ví dụ `thi.truongabc.edu.vn`).
Nếu tên miền đã quản lý trên Cloudflare, DNS tự cấu hình; nếu không, làm theo bản ghi CNAME Cloudflare hiển thị.

---

## Cập nhật phiên bản mới

Khi kho gốc có bản mới: mở kho fork của bạn trên GitHub → bấm **Sync fork** → **Update branch**.
Cloudflare tự build và cập nhật app sau 1–2 phút. Dữ liệu (tài khoản, bộ đề, bài làm) nằm trong D1 nên **không bị mất**.

## Câu hỏi thường gặp

- **Quên mật khẩu admin?** Cloudflare → D1 → chọn database → tab **Console**, chạy:
  `UPDATE users SET role = 'user' WHERE role = 'admin';` rồi mở lại app: màn hình tạo admin hiện lại,
  tạo admin mới với **tên đăng nhập khác** tên cũ (dữ liệu bộ đề, bài làm giữ nguyên).
- **Build báo lỗi?** Kiểm tra lại Build command `npm run build:pages` và Output `dist` ở Settings → Build.
- **Chi phí?** Gói miễn phí của Cloudflare đủ cho hàng nghìn lượt thi mỗi ngày.
