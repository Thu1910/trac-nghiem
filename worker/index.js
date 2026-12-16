// Cloudflare Worker: API cho app "Thi trắc nghiệm"
// Dữ liệu lưu ở D1 (env.DB), file Word gốc lưu ở R2 (env.FILES) nếu có gắn R2

const enc = new TextEncoder();
const TOKEN_TTL = 60 * 60 * 24 * 7; // 7 ngày

// ---------- tiện ích ----------
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const nowIso = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
const round2 = (n) => Math.round(n * 100) / 100;
const parseJ = (s, d) => { try { return JSON.parse(s); } catch { return d; } };

async function body(req) {
  try { return await req.json(); } catch { throw new HttpError(400, 'Dữ liệu gửi lên không hợp lệ'); }
}

// ---------- mật khẩu (PBKDF2) ----------
async function hashPassword(pw, saltB64) {
  const salt = saltB64 ? fromB64u(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256);
  return `pbkdf2$100000$${b64u(salt)}$${b64u(bits)}`;
}
async function verifyPassword(pw, stored) {
  const [, , salt, hash] = String(stored).split('$');
  if (!salt || !hash) return false;
  const again = await hashPassword(pw, salt);
  return again.split('$')[3] === hash;
}

// ---------- tự khởi tạo cơ sở dữ liệu ----------
// Bản cài mới không cần chạy lệnh tạo bảng: Worker tự tạo ở lần gọi đầu tiên.
const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS users ( id INTEGER PRIMARY KEY AUTOINCREMENT, ho_ten TEXT NOT NULL, ten_dang_nhap TEXT NOT NULL UNIQUE COLLATE NOCASE, mat_khau TEXT NOT NULL, don_vi TEXT NOT NULL DEFAULT '', chuc_vu TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT 'user', khoa INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')) )",
  "CREATE TABLE IF NOT EXISTS bo_de ( id INTEGER PRIMARY KEY AUTOINCREMENT, ten TEXT NOT NULL, mo_ta TEXT NOT NULL DEFAULT '', ten_file TEXT NOT NULL DEFAULT '', file_key TEXT, so_cau INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')) )",
  "CREATE TABLE IF NOT EXISTS cau_hoi ( id INTEGER PRIMARY KEY AUTOINCREMENT, bo_de_id INTEGER NOT NULL REFERENCES bo_de(id) ON DELETE CASCADE, stt INTEGER NOT NULL, noi_dung TEXT NOT NULL, lua_chon TEXT NOT NULL, dap_an TEXT NOT NULL )",
  "CREATE INDEX IF NOT EXISTS idx_cau_hoi_bo_de ON cau_hoi(bo_de_id)",
  "CREATE TABLE IF NOT EXISTS bai_thi ( id INTEGER PRIMARY KEY AUTOINCREMENT, ten TEXT NOT NULL, bo_de_id INTEGER NOT NULL REFERENCES bo_de(id), so_cau INTEGER NOT NULL, thoi_gian INTEGER NOT NULL DEFAULT 30, so_lan INTEGER NOT NULL DEFAULT 1, xem_dap_an INTEGER NOT NULL DEFAULT 1, trang_thai TEXT NOT NULL DEFAULT 'mo', created_at TEXT NOT NULL DEFAULT (datetime('now')), cau_hinh TEXT NOT NULL DEFAULT '', dao_cau INTEGER NOT NULL DEFAULT 1, dao_dap_an INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS bai_lam ( id INTEGER PRIMARY KEY AUTOINCREMENT, bai_thi_id INTEGER NOT NULL, user_id INTEGER NOT NULL, ten_bai_thi TEXT NOT NULL, cau_hoi TEXT NOT NULL, tra_loi TEXT NOT NULL DEFAULT '{}', so_dung INTEGER NOT NULL DEFAULT 0, tong_cau INTEGER NOT NULL, diem REAL NOT NULL DEFAULT 0, trang_thai TEXT NOT NULL DEFAULT 'dang_lam', bat_dau TEXT NOT NULL DEFAULT (datetime('now')), han_nop TEXT NOT NULL, nop_luc TEXT )",
  "CREATE INDEX IF NOT EXISTS idx_bai_lam_user ON bai_lam(user_id)",
  "CREATE INDEX IF NOT EXISTS idx_bai_lam_thi ON bai_lam(bai_thi_id)",
  "CREATE TABLE IF NOT EXISTS cai_dat ( khoa TEXT PRIMARY KEY, gia_tri TEXT NOT NULL )",
];
let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.batch(SCHEMA.map((q) => env.DB.prepare(q)));
  // Nâng cấp CSDL cũ: thêm cột mới cho bảng bai_thi nếu chưa có
  const cols = new Set((await env.DB.prepare('PRAGMA table_info(bai_thi)').all()).results.map((c) => c.name));
  const add = [
    ['cau_hinh', "TEXT NOT NULL DEFAULT ''"],
    ['dao_cau', 'INTEGER NOT NULL DEFAULT 1'],
    ['dao_dap_an', 'INTEGER NOT NULL DEFAULT 0'],
  ].filter(([c]) => !cols.has(c));
  for (const [c, t] of add) await env.DB.prepare(`ALTER TABLE bai_thi ADD COLUMN ${c} ${t}`).run();
  schemaReady = true;
}

