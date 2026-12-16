import { useEffect, useRef, useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CheckCircle, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { api, fmtScore } from '../lib/api';

const toMs = (s) => Date.parse(s.replace(' ', 'T') + 'Z');

export default function ExamRoom() {
  const { examId } = useParams();
  const nav = useNavigate();
  const [att, setAtt] = useState(null);
  const [error, setError] = useState(null);
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState({});
  const [left, setLeft] = useState(null);
  const [result, setResult] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const deadline = useRef(0);
  const answersRef = useRef({});
  const submitted = useRef(false);
  const saveTimer = useRef(null);

  useEffect(() => {
    api(`/exams/${examId}/start`, { method: 'POST' })
      .then((a) => {
        const offset = Date.now() - toMs(a.server_now);
        deadline.current = toMs(a.han_nop) + offset;
        setAtt(a);
        setAnswers(a.tra_loi || {});
        answersRef.current = a.tra_loi || {};
      })
      .catch((e) => setError(e.message));
  }, [examId]);

  const submit = useCallback(async (auto = false) => {
    if (submitted.current) return;
    const n = Object.keys(answersRef.current).length;
    if (!auto && n < att.cau_hoi.length && !window.confirm(`Bạn mới trả lời ${n}/${att.cau_hoi.length} câu. Vẫn nộp bài?`)) return;
    if (!auto && n === att.cau_hoi.length && !window.confirm('Xác nhận nộp bài?')) return;
    submitted.current = true;
    setSubmitting(true);
    try {
      setResult(await api(`/attempts/${att.id}/submit`, { method: 'POST', body: { tra_loi: answersRef.current } }));
    } catch (e) {
      submitted.current = false;
      alert('Lỗi nộp bài: ' + e.message + '\nVui lòng thử lại.');
    } finally { setSubmitting(false); }
  }, [att]);

  // Đồng hồ đếm ngược
  useEffect(() => {
    if (!att) return;
    const tick = () => {
      const s = Math.max(0, Math.round((deadline.current - Date.now()) / 1000));
      setLeft(s);
      if (s === 0 && !submitted.current) submit(true);
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [att, submit]);

  // Cảnh báo khi rời trang lúc đang làm
  useEffect(() => {
    const h = (e) => { if (att && !submitted.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [att]);

  const choose = (key) => {
    const q = att.cau_hoi[idx];
    const next = { ...answersRef.current, [q.id]: key };
    answersRef.current = next;
    setAnswers(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      api(`/attempts/${att.id}/answers`, { method: 'PUT', body: { tra_loi: answersRef.current } }).catch(() => {});
    }, 800);
  };

  if (error) {
    return (
      <div className="container flex items-center justify-center" style={{ minHeight: '100vh' }}>
        <div className="glass-panel text-center">
          <h2 className="text-h3">{error}</h2>
          <button className="btn-secondary mt-4" onClick={() => nav('/')}>Về trang chủ</button>
        </div>
      </div>
    );
  }
  if (!att) return <div className="container flex items-center justify-center" style={{ minHeight: '100vh' }}>Đang tải bài thi...</div>;

  const q = att.cau_hoi[idx];
  const done = Object.keys(answers).length;
  const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  const critical = left !== null && left < 300;

  return (
    <div className="container animate-fade-in exam-room" style={{ maxWidth: 860, paddingTop: 20, paddingBottom: 40 }}>
      <div className="flex justify-between items-center mb-4" style={{ gap: 12, flexWrap: 'wrap' }}>
        <h1 className="text-h3" style={{ margin: 0 }}>{att.ten_bai_thi}</h1>
        <span className="badge badge-primary">{att.cau_hoi.length} câu — mỗi câu {fmtScore(100 / att.cau_hoi.length)} điểm</span>
      </div>
      <div className="progress-container mt-0 mb-8"><div className="progress-bar" style={{ width: `${(done / att.cau_hoi.length) * 100}%` }} /></div>

      <div className="glass-panel">
        <h3 className="text-h3 mb-4" style={{ lineHeight: 1.5 }}>Câu {idx + 1}: {q.noi_dung}</h3>
        {q.lua_chon.map((o) => (
          <button key={o.key} className={`option-btn ${answers[q.id] === o.key ? 'selected' : ''}`} onClick={() => choose(o.key)}>
            <span className="key-letter">{o.key}.</span> {o.text}
          </button>
        ))}
        <div className="flex justify-between items-center mt-8 pt-4 mobile-header-stack" style={{ borderTop: '1px solid #E2E8F0', paddingTop: 16 }}>
          <button className="btn-secondary" disabled={idx === 0} onClick={() => setIdx(idx - 1)}><ChevronLeft size={20} /> Câu trước</button>
          {idx === att.cau_hoi.length - 1 ? (
            <button className="btn-primary" style={{ background: 'var(--success)' }} disabled={submitting} onClick={() => submit(false)}>
              <CheckCircle size={20} /> {submitting ? 'Đang nộp...' : 'Nộp bài'}
            </button>
          ) : (
            <button className="btn-primary" onClick={() => setIdx(idx + 1)}>Câu tiếp <ChevronRight size={20} /></button>
          )}
        </div>
      </div>

      <div className="sticky-action-bar">
        <div className="badge badge-primary" style={{ fontSize: '1rem' }}>Đã làm: {done}/{att.cau_hoi.length}</div>
        <button className="btn-primary btn-sm" style={{ background: 'var(--success)', width: 'auto' }} disabled={submitting} onClick={() => submit(false)}>Nộp bài</button>
        <div className="flex items-center gap-2" style={{ fontWeight: 800, fontSize: '1.5rem', color: critical ? 'var(--danger)' : 'var(--primary)' }}>
          <Clock size={26} /> {left === null ? '--:--' : fmt(left)}
        </div>
      </div>

      <div className="mt-8 glass-panel">
        <h4 className="mb-4 text-muted">Bảng câu hỏi</h4>
        <div className="nav-grid">
          {att.cau_hoi.map((x, i) => (
            <button key={x.id} onClick={() => setIdx(i)} style={{
              width: 40, height: 40, borderRadius: 8,
              background: answers[x.id] ? 'var(--primary)' : '#fff', color: answers[x.id] ? '#fff' : 'var(--text-main)',
              border: i === idx ? '2px solid var(--primary-hover)' : '1px solid #CBD5E1', fontWeight: i === idx ? 700 : 400,
              boxShadow: i === idx ? '0 0 0 3px rgba(39, 93, 43,.25)' : 'none',
            }}>{i + 1}</button>
          ))}
        </div>
      </div>

      {result && (
        <div className="modal-overlay">
          <div className="modal-content">
            <CheckCircle size={64} color="var(--success)" style={{ margin: '0 auto 16px', display: 'block' }} />
            <h2 className="text-h2 mb-4">Nộp bài thành công!</h2>
            <div className="text-h1" style={{ color: 'var(--success)', marginBottom: 0 }}>{fmtScore(result.diem)}<span style={{ fontSize: '1.2rem' }}>/100</span></div>
            <p className="text-muted mb-8">Đúng {result.so_dung}/{result.tong_cau} câu</p>
            <div className="flex gap-2">
              <button className="btn-secondary" style={{ flex: 1 }} onClick={() => nav('/')}>Trang chủ</button>
              <button className="btn-primary" style={{ flex: 1 }} onClick={() => nav(`/result/${result.id}`)}>Xem chi tiết</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
