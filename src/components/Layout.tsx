import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth';

type NavItem = {
  to: string; label: string; end?: boolean; superOnly?: boolean; children?: NavItem[];
};

// 会员相关的三个功能收拢为一个一级模块；旧路由 /modules、/courses 在 App 里重定向到子路由。
const NAV: NavItem[] = [
  { to: '/', label: '数据概览', end: true },
  { to: '/users', label: '用户管理' },
  { to: '/users/deleted', label: '已注销账号' },
  { to: '/notices', label: '消息公告' },
  { to: '/business', label: '业务指标' },
  { to: '/member', label: '会员模块', children: [
    { to: '/member/access', label: '会员模块权限' },
    { to: '/member/plans', label: '会员套餐配置' },
    { to: '/member/courses', label: '会员课程' },
  ] },
  { to: '/payments', label: '支付订单' },
  { to: '/monitor', label: '运维监控' },
  { to: '/data-config', label: '数据源设置' },
  { to: '/performance', label: '性能指标' },
  { to: '/logs', label: '日志查询' },
  { to: '/admins', label: '管理员管理', superOnly: true },
];

export function Layout() {
  const { username, superAdmin, signOut } = useAuth();
  const location = useLocation();
  const [navOpen, setNavOpen] = useState(false);
  const visibleNav = NAV
    .filter((n) => !n.superOnly || superAdmin)
    .map((n) => (n.children ? { ...n, children: n.children.filter((c) => !c.superOnly || superAdmin) } : n));

  return (
    <div className={'layout' + (navOpen ? ' nav-open' : '')}>
      <aside className="side">
        <div className="brand">
          <div className="logo">📊</div>
          <div>
            <strong>复盘大师</strong>
            <span>管理后台</span>
          </div>
        </div>
        <nav className="nav">
          {visibleNav.map((n) => (
            n.children && n.children.length ? (
              <div className="nav-group" key={n.to}>
                <div className={'nav-group-label' + (location.pathname.startsWith(n.to + '/') ? ' active' : '')}>
                  {n.label}
                </div>
                <div className="nav-children">
                  {n.children.map((c) => (
                    <NavLink key={c.to} to={c.to} onClick={() => setNavOpen(false)} className={({ isActive }) => 'nav-item nav-sub' + (isActive ? ' active' : '')}>
                      {c.label}
                    </NavLink>
                  ))}
                </div>
              </div>
            ) : (
              <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setNavOpen(false)} className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}>
                {n.label}
              </NavLink>
            )
          ))}
        </nav>
        <div className="side-foot">数据来自埋点系统 · 仅内部使用</div>
      </aside>
      <div className="main">
        <header className="topbar">
          <button type="button" className="nav-toggle btn-ghost" aria-label="展开或收起导航" aria-expanded={navOpen}
            onClick={() => setNavOpen((v) => !v)}>{navOpen ? '收起菜单' : '导航菜单'}</button>
          <div className="topbar-title">运营数据平台</div>
          <div className="who">
            <span>{username}</span>
            <span className={superAdmin ? 'badge super' : 'badge normal'}>
              {superAdmin ? '超级管理员' : '普通管理员'}
            </span>
            <button className="btn-ghost" onClick={signOut}>退出</button>
          </div>
        </header>
        <div className="content">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