// ---------- token phiên đăng nhập (HMAC) ----------
// Dùng JWT_SECRET nếu có; nếu không, tự sinh một khóa ngẫu nhiên và lưu trong D1 (bảng cai_dat).
let cachedSecret = null;
async function secret(env) {
  if (env.JWT_SECRET) return env.JWT_SECRET;
  if (cachedSecret) return cachedSecret;
  const fresh = b64u(crypto.getRandomValues(new Uint8Array(48)));
  await env.DB.prepare("INSERT OR IGNORE INTO cai_dat (khoa, gia_tri) VALUES ('jwt_secret', ?)").bind(fresh).run();
  const row = await env.DB.prepare("SELECT gia_tri FROM cai_dat WHERE khoa = 'jwt_secret'").first();
  cachedSecret = row.gia_tri;
  return cachedSecret;
}
async function hmac(env, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(await secret(env)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}
async function makeToken(env, user) {
  const payload = b64u(enc.encode(JSON.stringify({ id: user.id, role: user.role, exp: Math.floor(Date.now() / 1000) + TOKEN_TTL })));
  return `${payload}.${await hmac(env, payload)}`;
}
async function auth(req, env) {
  const h = req.headers.get('authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  const [payload, sig] = token.split('.');
  if (!payload || !sig || (await hmac(env, payload)) !== sig) throw new HttpError(401, 'Phiên đăng nhập không hợp lệ');
  const data = JSON.parse(new TextDecoder().decode(fromB64u(payload)));
  if (data.exp < Date.now() / 1000) throw new HttpError(401, 'Phiên đăng nhập đã hết hạn');
  const user = await env.DB.prepare('SELECT id, ho_ten, ten_dang_nhap, don_vi, chuc_vu, role, khoa FROM users WHERE id = ?').bind(data.id).first();
  if (!user) throw new HttpError(401, 'Tài khoản không tồn tại');
  if (user.khoa) throw new HttpError(403, 'Tài khoản đã bị khóa');
  return user;
}
function requireAdmin(user) {
  if (user.role !== 'admin') throw new HttpError(403, 'Chỉ quản trị viên mới được thực hiện');
}
const publicUser = (u) => ({ id: u.id, ho_ten: u.ho_ten, ten_dang_nhap: u.ten_dang_nhap, don_vi: u.don_vi, chuc_vu: u.chuc_vu, role: u.role });

// ---------- chấm điểm ----------
function grade(questions, answers) {
  let so_dung = 0;
  for (const q of questions) if (answers[q.id] && answers[q.id] === q.dap_an) so_dung++;
  const tong = questions.length || 1;
  return { so_dung, diem: round2((so_dung * 100) / tong) };
}

// Bài làm quá hạn (đóng trình duyệt) thì tự nộp với các câu đã lưu
async function autoCloseExpired(env, where, binds) {
  const rows = await env.DB.prepare(`SELECT id, cau_hoi, tra_loi FROM bai_lam WHERE trang_thai = 'dang_lam' AND han_nop < ? ${where}`)
    .bind(nowIso(), ...binds).all();
  for (const r of rows.results) {
    const g = grade(parseJ(r.cau_hoi, []), parseJ(r.tra_loi, {}));
    await env.DB.prepare(`UPDATE bai_lam SET trang_thai='da_nop', so_dung=?, diem=?, nop_luc=han_nop WHERE id=?`).bind(g.so_dung, g.diem, r.id).run();
  }
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const MAX_BANKS = 5;

// Cấu hình bộ đề của bài thi: [{bo_de_id, so_cau}] (bài thi cũ chỉ có bo_de_id + so_cau)
function examConfig(t) {
  const c = parseJ(t.cau_hinh || '', null);
  if (Array.isArray(c) && c.length) return c.map((x) => ({ bo_de_id: Number(x.bo_de_id), so_cau: Number(x.so_cau) }));
  return [{ bo_de_id: Number(t.bo_de_id), so_cau: Number(t.so_cau) }];
}

// Gắn tên bộ đề vào danh sách bài thi
async function withBankNames(env, exams) {
  const banks = new Map((await env.DB.prepare('SELECT id, ten, so_cau FROM bo_de').all()).results.map((b) => [b.id, b]));
  return exams.map(({ cau_hinh, ...t }) => {
    const cfg = examConfig({ ...t, cau_hinh }).map((c) => ({ ...c, ten: banks.get(c.bo_de_id)?.ten || '(đã xóa)', so_cau_bo_de: banks.get(c.bo_de_id)?.so_cau || 0 }));
    return { ...t, cau_hinh: cfg, ten_bo_de: cfg.map((c) => c.ten).join(', ') };
  });
}

// Đảo thứ tự lựa chọn và gán lại chữ cái A, B, C...
function shuffleOptions(q) {
  const opts = shuffle(q.lua_chon.map((o) => ({ ...o })));
  let dap_an = q.dap_an;
  const lua_chon = opts.map((o, i) => {
    if (o.key === q.dap_an) dap_an = LETTERS[i];
    return { key: LETTERS[i], text: o.text };
  });
  return { ...q, lua_chon, dap_an };
}

// ---------- định tuyến ----------
const routes = [];
const on = (method, pattern, handler) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, handler });
};

