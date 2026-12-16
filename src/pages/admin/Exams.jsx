import { useEffect, useState } from 'react';
import { PlusCircle, Pencil, Trash2, Lock, Unlock, Shuffle, ListOrdered } from 'lucide-react';
import { api, fmtDate, fmtScore } from '../../lib/api';
import Modal from '../../components/Modal';

const MAX_BANKS = 5;

function ExamForm({ exam, banks, onClose, onSaved }) {
  const init = exam.cau_hinh?.length
    ? exam.cau_hinh.map((c) => ({ bo_de_id: String(c.bo_de_id), so_cau: String(c.so_cau) }))
    : [{ bo_de_id: String(exam.bo_de_id || banks[0]?.id || ''), so_cau: String(exam.so_cau || '') }];
  const [f, setF] = useState({
    ten: exam.ten || '', so_cau: exam.so_cau ? String(exam.so_cau) : '', thoi_gian: exam.thoi_gian ?? 30, so_lan: exam.so_lan ?? 1,
    xem_dap_an: exam.xem_dap_an ?? 1, trang_thai: exam.trang_thai || 'mo', dao_cau: exam.dao_cau ?? 1, dao_dap_an: exam.dao_dap_an ?? 0,
  });
  const [rows, setRows] = useState(init);
  const [err, setErr] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? (e.target.checked ? 1 : 0) : e.target.value });
  const bankOf = (id) => banks.find((b) => String(b.id) === String(id));

  const n = Number(f.so_cau) || 0;
  const tong = rows.reduce((s, r) => s + (Number(r.so_cau) || 0), 0);
  const maxTong = rows.reduce((s, r) => s + (bankOf(r.bo_de_id)?.so_cau || 0), 0);
  const ok = n > 0 && tong === n;

  // Một bộ đề: số câu của bộ đề luôn bằng số câu bài thi
  const setTotal = (e) => {
    const v = e.target.value;
    setF({ ...f, so_cau: v });
    if (rows.length === 1) setRows([{ ...rows[0], so_cau: v }]);
  };
  const setRow = (i, k, v) => {
    const next = rows.map((r, j) => (j === i ? { ...r, [k]: v } : r));
    setRows(next);
    if (next.length === 1 && k === 'so_cau') setF({ ...f, so_cau: v });
  };
  const used = new Set(rows.map((r) => String(r.bo_de_id)));
  const addRow = () => {
    const free = banks.find((b) => !used.has(String(b.id)));
    if (free) setRows([...rows, { bo_de_id: String(free.id), so_cau: '' }]);
  };
  const delRow = (i) => {
    const next = rows.filter((_, j) => j !== i);
    setRows(next);
    if (next.length === 1) setF({ ...f, so_cau: next[0].so_cau });
  };
  // Chia đều số câu bài thi cho các bộ đề (không vượt quá số câu của từng bộ đề)
  const split = () => {
    let left = n;
    const caps = rows.map((r) => bankOf(r.bo_de_id)?.so_cau || 0);
    const out = rows.map(() => 0);
    while (left > 0 && out.some((x, i) => x < caps[i])) {
      for (let i = 0; i < rows.length && left > 0; i++) if (out[i] < caps[i]) { out[i]++; left--; }
    }
    setRows(rows.map((r, i) => ({ ...r, so_cau: String(out[i]) })));
  };

  const save = async (e) => {
    e.preventDefault();
    if (!ok) return setErr(`Tổng số câu các bộ đề (${tong}) phải bằng số câu của bài thi (${n})`);
    try {
      const body = { ...f, so_cau: n, bo_de_id: Number(rows[0].bo_de_id), cau_hinh: rows.map((r) => ({ bo_de_id: Number(r.bo_de_id), so_cau: Number(r.so_cau) })) };
      await api(exam.id ? `/admin/exams/${exam.id}` : '/admin/exams', { method: exam.id ? 'PUT' : 'POST', body });
      onSaved();
    } catch (er) { setErr(er.message); }
  };
  return (
    <Modal title={exam.id ? 'Sửa bài thi' : 'Tạo bài thi'} onClose={onClose}>
      {err && <div className="alert alert-error">{err}</div>}
      {!banks.length ? <div className="alert alert-info">Chưa có bộ đề. Hãy upload bộ đề trước.</div> : (
        <form onSubmit={save}>
          <label className="field">Tên bài thi<input className="input-field" value={f.ten} onChange={set('ten')} required placeholder="VD: Kiểm tra Nghị quyết ... đợt 1" /></label>
          <div className="form-grid">
            <label className="field">Số câu của bài thi (tối đa {maxTong})
              <input className="input-field" type="number" min={1} max={maxTong} value={f.so_cau} onChange={setTotal} required /></label>
            <label className="field">Thời gian (phút)<input className="input-field" type="number" min={1} value={f.thoi_gian} onChange={set('thoi_gian')} required /></label>
          </div>

          <div className="bank-pick">
            <div className="bank-pick-head">
              <b>Bộ đề ({rows.length}/{MAX_BANKS})</b>
              <span className={`bank-sum ${ok ? 'ok' : 'bad'}`}>Đã phân bổ {tong}/{n || 0} câu</span>
            </div>
            {rows.map((r, i) => {
              const b = bankOf(r.bo_de_id);
              return (
                <div className="bank-row" key={i}>
                  <select className="input-field" value={r.bo_de_id} onChange={(e) => setRow(i, 'bo_de_id', e.target.value)}>
                    {banks.filter((x) => String(x.id) === String(r.bo_de_id) || !used.has(String(x.id))).map((x) => <option key={x.id} value={x.id}>{x.ten} ({x.so_cau} câu)</option>)}
                  </select>
                  <input className="input-field" type="number" min={1} max={b?.so_cau} value={r.so_cau} placeholder="Số câu"
                    onChange={(e) => setRow(i, 'so_cau', e.target.value)} required title={`Tối đa ${b?.so_cau || 0} câu`} />
                  {rows.length > 1 && <button type="button" className="btn-danger btn-sm" title="Bỏ bộ đề này" onClick={() => delRow(i)}><Trash2 size={14} /></button>}
                </div>
              );
            })}
            <div className="bank-pick-foot">
              {rows.length < MAX_BANKS && rows.length < banks.length && (
                <button type="button" className="btn-secondary btn-sm" onClick={addRow}><PlusCircle size={14} /> Thêm bộ đề</button>
              )}
              {rows.length > 1 && n > 0 && <button type="button" className="btn-secondary btn-sm" onClick={split}><Shuffle size={14} /> Chia đều {n} câu</button>}
            </div>
          </div>

          <div className="form-grid">
            <label className="field">Số lần được làm (0 = không giới hạn)<input className="input-field" type="number" min={0} value={f.so_lan} onChange={set('so_lan')} /></label>
            <label className="field">Trạng thái
              <select className="input-field" value={f.trang_thai} onChange={set('trang_thai')}><option value="mo">Mở — người thi thấy và làm được</option><option value="dong">Đóng</option></select></label>
          </div>
          <label className="check"><input type="checkbox" checked={!!f.dao_cau} onChange={set('dao_cau')} /> Đảo thứ tự câu hỏi (mỗi người một thứ tự khác nhau)</label>
          <label className="check"><input type="checkbox" checked={!!f.dao_dap_an} onChange={set('dao_dap_an')} /> Đảo thứ tự lựa chọn A, B, C... trong từng câu</label>
          {!!f.dao_dap_an && <div className="alert alert-info" style={{ fontSize: '.85rem' }}>Lưu ý: câu có lựa chọn kiểu “Cả A và B đều đúng” sẽ không còn chính xác khi đảo, nên tắt mục này nếu bộ đề có dạng câu đó.</div>}
          <label className="check"><input type="checkbox" checked={!!f.xem_dap_an} onChange={set('xem_dap_an')} /> Cho người thi xem đáp án chi tiết sau khi nộp</label>
          {n > 0 && <div className="alert alert-info">Mỗi người nhận ngẫu nhiên {rows.map((r) => `${Number(r.so_cau) || 0} câu từ “${bankOf(r.bo_de_id)?.ten || ''}”`).join(' + ')}. Mỗi câu đúng = <b>{fmtScore(100 / n)}</b> điểm (thang 100).</div>}
          <div className="modal-foot"><button type="button" className="btn-secondary" onClick={onClose}>Hủy</button><button className="btn-primary" disabled={!ok}>Lưu</button></div>
        </form>
      )}
    </Modal>
  );
}

