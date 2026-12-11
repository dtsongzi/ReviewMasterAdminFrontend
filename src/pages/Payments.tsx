import { useEffect, useState } from 'react';
import {
  adminApi, type PaymentEvent, type PaymentOrderRow, type PaymentTraceResult, type AuditRow,
  type RefundRequestRow,
} from '../api';
import { fmtInt } from '../format';

const STATUS_LABEL: Record<string, string> = {
  pending: '待支付', paid: '已支付', closed: '已关闭', refunded: '已退款',
};
const CHANNEL_LABEL: Record<string, string> = { alipay: '支付宝', wechat: '微信支付' };
const REQUEST_LABEL: Record<string, string> = {
  pending: '待审核', approved: '已退款', rejected: '已拒绝', failed: '退款失败',
  superseded: '已由新申请取代',
};

const PAGE_SIZE = 20;         // 订单/退款申请分页；后端支持 limit+offset
const CAP_HINT = 50;          // 审计/异常事件后端上限，超出需明确提示截断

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
  const [orderPage, setOrderPage] = useState(0);
  const [orderTotal, setOrderTotal] = useState(0);
  const [requestPage, setRequestPage] = useState(0);
  const [requestTotal, setRequestTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [requests, setRequests] = useState<RefundRequestRow[]>([]);
  const [requestFilter, setRequestFilter] = useState('pending');
  const [failures, setFailures] = useState<PaymentEvent[]>([]);
  const [channels, setChannels] = useState<{ alipay: boolean; wechat: boolean }>({ alipay: false, wechat: false });
  const [status, setStatus] = useState('');
  const [channel, setChannel] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [approveFor, setApproveFor] = useState<RefundRequestRow | null>(null);
  const [approveFee, setApproveFee] = useState('');
  const [approveReason, setApproveReason] = useState('');
  const [rejectFor, setRejectFor] = useState<RefundRequestRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [traceNo, setTraceNo] = useState('');
  const [trace, setTrace] = useState<PaymentTraceResult | null>(null);

  async function load() {
    setLoading(true);
    try {
      const [list, logs, reqs, events, ch] = await Promise.all([
        adminApi.payments({ limit: PAGE_SIZE, offset: orderPage * PAGE_SIZE, status, channel }),
        adminApi.audit(CAP_HINT),
        adminApi.refundRequests({ status: requestFilter, limit: PAGE_SIZE, offset: requestPage * PAGE_SIZE }),
        adminApi.paymentEvents({ result: 'fail', limit: CAP_HINT }),
        adminApi.paymentChannels(),
      ]);
      setOrders(list.items);
      setOrderTotal(list.total || 0);
      setAudit(logs.items);
      setRequests(reqs.items);
      setRequestTotal(reqs.total || 0);
      setFailures(events.items);
      setChannels(ch);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    } finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, [status, channel, requestFilter, orderPage, requestPage]);

  const orderPages = Math.max(1, Math.ceil(orderTotal / PAGE_SIZE));
  const requestPages = Math.max(1, Math.ceil(requestTotal / PAGE_SIZE));

  useEffect(() => {
    if (orderPage > 0 && orderPage >= orderPages) setOrderPage(orderPages - 1);
    if (requestPage > 0 && requestPage >= requestPages) setRequestPage(requestPages - 1);
  }, [orderPage, orderPages, requestPage, requestPages]);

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

  /** 审核通过：只有这里会触发真实退款；金额默认取申请快照，可由管理员调低。 */
  async function approveRefund() {
    if (!approveFor) return;
    setBusy(true); setError(''); setMsg('');
    try {
      const fee = Math.round(Number(approveFee) * 100);
      const r = await adminApi.approveRefundRequest(approveFor.id, fee, approveReason);
      setApproveFor(null); setApproveFee(''); setApproveReason('');
      setMsg(`审核通过并退款：${yuan(r.refundFee)}，退款单号 ${r.outRequestNo}`);
      if (traceNo === approveFor.out_trade_no) setTrace(await adminApi.paymentTrace(approveFor.out_trade_no));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '审核退款失败');
    } finally { setBusy(false); }
  }

  async function rejectRefund() {
    if (!rejectFor) return;
    setBusy(true); setError(''); setMsg('');
    try {
      const r = await adminApi.rejectRefundRequest(rejectFor.id, rejectReason || '管理员拒绝');
      setRejectFor(null); setRejectReason('');
      setMsg(`已拒绝退款申请 #${r.requestId}，未执行退款`);
      if (traceNo === rejectFor.out_trade_no) setTrace(await adminApi.paymentTrace(rejectFor.out_trade_no));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '拒绝申请失败');
    } finally { setBusy(false); }
  }

  function openApprove(r: RefundRequestRow) {
    setApproveFor(r);
    setApproveFee((r.amount_fen / 100).toFixed(2));
    setApproveReason(r.reason || '');
    setRejectFor(null);
    setRejectReason('');
    setError(''); setMsg('');
  }

  /** 审核弹窗内直接切到拒绝：两种处置在同一入口完成，不必回到列表找按钮。 */
  function openReject(r: RefundRequestRow) {
    setApproveFor(null);
    setApproveFee('');
    setApproveReason('');
    setRejectFor(r);
    setRejectReason('');
    setError(''); setMsg('');
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>支付订单</h1>
        <div className="toolbar">
          <select value={status} onChange={(e) => { setStatus(e.target.value); setOrderPage(0); }} aria-label="状态筛选">
            <option value="">全部状态</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select value={channel} onChange={(e) => { setChannel(e.target.value); setOrderPage(0); }} aria-label="渠道筛选">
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

      {loading ? <p className="storage-hint" role="status">正在加载订单与退款数据…</p> : null}
      {msg ? <p className="ok">{msg}</p> : null}
      {error ? <p className="err">{error}</p> : null}

      {failures.length ? (
        <div className="panel">
          <h2>最近支付异常（{failures.length}{failures.length >= CAP_HINT ? `，仅显示最近 ${CAP_HINT} 条` : ''}）</h2>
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

      <div className="panel">
        <div className="page-head">
          <h2>退款审核（本页 {requests.length} / 共 {fmtInt(requestTotal)}）</h2>
          <select value={requestFilter} onChange={(e) => { setRequestFilter(e.target.value); setRequestPage(0); }} aria-label="退款申请状态筛选">
            <option value="pending">待审核</option>
            <option value="failed">退款失败</option>
            <option value="approved">已退款</option>
            <option value="rejected">已拒绝</option>
            <option value="superseded">已由新申请取代</option>
            <option value="">全部申请</option>
          </select>
        </div>
        <div className="table-scroll">
        <table className="table">
          <thead>
            <tr><th>申请</th><th>订单号</th><th>用户</th><th>渠道</th><th>申请金额</th><th>原因</th><th>状态</th><th>操作</th></tr>
          </thead>
          <tbody>
            {requests.map((r) => (
              <tr key={r.id}>
                <td>#{r.id}<br /><small className="muted">{time(r.ts)}</small></td>
                <td><button type="button" className="link-btn" onClick={() => void openTrace(r.out_trade_no)}>{r.out_trade_no}</button></td>
                <td>{r.user_id}</td>
                <td>{CHANNEL_LABEL[r.channel] || r.channel}</td>
                <td>{yuan(r.amount_fen)}</td>
                <td>{r.reason || '—'}</td>
                <td>{REQUEST_LABEL[r.status] || r.status}{r.review_note ? <small className="muted"><br />{r.review_note}</small> : null}</td>
                <td className="row-actions">
                  {r.status === 'pending' || r.status === 'failed' ? (
                    <>
                      <button type="button" onClick={() => openApprove(r)} disabled={busy}>
                        {r.status === 'failed' ? '重试退款' : '审核通过'}
                      </button>
                      {r.status === 'pending' ? (
                        <button type="button" className="btn-danger" onClick={() => openReject(r)} disabled={busy}>拒绝</button>
                      ) : null}
                    </>
                  ) : <span className="muted">{r.status === 'superseded' ? '已由新申请取代' : (r.reviewer || '—')}</span>}
                </td>
              </tr>
            ))}
            {!requests.length ? <tr><td colSpan={8}>暂无{REQUEST_LABEL[requestFilter] || ''}退款申请</td></tr> : null}
          </tbody>
        </table>
        </div>
        <div className="pager">
          <span>共 {fmtInt(requestTotal)} 条 · 第 {requestPage + 1} / {requestPages} 页</span>
          <button type="button" disabled={requestPage <= 0} onClick={() => setRequestPage(0)}>首页</button>
          <button type="button" disabled={requestPage <= 0} onClick={() => setRequestPage((p) => Math.max(0, p - 1))}>上一页</button>
          <button type="button" disabled={requestPage >= requestPages - 1} onClick={() => setRequestPage((p) => Math.min(requestPages - 1, p + 1))}>下一页</button>
          <button type="button" disabled={requestPage >= requestPages - 1} onClick={() => setRequestPage(requestPages - 1)}>末页</button>
        </div>
        <p className="storage-hint">用户只能提交申请；只有点击「审核通过」才会调用支付渠道退款，拒绝与审核期间均不改变订单和会员状态。同一订单的审核中申请不可重复提交；失败单被新申请取代后不能再重试，原失败原因、审核人与时间保留在追踪记录中供查单。</p>
      </div>

      <div className="page-head"><h2>支付订单（共 {fmtInt(orderTotal)}）</h2></div>
      <div className="table-scroll">
      <table className="table">
        <thead>
          <tr><th>订单号</th><th>渠道</th><th>用户</th><th>套餐</th><th>金额</th><th>状态</th><th>创建时间</th><th>操作</th></tr>
        </thead>
        <tbody>
          {orders.map((o) => {
            const pending = requests.find((r) => r.out_trade_no === o.out_trade_no && r.status === 'pending');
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
                  {pending ? <span className="muted">审核中</span> : null}
                  <button type="button" onClick={() => void openTrace(o.out_trade_no)} disabled={busy}>追踪</button>
                </td>
              </tr>
            );
          })}
          {!orders.length ? <tr><td colSpan={8}>暂无订单</td></tr> : null}
        </tbody>
      </table>
      </div>
      <div className="pager">
        <span>第 {orderPage + 1} / {orderPages} 页</span>
        <button type="button" disabled={orderPage <= 0} onClick={() => setOrderPage(0)}>首页</button>
        <button type="button" disabled={orderPage <= 0} onClick={() => setOrderPage((p) => Math.max(0, p - 1))}>上一页</button>
        <button type="button" disabled={orderPage >= orderPages - 1} onClick={() => setOrderPage((p) => Math.min(orderPages - 1, p + 1))}>下一页</button>
        <button type="button" disabled={orderPage >= orderPages - 1} onClick={() => setOrderPage(orderPages - 1)}>末页</button>
      </div>

      {approveFor ? (
        <div className="modal-mask" onClick={() => setApproveFor(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-h"><h3>审核通过并退款</h3></div>
            <div className="modal-b">
              <p>申请 #{approveFor.id} · 订单 {approveFor.out_trade_no}（{CHANNEL_LABEL[approveFor.channel]}）</p>
              <p>用户申请 {yuan(approveFor.amount_fen)}，原因：{approveFor.reason || '—'}</p>
              <label className="fld">实际退款金额（元）
                <input type="number" step="0.01" min="0.01" max={approveFor.amount_fen / 100}
                  value={approveFee} onChange={(e) => setApproveFee(e.target.value)} />
              </label>
              <label className="fld">审核备注
                <input type="text" maxLength={200} value={approveReason}
                  onChange={(e) => setApproveReason(e.target.value)} />
              </label>
              <p className="storage-hint">确认后将立即向{approveFor.channel === 'wechat' ? '微信支付' : '支付宝'}发起退款，并回收对应会员天数；请核对金额后再操作。</p>
            </div>
            <div className="modal-f">
              <button type="button" className="btn-danger" onClick={() => openReject(approveFor)} disabled={busy}>拒绝申请</button>
              <button type="button" onClick={() => setApproveFor(null)} disabled={busy}>取消</button>
              <button type="button" onClick={() => void approveRefund()} disabled={busy}>确认审核通过</button>
            </div>
          </div>
        </div>
      ) : null}

      {rejectFor ? (
        <div className="modal-mask" onClick={() => setRejectFor(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-h"><h3>拒绝退款申请</h3></div>
            <div className="modal-b">
              <p>申请 #{rejectFor.id} · 订单 {rejectFor.out_trade_no}</p>
              <label className="fld">拒绝原因
                <input type="text" maxLength={200} value={rejectReason} placeholder="例如：订单已过退款期限"
                  onChange={(e) => setRejectReason(e.target.value)} />
              </label>
              <p className="storage-hint">拒绝不会调用支付渠道，订单与会员状态保持不变；用户可补充理由后重新申请。</p>
            </div>
            <div className="modal-f">
              <button type="button" onClick={() => setRejectFor(null)} disabled={busy}>取消</button>
              {rejectFor.status === 'pending' ? (
                <button type="button" onClick={() => openApprove(rejectFor)} disabled={busy}>改为审核通过</button>
              ) : null}
              <button type="button" className="btn-danger" onClick={() => void rejectRefund()} disabled={busy}>确认拒绝</button>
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
                  <h4>退款申请（{trace.requests.length}）</h4>
                  <table className="table trace-table">
                    <thead><tr><th>时间</th><th>申请金额</th><th>状态</th><th>原因</th><th>审核人/备注</th></tr></thead>
                    <tbody>
                      {trace.requests.map((r) => (
                        <tr key={r.id}>
                          <td>#{r.id} · {time(r.ts)}</td>
                          <td>{yuan(r.amount_fen)}</td>
                          <td>{REQUEST_LABEL[r.status] || r.status}</td>
                          <td>{r.reason || '—'}</td>
                          <td>{r.reviewer || '—'}{r.review_note ? ` · ${r.review_note}` : ''}</td>
                        </tr>
                      ))}
                      {!trace.requests.length ? <tr><td colSpan={5}>暂无退款申请</td></tr> : null}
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

      <h2>敏感操作审计（最近 {audit.length}{audit.length >= CAP_HINT ? `，上限 ${CAP_HINT} 条` : ''}）</h2>
      <div className="table-scroll">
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
    </div>
  );
}
