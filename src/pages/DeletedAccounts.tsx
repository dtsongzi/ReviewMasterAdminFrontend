import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { adminApi } from '../api';
import type { DeletedAccountsResult } from '../api';
import { Empty, ErrorMsg, Panel } from '../components/ui';
import { fmtDateTime } from '../format';

const SIZE = 20;

/** 已注销账号留档：主体已匿名化，这里只展示注销前的账号快照。 */
export function DeletedAccounts() {
  const [kw, setKw] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<DeletedAccountsResult | null>(null);
  const [error, setError] = useState('');
  const [ver, setVer] = useState(0);

  useEffect(() => {
    let alive = true;
    setError('');
    adminApi.deletedAccounts({ page, size: SIZE, q: q || undefined })
      .then((d) => { if (alive) setData(d); })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : String(e)); });
    return () => { alive = false; };
  }, [page, q, ver]);

  function submit(e: FormEvent) {
    e.preventDefault();
    setPage(1);
    setQ(kw.trim());
  }

  const total = data?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / SIZE));

  return (
    <div className="page">
      <div className="page-head">
        <h1>已注销账号</h1>
        <div className="toolbar" style={{ margin: 0 }}>
          <button className="btn-ghost" type="button" onClick={() => setVer((v) => v + 1)}>刷新</button>
        </div>
      </div>

      <ErrorMsg msg={error} />

      <Panel title="注销留档">
        <form className="filters" onSubmit={submit}>
          <label>用户 ID / 账号名 / 邮箱 / 手机号<input value={kw} onChange={(e) => setKw(e.target.value)} placeholder="输入关键字" /></label>
          <button type="submit">查询</button>
        </form>

        {data && data.items.length === 0 ? <Empty text="暂无注销记录" /> : (
          <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>注销时间</th><th>账号名</th><th>原邮箱</th><th>原手机号</th><th>用户 ID</th>
                <th>原套餐</th><th>注册时间</th><th>来源</th><th>方式</th>
              </tr>
            </thead>
            <tbody>
              {(data?.items || []).map((r) => (
                <tr key={r.id}>
                  <td>{fmtDateTime(r.deleted_at)}</td>
                  <td>{r.nickname || '—'}</td>
                  <td>{r.email}</td>
                  <td>{r.phone || '—'}</td>
                  <td>{r.user_id}</td>
                  <td>{r.plan}</td>
                  <td>{r.created_at ? fmtDateTime(r.created_at) : '—'}</td>
                  <td>{r.via || '—'}</td>
                  <td>{r.reason === 'self_delete' ? '用户自助注销' : (r.reason === 'admin_delete' ? '超管删除' : r.reason)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}

        <div className="toolbar">
          <span>共 {total} 条 · 第 {page}/{totalPages} 页</span>
          <button className="btn-ghost" type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>上一页</button>
          <button className="btn-ghost" type="button" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>下一页</button>
        </div>
      </Panel>
    </div>
  );
}
