import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, FileDown, FileSpreadsheet, FileArchive, Trash2, Search } from 'lucide-react';
import { api, fmtDate, fmtScore } from '../../lib/api';
import { exportAttemptWord, exportAttemptsZip, exportUnitExcel } from '../../lib/exporters';

export default function Attempts() {
  const nav = useNavigate();
  const [exams, setExams] = useState([]);
  const [units, setUnits] = useState([]);
  const [exam, setExam] = useState('');
  const [unit, setUnit] = useState('');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  const [bestOnly, setBestOnly] = useState(true);
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    api('/admin/exams').then(setExams).catch(() => {});
    api('/units').then(setUnits).catch(() => {});
  }, []);

  const query = (full) => {
    const p = new URLSearchParams();
    if (exam) p.set('exam', exam);
    if (unit) p.set('unit', unit);
    if (full) p.set('full', '1');
    return `/admin/attempts?${p}`;
  };
  const load = () => api(query(false)).then(setRows).catch((e) => setMsg(e.message));
  useEffect(() => { load(); }, [exam, unit]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => rows.filter((r) => !q || `${r.ho_ten} ${r.ten_dang_nhap}`.toLowerCase().includes(q.toLowerCase())), [rows, q]);
  const examName = exams.find((x) => String(x.id) === exam)?.ten;

  const run = async (key, fn) => {
    setBusy(key); setMsg(null);
    try { await fn(); } catch (e) { setMsg(e.message); } finally { setBusy(null); }
  };

  const oneWord = (r) => run(`w${r.id}`, async () => exportAttemptWord(await api(`/attempts/${r.id}`)));
  const allZip = () => run('zip', async () => {
    let list = await api(query(true));
    if (q) list = list.filter((r) => shown.some((s) => s.id === r.id));
    if (!list.length) throw new Error('Không có bài làm để xuất');
    await exportAttemptsZip(list, `Bai_lam_${examName || 'tat_ca'}${unit ? '_' + unit : ''}`);
  });
  const excel = () => run('xls', async () => {
    if (!shown.length) throw new Error('Không có bài làm để xuất');
    exportUnitExcel(shown, {
      title: `KẾT QUẢ ${examName ? examName.toUpperCase() : 'THI TRẮC NGHIỆM'}`,
      bestOnly,
      fileName: `Ket_qua_${examName || 'tat_ca'}${unit ? '_' + unit : ''}`,
    });
  });
  const del = async (r) => {
    if (!window.confirm(`Xóa bài làm của ${r.ho_ten} (${fmtScore(r.diem)} điểm)? Người này sẽ được thêm 1 lượt làm.`)) return;
    try { await api(`/admin/attempts/${r.id}`, { method: 'DELETE' }); load(); } catch (e) { setMsg(e.message); }
  };

  const avg = shown.length ? shown.reduce((s, r) => s + r.diem, 0) / shown.length : 0;

  return (
    <>
      {msg && <div className="alert alert-error">{msg}</div>}
      <div className="toolbar">
        <div className="left">
          <select className="input-field input-sm" value={exam} onChange={(e) => setExam(e.target.value)}>
            <option value="">Tất cả bài thi</option>{exams.map((x) => <option key={x.id} value={x.id}>{x.ten}</option>)}
          </select>
          <select className="input-field input-sm" value={unit} onChange={(e) => setUnit(e.target.value)}>
            <option value="">Tất cả đơn vị</option>{units.map((u) => <option key={u}>{u}</option>)}
          </select>
          <div style={{ position: 'relative' }}>
            <Search size={16} style={{ position: 'absolute', left: 10, top: 12, color: '#94A3B8' }} />
            <input className="input-field input-sm" style={{ paddingLeft: 32 }} placeholder="Tìm người thi..." value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        <div className="right">
          <label className="check" style={{ margin: 0 }}><input type="checkbox" checked={bestOnly} onChange={(e) => setBestOnly(e.target.checked)} /> Excel: chỉ lấy điểm cao nhất</label>
          <button className="btn-secondary btn-sm" disabled={!!busy} onClick={excel}><FileSpreadsheet size={15} /> {busy === 'xls' ? 'Đang xuất...' : 'Excel theo đơn vị'}</button>
          <button className="btn-secondary btn-sm" disabled={!!busy} onClick={allZip}><FileArchive size={15} /> {busy === 'zip' ? 'Đang tạo...' : 'Word tất cả (ZIP)'}</button>
        </div>
      </div>
      <p className="muted-sm mb-4">{shown.length} bài làm — điểm trung bình {fmtScore(avg)}</p>
      <div className="glass-panel" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-container">
          <table className="data">
            <thead><tr><th>Họ và tên</th><th>Đơn vị</th><th>Bài thi</th><th>Đúng</th><th>Điểm</th><th>Nộp lúc</th><th></th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id}>
                  <td data-label="Họ tên"><b>{r.ho_ten}</b><div className="muted-sm">{r.ten_dang_nhap}</div></td>
                  <td data-label="Đơn vị">{r.don_vi}</td>
                  <td data-label="Bài thi">{r.ten_bai_thi}</td>
                  <td data-label="Đúng">{r.so_dung}/{r.tong_cau}</td>
                  <td data-label="Điểm"><b>{fmtScore(r.diem)}</b></td>
                  <td data-label="Nộp lúc" className="muted-sm">{fmtDate(r.nop_luc)}</td>
                  <td className="actions">
                    <button className="btn-secondary btn-sm" title="Xem" onClick={() => nav(`/result/${r.id}`)}><Eye size={14} /></button>
                    <button className="btn-secondary btn-sm" title="Xuất Word" disabled={!!busy} onClick={() => oneWord(r)}><FileDown size={14} /></button>
                    <button className="btn-danger btn-sm" title="Xóa" onClick={() => del(r)}><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!shown.length && <div className="empty">Chưa có bài làm.</div>}
        </div>
      </div>
    </>
  );
}
