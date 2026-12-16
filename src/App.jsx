import { BrowserRouter, Routes, Route, Navigate, Link, useNavigate } from 'react-router-dom';
import { useState, lazy, Suspense } from 'react';
import { ClipboardCheck, LogOut, KeyRound, Shield, Home as HomeIcon } from 'lucide-react';
import { getSession, saveSession, api } from './lib/api';
import Login from './pages/Login';
import Home from './pages/Home';
import ExamRoom from './pages/ExamRoom';
import Result from './pages/Result';
import Modal from './components/Modal';
import InstallButton from './components/InstallButton';

const Admin = lazy(() => import('./pages/admin/Admin'));

function ChangePassword({ onClose }) {
  const [f, setF] = useState({ mat_khau_cu: '', mat_khau_moi: '', nhap_lai: '' });
  const [msg, setMsg] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    if (f.mat_khau_moi !== f.nhap_lai) return setMsg({ err: 'Mật khẩu nhập lại không khớp' });
    try {
      await api('/me/password', { method: 'POST', body: f });
      setMsg({ ok: 'Đã đổi mật khẩu' });
      setTimeout(onClose, 800);
    } catch (er) { setMsg({ err: er.message }); }
  };
  return (
    <Modal title="Đổi mật khẩu" onClose={onClose}>
      {msg?.err && <div className="alert alert-error">{msg.err}</div>}
      {msg?.ok && <div className="alert alert-ok">{msg.ok}</div>}
      <form onSubmit={submit}>
        {[['mat_khau_cu', 'Mật khẩu hiện tại'], ['mat_khau_moi', 'Mật khẩu mới (≥ 6 ký tự)'], ['nhap_lai', 'Nhập lại mật khẩu mới']].map(([k, l]) => (
          <label key={k} className="field">{l}
            <input type="password" className="input-field" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} required />
          </label>
        ))}
        <div className="modal-foot"><button type="button" className="btn-secondary" onClick={onClose}>Hủy</button><button className="btn-primary">Lưu</button></div>
      </form>
    </Modal>
  );
}

function Layout({ session, setSession, children }) {
  const nav = useNavigate();
  const [pw, setPw] = useState(false);
  const u = session.user;
  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand"><span className="brand-logo"><ClipboardCheck size={20} /></span> <span className="brand-text">Thi trắc nghiệm</span></Link>
          <div className="user-chip">
            {u.role === 'admin' && (
              <>
                <Link to="/" className="btn-ghost"><HomeIcon size={16} /> <span className="hide-mobile">Bài thi</span></Link>
                <Link to="/admin" className="btn-ghost"><Shield size={16} /> <span className="hide-mobile">Quản trị</span></Link>
              </>
            )}
            <InstallButton compact />
            <div className="user-info" style={{ textAlign: 'right' }}>
              <div className="name">{u.ho_ten}</div>
              <div className="unit">{u.don_vi || u.ten_dang_nhap}</div>
            </div>
            <button className="btn-ghost" title="Đổi mật khẩu" onClick={() => setPw(true)}><KeyRound size={18} /></button>
            <button className="btn-ghost" title="Đăng xuất" onClick={() => { saveSession(null); setSession(null); nav('/'); }}><LogOut size={18} /></button>
          </div>
        </div>
      </header>
      {children}
      {pw && <ChangePassword onClose={() => setPw(false)} />}
    </>
  );
}

export default function App() {
  const [session, setSession] = useState(getSession());
  const login = (s) => { saveSession(s); setSession(s); };

  if (!session) {
    return (
      <BrowserRouter>
        <Routes><Route path="*" element={<Login onLogin={login} />} /></Routes>
      </BrowserRouter>
    );
  }
  const isAdmin = session.user.role === 'admin';
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/exam/:examId" element={<ExamRoom />} />
        <Route path="*" element={
          <Layout session={session} setSession={setSession}>
            <Routes>
              <Route path="/" element={<Home session={session} />} />
              <Route path="/result/:id" element={<Result />} />
              <Route path="/admin/*" element={isAdmin ? <Suspense fallback={<div className="container">Đang tải...</div>}><Admin /></Suspense> : <Navigate to="/" />} />
              <Route path="*" element={<Navigate to="/" />} />
            </Routes>
          </Layout>
        } />
      </Routes>
    </BrowserRouter>
  );
}
