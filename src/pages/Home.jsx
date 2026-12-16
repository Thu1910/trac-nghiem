import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Clock, ListChecks, Repeat, Play, RotateCcw, Eye, FileText, History, Users } from 'lucide-react';
import { api, fmtDate, fmtScore } from '../lib/api';
import Leaderboard from '../components/Leaderboard';

export default function Home({ session }) {
  const nav = useNavigate();
  const [exams, setExams] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    Promise.all([api('/exams'), api('/attempts/mine')])
      .then(([e, h]) => { setExams(e); setHistory(h); })
      .catch((er) => setError(er.message));
  }, []);

  const start = (ex) => {
    if (!ex.dang_lam_id && !window.confirm(`Bắt đầu "${ex.ten}"?\n${ex.so_cau} câu — ${ex.thoi_gian} phút. Đồng hồ sẽ chạy ngay khi bắt đầu.`)) return;
    nav(`/exam/${ex.id}`);
  };

  return (
    <div className="container animate-fade-in">
      <div className="hero">
        <h1>Xin chào, {session.user.ho_ten} 👋</h1>
        <p>{session.user.don_vi ? `${session.user.don_vi} — ` : ''}Chúc bạn làm bài thật tốt!</p>
        <div className="hero-stats">
          <div className="hero-stat"><div className="v">{exams?.length ?? '–'}</div><div className="k">Bài thi đang mở</div></div>
          <div className="hero-stat"><div className="v">{history.length}</div><div className="k">Lượt đã làm</div></div>
          <div className="hero-stat"><div className="v">{history.length ? fmtScore(Math.max(...history.map((h) => h.diem))) : '–'}</div><div className="k">Điểm cao nhất</div></div>
        </div>
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="home-grid">
      <div>
      <div className="section-title"><span className="ico"><FileText size={18} /></span> Bài thi đang mở</div>
      {exams === null ? <p className="text-muted">Đang tải...</p> : exams.length === 0 ? (
        <div className="glass-panel empty">Hiện chưa có bài thi nào được mở.</div>
      ) : (
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 16 }}>
          {exams.map((ex) => {
            const out = ex.so_lan > 0 && ex.da_lam >= ex.so_lan && !ex.dang_lam_id;
            return (
              <div key={ex.id} className="glass-panel exam-card" style={{ padding: 22 }}>
                <h3>{ex.ten}</h3>
                <div className="exam-meta">
                  <span><ListChecks size={15} /> {ex.so_cau} câu</span>
                  <span><Clock size={15} /> {ex.thoi_gian} phút</span>
                  <span title="Số người đã nộp bài"><Users size={15} /> {ex.so_nguoi_thi || 0} người dự thi</span>
                  <span><Repeat size={15} /> {ex.so_lan > 0 ? `${ex.da_lam}/${ex.so_lan} lần` : `${ex.da_lam} lần (không giới hạn)`}</span>
                </div>
                {ex.diem_cao_nhat != null && <div><span className="badge badge-success">Điểm cao nhất: {fmtScore(ex.diem_cao_nhat)}/100</span></div>}
                <div style={{ marginTop: 'auto' }}>
                  {ex.dang_lam_id ? (
                    <button className="btn-primary" style={{ width: '100%' }} onClick={() => start(ex)}><RotateCcw size={18} /> Tiếp tục làm bài</button>
                  ) : (
                    <button className="btn-primary" style={{ width: '100%' }} disabled={out} onClick={() => start(ex)}><Play size={18} /> {out ? 'Đã hết lượt làm' : 'Bắt đầu làm bài'}</button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="section-title mt-8"><span className="ico"><History size={18} /></span> Lịch sử làm bài</div>
      <div className="glass-panel" style={{ padding: 0, overflow: 'hidden' }}>
        {history.length === 0 ? <div className="empty">Bạn chưa làm bài nào.</div> : (
          <div className="table-container">
            <table className="data">
              <thead><tr><th>Bài thi</th><th>Nộp lúc</th><th>Số câu đúng</th><th>Điểm</th><th></th></tr></thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td data-label="Bài thi">{h.ten_bai_thi}</td>
                    <td data-label="Nộp lúc">{fmtDate(h.nop_luc)}</td>
                    <td data-label="Số câu đúng">{h.so_dung}/{h.tong_cau}</td>
                    <td data-label="Điểm"><b>{fmtScore(h.diem)}</b></td>
                    <td className="actions"><button className="btn-secondary btn-sm" onClick={() => nav(`/result/${h.id}`)}><Eye size={15} /> Xem</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </div>
      <Leaderboard meName={session.user.ho_ten} />
      </div>
    </div>
  );
}
