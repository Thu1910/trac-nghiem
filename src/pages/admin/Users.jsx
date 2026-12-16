import { useEffect, useMemo, useRef, useState } from 'react';
import { UserPlus, Pencil, Trash2, FileUp, Download, Search } from 'lucide-react';
import * as XLSX from 'xlsx';
import { api, fmtDate } from '../../lib/api';
import Modal from '../../components/Modal';

const EMPTY = { ho_ten: '', ten_dang_nhap: '', mat_khau: '', don_vi: '', chuc_vu: '', role: 'user', khoa: 0 };

function UserForm({ user, units, onClose, onSaved }) {
  const isNew = !user.id;
  const [f, setF] = useState({ ...EMPTY, ...user, mat_khau: '' });
  const [err, setErr] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? (e.target.checked ? 1 : 0) : e.target.value });
  const save = async (e) => {
    e.preventDefault();
    try {
      if (isNew) {
        const r = await api('/admin/users', { method: 'POST', body: { ...f, mat_khau: f.mat_khau || '123456' } });
        if (r.errors.length) throw new Error(r.errors.join('; '));
      } else await api(`/admin/users/${user.id}`, { method: 'PUT', body: f });
      onSaved();
    } catch (er) { setErr(er.message); }
  };
  return (
    <Modal title={isNew ? 'Thêm người dùng' : `Sửa: ${user.ho_ten}`} onClose={onClose}>
      {err && <div className="alert alert-error">{err}</div>}
      <form onSubmit={save}>
        <div className="form-grid">
          <label className="field">Họ và tên<input className="input-field" value={f.ho_ten} onChange={set('ho_ten')} required /></label>
          <label className="field">Tên đăng nhập<input className="input-field" value={f.ten_dang_nhap} onChange={set('ten_dang_nhap')} required disabled={!isNew} /></label>
          <label className="field">Đơn vị<input className="input-field" list="unit-list" value={f.don_vi} onChange={set('don_vi')} /></label>
          <label className="field">Chức vụ<input className="input-field" value={f.chuc_vu} onChange={set('chuc_vu')} /></label>
          <label className="field">{isNew ? 'Mật khẩu (để trống = 123456)' : 'Đặt lại mật khẩu (để trống = giữ nguyên)'}
            <input className="input-field" type="text" value={f.mat_khau} onChange={set('mat_khau')} autoComplete="new-password" /></label>
          <label className="field">Quyền
            <select className="input-field" value={f.role} onChange={set('role')}><option value="user">Người thi</option><option value="admin">Quản trị viên</option></select></label>
        </div>
        <datalist id="unit-list">{units.map((u) => <option key={u} value={u} />)}</datalist>
        {!isNew && <label className="check"><input type="checkbox" checked={!!f.khoa} onChange={set('khoa')} /> Khóa tài khoản</label>}
        <div className="modal-foot"><button type="button" className="btn-secondary" onClick={onClose}>Hủy</button><button className="btn-primary">Lưu</button></div>
      </form>
    </Modal>
  );
}

