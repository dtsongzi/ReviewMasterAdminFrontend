import { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../api';
import type { MonitorResult } from '../api';
import { Empty, ErrorMsg, Kpi, Panel } from '../components/ui';
import { fmtDateTime, fmtInt } from '../format';

const LEVEL_LABEL: Record<string, string> = {
  critical: '严重',
  warn: '注意',
  info: '提示',
};

/** 上线值守视图：一屏判断系统、通道、支付与异常是否需要人工介入。 */
export function Monitor() {
  const [data, setData] = useState<MonitorResult | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [auto, setAuto] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await adminApi.monitor());
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => { void load(); }, 30000);
    return () => clearInterval(t);
  }, [auto, load]);

  return (
    <div className="page">
      <div className="page-head">
        <h1>运维监控</h1>
        <div className="toolbar" style={{ margin: 0 }}>
          <label className="auto-toggle">
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
            每 30 秒自动刷新
          </label>
          <button className="btn-ghost" type="button" onClick={() => void load()} disabled={loading}>
            {loading ? '刷新中…' : '刷新'}
          </button>
        </div>
      </div>
      <ErrorMsg msg={error} />
      {!data ? <div className="loading">加载中…</div> : (
        <>
          <div className="kpi-grid">
            <Kpi label="数据库" value={data.health.db === 'ok' ? '正常' : '异常'}
              accent={data.health.db === 'ok' ? '#059669' : '#dc2626'} />
            <Kpi label="邮件验证码" value={data.channels.email ? '已启用' : '未配置'}
              accent={data.channels.email ? '#059669' : '#dc2626'} />
            <Kpi label="支付宝支付" value={data.channels.alipay ? '已启用' : '未配置'}
              accent={data.channels.alipay ? '#059669' : '#b45309'} />
            <Kpi label="用户总数" value={fmtInt(data.totals.users)}
              sub={`会员 ${fmtInt(data.totals.members)} · 封禁 ${fmtInt(data.totals.bannedUsers)}`} />
            <Kpi label="今日新增" value={fmtInt(data.today.newUsers)} accent="#4f46e5" sub="近 24 小时" />
            <Kpi label="今日活跃" value={fmtInt(data.today.activeUsers)} accent="#4f46e5" sub="埋点去重用户" />
            <Kpi label="今日支付" value={fmtInt(data.today.paidOrders)} accent="#059669"
              sub={`¥${((data.today.paidAmountFen - data.today.refundedAmountFen) / 100).toFixed(2)} 净收入`} />
            <Kpi label="超时未支付" value={fmtInt(data.recent.stalePendingOrders)}
              accent={data.recent.stalePendingOrders ? '#dc2626' : undefined}
              sub="建议执行对账" />
          </div>

          <Panel title="处理建议" extra={<span className="muted">更新于 {fmtDateTime(data.generatedAt)}</span>}>
            {data.alerts.length === 0 ? <Empty text="当前没有需要处理的告警" /> : (
              <div className="monitor-alerts">
                {data.alerts.map((a, i) => (
                  <div className={'monitor-alert ' + a.level} key={i}>
                    <span className="monitor-alert__level">{LEVEL_LABEL[a.level] || a.level}</span>
                    <span>{a.text}</span>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="运行信息">
            <table className="table">
              <tbody>
                <tr><th>运行环境</th><td>{data.health.env}</td><th>构建版本</th><td className="mono">{data.health.build}</td></tr>
                <tr><th>进程运行</th><td>{Math.round(data.health.uptime / 60)} 分钟</td><th>埋点事件（24h）</th><td>{fmtInt(data.today.events)}</td></tr>
                <tr><th>错误事件（24h）</th><td>{fmtInt(data.today.errors)}</td><th>后台敏感操作（24h）</th><td>{fmtInt(data.recent.audit24h)}</td></tr>
                <tr><th>累计订单</th><td>{fmtInt(data.totals.orders)}</td><th>累计已支付</th><td>{fmtInt(data.totals.paidOrders)}</td></tr>
                <tr><th>今日退款</th><td>¥{(data.today.refundedAmountFen / 100).toFixed(2)}</td><th>今日转化</th><td>{fmtInt(data.today.conversions)}</td></tr>
              </tbody>
            </table>
          </Panel>
        </>
      )}
    </div>
  );
}