// ===== Xác thực =====
on('GET', '/api/auth/setup-status', async (req, env) => {
  const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").first();
  return json({ needsSetup: r.n === 0 });
});

on('POST', '/api/auth/setup', async (req, env) => {
  const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").first();
  if (r.n > 0) throw new HttpError(400, 'Hệ thống đã có quản trị viên');
  const b = await body(req);
  if (!b.ho_ten || !b.ten_dang_nhap || !b.mat_khau || b.mat_khau.length < 6) throw new HttpError(400, 'Nhập đủ thông tin, mật khẩu tối thiểu 6 ký tự');
  await env.DB.prepare('INSERT INTO users (ho_ten, ten_dang_nhap, mat_khau, don_vi, role) VALUES (?,?,?,?,?)')
    .bind(b.ho_ten.trim(), b.ten_dang_nhap.trim(), await hashPassword(b.mat_khau), (b.don_vi || '').trim(), 'admin').run();
  return json({ ok: true });
});

on('POST', '/api/auth/login', async (req, env) => {
  const b = await body(req);
  const u = await env.DB.prepare('SELECT * FROM users WHERE ten_dang_nhap = ?').bind((b.ten_dang_nhap || '').trim()).first();
  if (!u || !(await verifyPassword(b.mat_khau || '', u.mat_khau))) throw new HttpError(401, 'Sai tên đăng nhập hoặc mật khẩu');
  if (u.khoa) throw new HttpError(403, 'Tài khoản đã bị khóa, liên hệ quản trị viên');
  return json({ token: await makeToken(env, u), user: publicUser(u) });
});

on('POST', '/api/auth/register', async (req, env) => {
  const b = await body(req);
  if (!b.ho_ten || !b.ten_dang_nhap || !b.mat_khau) throw new HttpError(400, 'Nhập đủ họ tên, tên đăng nhập, mật khẩu');
  if (b.mat_khau.length < 6) throw new HttpError(400, 'Mật khẩu tối thiểu 6 ký tự');
  const exists = await env.DB.prepare('SELECT id FROM users WHERE ten_dang_nhap = ?').bind(b.ten_dang_nhap.trim()).first();
  if (exists) throw new HttpError(400, 'Tên đăng nhập đã được sử dụng');
  await env.DB.prepare('INSERT INTO users (ho_ten, ten_dang_nhap, mat_khau, don_vi, chuc_vu) VALUES (?,?,?,?,?)')
    .bind(b.ho_ten.trim(), b.ten_dang_nhap.trim(), await hashPassword(b.mat_khau), (b.don_vi || '').trim(), (b.chuc_vu || '').trim()).run();
  return json({ ok: true });
});

on('GET', '/api/me', async (req, env) => json(publicUser(await auth(req, env))));

on('POST', '/api/me/password', async (req, env) => {
  const me = await auth(req, env);
  const b = await body(req);
  const u = await env.DB.prepare('SELECT mat_khau FROM users WHERE id = ?').bind(me.id).first();
  if (!(await verifyPassword(b.mat_khau_cu || '', u.mat_khau))) throw new HttpError(400, 'Mật khẩu cũ không đúng');
  if (!b.mat_khau_moi || b.mat_khau_moi.length < 6) throw new HttpError(400, 'Mật khẩu mới tối thiểu 6 ký tự');
  await env.DB.prepare('UPDATE users SET mat_khau = ? WHERE id = ?').bind(await hashPassword(b.mat_khau_moi), me.id).run();
  return json({ ok: true });
});

on('GET', '/api/units', async (req, env) => {
  const r = await env.DB.prepare("SELECT DISTINCT don_vi FROM users WHERE don_vi <> '' ORDER BY don_vi").all();
  return json(r.results.map((x) => x.don_vi));
});

