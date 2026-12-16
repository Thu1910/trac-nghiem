import { useEffect, useState } from 'react';
import { Trophy, Timer } from 'lucide-react';
import { api, fmtScore } from '../lib/api';

export const fmtDuration = (s) => {
  s = Math.max(0, Number(s) || 0);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};

// Top 10: mỗi người lấy lượt tốt nhất; xếp theo điểm giảm dần, cùng điểm thì thời gian làm ít hơn xếp trên
export default function Leaderboard({ meName }) {
  const [data, setData] = useState(null);
  const [exam, setExam] = useState('');

  useEffect(() => {
    api(`/leaderboard${exam ? `?exam=${exam}` : ''}`).then(setData).catch(() => setData({ exams: [], top: [] }));
  }, [exam]);

  return (
    <div className="glass-panel lb">
      <div className="lb-head">
        <div className="section-title" style={{ margin: 0 }}><span className="ico" style={{ background: '#FEF3C7', color: '#D97706' }}><Trophy size={18} /></span> Top 10 điểm cao</div>
        {data?.exams?.length > 1 && (
          <select className="input-field input-sm" style={{ maxWidth: 200 }} value={exam || data.exam_id || ''} onChange={(e) => setExam(e.target.value)}>
            {data.exams.map((x) => <option key={x.id} value={x.id}>{x.ten}</option>)}
          </select>
        )}
      </div>
      {data?.exams?.length === 1 && <p className="muted-sm" style={{ marginBottom: 10 }}>{data.exams[0].ten}</p>}
      {!data ? <p className="muted-sm">Đang tải...</p> : !data.top.length ? (
        <div className="empty" style={{ padding: 24 }}>Chưa có ai nộp bài.</div>
      ) : (
        data.top.map((r, i) => (
          <div key={r.id} className={`lb-item ${i < 3 ? `r${i + 1}` : ''} ${meName && r.ho_ten === meName ? 'me' : ''}`}>
            <div className="lb-rank">{i + 1}</div>
            <div style={{ minWidth: 0 }}>
              <div className="lb-name">{r.ho_ten}</div>
              <div className="lb-unit">{r.don_vi || '—'}</div>
            </div>
            <div className="lb-score">
              <div className="s">{fmtScore(r.diem)}</div>
              <div className="t"><Timer size={12} /> {fmtDuration(r.giay)}</div>
            </div>
          </div>
        ))
      )}
      <p className="muted-sm" style={{ marginTop: 10 }}>Cùng điểm: ai làm bài nhanh hơn xếp trên.</p>
    </div>
  );
}
