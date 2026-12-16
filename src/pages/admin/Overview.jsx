import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Upload, PlusCircle, FileSpreadsheet, Download } from 'lucide-react';
import { api, fmtScore } from '../../lib/api';
import { downloadTemplate } from '../../lib/exporters';
import Leaderboard from '../../components/Leaderboard';

export default function Overview() {
  const [s, setS] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { api('/admin/stats').then(setS).catch((e) => setError(e.message)); }, []);
  if (error) return <div className="alert alert-error">{error}</div>;
  if (!s) return <p className="text-muted">Đang tải...</p>;
  const items = [['Người dùng', s.users], ['Bộ đề', s.banks], ['Câu hỏi', s.questions], ['Bài thi đang mở', s.openExams], ['Bài đã nộp', s.attempts], ['Điểm TB', fmtScore(s.avg)]];
  return (
    <>
      <div className="stats-row">
        {items.map(([k, v]) => <div key={k} className="stat"><div className="k">{k}</div><div className="v">{v}</div></div>)}
      </div>
      <div className="home-grid">
      <div className="glass-panel">
        <h3 className="text-h3 mb-4">Quy trình</h3>
        <ol style={{ paddingLeft: 20, lineHeight: 2 }}>
          <li>Tải <a href="#" onClick={(e) => { e.preventDefault(); downloadTemplate(); }}>file Word mẫu</a>, soạn câu hỏi, <u>gạch chân</u> chữ cái của đáp án đúng.</li>
          <li>Vào <Link to="/admin/banks">Bộ đề</Link> → upload một hoặc nhiều file Word (mỗi file là một bộ đề).</li>
          <li>Vào <Link to="/admin/exams">Bài thi</Link> → tạo bài thi: chọn bộ đề, số câu cần làm, thời gian. Điểm 100 chia đều cho số câu.</li>
          <li>Người dùng đăng nhập và làm bài. Xem kết quả ở <Link to="/admin/attempts">Bài làm</Link>: xuất Word theo người, Excel theo đơn vị.</li>
        </ol>
        <div className="flex gap-2 mt-4" style={{ flexWrap: 'wrap' }}>
          <button className="btn-outline-primary btn-sm" onClick={downloadTemplate}><Download size={16} />&nbsp;File mẫu bộ đề</button>
          <Link to="/admin/banks" className="btn-outline-primary btn-sm"><Upload size={16} />&nbsp;Upload bộ đề</Link>
          <Link to="/admin/exams" className="btn-outline-primary btn-sm"><PlusCircle size={16} />&nbsp;Tạo bài thi</Link>
          <Link to="/admin/attempts" className="btn-outline-primary btn-sm"><FileSpreadsheet size={16} />&nbsp;Xuất kết quả</Link>
        </div>
      </div>
      <Leaderboard />
      </div>
    </>
  );
}
