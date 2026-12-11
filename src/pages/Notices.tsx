import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { adminApi } from '../api';
import type { NoticeItem, NoticeMetaResult, NoticePreviewResult } from '../api';
import { Empty, ErrorMsg, Panel, useConfirm } from '../components/ui';
import { fmtDateTime, fmtInt } from '../format';

const PREVIEW_LIMIT = 50;
const DEBOUNCE_MS = 300;

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** 消息公告：模板/自定义内容 + 跳转模块 + 接收人筛选；发布即按当时用户快照定向下发。 */
export function Notices() {
  const [meta, setMeta] = useState<NoticeMetaResult | null>(null);
  const [templateId, setTemplateId] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [level, setLevel] = useState<'info' | 'warn'>('info');
  const [action, setAction] = useState('');

  const [scope, setScope] = useState<'all' | 'selected'>('all');
  const [q, setQ] = useState('');
  const [member, setMember] = useState<'all' | 'pro' | 'free'>('all');
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [preview, setPreview] = useState<NoticePreviewResult | null>(null);
  // 初始即为加载中：筛选预览未完成前禁止发布，避免误判「没有接收人」。
  const [previewLoading, setPreviewLoading] = useState(true);

  const [items, setItems] = useState<NoticeItem[]>([]);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [revokingId, setRevokingId] = useState('');
  const previewSeq = useRef(0);
  const timerRef = useRef<number | null>(null);
  const { ask, dialog } = useConfirm();

  function loadList() {
    return adminApi.notices().then((r) => setItems(r.items || []));
  }

  useEffect(() => {
    let alive = true;
    setError('');
    Promise.all([adminApi.noticesMeta(), adminApi.notices()])
      .then(([m, list]) => {
        if (!alive) return;
        setMeta(m);
        setItems(list.items || []);
      })
      .catch((e) => { if (alive) setError(errMsg(e)); });
    return () => { alive = false; };
  }, []);

  // 筛选条件变化后延时预览，避免每敲一个字都查一次全量用户。
  useEffect(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    setPreviewLoading(true);
    timerRef.current = window.setTimeout(() => {
      const id = ++previewSeq.current;
      setPreviewLoading(true);
      adminApi.noticePreview({
        scope,
        q: scope === 'selected' ? q : '',
        member: scope === 'selected' ? member : 'all',
        excludedUserIds: scope === 'selected' ? [...excluded] : [],
      }).then((r) => {
        if (id === previewSeq.current) setPreview(r);
      }).catch((e) => {
        if (id === previewSeq.current) setError(errMsg(e));
      }).finally(() => {
        if (id === previewSeq.current) setPreviewLoading(false);
      });
    }, DEBOUNCE_MS);
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [scope, q, member, excluded]);

  function chooseTemplate(id: string) {
    const t = meta?.templates.find((x) => x.id === id);
    if (!t) { setTemplateId(id); return; }
    const apply = () => { setTemplateId(id); setTitle(t.title); setBody(t.body); setLevel(t.level); };
    const current = meta?.templates.find((x) => x.id === templateId);
    const edited = !!title.trim() || !!body.trim();
    // 模板切换会覆盖已编辑内容，不能静默发生。
    if (edited && (title !== (current?.title || '') || body !== (current?.body || '') || level !== (current?.level || 'info'))) {
      ask({
        title: '切换模板', message: `切换到「${t.title}」会覆盖当前标题、正文和级别。`,
        details: ['已手工编辑的内容不会保留，请确认后再切换。'],
        confirmText: '确认切换',
        onConfirm: async () => { apply(); }
      });
      return;
    }
    apply();
  }

  function toggleExcluded(id: string) {
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function publish(e: FormEvent) {
    e.preventDefault();
    setError(''); setSuccess('');
    if (!title.trim()) { setError('请输入公告标题'); return; }
    if (!body.trim()) { setError('请输入公告内容'); return; }
    if (!preview || preview.total < 1) { setError('没有符合筛选条件的接收人'); return; }
    const audience = {
      scope,
      q: scope === 'selected' ? q.trim() : '',
      member: scope === 'selected' ? member : 'all',
      excludedUserIds: scope === 'selected' ? [...excluded] : [],
    };
    ask({
      title: '发布消息公告', message: `确认向 ${fmtInt(preview.total)} 位用户发布「${title.trim()}」？`,
      details: [
        `接收范围：${scope === 'all' ? '所有用户' : '按条件筛选的用户'}${action ? ` · 跳转：${action}` : ' · 无跳转'}`,
        '发布后用户端消息通知与顶栏角标会立即出现该公告。',
      ],
      confirmText: '确认发布',
      onConfirm: async () => {
        setPublishing(true);
        try {
          const r = await adminApi.publishNotice({
            templateId: templateId || undefined,
            title: title.trim(), body: body.trim(), level, action, audience,
          });
          setSuccess(`公告已发布，${fmtInt(r.recipientCount)} 位用户已收到。`);
          setTitle(''); setBody(''); setTemplateId(''); setExcluded(new Set());
          await loadList();
        } catch (err) {
          setError(errMsg(err));
        } finally {
          setPublishing(false);
        }
      }
    });
  }

  function revoke(id: string) {
    ask({
      title: '撤回公告', message: '确认撤回该公告？',
      details: ['撤回后用户端将不再显示，已发出的通知同步移除。'],
      confirmText: '确认撤回', danger: true,
      onConfirm: async () => {
        setError(''); setSuccess('');
        setRevokingId(id);
        try {
          await adminApi.revokeNotice(id);
          setSuccess('公告已撤回。');
          await loadList();
        } catch (err) {
          setError(errMsg(err));
        } finally {
          setRevokingId('');
        }
      }
    });
  }

  // 后端预览已经扣除了排除项，这里直接用命中数，避免重复扣减。
  const total = preview ? preview.total : 0;

  return (
    <div className="page-stack">
      <ErrorMsg msg={error} />
      {success ? <div className="notice-box">{success}</div> : null}

      <Panel title="发布消息公告" extra={<span className="muted">公告按发布时的用户快照定向下发</span>}>
        <form onSubmit={(e) => void publish(e)}>
          <div className="field-row">
            <label className="field">
              <span>通知公告模板</span>
              <select value={templateId} onChange={(e) => chooseTemplate(e.target.value)}>
                <option value="">自定义内容</option>
                {(meta?.templates || []).map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>消息级别</span>
              <select value={level} onChange={(e) => setLevel(e.target.value as 'info' | 'warn')}>
                <option value="info">普通通知</option>
                <option value="warn">重要提醒</option>
              </select>
            </label>
          </div>

          <label className="field">
            <span>公告标题（最多 {meta?.maxTitle || 80} 字）</span>
            <input value={title} maxLength={meta?.maxTitle || 80} onChange={(e) => setTitle(e.target.value)} placeholder="例如：系统升级公告" />
          </label>
          <label className="field">
            <span>公告内容（最多 {meta?.maxBody || 600} 字）</span>
            <textarea value={body} rows={4} maxLength={meta?.maxBody || 600} onChange={(e) => setBody(e.target.value)} placeholder="填写公告正文" />
          </label>

          <label className="field">
            <span>跳转模块（不选则用户端仅显示消息、没有「去处理」入口）</span>
            <select value={action} onChange={(e) => setAction(e.target.value)}>
              <option value="">不跳转（纯公告）</option>
              {(meta?.modules || []).map((m) => (
                <option key={m.key} value={m.key}>{m.label}</option>
              ))}
            </select>
          </label>

          <div className="field">
            <span>接收人</span>
            <div className="tabs">
              <button type="button" className={'tab' + (scope === 'all' ? ' active' : '')} onClick={() => setScope('all')}>所有人</button>
              <button type="button" className={'tab' + (scope === 'selected' ? ' active' : '')} onClick={() => setScope('selected')}>按条件筛选</button>
            </div>
          </div>
          {scope === 'selected' ? (
            <>
              <div className="field-row">
                <label className="field">
                  <span>昵称 / 手机号（留空表示不限）</span>
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="输入昵称或手机号查找" />
                </label>
                <label className="field">
                  <span>会员状态</span>
                  <select value={member} onChange={(e) => setMember(e.target.value as 'all' | 'pro' | 'free')}>
                    <option value="all">不限</option>
                    <option value="pro">仅会员</option>
                    <option value="free">仅非会员</option>
                  </select>
                </label>
              </div>
              <div className="notice-preview">
                <div className="notice-preview-h">
                  {previewLoading ? '正在查找接收人…' : (
                    <>命中 <b>{fmtInt(Math.max(0, total))}</b> 人
                      {excluded.size ? <> · 已排除 {fmtInt(excluded.size)} 人 <button type="button" className="btn-ghost btn-sm" onClick={() => setExcluded(new Set())}>恢复全部</button></> : null}
                    </>
                  )}
                </div>
                {previewLoading || !preview ? null : preview.items.length ? (
                  <div className="notice-preview-list">
                    {preview.items.map((u) => (
                      <label key={u.id} className="notice-preview-row">
                        <input type="checkbox" checked={!excluded.has(u.id)} onChange={() => toggleExcluded(u.id)} />
                        <span>{u.nickname || '未设置昵称'}</span>
                        <span className="muted">{u.phone || u.email || u.id}</span>
                        {u.isPro ? <span className="badge normal">会员</span> : null}
                      </label>
                    ))}
                    {preview.total > PREVIEW_LIMIT ? <p className="muted">仅展示前 {PREVIEW_LIMIT} 人，其余命中用户同样接收。</p> : null}
                  </div>
                ) : <Empty text="没有符合条件的用户" />}
              </div>
            </>
          ) : (
            <p className="muted">将发送给当前全部正常用户，含会员与非会员。</p>
          )}

          <div className="row-actions">
            <button className="btn-primary" type="submit" disabled={publishing || previewLoading}>
              {publishing ? '发布中…' : '发布公告'}
            </button>
            <span className="muted">发布后用户端消息通知与顶栏角标会立即出现该公告。</span>
          </div>
        </form>
      </Panel>

      <Panel title="已发布公告" extra={<button className="btn-ghost" onClick={() => void loadList()}>刷新</button>}>
        {items.length ? (
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr><th>公告</th><th>级别</th><th>跳转模块</th><th>接收人</th><th>发布时间</th><th>操作</th></tr>
              </thead>
              <tbody>
                {items.map((n) => (
                  <tr key={n.id}>
                    <td><b>{n.title}</b><div className="muted">{n.body}</div></td>
                    <td>{n.level === 'warn' ? '重要提醒' : '普通通知'}</td>
                    <td>{n.actionLabel || <span className="muted">不跳转</span>}</td>
                    <td>{n.audience}<div className="muted">{fmtInt(n.recipients.length)} 人</div></td>
                    <td>{fmtDateTime(n.createdAt)}<div className="muted">{n.createdBy}</div></td>
                    <td>
                      <button className="btn-danger btn-sm" disabled={revokingId === n.id}
                        onClick={() => void revoke(n.id)}>
                        {revokingId === n.id ? '撤回中…' : '撤回'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty text="还没有发布过公告" />}
      </Panel>
      {dialog}
    </div>
  );
}
