-- Schema D1 cho app "Thi trắc nghiệm"
-- Chạy: npm run db:init:local  (máy local)  |  npm run db:init:remote (Cloudflare)

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ho_ten TEXT NOT NULL,
  ten_dang_nhap TEXT NOT NULL UNIQUE COLLATE NOCASE,
  mat_khau TEXT NOT NULL,            -- pbkdf2$iterations$salt$hash
  don_vi TEXT NOT NULL DEFAULT '',
  chuc_vu TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'user', -- 'admin' | 'user'
  khoa INTEGER NOT NULL DEFAULT 0,   -- 1 = tài khoản bị khóa
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Bộ đề: mỗi bộ đề là 1 file Word upload lên
CREATE TABLE IF NOT EXISTS bo_de (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ten TEXT NOT NULL,
  mo_ta TEXT NOT NULL DEFAULT '',
  ten_file TEXT NOT NULL DEFAULT '',
  file_key TEXT,                     -- khóa file gốc trên R2
  so_cau INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cau_hoi (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bo_de_id INTEGER NOT NULL REFERENCES bo_de(id) ON DELETE CASCADE,
  stt INTEGER NOT NULL,
  noi_dung TEXT NOT NULL,
  lua_chon TEXT NOT NULL,            -- JSON [{"key":"A","text":"..."}]
  dap_an TEXT NOT NULL               -- "A" | "B" | ...
);
CREATE INDEX IF NOT EXISTS idx_cau_hoi_bo_de ON cau_hoi(bo_de_id);

-- Bài thi: chọn bộ đề + số câu cần làm
CREATE TABLE IF NOT EXISTS bai_thi (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ten TEXT NOT NULL,
  bo_de_id INTEGER NOT NULL REFERENCES bo_de(id),
  so_cau INTEGER NOT NULL,
  thoi_gian INTEGER NOT NULL DEFAULT 30, -- phút
  so_lan INTEGER NOT NULL DEFAULT 1,     -- số lần được làm, 0 = không giới hạn
  xem_dap_an INTEGER NOT NULL DEFAULT 1, -- 1 = cho xem đáp án sau khi nộp
  trang_thai TEXT NOT NULL DEFAULT 'mo', -- 'mo' | 'dong'
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  cau_hinh TEXT NOT NULL DEFAULT '',     -- JSON [{bo_de_id, so_cau}] tối đa 5 bộ đề ('' = chỉ bo_de_id)
  dao_cau INTEGER NOT NULL DEFAULT 1,    -- 1 = đảo thứ tự câu hỏi
  dao_dap_an INTEGER NOT NULL DEFAULT 0  -- 1 = đảo thứ tự lựa chọn A, B, C...
);

-- Bài làm: lưu ảnh chụp câu hỏi để bài làm không bị ảnh hưởng khi xóa/sửa bộ đề
CREATE TABLE IF NOT EXISTS bai_lam (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bai_thi_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  ten_bai_thi TEXT NOT NULL,
  cau_hoi TEXT NOT NULL,             -- JSON [{id,noi_dung,lua_chon,dap_an}]
  tra_loi TEXT NOT NULL DEFAULT '{}',-- JSON {"<id cau hoi>":"A"}
  so_dung INTEGER NOT NULL DEFAULT 0,
  tong_cau INTEGER NOT NULL,
  diem REAL NOT NULL DEFAULT 0,      -- thang 100
  trang_thai TEXT NOT NULL DEFAULT 'dang_lam', -- 'dang_lam' | 'da_nop'
  bat_dau TEXT NOT NULL DEFAULT (datetime('now')),
  han_nop TEXT NOT NULL,
  nop_luc TEXT
);
CREATE INDEX IF NOT EXISTS idx_bai_lam_user ON bai_lam(user_id);
CREATE INDEX IF NOT EXISTS idx_bai_lam_thi ON bai_lam(bai_thi_id);

-- Cài đặt hệ thống (khóa bảo mật tự sinh)
CREATE TABLE IF NOT EXISTS cai_dat (
  khoa TEXT PRIMARY KEY,
  gia_tri TEXT NOT NULL
);
