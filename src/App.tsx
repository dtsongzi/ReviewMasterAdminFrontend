import { lazy, Suspense } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth';
import { Layout } from './components/Layout';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Login } from './pages/Login';
import { Users } from './pages/Users';
import { Notices } from './pages/Notices';
import { DeletedAccounts } from './pages/DeletedAccounts';
import { Logs } from './pages/Logs';
import { ModuleAccess } from './pages/ModuleAccess';
import { MemberPlans } from './pages/MemberPlans';
import { Courses } from './pages/Courses';
import { DataConfigPage } from './pages/DataConfig';
import { Admins } from './pages/Admins';
import { Payments } from './pages/Payments';
import { Monitor } from './pages/Monitor';

// 图表页按需加载：ECharts 只进入这些懒加载 chunk，登录首屏不再预加载/下载。
const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const Business = lazy(() => import('./pages/Business').then((m) => ({ default: m.Business })));
const Performance = lazy(() => import('./pages/Performance').then((m) => ({ default: m.Performance })));

function Guard() {
  const { token, checking } = useAuth();
  if (checking) return <div className="boot">正在校验登录态…</div>;
  if (!token) return <Navigate to="/login" replace />;
  return <Layout />;
}

// 仅超管可进入管理员管理页；普通管理员直接访问时退回首页。
function SuperGuard() {
  const { superAdmin } = useAuth();
  return superAdmin ? <Admins /> : <Navigate to="/" replace />;
}

export function App() {
  return (
    <ErrorBoundary>
      <HashRouter>
        <AuthProvider>
          <Suspense fallback={<div className="boot">页面加载中…</div>}>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route element={<Guard />}>
                <Route index element={<Dashboard />} />
                <Route path="users" element={<Users />} />
                <Route path="users/deleted" element={<DeletedAccounts />} />
                <Route path="notices" element={<Notices />} />
                <Route path="business" element={<Business />} />
                {/* 会员模块：三个子模块统一挂在 /member 下；旧路径保留重定向，避免收藏夹失效 */}
                <Route path="modules" element={<Navigate to="/member/access" replace />} />
                <Route path="courses" element={<Navigate to="/member/courses" replace />} />
                <Route path="member" element={<Navigate to="/member/access" replace />} />
                <Route path="member/access" element={<ModuleAccess />} />
                <Route path="member/plans" element={<MemberPlans />} />
                <Route path="member/courses" element={<Courses />} />
                <Route path="payments" element={<Payments />} />
                <Route path="monitor" element={<Monitor />} />
                <Route path="data-config" element={<DataConfigPage />} />
                <Route path="performance" element={<Performance />} />
                <Route path="logs" element={<Logs />} />
                <Route path="admins" element={<SuperGuard />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </Suspense>
        </AuthProvider>
      </HashRouter>
    </ErrorBoundary>
  );
}