// ===== Người thi =====
on('GET', '/api/exams', async (req, env) => {
  const me = await auth(req, env);
  await autoCloseExpired(env, 'AND user_id = ?', [me.id]);
  const r = await env.DB.prepare(`
    SELECT t.id, t.ten, t.so_cau, t.thoi_gian, t.so_lan, t.created_at, t.bo_de_id, t.cau_hinh,
      (SELECT COUNT(*) FROM bai_lam l WHERE l.bai_thi_id = t.id AND l.user_id = ?) AS da_lam,
      (SELECT MAX(diem) FROM bai_lam l WHERE l.bai_thi_id = t.id AND l.user_id = ? AND l.trang_thai='da_nop') AS diem_cao_nhat,
      (SELECT id FROM bai_lam l WHERE l.bai_thi_id = t.id AND l.user_id = ? AND l.trang_thai='dang_lam') AS dang_lam_id,
      (SELECT COUNT(DISTINCT l.user_id) FROM bai_lam l WHERE l.bai_thi_id = t.id AND l.trang_thai='da_nop') AS so_nguoi_thi
    FROM bai_thi t
    WHERE t.trang_thai = 'mo' ORDER BY t.id DESC`).bind(me.id, me.id, me.id).all();
  return json((await withBankNames(env, r.results)).map(({ cau_hinh, bo_de_id, ...t }) => t));
});

on('POST', '/api/exams/:id/start', async (req, env, p) => {
  const me = await auth(req, env);
  await autoCloseExpired(env, 'AND user_id = ?', [me.id]);
  const exam = await env.DB.prepare('SELECT * FROM bai_thi WHERE id = ?').bind(p.id).first();
  if (!exam || exam.trang_thai !== 'mo') throw new HttpError(404, 'Bài thi không tồn tại hoặc đã đóng');

  let attempt = await env.DB.prepare("SELECT * FROM bai_lam WHERE bai_thi_id = ? AND user_id = ? AND trang_thai = 'dang_lam'").bind(exam.id, me.id).first();
  if (!attempt) {
    const done = await env.DB.prepare('SELECT COUNT(*) AS n FROM bai_lam WHERE bai_thi_id = ? AND user_id = ?').bind(exam.id, me.id).first();
    if (exam.so_lan > 0 && done.n >= exam.so_lan) throw new HttpError(400, `Bạn đã hết số lần làm bài (${exam.so_lan} lần)`);
    // Lấy ngẫu nhiên số câu đã cấu hình từ từng bộ đề
    let picked = [];
    for (const c of examConfig(exam)) {
      const all = await env.DB.prepare('SELECT id, stt, noi_dung, lua_chon, dap_an FROM cau_hoi WHERE bo_de_id = ?').bind(c.bo_de_id).all();
      const part = shuffle(all.results).slice(0, Math.min(c.so_cau, all.results.length));
      if (!exam.dao_cau) part.sort((a, b) => a.stt - b.stt || a.id - b.id); // giữ thứ tự như trong file Word
      picked.push(...part);
    }
    if (!picked.length) throw new HttpError(400, 'Bộ đề của bài thi chưa có câu hỏi');
    if (exam.dao_cau) shuffle(picked); // đảo thứ tự câu hỏi (trộn lẫn giữa các bộ đề)
    picked = picked.map((q) => ({ id: q.id, noi_dung: q.noi_dung, lua_chon: parseJ(q.lua_chon, []), dap_an: q.dap_an }));
    if (exam.dao_dap_an) picked = picked.map(shuffleOptions); // đảo thứ tự lựa chọn
    const han = new Date(Date.now() + exam.thoi_gian * 60000).toISOString().replace('T', ' ').slice(0, 19);
    const ins = await env.DB.prepare('INSERT INTO bai_lam (bai_thi_id, user_id, ten_bai_thi, cau_hoi, tong_cau, bat_dau, han_nop) VALUES (?,?,?,?,?,?,?)')
      .bind(exam.id, me.id, exam.ten, JSON.stringify(picked), picked.length, nowIso(), han).run();
    attempt = await env.DB.prepare('SELECT * FROM bai_lam WHERE id = ?').bind(ins.meta.last_row_id).first();
  }
  const qs = parseJ(attempt.cau_hoi, []).map(({ dap_an, ...q }) => q); // không gửi đáp án
  return json({
    id: attempt.id, ten_bai_thi: attempt.ten_bai_thi, han_nop: attempt.han_nop,
    server_now: nowIso(), cau_hoi: qs, tra_loi: parseJ(attempt.tra_loi, {}),
  });
});

// Lưu tạm câu trả lời (để mất mạng/tải lại trang không mất bài)
on('PUT', '/api/attempts/:id/answers', async (req, env, p) => {
  const me = await auth(req, env);
  const b = await body(req);
  await env.DB.prepare("UPDATE bai_lam SET tra_loi = ? WHERE id = ? AND user_id = ? AND trang_thai = 'dang_lam'")
    .bind(JSON.stringify(b.tra_loi || {}), p.id, me.id).run();
  return json({ ok: true });
});

