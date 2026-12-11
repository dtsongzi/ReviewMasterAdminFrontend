import { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../api';
import type { AlertHistory, BackupList, MonitorResult, ServerStatus } from '../api';
import { useAuth } from '../auth';
import { Empty, ErrorMsg, Kpi, Panel } from '../components/ui';
import { fmtDateTime, fmtInt } from '../format';

const LEVEL_LABEL: Record<string, string> = {
  critical: '严重', warn: '注意', info: '提示',
};

function fmtBytes(n: number | null | undefined): string {
  const v = Number(n) || 0;
  if (v < 1024) return v + ' B';
  const units = ['KB', 'MB', 'GB', 'TB'];
  let x = v / 1024;
  let i = 0;
  while (x >= 1024 && i < units.length - 1) { x /= 1024; i += 1; }
  return x.toFixed(x >= 10 ? 0 : 1) + ' ' + units[i];
}

function fmtMinutes(sec: number | null | undefined): string {
  const n = Number(sec) || 0;
  return n >= 60 ? (n / 60).toFixed(1) + ' 小时' : Math.round(n) + ' 秒';
}

/** 上线值守视图：一屏判断系统、通道、支付、备份与异常是否需要人工介入。 */
export function Monitor() {
  const { superAdmin } = useAuth();
  const [data, setData] = useState<MonitorResult | null>(null);
  const [server, setServer] = useState<ServerStatus | null>(null);
  const [alerts, setAlerts] = useState<AlertHistory | null>(null);
  const [backups, setBackups] = useState<BackupList | null>(null);
  const [backupsLoading, setBackupsLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [busyBackup, setBusyBackup] = useState(false);
  const [auto, setAuto] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setBackupsLoading(true);
    setError('');
    try {
      const results = await Promise.all([
        adminApi.monitor(),
        adminApi.serverStatus(),
        adminApi.alerts(50),
        superAdmin ? adminApi.backups().catch(() => null) : Promise.resolve(null),
      ]);
      setData(results[0]);
      setServer(results[1]);
      setAlerts(results[2]);
      if (superAdmin) setBackups(results[3]);
      setBackupsLoading(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }, [superAdmin]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => { void load(); }, 30000);
    return () => clearInterval(t);
  }, [auto, load]);

  async function runBackup() {
    setBusyBackup(true); setError(''); setNotice('');
    try {
      const r = await adminApi.createBackup();
      setBackups(r.backups);
      setNotice('备份已生成并通过完整性校验');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '备份失败');
    } finally { setBusyBackup(false); }
  }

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
      {notice ? <p className="ok">{notice}</p> : null}

      <Panel title="服务器运行状态" extra={<span className="muted">{server ? server.host + ' · ' + server.platform : '读取中…'}</span>}>
        {!server ? <div className="loading">加载中…</div> : (
          <div className="kpi-grid">
            <Kpi label="CPU 核心" value={fmtInt(server.cpu.cores)} sub={'1 分钟负载 ' + server.cpu.load1m.toFixed(2)} />
            <Kpi label="内存使用" value={server.memory.usedPct + '%'} accent={server.memory.usedPct > 85 ? '#dc2626' : '#059669'}
              sub={fmtBytes(server.memory.used) + ' / ' + fmtBytes(server.memory.total)} />
            <Kpi label="进程内存" value={fmtBytes(server.memory.processRss)} sub={'已运行 ' + fmtMinutes(server.uptime.process)} />
            <Kpi label="部署磁盘" value={server.disks.deploy && server.disks.deploy.usedPct != null ? server.disks.deploy.usedPct + '%' : '—'}
              accent={server.disks.deploy && (server.disks.deploy.usedPct || 0) > 85 ? '#dc2626' : undefined}
              sub={server.disks.deploy && server.disks.deploy.error ? server.disks.deploy.error :
                (server.disks.deploy && server.disks.deploy.mount) || ''} />
            <Kpi label="备份磁盘" value={server.disks.backup && server.disks.backup.usedPct != null ? server.disks.backup.usedPct + '%' : '—'}
              sub={server.disks.backup && server.disks.backup.mount ? server.disks.backup.mount : ''} />
            <Kpi label="系统运行" value={fmtMinutes(server.uptime.system)} sub={server.node} />
          </div>
        )}
      </Panel>

      {!data ? <div className="loading">加载中…</div> : (
        <>
          <div className="kpi-grid">
            <Kpi label="数据库" value={data.health.db === 'ok' ? '正常' : '异常'}
              accent={data.health.db === 'ok' ? '#059669' : '#dc2626'} />
            <Kpi label="邮件验证码" value={data.channels.email ? '已启用' : '未配置'}
              accent={data.channels.email ? '#059669' : '#dc2626'}
              sub={data.channels.emailStats ? '已发 ' + fmtInt(data.channels.emailStats.sent) + ' · 失败 ' + fmtInt(data.channels.emailStats.failed) : ''} />
            <Kpi label="支付宝支付" value={data.channels.alipay ? '已启用' : '未配置'}
              accent={data.channels.alipay ? '#059669' : '#b45309'} />
            <Kpi label="用户总数" value={fmtInt(data.totals.users)}
              sub={`会员 ${fmtInt(data.totals.members)} · 封禁 ${fmtInt(data.totals.bannedUsers)}`} />
            <Kpi label="今日新增" value={fmtInt(data.today.newUsers)} accent="#4f46e5" sub="近 24 小时" />
            <Kpi label="今日支付" value={fmtInt(data.today.paidOrders)} accent="#059669"
              sub={`¥${((data.today.paidAmountFen - data.today.refundedAmountFen) / 100).toFixed(2)} 净收入`} />
            <Kpi label="超时未支付" value={fmtInt(data.recent.stalePendingOrders)}
              accent={data.recent.stalePendingOrders ? '#dc2626' : undefined} sub="建议执行对账" />
            <Kpi label="今日日志 ERROR" value={fmtInt(data.logSummary && data.logSummary.error)}
              accent={data.logSummary && data.logSummary.error ? '#dc2626' : undefined}
              sub={data.logSummary ? '采样 ' + fmtInt(data.logSummary.sampled) + ' 条' : ''} />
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

          <Panel title="支付漏斗与通道">
            <div className="table-scroll">
            <table className="table">
              <tbody>
                <tr><th>创建订单</th><td>{fmtInt(data.paymentFunnel.created)}</td><th>支付宝已支付</th><td>{fmtInt(data.paymentFunnel.paid)}</td></tr>
                <tr><th>会员已开通</th><td>{fmtInt(data.paymentFunnel.granted)}</td><th>关闭 / 退款</th><td>{fmtInt(data.paymentFunnel.closed)} / {fmtInt(data.paymentFunnel.refunded)}</td></tr>
                <tr><th>最近对账</th><td>{fmtDateTime(data.paymentFunnel.lastReconcileAt)}</td><th>DirectMail 验证成功</th><td>{fmtInt(data.channels.emailStats && data.channels.emailStats.verified)}</td></tr>
                <tr><th>构建版本</th><td className="mono">{data.health.build}</td><th>运行环境</th><td>{data.health.env}</td></tr>
              </tbody>
            </table>
            </div>
          </Panel>

          {superAdmin ? (
            <Panel title="数据库备份" extra={
              <button className="btn-primary" type="button" onClick={() => void runBackup()} disabled={busyBackup}>
                {busyBackup ? '备份中…' : '立即备份'}
              </button>
            }>
              <p className="warn">下载会带来安全风险：备份含全部用户邮箱、业务数据与密码哈希，且下载后无法远程撤回。仅超管可操作，每次下载都会写入审计；请存到本地加密目录并及时删除。</p>
              {backupsLoading ? <Empty text="加载中…" /> : !backups ? <Empty text="无读取权限或暂无备份" /> : !backups.available ? (
                <Empty text={backups.message || '备份目录不可读'} />
              ) : backups.items.length === 0 ? <Empty text="暂无备份文件" /> : (
                <div className="table-scroll">
                <table className="table">
                  <thead><tr><th>文件</th><th>类型</th><th>大小</th><th>时间</th><th>下载</th></tr></thead>
                  <tbody>
                    {backups.items.map((b) => (
                      <tr key={b.name}>
                        <td className="mono">{b.name}</td>
                        <td>{b.kind === 'media' ? '媒体资产' : '数据库'}</td>
                        <td>{fmtBytes(b.size)}</td>
                        <td>{fmtDateTime(b.createdAt)}</td>
                        <td><a className="btn-ghost" href={adminApi.backupUrl(b.name)} rel="noreferrer" download>下载</a></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              )}
            </Panel>
          ) : null}

          <Panel title="告警历史" extra={<span className="muted">最近 50 条</span>}>
            {!alerts || alerts.items.length === 0 ? <Empty text={alerts && alerts.message ? alerts.message : '暂无告警'} /> : (
              <div className="monitor-alerts">
                {alerts.items.map((a, i) => (
                  <div className={'monitor-alert ' + a.level} key={i}>
                    <span className="monitor-alert__level">{fmtDateTime(a.ts)}</span>
                    <span>{a.message}</span>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
