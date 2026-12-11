import { useEffect, useState } from 'react';
import { adminApi } from '../api';
import type { MemberPlan, MemberPlansResult } from '../api';
import { ErrorMsg, Kpi, Panel, useConfirm } from '../components/ui';
import { fmtDateTime, fmtInt } from '../format';

// 编辑态用字符串存金额，避免输入 "19." 时被立刻四舍五入成 "19"，导致没法输小数。
type DraftPlan = Omit<MemberPlan, 'price' | 'origin'> & { priceYuan: string; originYuan: string };

const ID_RE = /^[a-z][a-z0-9_-]{0,15}$/;
const RESERVED_IDS = new Set(['free', 'trial', 'pro', 'vip']);

/** 分 -> 元：整数不带小数，非整数保留两位（1 分显示 0.01）。 */
function yuan(fen: number): string {
  const v = (Number(fen) || 0) / 100;
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
}

function toDraft(p: MemberPlan): DraftPlan {
  return { ...p, priceYuan: yuan(p.price), originYuan: yuan(p.origin) };
}
function fromDraft(p: DraftPlan): MemberPlan {
  const fen = (s: string) => Math.round((Number(s) || 0) * 100);
  return {
    id: p.id.trim(), name: p.name.trim(), days: p.days,
    price: fen(p.priceYuan), origin: fen(p.originYuan),
    tag: p.tag.trim(), per: p.per.trim(), enabled: p.enabled,
  };
}

function validate(list: DraftPlan[]): string {
  if (!list.length) return '至少保留一个套餐档位';
  if (list.length > 12) return '套餐档位最多 12 个';
  const ids = new Set<string>();
  for (const [i, p] of list.entries()) {
    const at = `第 ${i + 1} 档`;
    const id = p.id.trim();
    if (!ID_RE.test(id)) return at + ' ID 只能用小写字母/数字/横线，且不超过 16 位';
    if (RESERVED_IDS.has(id)) return at + ' ID 是系统保留字';
    if (ids.has(id)) return at + ' ID 重复：' + id;
    ids.add(id);
    if (!p.name.trim()) return at + ' 请填写名称';
    if (!Number.isInteger(p.days) || p.days < 1 || p.days > 3650) return at + ' 天数须为 1-3650 的整数';
    const price = Number(p.priceYuan);
    const origin = Number(p.originYuan);
    if (!Number.isFinite(price) || price <= 0 || price > 1000000) return at + ' 售价须大于 0 且不超过 100 万元';
    if (!Number.isFinite(origin) || origin < 0 || origin > 1000000) return at + ' 原价不合法';
    if (origin > 0 && origin < price) return at + ' 原价不能低于售价';
  }
  if (!list.some((p) => p.enabled)) return '至少要启用一个套餐档位';
  return '';
}

function snapshot(list: DraftPlan[]): string { return JSON.stringify(list); }

