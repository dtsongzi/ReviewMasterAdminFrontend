import { useEffect, useState } from 'react';
import { adminApi, type AuditRow, type PaymentOrderRow } from '../api';

const STATUS_LABEL: Record<string, string> = {
  pending: '待支付', paid: '已支付', closed: '已关闭', refunded: '已退款',
};

/** 支付订单运维：主动对账、单笔退款、敏感操作审计。 */
export function Payments() {
  const [orders, setOrders] = useState<PaymentOrderRow[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [status, setStatus] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refundFor, setRefundFor] = useState<PaymentOrderRow | null>(null);
  const [refundFee, setRefundFee] = useState('');

  async function load() {
    try {
      const [list, logs] = await Promise.all([
        adminApi.payments({ limit: 100, status }),
        adminApi.audit(50),
      ]);
      setOrders(list.items);
      setAudit(logs.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    }
  }

  useEffect(() => { void load(); }, [status]);

  async function reconcile() {
    setBusy(true); setMsg(''); setError('');
    try {
      const r = await adminApi.reconcilePayments();
      setMsg(`对账完成：检查 ${r.checked} 单，补发 ${r.synced} 单，关闭 ${r.closed} 单，失败 ${r.failed} 单`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '对账失败');
    } finally { setBusy(false); }
  }

  async function submitRefund() {
    if (!refundFor) return;
    setBusy(true); setError(''); setMsg('');
    try {
      const fee = Math.round(Number(refundFee) * 100);
      await adminApi.refundPayment(refundFor.out_trade_no, fee);
      setRefundFor(null); setRefundFee('');
      setMsg('退款已提交，订单状态已更新');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '退款失败');
    } finally { setBusy(false); }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>支付订单</h1>
        <div className="toolbar">
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">全部状态</option>
            <option value="pending">待支付</option>
            <option value="paid">已支付</option>
            <option value="closed">已关闭</option>
            <option value="refunded">已退款</option>
          </select>
          <button type="button" onClick={reconcile} disabled={busy}>立即对账</button>
        </div>
      </div>
      {msg ? <p className="ok">{msg}</p> : null}
      {error ? <p className="err">{error}</p> : null}

      <table className="table">
        <thead>
          <tr><th>订单号</th><th>用户</th><th>套餐</th><th>金额</th><th>状态</th><th>创建时间</th><th>操作</th></tr>
        </thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.out_trade_no}>
              <td>{o.out_trade_no}</td>
              <td>{o.user_id}</td>
              <td>{o.plan_id} · {o.days} 天</td>
              <td>¥{(o.amount_fen / 100).toFixed(2)}</td>
              <td>{STATUS_LABEL[o.status] || o.status}</td>
              <td>{new Date(o.created_at).toLocaleString('zh-CN')}</td>
              <td>
                {o.status === 'paid' ? (
                  <button type="button" onClick={() => {
                    setRefundFor(o);
                    setRefundFee(((o.amount_fen - (o.refund_fee || 0)) / 100).toFixed(2));
                  }} disabled={busy}>退款</button>
                ) : '—'}
              </td>
            </tr>
          ))}
          {!orders.length ? <tr><td colSpan={7}>暂无订单</td></tr> : null}
        </tbody>
      </table>

      {refundFor ? (
        <div className="panel">
          <h2>退款确认</h2>
          <p>订单 {refundFor.out_trade_no}，可退 ¥{((refundFor.amount_fen - (refundFor.refund_fee || 0)) / 100).toFixed(2)}</p>
          <input type="number" step="0.01" min="0.01" value={refundFee} onChange={(e) => setRefundFee(e.target.value)} />
          <button type="button" onClick={submitRefund} disabled={busy}>确认退款</button>
          <button type="button" onClick={() => setRefundFor(null)} disabled={busy}>取消</button>
        </div>
      ) : null}

      <h2>敏感操作审计</h2>
      <table className="table">
        <thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>对象</th><th>详情</th></tr></thead>
        <tbody>
          {audit.map((a) => (
            <tr key={a.id}>
              <td>{new Date(a.ts).toLocaleString('zh-CN')}</td>
              <td>{a.admin}（{a.role}）</td>
              <td>{a.action}</td>
              <td>{a.target || '—'}</td>
              <td>{a.detail || '—'}</td>
            </tr>
          ))}
          {!audit.length ? <tr><td colSpan={5}>暂无审计记录</td></tr> : null}
        </tbody>
      </table>
    </div>
  );
}
