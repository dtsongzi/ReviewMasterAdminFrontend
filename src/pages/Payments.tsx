import { useEffect, useState } from 'react';
import {
  adminApi, type PaymentEvent, type PaymentOrderRow, type PaymentTraceResult, type AuditRow,
} from '../api';

const STATUS_LABEL: Record<string, string> = {
  pending: '待支付', paid: '已支付', closed: '已关闭', refunded: '已退款',
};
const CHANNEL_LABEL: Record<string, string> = { alipay: '支付宝', wechat: '微信支付' };

function yuan(fen: number): string {
  const n = (Number(fen) || 0) / 100;
  return '¥' + (Number.isInteger(n) ? String(n) : n.toFixed(2));
}
function time(ts: number): string {
  return ts ? new Date(Number(ts)).toLocaleString('zh-CN') : '—';
}

/** 支付订单运维：渠道状态、链路追踪、对账、部分退款与敏感操作审计。 */
export function Payments() {
  const [orders, setOrders] = useState<PaymentOrderRow[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [failures, setFailures] = useState<PaymentEvent[]>([]);
  const [channels, setChannels] = useState<{ alipay: boolean; wechat: boolean }>({ alipay: false, wechat: false });
  const [status, setStatus] = useState('');
  const [channel, setChannel] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [refundFor, setRefundFor] = useState<PaymentOrderRow | null>(null);
  const [refundFee, setRefundFee] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [traceNo, setTraceNo] = useState('');
  const [trace, setTrace] = useState<PaymentTraceResult | null>(null);

  async function load() {
    try {
      const [list, logs, events, ch] = await Promise.all([
        adminApi.payments({ limit: 100, status, channel }),
        adminApi.audit(50),
        adminApi.paymentEvents({ result: 'fail', limit: 50 }),
        adminApi.paymentChannels(),
      ]);
      setOrders(list.items);
      setAudit(logs.items);
      setFailures(events.items);
      setChannels(ch);
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    }
  }

  useEffect(() => { void load(); }, [status, channel]);

  async function openTrace(no: string) {
    setError(''); setTraceNo(no); setTrace(null);
    try { setTrace(await adminApi.paymentTrace(no)); }
    catch (e) { setError(e instanceof Error ? e.message : '链路查询失败'); }
  }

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

  /** 按原退款单号核实历史失败退款，绝不重新发起退款，避免二次退款。 */
  async function confirmRefundEntry(no: string, outRequestNo: string) {
    setBusy(true); setError(''); setMsg('');
    try {
      const r = await adminApi.confirmRefund(no, outRequestNo);
      setMsg(r.alreadyConfirmed
        ? `退款单 ${outRequestNo} 已核实过，无需重复处理`
        : `已核实并修正：退款 ${yuan(r.refundFee)}，订单累计已退 ${yuan(r.totalRefundFee)}`);
      setTrace(await adminApi.paymentTrace(no));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '退款核实失败');
    } finally { setBusy(false); }
  }

  async function submitRefund() {
    if (!refundFor) return;
    setBusy(true); setError(''); setMsg('');
    try {
      const fee = Math.round(Number(refundFee) * 100);
      const r = await adminApi.refundPayment(refundFor.out_trade_no, fee, refundReason);
      setRefundFor(null); setRefundFee(''); setRefundReason('');
      setMsg(`退款成功：${yuan(r.refundFee)}，退款单号 ${r.outRequestNo}，该订单剩余可退 ${yuan(r.remainingFen)}`);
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
          <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="状态筛选">
            <option value="">全部状态</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select value={channel} onChange={(e) => setChannel(e.target.value)} aria-label="渠道筛选">
            <option value="">全部渠道</option>
            <option value="alipay">支付宝</option>
            <option value="wechat">微信支付</option>
          </select>
          <button type="button" onClick={reconcile} disabled={busy}>立即对账</button>
        </div>
      </div>

      <div className="storage-bar">
        <span>渠道状态：</span>
        <span className={channels.alipay ? 'ok' : 'err'}>支付宝 {channels.alipay ? '已启用' : '未配置'}</span>
        <span className={channels.wechat ? 'ok' : 'err'}>微信支付 {channels.wechat ? '已启用' : '未配置'}</span>
        <span className="storage-hint">未配置的渠道不会影响另一渠道，缺配置的环境会自动降级。</span>
      </div>

      {msg ? <p className="ok">{msg}</p> : null}
      {error ? <p className="err">{error}</p> : null}

      {failures.length ? (
        <div className="panel">
          <h2>最近支付异常（{failures.length}）</h2>
          <div className="trace-failures">
            {failures.slice(0, 12).map((e) => (
              <button type="button" key={e.id} className="trace-failure" onClick={() => void openTrace(e.out_trade_no)}>
                <span className="trace-code">{e.code || 'UNKNOWN'}</span>
                <span>{e.stageLabel} · {e.message || '—'}</span>
                <span className="muted">{e.out_trade_no} · {time(e.ts)}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <table className="table">
        <thead>
          <tr><th>订单号</th><th>渠道</th><th>用户</th><th>套餐</th><th>金额</th><th>状态</th><th>创建时间</th><th>操作</th></tr>
        </thead>
        <tbody>
          {orders.map((o) => {
            const remaining = o.amount_fen - (o.refund_fee || 0);
            const canRefund = ['paid', 'refunded'].includes(o.status) && remaining > 0;
            return (
              <tr key={o.out_trade_no}>
                <td><button type="button" className="link-btn" onClick={() => void openTrace(o.out_trade_no)}>{o.out_trade_no}</button></td>
                <td>{CHANNEL_LABEL[o.channel || 'alipay'] || o.channel}</td>
                <td>{o.user_id}</td>
                <td>{o.plan_id} · {o.days} 天</td>
                <td>{yuan(o.amount_fen)}{o.refund_fee ? <small>（已退 {yuan(o.refund_fee)}）</small> : null}</td>
                <td>{STATUS_LABEL[o.status] || o.status}</td>
                <td>{time(o.created_at)}</td>
                <td className="row-actions">
                  {canRefund ? (
                    <button type="button" onClick={() => {
                      setRefundFor(o);
                      setRefundFee((remaining / 100).toFixed(2));
                      setRefundReason('');
                    }} disabled={busy}>退款</button>
                  ) : '—'}
                  <button type="button" onClick={() => void openTrace(o.out_trade_no)} disabled={busy}>追踪</button>
                </td>
              </tr>
            );
          })}
          {!orders.length ? <tr><td colSpan={8}>暂无订单</td></tr> : null}
        </tbody>
      </table>

      {refundFor ? (
        <div className="modal-mask" onClick={() => setRefundFor(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-h"><h3>退款确认</h3></div>
            <div className="modal-b">
              <p>订单 {refundFor.out_trade_no}（{CHANNEL_LABEL[refundFor.channel || 'alipay']}）</p>
              <p>可退 {yuan(refundFor.amount_fen - (refundFor.refund_fee || 0))}，原订单 {yuan(refundFor.amount_fen)}</p>
              <label className="fld">本次退款金额（元）
                <input type="number" step="0.01" min="0.01" value={refundFee} onChange={(e) => setRefundFee(e.target.value)} />
              </label>
              <label className="fld">退款原因
                <input type="text" maxLength={200} value={refundReason} placeholder="用户申请退款"
                  onChange={(e) => setRefundReason(e.target.value)} />
              </label>
              <p className="storage-hint">部分退款后订单仍为已支付，可继续退剩余金额；每次退款都有独立流水与审计。</p>
            </div>
            <div className="modal-f">
              <button type="button" onClick={submitRefund} disabled={busy}>确认退款</button>
              <button type="button" onClick={() => setRefundFor(null)} disabled={busy}>取消</button>
            </div>
          </div>
        </div>
      ) : null}

      {traceNo ? (
        <div className="modal-mask" onClick={() => setTraceNo('')}>
          <div className="modal trace-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-h"><h3>支付链路 · {traceNo}</h3></div>
            <div className="modal-b">
              {!trace ? <p>加载中…</p> : (
                <>
                  <h4>诊断建议</h4>
                  <div className="trace-diags">
                    {trace.diagnostics.map((d) => (
                      <div key={d.code} className={`trace-diag ${d.level}`}>
                        <strong>{d.title}</strong>
                        {d.detail ? <div>{d.detail}</div> : null}
                        {d.suggestion ? <div className="muted">建议：{d.suggestion}</div> : null}
                      </div>
                    ))}
                  </div>
                  {trace.order ? (
                    <p className="storage-hint">
                      订单状态 {STATUS_LABEL[trace.order.status] || trace.order.status} · 渠道 {CHANNEL_LABEL[trace.channel]} ·
                      实付 {yuan(trace.order.amount_fen)} · 已退 {yuan(trace.order.refund_fee || 0)}
                    </p>
                  ) : null}
                  <h4>事件时间线（{trace.events.length}）</h4>
                  <table className="table trace-table">
                    <thead><tr><th>时间</th><th>节点</th><th>结果</th><th>事件码</th><th>说明</th></tr></thead>
                    <tbody>
                      {trace.events.map((e) => (
                        <tr key={e.id}>
                          <td>{time(e.ts)}</td>
                          <td>{e.stageLabel}</td>
                          <td><span className={`trace-result ${e.result}`}>{e.resultLabel}</span></td>
                          <td><code>{e.code || '—'}</code></td>
                          <td>{e.message || '—'}</td>
                        </tr>
                      ))}
                      {!trace.events.length ? <tr><td colSpan={5}>暂无事件</td></tr> : null}
                    </tbody>
                  </table>
                  <h4>退款流水（{trace.refunds.length}）</h4>
                  <table className="table trace-table">
                    <thead><tr><th>时间</th><th>金额</th><th>退款单号</th><th>状态</th><th>原因/错误</th><th>操作</th></tr></thead>
                    <tbody>
                      {trace.refunds.map((r) => (
                        <tr key={r.id}>
                          <td>{time(r.ts)}</td>
                          <td>{yuan(r.refund_fee)}</td>
                          <td><code>{r.out_request_no}</code></td>
                          <td>{r.status === 'success' ? '成功' : '失败'}</td>
                          <td>{r.status === 'success' ? (r.reason || '—') : `${r.error_code || ''} ${r.error_message || ''}`}</td>
                          <td>
                            {r.status === 'failed' && trace.channel === 'alipay' && r.out_request_no ? (
                              <button type="button" className="link-btn" disabled={busy}
                                onClick={() => void confirmRefundEntry(traceNo, r.out_request_no)}>
                                核实并修正
                              </button>
                            ) : <span className="muted">—</span>}
                          </td>
                        </tr>
                      ))}
                      {!trace.refunds.length ? <tr><td colSpan={6}>暂无退款流水</td></tr> : null}
                    </tbody>
                  </table>
                </>
              )}
            </div>
            <div className="modal-f">
              <button type="button" onClick={() => setTraceNo('')}>关闭</button>
            </div>
          </div>
        </div>
      ) : null}

      <h2>敏感操作审计</h2>
      <table className="table">
        <thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>对象</th><th>详情</th></tr></thead>
        <tbody>
          {audit.map((a) => (
            <tr key={a.id}>
              <td>{time(a.ts)}</td>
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