on('POST', '/api/attempts/:id/submit', async (req, env, p) => {
  const me = await auth(req, env);
  const b = await body(req);
  const a = await env.DB.prepare('SELECT * FROM bai_lam WHERE id = ? AND user_id = ?').bind(p.id, me.id).first();
  if (!a) throw new HttpError(404, 'Không tìm thấy bài làm');
  if (a.trang_thai === 'da_nop') return json({ id: a.id, so_dung: a.so_dung, tong_cau: a.tong_cau, diem: a.diem });
  // Quá hạn quá 2 phút thì chỉ chấm các câu đã lưu trước đó
  const late = Date.parse(nowIso().replace(' ', 'T') + 'Z') > Date.parse(a.han_nop.replace(' ', 'T') + 'Z') + 120000;
  const answers = late ? parseJ(a.tra_loi, {}) : (b.tra_loi || {});
  const g = grade(parseJ(a.cau_hoi, []), answers);
  await env.DB.prepare("UPDATE bai_lam SET tra_loi=?, so_dung=?, diem=?, trang_thai='da_nop', nop_luc=? WHERE id=?")
    .bind(JSON.stringify(answers), g.so_dung, g.diem, nowIso(), a.id).run();
  return json({ id: a.id, so_dung: g.so_dung, tong_cau: a.tong_cau, diem: g.diem });
});

on('GET', '/api/attempts/mine', async (req, env) => {
  const me = await auth(req, env);
  await autoCloseExpired(env, 'AND user_id = ?', [me.id]);
  const r = await env.DB.prepare("SELECT id, bai_thi_id, ten_bai_thi, so_dung, tong_cau, diem, bat_dau, nop_luc FROM bai_lam WHERE user_id = ? AND trang_thai='da_nop' ORDER BY id DESC").bind(me.id).all();
  return json(r.results);
});

on('GET', '/api/attempts/:id', async (req, env, p) => {
  const me = await auth(req, env);
  const a = await env.DB.prepare(`SELECT l.*, u.ho_ten, u.ten_dang_nhap, u.don_vi, u.chuc_vu, t.xem_dap_an
    FROM bai_lam l JOIN users u ON u.id = l.user_id LEFT JOIN bai_thi t ON t.id = l.bai_thi_id WHERE l.id = ?`).bind(p.id).first();
  if (!a || (a.user_id !== me.id && me.role !== 'admin')) throw new HttpError(404, 'Không tìm thấy bài làm');
  if (a.trang_thai !== 'da_nop') throw new HttpError(400, 'Bài làm chưa nộp');
  const showKey = me.role === 'admin' || a.xem_dap_an !== 0;
  let cau_hoi = parseJ(a.cau_hoi, []);
  if (!showKey) cau_hoi = cau_hoi.map(({ dap_an, ...q }) => q);
  return json({ ...a, cau_hoi, tra_loi: parseJ(a.tra_loi, {}), xem_dap_an: showKey });
});

// ===== Bảng xếp hạng: 10 người điểm cao nhất (cùng điểm: ai làm nhanh hơn xếp trên) =====
on('GET', '/api/leaderboard', async (req, env) => {
  await auth(req, env);
  await autoCloseExpired(env, '', []);
  const examId = new URL(req.url).searchParams.get('exam');
  const exams = (await env.DB.prepare(`SELECT t.id, t.ten FROM bai_thi t
    WHERE EXISTS (SELECT 1 FROM bai_lam l WHERE l.bai_thi_id = t.id AND l.trang_thai='da_nop') ORDER BY t.id DESC`).all()).results;
  const id = examId || exams[0]?.id;
  if (!id) return json({ exams, exam_id: null, top: [] });
  const r = await env.DB.prepare(`
    WITH x AS (
      SELECT l.id, l.user_id, l.diem, l.so_dung, l.tong_cau, l.nop_luc,
        CAST(ROUND((julianday(l.nop_luc) - julianday(l.bat_dau)) * 86400) AS INTEGER) AS giay,
        ROW_NUMBER() OVER (PARTITION BY l.user_id ORDER BY l.diem DESC, (julianday(l.nop_luc) - julianday(l.bat_dau)) ASC, l.id ASC) AS rn
      FROM bai_lam l WHERE l.trang_thai = 'da_nop' AND l.bai_thi_id = ?
    )
    SELECT x.id, x.diem, x.so_dung, x.tong_cau, x.giay, x.nop_luc, u.ho_ten, u.don_vi
    FROM x JOIN users u ON u.id = x.user_id WHERE x.rn = 1
    ORDER BY x.diem DESC, x.giay ASC, x.nop_luc ASC LIMIT 10`).bind(id).all();
  return json({ exams, exam_id: Number(id), top: r.results });
});

// ===== Quản trị: tổng quan =====
on('GET', '/api/admin/stats', async (req, env) => {
  requireAdmin(await auth(req, env));
  const one = (sql) => env.DB.prepare(sql).first();
  const [u, b, c, t, l] = await Promise.all([
    one("SELECT COUNT(*) n FROM users WHERE role='user'"), one('SELECT COUNT(*) n FROM bo_de'),
    one('SELECT COUNT(*) n FROM cau_hoi'), one("SELECT COUNT(*) n FROM bai_thi WHERE trang_thai='mo'"),
    one("SELECT COUNT(*) n, ROUND(AVG(diem),2) tb FROM bai_lam WHERE trang_thai='da_nop'"),
  ]);
  return json({ users: u.n, banks: b.n, questions: c.n, openExams: t.n, attempts: l.n, avg: l.tb || 0 });
});

