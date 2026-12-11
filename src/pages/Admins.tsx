import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { adminApi } from '../api';
import type { AdminRow, AdminsResult } from '../api';
import { ErrorMsg, Panel, useConfirm } from '../components/ui';
import { fmtDateTime } from '../format';

/** 管理员管理：仅超级管理员可见。创建/重置密码/禁用/删除普通管理员。 */
export function Admins() {
  const [data, setData] = useState<AdminsResult | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [form, setForm] = useState({ username: '' });
  const { ask, dialog } = useConfirm();

  async function load() {
    setError('');
    try { setData(await adminApi.admins()); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }
  useEffect(() => { void load(); }, []);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (busy || !form.username.trim()) return;
    setBusy(true); setError(''); setNotice('');
    try {
      // 密码由服务端随机生成，前端不再输入，直接展示生成结果
      const r = await adminApi.createAdmin(form.username.trim());
      setNotice(`✓ 已创建管理员 ${r.username}，初始密码：${r.password || '（未回显）'}。请安全告知本人。`);
      setForm({ username: '' });
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  function reset(row: AdminRow) {
    ask({
      title: '重置管理员密码', message: `确定重置 ${row.username} 的密码？`,
      details: ['系统会生成随机初始密码，仅本次回显，请安全告知本人。', '该管理员所有设备的旧登录态立即失效。'],
      confirmText: '确认重置', danger: true,
      onConfirm: async () => {
        setBusyId(row.id); setError(''); setNotice('');
        try {
          // 密码由服务端随机生成并回显；管理员无需改密，也不显示任何提醒横幅
          const r = await adminApi.resetAdminPassword(row.id);
          setNotice(`✓ 已重置 ${r.username} 的密码为：${r.password || '（未回显）'}。旧登录态立即失效，请安全告知本人。`);
          await load();
        } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
        finally { setBusyId(''); }
      }
    });
  }

  function toggle(row: AdminRow) {
    const next = !row.disabled;
    ask({
      title: next ? '禁用管理员' : '启用管理员',
      message: `${next ? '禁用' : '启用'}管理员 ${row.username}？`,
      details: next ? ['禁用后其令牌立即失效，需重新登录后才能继续管理。'] : ['启用后该账号可重新登录后台。'],
      confirmText: next ? '确认禁用' : '确认启用', danger: next,
      onConfirm: async () => {
        setBusyId(row.id); setError(''); setNotice('');
        try {
          await adminApi.setAdminDisabled(row.id, next);
          setNotice(`✓ 已${next ? '禁用' : '启用'} ${row.username}`);
          await load();
        } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
        finally { setBusyId(''); }
      }
    });
  }

  function remove(row: AdminRow) {
    ask({
      title: '删除管理员', message: `确定删除管理员 ${row.username}？`,
      details: ['其令牌将立即失效，此操作不可撤销。'],
      confirmText: '确认删除', danger: true,
      onConfirm: async () => {
        setBusyId(row.id); setError(''); setNotice('');
        try {
          await adminApi.deleteAdmin(row.id);
          setNotice(`✓ 已删除 ${row.username}`);
          await load();
        } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
        finally { setBusyId(''); }
      }
    });
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>管理员管理</h1>
          <div className="muted" style={{ marginTop: 4 }}>
            超级管理员 {data?.superUsername || '—'} 可创建/重置/禁用普通管理员；账号密码由 GitHub Secrets 配置，无法在此修改。
          </div>
        </div>
      </div>

      <ErrorMsg msg={error} />
      {notice ? <div className="ma-notice ok">{notice}</div> : null}

      <Panel title="新建普通管理员">
        <form className="ma-form" onSubmit={(e) => void create(e)}>
          <label className="fld">
            <span>账号</span>
            <input className="rc-inp" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} placeholder="登录用户名，全局唯一" />
          </label>
          <small className="muted">初始密码将由系统随机生成并直接展示，无需手动输入。</small>
          <div className="ma-actions">
            <button className="btn-primary" type="submit" disabled={busy || !form.username.trim()}>
              {busy ? '创建中…' : '创建管理员'}
            </button>
          </div>
        </form>
      </Panel>

      <Panel title={data ? `普通管理员 · ${data.items.length} 人` : '普通管理员'}>
        {!data ? <div className="loading">加载中…</div> : data.items.length === 0 ? (
          <div className="muted">暂无普通管理员，所有后台权限当前仅超级管理员持有。</div>
        ) : (
          <table className="table">
            <thead>
              <tr><th>账号</th><th>状态</th><th>创建人</th><th>创建时间</th><th>操作</th></tr>
            </thead>
            <tbody>
              {data.items.map((row) => (
                <tr key={row.id}>
                  <td className="mono">{row.username}</td>
                  <td>{row.disabled ? <span className="badge banned">已禁用</span> : <span className="badge ok">正常</span>}</td>
                  <td>{row.createdBy || '—'}</td>
                  <td>{row.createdAt ? fmtDateTime(row.createdAt) : '—'}</td>
                  <td>
                    <div className="ma-actions">
                      <button className="btn-ghost btn-sm" disabled={busyId === row.id} onClick={() => void reset(row)}>重置密码</button>
                      <button className="btn-ghost btn-sm" disabled={busyId === row.id} onClick={() => void toggle(row)}>
                        {row.disabled ? '启用' : '禁用'}
                      </button>
                      <button className="btn-danger btn-sm" disabled={busyId === row.id} onClick={() => void remove(row)}>删除</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      {dialog}
    </div>
  );
}
