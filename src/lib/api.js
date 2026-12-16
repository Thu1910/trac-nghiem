// Gọi API của Worker, tự gắn token đăng nhập
const KEY = 'ttn_session';

export function getSession() {
  try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; }
}
export function saveSession(s) {
  if (s) localStorage.setItem(KEY, JSON.stringify(s));
  else localStorage.removeItem(KEY);
}

export async function api(path, { method = 'GET', body, raw } = {}) {
  const s = getSession();
  const headers = {};
  if (s?.token) headers.Authorization = `Bearer ${s.token}`;
  let payload = body;
  if (body && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`/api${path}`, { method, headers, body: payload });
  if (res.status === 401 && s) {
    saveSession(null);
    window.location.href = '/';
    throw new Error('Phiên đăng nhập đã hết hạn');
  }
  if (raw) {
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Lỗi tải file');
    return res;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Lỗi ${res.status}`);
  return data;
}

export const fmtDate = (s) => {
  if (!s) return '';
  const d = new Date(s.replace(' ', 'T') + 'Z');
  return d.toLocaleString('vi-VN', { hour12: false });
};
export const fmtScore = (n) => (Math.round(Number(n || 0) * 100) / 100).toLocaleString('vi-VN');