// ===== Quản trị: người dùng =====
on('GET', '/api/admin/users', async (req, env) => {
  requireAdmin(await auth(req, env));
  const r = await env.DB.prepare(`SELECT u.id, u.ho_ten, u.ten_dang_nhap, u.don_vi, u.chuc_vu, u.role, u.khoa, u.created_at,
    (SELECT COUNT(*) FROM bai_lam l WHERE l.user_id = u.id AND l.trang_thai='da_nop') AS so_bai
    FROM users u ORDER BY u.don_vi, u.ho_ten`).all();
  return json(r.results);
});

on('POST', '/api/admin/users', async (req, env) => {
  requireAdmin(await auth(req, env));
  const b = await body(req);
  const list = Array.isArray(b) ? b : [b];
  const errors = [];
  let created = 0;
  for (const [i, x] of list.entries()) {
    const ten = String(x.ten_dang_nhap || '').trim();
    if (!x.ho_ten || !ten) { errors.push(`Dòng ${i + 1}: thiếu họ tên hoặc tên đăng nhập`); continue; }
    const exists = await env.DB.prepare('SELECT id FROM users WHERE ten_dang_nhap = ?').bind(ten).first();
    if (exists) { errors.push(`Dòng ${i + 1}: "${ten}" đã tồn tại`); continue; }
    await env.DB.prepare('INSERT INTO users (ho_ten, ten_dang_nhap, mat_khau, don_vi, chuc_vu, role) VALUES (?,?,?,?,?,?)')
      .bind(String(x.ho_ten).trim(), ten, await hashPassword(String(x.mat_khau || '123456')), String(x.don_vi || '').trim(),
        String(x.chuc_vu || '').trim(), x.role === 'admin' ? 'admin' : 'user').run();
    created++;
  }
  return json({ created, errors });
});

on('PUT', '/api/admin/users/:id', async (req, env, p) => {
  const me = await auth(req, env); requireAdmin(me);
  const b = await body(req);
  const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(p.id).first();
  if (!u) throw new HttpError(404, 'Không tìm thấy người dùng');
  if (Number(p.id) === me.id && (b.role === 'user' || b.khoa)) throw new HttpError(400, 'Không thể tự hạ quyền hoặc khóa chính mình');
  await env.DB.prepare('UPDATE users SET ho_ten=?, don_vi=?, chuc_vu=?, role=?, khoa=? WHERE id=?')
    .bind(b.ho_ten ?? u.ho_ten, b.don_vi ?? u.don_vi, b.chuc_vu ?? u.chuc_vu, b.role === 'admin' ? 'admin' : 'user', b.khoa ? 1 : 0, p.id).run();
  if (b.mat_khau) await env.DB.prepare('UPDATE users SET mat_khau=? WHERE id=?').bind(await hashPassword(b.mat_khau), p.id).run();
  return json({ ok: true });
});

