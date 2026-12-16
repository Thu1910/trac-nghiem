import { NavLink, Routes, Route, Navigate } from 'react-router-dom';
import { LayoutDashboard, Users as UsersIcon, BookOpen, FileText, ClipboardList } from 'lucide-react';
import Overview from './Overview';
import Users from './Users';
import Banks from './Banks';
import Exams from './Exams';
import Attempts from './Attempts';

const TABS = [
  ['', 'Tổng quan', LayoutDashboard],
  ['users', 'Người dùng', UsersIcon],
  ['banks', 'Bộ đề', BookOpen],
  ['exams', 'Bài thi', FileText],
  ['attempts', 'Bài làm', ClipboardList],
];

export default function Admin() {
  return (
    <div className="container animate-fade-in">
      <nav className="tabs">
        {TABS.map(([p, label, Icon]) => (
          <NavLink key={p} to={`/admin/${p}`} end className={({ isActive }) => `tab ${isActive ? 'active' : ''}`}><Icon size={17} /> {label}</NavLink>
        ))}
      </nav>
      <Routes>
        <Route index element={<Overview />} />
        <Route path="users" element={<Users />} />
        <Route path="banks" element={<Banks />} />
        <Route path="exams" element={<Exams />} />
        <Route path="attempts" element={<Attempts />} />
        <Route path="*" element={<Navigate to="/admin" />} />
      </Routes>
    </div>
  );
}
