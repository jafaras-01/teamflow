import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib';
import { Toaster } from './components/ui';
import Layout from './components/Layout';
import { ForgotPage, LoginPage, RegisterPage, ResetPage } from './pages/Auth';
import Dashboard from './pages/Dashboard';
import WorkspacePage from './pages/Workspace';
import ProjectsPage from './pages/Projects';
import ProjectDetail from './pages/ProjectDetail';
import NotificationsPage from './pages/Notifications';
import ProfilePage from './pages/Profile';
import InvitePage from './pages/Invite';

function Private({ children }: { children: React.ReactNode }) {
  const token = useAuth((s) => s.token);
  return token ? <>{children}</> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPage />} />
        <Route path="/reset-password" element={<ResetPage />} />
        <Route path="/invite/:token" element={<InvitePage />} />
        <Route element={<Private><Layout /></Private>}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/workspace" element={<WorkspacePage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/projects/:id" element={<ProjectDetail />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
        </Route>
        <Route path="*" element={<div className="p-10 text-center"><h1 className="text-xl font-bold">Halaman tidak ditemukan</h1><a className="text-primary" href="/">Kembali</a></div>} />
      </Routes>
      <Toaster />
    </>
  );
}
