import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, FileDown, CheckCircle, XCircle } from 'lucide-react';
import { api, fmtDate, fmtScore } from '../lib/api';

export default function Result() {
  const { id } = useParams();
  const nav = useNavigate();
  const [a, setA] = useState(null);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('all');

  useEffect(() => { api(`/attempts/${id}`).then(setA).catch((e) => setError(e.message)); }, [id]);

  if (error) return <div className="container"><div className="alert alert-error">{error}</div></div>;
  if (!a) return <div className="container">Đang tải...</div>;

  const list = a.cau_hoi.map((q, i) => ({ ...q, i, chosen: a.tra_loi[q.id] }))
    .filter((q) => filter === 'all' || (a.xem_dap_an && q.chosen !== q.dap_an));

  return (
    <div className="container animate-fade-in" style={{ maxWidth: 860 }}>
      <div className="flex justify-between items-center mb-4" style={{ flexWrap: 'wrap', gap: 10 }}>
        <button className="btn-ghost" onClick={() => nav(-1)}><ArrowLeft size={18} /> Quay lại</button>
        {a.xem_dap_an && <button className="btn-outline-primary btn-sm" onClick={() => import('../lib/exporters').then((m) => m.exportAttemptWord(a))}><FileDown size={16} />&nbsp;Tải bài làm (Word)</button>}
      </div>

      <div className="glass-panel text-center mb-8">
        <h1 className="text-h3">{a.ten_bai_thi}</h1>
        <p className="text-muted">{a.ho_ten} — {a.don_vi} — nộp lúc {fmtDate(a.nop_luc)}</p>
        <div className="text-h1 mt-4" style={{ color: a.diem >= 50 ? 'var(--success)' : 'var(--danger)', marginBottom: 0 }}>{fmtScore(a.diem)}<span style={{ fontSize: '1.2rem' }}>/100</span></div>
        <p className="text-muted">Đúng {a.so_dung}/{a.tong_cau} câu</p>
      </div>

      {!a.xem_dap_an ? (
        <div className="alert alert-info">Bài thi này không công bố đáp án chi tiết.</div>
      ) : (
        <div className="glass-panel">
          <div className="flex gap-2 mb-4">
            <button className={`tab ${filter === 'all' ? 'active' : ''}`} onClick={() => setFilter('all')}>Tất cả</button>
            <button className={`tab ${filter === 'wrong' ? 'active' : ''}`} onClick={() => setFilter('wrong')}>Câu sai / bỏ trống ({a.tong_cau - a.so_dung})</button>
          </div>
          {list.map((q) => (
            <div key={q.id} className="result-q">
              <div style={{ fontWeight: 600, display: 'flex', gap: 8 }}>
                {q.chosen === q.dap_an ? <CheckCircle size={20} color="var(--success)" style={{ flexShrink: 0 }} /> : <XCircle size={20} color="var(--danger)" style={{ flexShrink: 0 }} />}
                <span>Câu {q.i + 1}: {q.noi_dung} {!q.chosen && <em className="muted-sm">(không trả lời)</em>}</span>
              </div>
              {q.lua_chon.map((o) => (
                <div key={o.key} className={`result-opt ${o.key === q.dap_an ? 'correct' : o.key === q.chosen ? 'wrong' : ''}`}>
                  <b>{o.key}.</b> {o.text} {o.key === q.chosen && <em>— bạn chọn</em>}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