/** 会员套餐配置：档位、时长、价格与角标全站同源，保存后价格页与支付下单立即生效。 */
export function MemberPlans() {
  const [form, setForm] = useState<DraftPlan[]>([]);
  const [baseline, setBaseline] = useState<string>('');
  const [defaults, setDefaults] = useState<DraftPlan[]>([]);
  const [maxPlans, setMaxPlans] = useState(12);
  const [meta, setMeta] = useState<MemberPlansResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const { ask, dialog } = useConfirm();

  useEffect(() => {
    let alive = true;
    adminApi.memberPlans()
      .then((r) => {
        if (!alive) return;
        const draft = r.plans.map(toDraft);
        setForm(draft);
        setBaseline(snapshot(draft));
        setDefaults(r.defaults.map(toDraft));
        setMaxPlans(r.maxPlans || 12);
        setMeta(r);
      })
      .catch((e: unknown) => { if (alive) setError(e instanceof Error ? e.message : String(e)); });
    return () => { alive = false; };
  }, []);

  const dirty = !!baseline && snapshot(form) !== baseline;
  const enabled = form.filter((p) => p.enabled);
  const prices = enabled.map((p) => Number(p.priceYuan) || 0);
  const lowest = prices.length ? Math.min(...prices) : 0;
  const highest = prices.length ? Math.max(...prices) : 0;

  function patch(i: number, next: Partial<DraftPlan>) {
    setForm((prev) => prev.map((p, idx) => (idx === i ? { ...p, ...next } : p)));
    setNotice('');
  }
  function move(i: number, dir: -1 | 1) {
    setForm((prev) => {
      const j = i + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = prev.slice();
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
    setNotice('');
  }
  function add() {
    if (form.length >= maxPlans) return;
    const used = new Set(form.map((p) => p.id));
    let n = 1;
    while (used.has('plan' + n)) n += 1;
    setForm((prev) => [...prev, {
      id: 'plan' + n, name: '新套餐', days: 30, priceYuan: '9.9', originYuan: '0',
      tag: '', per: '', enabled: true,
    }]);
    setNotice('');
  }
  function remove(i: number) {
    if (form.length <= 1) return;
    setForm((prev) => prev.filter((_, idx) => idx !== i));
    setNotice('');
  }

  function save() {
    if (!dirty || busy) return;
    const err = validate(form);
    if (err) { setError(err); return; }
    ask({
      title: '保存会员套餐',
      message: '保存后立即作用于全站价格页、兑换码与支付宝下单，确定继续？',
      details: ['已生成的兑换码仍按生成时的快照开通，不受本次改动影响。'],
      confirmText: '确认保存',
      onConfirm: async () => {
        setBusy(true); setError(''); setNotice('');
        try {
          const r = await adminApi.saveMemberPlans(form.map(fromDraft));
          const draft = r.plans.map(toDraft);
          setForm(draft); setBaseline(snapshot(draft)); setMeta(r);
          setNotice('✓ 已保存并生效');
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
        } finally { setBusy(false); }
      }
    });
  }

  function reset() {
    if (busy) return;
    ask({
      title: '恢复出厂套餐', message: '恢复出厂档位与价格会覆盖当前配置，确定继续？',
      details: ['当前价格、时长与停用状态会被全部替换，已生成兑换码不受影响。'],
      confirmText: '确认恢复', danger: true,
      onConfirm: async () => {
        setBusy(true); setError(''); setNotice('');
        try {
          const r = await adminApi.resetMemberPlans();
          const draft = r.plans.map(toDraft);
          setForm(draft); setBaseline(snapshot(draft)); setMeta(r);
          setNotice('✓ 已恢复默认档位');
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
        } finally { setBusy(false); }
      }
    });
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>会员套餐配置</h1>
          <div className="muted" style={{ marginTop: 4 }}>
            档位、时长与价格由这里统一维护；主站价格页、兑换码与支付宝下单同源，保存后立即生效
          </div>
        </div>
        <div className="ma-actions">
          <button className="btn-ghost" disabled={!dirty || busy} onClick={() => { setForm(JSON.parse(baseline) as DraftPlan[]); setNotice(''); }}>撤销更改</button>
          <button className="btn-ghost" disabled={busy} onClick={() => { setForm(defaults.map((p) => ({ ...p }))); setNotice(''); }}>填入默认</button>
          <button className="btn-ghost" disabled={busy} onClick={() => void reset()}>恢复默认</button>
          <button className="btn-primary" disabled={!dirty || busy} onClick={() => void save()}>
            {busy ? '保存中…' : dirty ? '保存生效' : '已保存'}
          </button>
        </div>
      </div>

      <ErrorMsg msg={error} />
      {meta?.issues?.length ? (
        <div className="ma-notice">配置中有 {meta.issues.length} 处异常档位已被跳过：{meta.issues.join('；')}</div>
      ) : null}
      {notice ? <div className="ma-notice ok">{notice}</div> : null}

      <div className="kpi-grid">
        <Kpi label="档位总数" value={fmtInt(form.length)} sub={`最多 ${maxPlans} 档`} />
        <Kpi label="已启用" value={fmtInt(enabled.length)} sub="价格页可见档位" />
        <Kpi label="最低售价" value={`¥${yuan(Math.round(lowest * 100))}`} sub="按启用档位计算" />
        <Kpi label="最高售价" value={`¥${yuan(Math.round(highest * 100))}`} sub={meta?.updatedAt ? `更新于 ${fmtDateTime(meta.updatedAt)}` : '尚无更新记录'} />
      </div>

      <Panel
        title="套餐档位"
        extra={<span className="muted">{meta?.updatedBy ? `最后修改：${meta.updatedBy}` : '当前为出厂配置'}</span>}
      >
        <div className="table-scroll">
          <table className="table mp-table">
            <thead>
              <tr>
                <th>顺序</th><th>ID</th><th>名称</th><th>时长（天）</th>
                <th>售价（元）</th><th>原价（元）</th><th>角标</th><th>折算文案</th><th>启用</th><th>操作</th>
              </tr>
            </thead>
            <tbody>
              {form.map((p, i) => (
                <tr key={i}>
                  <td className="mp-order">
                    <button className="btn-ghost btn-sm" title="上移" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                    <button className="btn-ghost btn-sm" title="下移" disabled={i === form.length - 1} onClick={() => move(i, 1)}>↓</button>
                  </td>
                  <td><input className="rc-inp mp-id" value={p.id} maxLength={16} onChange={(e) => patch(i, { id: e.target.value })} placeholder="month" /></td>
                  <td><input className="rc-inp mp-name" value={p.name} maxLength={20} onChange={(e) => patch(i, { name: e.target.value })} placeholder="月卡" /></td>
                  <td><input className="rc-inp mp-num" type="number" min={1} max={3650} value={p.days} onChange={(e) => patch(i, { days: Number(e.target.value) })} /></td>
                  <td><input className="rc-inp mp-num" type="number" min="0.01" step="0.01" value={p.priceYuan} onChange={(e) => patch(i, { priceYuan: e.target.value })} /></td>
                  <td><input className="rc-inp mp-num" type="number" min="0" step="0.01" value={p.originYuan} onChange={(e) => patch(i, { originYuan: e.target.value })} placeholder="0" /></td>
                  <td><input className="rc-inp mp-tag" value={p.tag} maxLength={20} onChange={(e) => patch(i, { tag: e.target.value })} placeholder="最划算" /></td>
                  <td><input className="rc-inp mp-per" value={p.per} maxLength={40} onChange={(e) => patch(i, { per: e.target.value })} placeholder="约 ¥16.35/月" /></td>
                  <td><input type="checkbox" checked={p.enabled} onChange={(e) => patch(i, { enabled: e.target.checked })} aria-label={`启用 ${p.name || p.id}`} /></td>
                  <td><button className="btn-danger btn-sm" disabled={form.length <= 1} onClick={() => remove(i)}>删除</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mp-footer">
          <button className="btn-ghost" disabled={form.length >= maxPlans || busy} onClick={add}>+ 新增档位</button>
          <span className="muted">拖动顺序请用 ↑ / ↓；顺序即价格页展示顺序。</span>
        </div>
      </Panel>

      <Panel title="配置说明">
        <ul className="mp-help">
          <li>金额按「元」填写，保存时换算为分下发；原价留空或填 0 时不显示划线价。</li>
          <li>停用档位不在主站价格页与付费墙展示，也不能新购；已生成订单与兑换码按当时的快照正常开通。</li>
          <li>折算文案留空时按售价与天数自动计算；角标「最划算」会被价格页默认选中，以「省」开头的角标不直接显示。</li>
          <li>ID 是订单与兑换码的关联键，修改 ID 后老码仍按原天数续期，但新码将使用新 ID，请谨慎。</li>
        </ul>
      </Panel>
      {dialog}
    </div>
  );
}
