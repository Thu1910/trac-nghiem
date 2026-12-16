import { useEffect, useState } from 'react';
import { LogIn, UserPlus, ClipboardCheck, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import InstallButton from '../components/InstallButton';

export default function Login({ onLogin }) {
  const [mode, setMode] = useState('login'); // login | register | setup
  const [units, setUnits] = useState([]);
  const [f, setF] = useState({ ho_ten: '', ten_dang_nhap: '', mat_khau: '', don_vi: '', chuc_vu: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);

  useEffect(() => {
    api('/auth/setup-status').then((r) => r.needsSetup && setMode('setup')).catch((er) => setError(er.message));
    api('/units').then(setUnits).catch(() => {});
  }, []);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true); setError(null); setInfo(null);
    try {
      if (mode === 'login') {
        onLogin(await api('/auth/login', { method: 'POST', body: f }));
      } else {
        await api(mode === 'setup' ? '/auth/setup' : '/auth/register', { method: 'POST', body: f });
        if (mode === 'setup') onLogin(await api('/auth/login', { method: 'POST', body: f }));
        else { setInfo('Đăng ký thành công! Vui lòng đăng nhập.'); setMode('login'); }
      }
    } catch (er) { setError(er.message); } finally { setLoading(false); }
  };

  return (
    <div className="auth-bg">
      <div className="auth-card animate-fade-in" style={{ width: '100%', maxWidth: 440, padding: 36 }}>
        <div className="text-center mb-8">
          <div className="brand-logo" style={{ width: 64, height: 64, borderRadius: 18, margin: '0 auto 14px' }}><ClipboardCheck size={34} /></div>
          <h2 className="text-primary auth-title" style={{ color: 'var(--primary)' }}>THI TRẮC NGHIỆM</h2>
          <p className="text-muted" style={{ marginTop: 6 }}>Hệ thống thi và kiểm tra trực tuyến</p>
          {mode === 'setup' && <p className="text-muted mt-4">Lần đầu sử dụng: tạo tài khoản quản trị viên</p>}
        </div>

        {error && <div className="alert alert-error">{error}</div>}
        {info && <div className="alert alert-ok">{info}</div>}

        <form onSubmit={submit} className="grid grid-cols-1" style={{ gap: 14 }}>
          {mode !== 'login' && <input className="input-field" placeholder="Họ và tên" value={f.ho_ten} onChange={set('ho_ten')} required />}
          <input className="input-field" placeholder="Tên đăng nhập" value={f.ten_dang_nhap} onChange={set('ten_dang_nhap')} required autoComplete="username" />
          <input className="input-field" type="password" placeholder="Mật khẩu" value={f.mat_khau} onChange={set('mat_khau')} required autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          {mode === 'register' && (
            <>
              <input className="input-field" placeholder="Đơn vị (khoa, phòng, ban...)" list="units" value={f.don_vi} onChange={set('don_vi')} required />
              <datalist id="units">{units.map((u) => <option key={u} value={u} />)}</datalist>
              <input className="input-field" placeholder="Chức vụ (không bắt buộc)" value={f.chuc_vu} onChange={set('chuc_vu')} />
            </>
          )}
          {mode === 'setup' && <input className="input-field" placeholder="Đơn vị (không bắt buộc)" value={f.don_vi} onChange={set('don_vi')} />}
          <button className="btn-primary mt-4" disabled={loading}>
            {loading ? 'Đang xử lý...' : mode === 'login' ? <><LogIn size={20} /> Đăng nhập</> : mode === 'setup' ? <><ShieldCheck size={20} /> Tạo quản trị viên</> : <><UserPlus size={20} /> Đăng ký</>}
          </button>
        </form>

        {mode !== 'setup' && (
          <div className="text-center mt-8" style={{ borderTop: '1px solid #E2E8F0', paddingTop: 20 }}>
            <button type="button" className="btn-outline-primary" style={{ width: '100%' }} onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(null); }}>
              {mode === 'login' ? 'Tạo tài khoản mới' : 'Quay lại đăng nhập'}
            </button>
          </div>
        )}
        <div className="text-center mt-4"><InstallButton className="btn-ghost install-login" label="Cài ứng dụng lên máy" /></div>
      </div>
    </div>
  );
}