export default function Exams() {
  const [rows, setRows] = useState([]);
  const [banks, setBanks] = useState([]);
  const [edit, setEdit] = useState(null);
  const [msg, setMsg] = useState(null);

  const load = () => Promise.all([api('/admin/exams'), api('/admin/banks')]).then(([e, b]) => { setRows(e); setBanks(b); }).catch((e) => setMsg(e.message));
  useEffect(() => { load(); }, []);

  const toggle = async (x) => {
    try { await api(`/admin/exams/${x.id}`, { method: 'PUT', body: { ...x, trang_thai: x.trang_thai === 'mo' ? 'dong' : 'mo' } }); load(); }
    catch (e) { setMsg(e.message); }
  };
  const del = async (x) => {
    if (!window.confirm(`Xóa bài thi "${x.ten}" và ${x.so_bai_nop} bài làm đã nộp? Không thể hoàn tác.`)) return;
    try { await api(`/admin/exams/${x.id}`, { method: 'DELETE' }); load(); } catch (e) { setMsg(e.message); }
  };

  return (
    <>
      {msg && <div className="alert alert-error">{msg}</div>}
      <div className="toolbar">
        <span className="muted-sm">{rows.length} bài thi</span>
        <button className="btn-primary btn-sm" onClick={() => setEdit({})}><PlusCircle size={15} /> Tạo bài thi</button>
      </div>
      <div className="glass-panel" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="table-container">
          <table className="data">
            <thead><tr><th>Bài thi</th><th>Bộ đề</th><th>Số câu</th><th>Thời gian</th><th>Số lần</th><th>Đã nộp</th><th>Trạng thái</th><th></th></tr></thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.id}>
                  <td data-label="Bài thi"><b>{x.ten}</b><div className="muted-sm">{fmtDate(x.created_at)}</div></td>
                  <td data-label="Bộ đề">
                    {x.cau_hinh.map((c) => <div key={c.bo_de_id}>{c.ten} <span className="muted-sm">({c.so_cau}/{c.so_cau_bo_de} câu)</span></div>)}
                    <div className="exam-flags">
                      {!!x.dao_cau && <span title="Đảo thứ tự câu hỏi"><ListOrdered size={12} /> Đảo câu</span>}
                      {!!x.dao_dap_an && <span title="Đảo thứ tự lựa chọn"><Shuffle size={12} /> Đảo lựa chọn</span>}
                    </div>
                  </td>
                  <td data-label="Số câu">{x.so_cau}</td>
                  <td data-label="Thời gian">{x.thoi_gian} phút</td>
                  <td data-label="Số lần">{x.so_lan || '∞'}</td>
                  <td data-label="Đã nộp">{x.so_bai_nop}</td>
                  <td data-label="Trạng thái">{x.trang_thai === 'mo' ? <span className="badge badge-success">Đang mở</span> : <span className="badge badge-danger">Đóng</span>}</td>
                  <td className="actions">
                    <button className="btn-secondary btn-sm" title={x.trang_thai === 'mo' ? 'Đóng' : 'Mở'} onClick={() => toggle(x)}>{x.trang_thai === 'mo' ? <Lock size={14} /> : <Unlock size={14} />}</button>
                    <button className="btn-secondary btn-sm" title="Sửa" onClick={() => setEdit(x)}><Pencil size={14} /></button>
                    <button className="btn-danger btn-sm" title="Xóa" onClick={() => del(x)}><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <div className="empty">Chưa có bài thi nào.</div>}
        </div>
      </div>
      {edit && <ExamForm exam={edit} banks={banks} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </>
  );
}