on('DELETE', '/api/admin/users/:id', async (req, env, p) => {
  const me = await auth(req, env); requireAdmin(me);
  if (Number(p.id) === me.id) throw new HttpError(400, 'Không thể xóa chính mình');
  await env.DB.batch([
    env.DB.prepare('DELETE FROM bai_lam WHERE user_id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(p.id),
  ]);
  return json({ ok: true });
});

// ===== Quản trị: bộ đề =====
// Bộ đề b đang được bài thi t dùng (bộ đề chính hoặc nằm trong cấu hình nhiều bộ đề)
const BANK_USED = `(t.bo_de_id = b.id OR t.cau_hinh LIKE '%"bo_de_id":' || CAST(b.id AS INTEGER) || ',%')`;
on('GET', '/api/admin/banks', async (req, env) => {
  requireAdmin(await auth(req, env));
  const r = await env.DB.prepare(`SELECT b.*, (SELECT COUNT(*) FROM bai_thi t WHERE ${BANK_USED}) AS so_bai_thi FROM bo_de b ORDER BY b.id DESC`).all();
  return json(r.results);
});

// multipart: file (docx gốc), ten, mo_ta, questions (JSON đã phân tích ở trình duyệt)
on('POST', '/api/admin/banks', async (req, env) => {
  requireAdmin(await auth(req, env));
  const form = await req.formData();
  const ten = String(form.get('ten') || '').trim();
  const questions = parseJ(String(form.get('questions') || '[]'), []);
  if (!ten) throw new HttpError(400, 'Thiếu tên bộ đề');
  if (!questions.length) throw new HttpError(400, 'Bộ đề không có câu hỏi hợp lệ');
  for (const q of questions) {
    if (!q.noi_dung || !Array.isArray(q.lua_chon) || q.lua_chon.length < 2 || !q.lua_chon.some((o) => o.key === q.dap_an))
      throw new HttpError(400, `Câu ${q.stt} không hợp lệ`);
  }
  const file = form.get('file');
  let fileKey = null;
  if (file && typeof file === 'object' && env.FILES) {
    const isPdf = /\.pdf$/i.test(file.name || '');
    fileKey = `bo-de/${Date.now()}-${crypto.randomUUID()}.${isPdf ? 'pdf' : 'docx'}`;
    await env.FILES.put(fileKey, file.stream(), {
      httpMetadata: { contentType: isPdf ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
    });
  }
  const ins = await env.DB.prepare('INSERT INTO bo_de (ten, mo_ta, ten_file, file_key, so_cau) VALUES (?,?,?,?,?)')
    .bind(ten, String(form.get('mo_ta') || ''), file?.name || '', fileKey, questions.length).run();
  const id = ins.meta.last_row_id;
  const stmts = questions.map((q, i) => env.DB.prepare('INSERT INTO cau_hoi (bo_de_id, stt, noi_dung, lua_chon, dap_an) VALUES (?,?,?,?,?)')
    .bind(id, q.stt || i + 1, q.noi_dung, JSON.stringify(q.lua_chon), q.dap_an));
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  return json({ id, so_cau: questions.length });
});

on('GET', '/api/admin/banks/:id', async (req, env, p) => {
  requireAdmin(await auth(req, env));
  const b = await env.DB.prepare('SELECT * FROM bo_de WHERE id = ?').bind(p.id).first();
  if (!b) throw new HttpError(404, 'Không tìm thấy bộ đề');
  const q = await env.DB.prepare('SELECT * FROM cau_hoi WHERE bo_de_id = ? ORDER BY stt').bind(p.id).all();
  return json({ ...b, cau_hoi: q.results.map((x) => ({ ...x, lua_chon: parseJ(x.lua_chon, []) })) });
});

on('GET', '/api/admin/banks/:id/file', async (req, env, p) => {
  requireAdmin(await auth(req, env));
  const b = await env.DB.prepare('SELECT * FROM bo_de WHERE id = ?').bind(p.id).first();
  if (!b?.file_key || !env.FILES) throw new HttpError(404, 'Không có file gốc');
  const obj = await env.FILES.get(b.file_key);
  if (!obj) throw new HttpError(404, 'File gốc không còn trên kho lưu trữ');
  return new Response(obj.body, { headers: { 'content-type': obj.httpMetadata?.contentType || 'application/octet-stream' } });
});

on('PUT', '/api/admin/banks/:id', async (req, env, p) => {
  requireAdmin(await auth(req, env));
  const b = await body(req);
  await env.DB.prepare('UPDATE bo_de SET ten = COALESCE(?, ten), mo_ta = COALESCE(?, mo_ta) WHERE id = ?').bind(b.ten ?? null, b.mo_ta ?? null, p.id).run();
  return json({ ok: true });
});

on('DELETE', '/api/admin/banks/:id', async (req, env, p) => {
  requireAdmin(await auth(req, env));
  const used = await env.DB.prepare(`SELECT COUNT(*) n FROM bai_thi t, (SELECT ? AS id) b WHERE ${BANK_USED}`).bind(Number(p.id)).first();
  if (used.n > 0) throw new HttpError(400, 'Bộ đề đang được dùng cho bài thi, hãy xóa bài thi trước');
  const b = await env.DB.prepare('SELECT file_key FROM bo_de WHERE id = ?').bind(p.id).first();
  if (b?.file_key && env.FILES) await env.FILES.delete(b.file_key);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM cau_hoi WHERE bo_de_id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM bo_de WHERE id = ?').bind(p.id),
  ]);
  return json({ ok: true });
});

// ===== Quản trị: bài thi =====
on('GET', '/api/admin/exams', async (req, env) => {
  requireAdmin(await auth(req, env));
  const r = await env.DB.prepare(`SELECT t.*,
    (SELECT COUNT(*) FROM bai_lam l WHERE l.bai_thi_id = t.id AND l.trang_thai='da_nop') AS so_bai_nop
    FROM bai_thi t ORDER BY t.id DESC`).all();
  return json(await withBankNames(env, r.results));
});