export default function Users() {
  const [rows, setRows] = useState([]);
  const [q, setQ] = useState('');
  const [unit, setUnit] = useState('');
  const [edit, setEdit] = useState(null);
  const [msg, setMsg] = useState(null);
  const fileRef = useRef();

  const load = () => api('/admin/users').then(setRows).catch((e) => setMsg({ err: e.message }));
  useEffect(() => { load(); }, []);

  const units = useMemo(() => [...new Set(rows.map((r) => r.don_vi).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi')), [rows]);
  const shown = rows.filter((r) => (!unit || r.don_vi === unit) &&
    (!q || `${r.ho_ten} ${r.ten_dang_nhap} ${r.don_vi}`.toLowerCase().includes(q.toLowerCase())));

  const del = async (u) => {
    if (!window.confirm(`Xóa người dùng "${u.ho_ten}" và toàn bộ ${u.so_bai} bài làm của họ? Không thể hoàn tác.`)) return;
    try { await api(`/admin/users/${u.id}`, { method: 'DELETE' }); load(); } catch (e) { setMsg({ err: e.message }); }
  };

  const sampleExcel = () => {
    const ws = XLSX.utils.aoa_to_sheet([['Họ và tên', 'Tên đăng nhập', 'Mật khẩu', 'Đơn vị', 'Chức vụ'], ['Nguyễn Văn A', 'nguyenvana', '123456', 'Phòng Tổ chức', 'Nhân viên']]);
    ws['!cols'] = [{ wch: 24 }, { wch: 16 }, { wch: 12 }, { wch: 24 }, { wch: 16 }];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Nguoi dung');
    XLSX.writeFile(wb, 'Mau_danh_sach_nguoi_dung.xlsx');
  };

  const importExcel = async (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const wb = XLSX.read(await file.arrayBuffer());
      const data = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' }).slice(1)
        .filter((r) => r[0] && r[1])
        .map((r) => ({ ho_ten: String(r[0]), ten_dang_nhap: String(r[1]), mat_khau: String(r[2] || '123456'), don_vi: String(r[3] || ''), chuc_vu: String(r[4] || '') }));
      if (!data.length) throw new Error('File không có dòng dữ liệu nào');
      const r = await api('/admin/users', { method: 'POST', body: data });
      setMsg(r.errors.length ? { err: `Đã thêm ${r.created} người. Lỗi: ${r.errors.join('; ')}` } : { ok: `Đã thêm ${r.created} người dùng.` });
      load();
    } catch (er) { setMsg({ err: er.message }); }
  };

  return (
    <>
      {msg?.err && <div className="alert alert-error">{msg.err}</div>}
      {msg?.ok && <div className="alert alert-ok">{msg.ok}</div>}
      <div className="toolbar">
        <div className="left">
          <div style={{ position: 'relative' }}>
            <Search size={16} style={{ position: 'absolute', left: 10, top: 12, color: '#94A3B8' }} />
            <input className="input-field input-sm" style={{ paddingLeft: 32 }} placeholder="Tìm tên, tài khoản..." value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className="input-field input-sm" value={unit} onChange={(e) => setUnit(e.target.value)}>
            <option value="">Tất cả đơn vị</option>{units.map((u) => <option key={u}>{u}</option>)}
          </select>
          <span className="muted-sm">{shown.length} người</span>
        </div>
        <div className="right">
          <button className="btn-secondary btn-sm" onClick={sampleExcel}><Download size={15} /> Mẫu Excel</button>
          <button className="btn-secondary btn-sm" onClick={() => fileRef.current.click()}><FileUp size={15} /> Nhập từ Excel</button>
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={importExcel} />
          <button className="btn-primary btn-sm" onClick={() => setEdit({})}><UserPlus size={15} /> Thêm</button>
        </div>
      </div>
      <div className="glass-panel" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-container">
          <table className="data">
            <thead><tr><th>Họ và tên</th><th>Tài khoản</th><th>Đơn vị</th><th>Chức vụ</th><th>Quyền</th><th>Số bài</th><th>Ngày tạo</th><th></th></tr></thead>
            <tbody>
              {shown.map((u) => (
                <tr key={u.id} style={u.khoa ? { opacity: 0.5 } : null}>
                  <td data-label="Họ tên"><b>{u.ho_ten}</b></td>
                  <td data-label="Tài khoản">{u.ten_dang_nhap}</td>
                  <td data-label="Đơn vị">{u.don_vi}</td>
                  <td data-label="Chức vụ">{u.chuc_vu}</td>
                  <td data-label="Quyền">{u.role === 'admin' ? <span className="badge badge-primary">Quản trị</span> : 'Người thi'}{u.khoa ? <span className="badge badge-danger" style={{ marginLeft: 4 }}>Khóa</span> : null}</td>
                  <td data-label="Số bài">{u.so_bai}</td>
                  <td data-label="Ngày tạo" className="muted-sm">{fmtDate(u.created_at)}</td>
                  <td className="actions">
                    <button className="btn-secondary btn-sm" onClick={() => setEdit(u)}><Pencil size={14} /></button>
                    <button className="btn-danger btn-sm" onClick={() => del(u)}><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!shown.length && <div className="empty">Không có người dùng.</div>}
        </div>
      </div>
      {edit && <UserForm user={edit} units={units} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </>
  );
}