// Kiểm tra và chuẩn hóa dữ liệu bài thi gửi lên
async function validateExam(env, b) {
  if (!b.ten?.trim()) throw new HttpError(400, 'Nhập tên bài thi');
  let cfg = Array.isArray(b.cau_hinh) && b.cau_hinh.length ? b.cau_hinh : [{ bo_de_id: b.bo_de_id, so_cau: b.so_cau }];
  cfg = cfg.map((c) => ({ bo_de_id: Number(c.bo_de_id), so_cau: Number(c.so_cau) }));
  if (cfg.length > MAX_BANKS) throw new HttpError(400, `Chọn tối đa ${MAX_BANKS} bộ đề`);
  if (new Set(cfg.map((c) => c.bo_de_id)).size !== cfg.length) throw new HttpError(400, 'Mỗi bộ đề chỉ chọn một lần');
  for (const c of cfg) {
    const bank = await env.DB.prepare('SELECT ten, so_cau FROM bo_de WHERE id = ?').bind(c.bo_de_id).first();
    if (!bank) throw new HttpError(400, 'Chọn bộ đề');
    if (!(Number.isInteger(c.so_cau) && c.so_cau >= 1 && c.so_cau <= bank.so_cau))
      throw new HttpError(400, `Số câu lấy từ "${bank.ten}" phải từ 1 đến ${bank.so_cau}`);
  }
  const tong = cfg.reduce((s, c) => s + c.so_cau, 0);
  const n = Number(b.so_cau);
  if (n !== tong) throw new HttpError(400, `Tổng số câu các bộ đề (${tong}) phải bằng số câu của bài thi (${n})`);
  return [
    b.ten.trim(), cfg[0].bo_de_id, n, Number(b.thoi_gian) || 30, Number(b.so_lan) || 0, b.xem_dap_an ? 1 : 0,
    b.trang_thai === 'dong' ? 'dong' : 'mo', JSON.stringify(cfg), b.dao_cau === 0 || b.dao_cau === false ? 0 : 1, b.dao_dap_an ? 1 : 0,
  ];
}

on('POST', '/api/admin/exams', async (req, env) => {
  requireAdmin(await auth(req, env));
  const b = await body(req);
  const v = await validateExam(env, b);
  const r = await env.DB.prepare('INSERT INTO bai_thi (ten, bo_de_id, so_cau, thoi_gian, so_lan, xem_dap_an, trang_thai, cau_hinh, dao_cau, dao_dap_an) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(...v).run();
  return json({ id: r.meta.last_row_id });
});

on('PUT', '/api/admin/exams/:id', async (req, env, p) => {
  requireAdmin(await auth(req, env));
  const b = await body(req);
  const v = await validateExam(env, b);
  await env.DB.prepare('UPDATE bai_thi SET ten=?, bo_de_id=?, so_cau=?, thoi_gian=?, so_lan=?, xem_dap_an=?, trang_thai=?, cau_hinh=?, dao_cau=?, dao_dap_an=? WHERE id=?')
    .bind(...v, p.id).run();
  return json({ ok: true });
});

on('DELETE', '/api/admin/exams/:id', async (req, env, p) => {
  requireAdmin(await auth(req, env));
  await env.DB.batch([
    env.DB.prepare('DELETE FROM bai_lam WHERE bai_thi_id = ?').bind(p.id),
    env.DB.prepare('DELETE FROM bai_thi WHERE id = ?').bind(p.id),
  ]);
  return json({ ok: true });
});

// ===== Quản trị: bài làm =====
on('GET', '/api/admin/attempts', async (req, env) => {
  requireAdmin(await auth(req, env));
  await autoCloseExpired(env, '', []);
  const url = new URL(req.url);
  const where = ["l.trang_thai = 'da_nop'"];
  const binds = [];
  if (url.searchParams.get('exam')) { where.push('l.bai_thi_id = ?'); binds.push(url.searchParams.get('exam')); }
  if (url.searchParams.get('unit')) { where.push('u.don_vi = ?'); binds.push(url.searchParams.get('unit')); }
  if (url.searchParams.get('user')) { where.push('l.user_id = ?'); binds.push(url.searchParams.get('user')); }
  const full = url.searchParams.get('full') === '1';
  const cols = full ? 'l.*' : 'l.id, l.bai_thi_id, l.user_id, l.ten_bai_thi, l.so_dung, l.tong_cau, l.diem, l.bat_dau, l.nop_luc';
  const r = await env.DB.prepare(`SELECT ${cols}, u.ho_ten, u.ten_dang_nhap, u.don_vi, u.chuc_vu
    FROM bai_lam l JOIN users u ON u.id = l.user_id WHERE ${where.join(' AND ')} ORDER BY u.don_vi, u.ho_ten, l.id`).bind(...binds).all();
  const rows = full ? r.results.map((x) => ({ ...x, cau_hoi: parseJ(x.cau_hoi, []), tra_loi: parseJ(x.tra_loi, {}) })) : r.results;
  return json(rows);
});

on('DELETE', '/api/admin/attempts/:id', async (req, env, p) => {
  requireAdmin(await auth(req, env));
  await env.DB.prepare('DELETE FROM bai_lam WHERE id = ?').bind(p.id).run();
  return json({ ok: true });
});

// ---------- entry ----------
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    if (!env.DB) {
      return json({ error: 'Chưa gắn cơ sở dữ liệu D1. Trên Cloudflare vào dự án > Settings > Bindings, thêm D1 database với tên biến DB, rồi triển khai lại (Retry deployment).' }, 500);
    }
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = url.pathname.match(r.re);
      if (!m) continue;
      const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      try {
        await ensureSchema(env);
        return await r.handler(req, env, params);
      } catch (e) {
        if (e instanceof HttpError) return json({ error: e.message }, e.status);
        console.error(e);
        return json({ error: 'Lỗi máy chủ: ' + e.message }, 500);
      }
    }
    return json({ error: 'Không tìm thấy API' }, 404);
  },
};
