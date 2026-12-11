// 管理后台 API 客户端：令牌存储、错误码处理、各数据端点类型。

// 所有接口统一带 /reviewmaster 前缀（公网根 /api/* 不可达）。
// 以前只在生产构建由 .env.production 注入，本地裸 /api/* 与线上口径不一致；
// 现在默认就有前缀，Vite 代理原样转发到本机后端，由后端剥前缀。
const BASE = (import.meta.env.VITE_API_BASE || '/reviewmaster').replace(/\/+$/, '');

// 生产与测试后台部署在同一 origin，localStorage 按 origin 共享。测试构建的前缀含
// /reviewmaster-test，给令牌 key 加命名空间，避免把生产管理员令牌带到测试环境。
const TOKEN_NS = /-test(?:\/|$)/.test(BASE) ? ':test' : '';
const TOKEN_KEY = 'rm_admin_token' + TOKEN_NS;
const USER_KEY = 'rm_admin_user' + TOKEN_NS;
const SUPER_KEY = 'rm_admin_super' + TOKEN_NS;

export class ApiError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

export function getToken(): string | null {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}
export function getUsername(): string {
  try { return localStorage.getItem(USER_KEY) || ''; } catch { return ''; }
}
export function isSuper(): boolean {
  try { return localStorage.getItem(SUPER_KEY) === '1'; } catch { return false; }
}
export function saveSession(token: string, username: string, superAdmin = false): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, username);
    localStorage.setItem(SUPER_KEY, superAdmin ? '1' : '0');
  } catch { /* ignore */ }
}
export function clearSession(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(SUPER_KEY);
  } catch { /* ignore */ }
}

export interface Overview {
  days: number; totalUsers: number; members: number; newUsers: number;
  activeUsers: number; events: number; conversions: number; errors: number;
}
export interface MemberState {
  plan: string; isPro: boolean; isTrial: boolean; trialUsed: boolean;
  expireAt: number | null; since: number | null; daysLeft: number;
}
export interface UsedCode { code: string; plan: string; days: number; usedAt: number | null; }
export interface UserRow {
  id: string; email: string | null; phone: string | null; nickname: string | null;
  createdAt: number | null; via: string | null; member: MemberState; lastActive: number | null;
  banned: boolean; banReason: string | null; bannedAt: number | null; usedCode: UsedCode | null;
  // 超管重置后的初始密码（仅未改密时可查看），用户自助改密后标记清除、密码置空
  mustChangePassword: boolean; initialPassword: string | null;
}
export interface UsersResult { items: UserRow[]; total: number; page: number; size: number; }

// 已注销账号留档：注销前的账号快照，不含密码/令牌。
export interface DeletedAccountRow {
  id: number; user_id: string; email: string; phone: string | null; nickname: string | null;
  plan: string; via: string | null; created_at: number | null; deleted_at: number; reason: string;
}
export interface DeletedAccountsResult {
  items: DeletedAccountRow[]; total: number; page: number; size: number;
}

export interface MemberCode {
  code: string; plan: string; days: number; note: string | null;
  createdAt: number;
  soldAt: number | null; soldBy: string | null;
  usedBy: string | null; usedAt: number | null; activatedAt: number | null;
  revokedAt: number | null; discardedAt: number | null; discardedBy: string | null;
  status: 'unused' | 'sold' | 'activated' | 'discarded';
  usedUser?: { id: string; email: string | null } | null;
}
export interface CodesResult {
  items: MemberCode[]; total: number;
  counts: { all: number; unused: number; sold: number; activated: number; discarded: number };
  status: string; q: string;
}
/** 批量操作逐码结算：一部分码状态已变时，其它码仍可成功。 */
export interface BatchCodeItem {
  code: string; ok: boolean; status: string | null;
  error?: string; errorCode?: string;
}
export interface BatchCodesResult {
  items: BatchCodeItem[];
  summary: { requested: number; succeeded: number; failed: number };
}
export interface AnalyticsStats {
  received: number; written: number; dropped: number; flushFails: number;
  rows: number; lastAt: number | null;
}
export interface TopEvent { eventName: string; count: number; users: number; conversions: number; }

export interface LogRecord { ts: string; level: string; module: string; message: string; stack: string; }
export interface LogsResult {
  available: boolean;
  date: string;
  hour: number | null;
  files: string[];
  window: { start: string; end: string } | null;
  total: number;
  returned: number;
  truncated: boolean;
  records: LogRecord[];
  message?: string;
}
export interface ModuleMetric {
  module: string; views: number; impressions: number; clicks: number; conversions: number;
  errors: number; users: number; ctr: number; conversionRate: number; errorRate: number; penetration: number;
}
export interface BusinessResult { days: number; totalUsers: number; modules: ModuleMetric[]; }
export interface ApiMetric { name: string; count: number; avg: number; p50: number; p95: number; max: number; errorRate: number; }
export interface ScreenMetric { name: string; count: number; avg: number; p75: number; max: number; }
export interface PerfStat { count: number; avg: number; p75: number; max: number; }
/** 单个页面的性能汇总：perf 里没有的指标说明该页暂无样本。 */
export interface PageMetric {
  page: string; module: string; views: number; users: number; errors: number;
  perf: Record<string, PerfStat>;
  api: { count: number; avg: number; p95: number; errorRate: number };
  fcpP75: number; lcpP75: number; routeP75: number; apiP95: number; apiErrorRate: number;
}
export interface PageOption { page: string; module: string; views: number; }
export interface PerformanceResult {
  days: number;
  page: string;               // 当前筛选的页面，'' 表示全部
  pages: PageOption[];        // 下拉选项（始终为全部页面）
  api: ApiMetric[];           // 受 page 过滤
  screen: ScreenMetric[];     // 受 page 过滤
  breakdown: PageMetric[];    // 各页面横向对比（不受 page 过滤）
}
// 会员模块可见性：免费可见 / 会员专享 / 暂不开放
export type ModuleLevel = 'free' | 'pro' | 'hidden';
export interface ModuleAccessItem {
  key: string; label: string; group: string; groupKey: string;
  defaultLevel: ModuleLevel; level: ModuleLevel; apis: string[];
}
export interface LevelMeta { id: ModuleLevel; label: string; hint: string; }
export interface ModuleAccessResult {
  ok: boolean;
  levels: Record<string, ModuleLevel>;
  freeKeys: string[]; proKeys: string[]; hiddenKeys: string[];
  proApis: string[]; warnings: string[];
  items: ModuleAccessItem[]; levelMeta: LevelMeta[];
  updatedAt: number | null; updatedBy: string | null; isDefault: boolean;
}

// 会员套餐档位：price / origin 单位为分；enabled=false 的档位仍保留给历史订单与兑换码。
export interface MemberPlan {
  id: string; name: string; days: number; price: number; origin: number;
  tag: string; per: string; enabled: boolean;
}
export interface MemberPlansResult {
  ok: boolean;
  plans: MemberPlan[]; defaults: MemberPlan[]; maxPlans: number;
  updatedAt: number | null; updatedBy: string | null; isDefault: boolean;
  issues?: string[];
}

// ---------- 消息公告 ----------
export interface NoticeTemplate {
  id: string; label: string; title: string; body: string; level: 'info' | 'warn';
}
export interface NoticeModule { key: string; label: string; path: string; }
export interface NoticeMetaResult {
  ok: boolean; templates: NoticeTemplate[]; modules: NoticeModule[]; maxTitle: number; maxBody: number;
}
export interface NoticeItem {
  id: string; title: string; body: string; level: 'info' | 'warn';
  actionKey: string; action: string; actionLabel: string;
  templateId: string; audience: string; recipients: string[];
  createdAt: number; createdBy: string;
}
export interface NoticeListResult { ok: boolean; items: NoticeItem[]; }
export interface NoticePreviewRow {
  id: string; nickname: string; phone: string; email: string; isPro: boolean;
}
export interface NoticePreviewResult {
  ok: boolean; total: number; items: NoticePreviewRow[]; audience: string;
}
export interface NoticePublishInput {
  templateId?: string; title: string; body: string; level: 'info' | 'warn';
  action: string;
  audience: { scope: 'all' | 'selected'; q: string; member: 'all' | 'pro' | 'free'; excludedUserIds: string[] };
}

// ---------- 会员课程 ----------
/** 数据源代理配置（管理员专属，后端 /api/config）。 */
export interface DataConfig {
  emProxy: string;
  cninfoProxy: string;
  cninfoOpenPdf: boolean;
}

export interface CourseLesson {
  id: string; title: string; mime: string; size: number; createdAt: number;
  storage: 'oss';
}
export interface CourseSeries {
  id: string; title: string; desc: string;
  teacher: string; teacherTitle: string; teacherBio: string;
  intro: Record<string, string>;
  cover: boolean; coverMime: string; coverStorage: 'oss';
  createdAt: number; updatedAt: number;
  lessons: CourseLesson[]; lessonCount: number; totalSize: number;
}
export interface CourseStorage {
  enabled: boolean;
  prefix: string;
  maxSize: number;
  uploadTtl: number;
  playTtl: number;
  corsHint: string;
  region?: string;
  endpoint?: string;
  uploadEndpoint?: string;
  internal?: boolean;
  internalSource?: 'admin' | 'env' | 'default';
}
export interface CourseSettings {
  ossInternal: boolean;
  storage: CourseStorage;
}
export interface CoursesResult {
  series: CourseSeries[];
  admin: boolean;
  progress: Record<string, { lessonId: string; title: string; at: number }>;
  storage: CourseStorage;
}

export interface SeriesPoint { date: string; events: number; users: number; conversions: number; errors: number; }
export interface TimeseriesResult { days: number; series: SeriesPoint[]; }

export interface ServerStatus {
  at: number; host: string; platform: string; arch: string; node: string; env: string; build: string;
  uptime: { system: number; process: number };
  cpu: { cores: number; model: string; load1m: number; load5m: number; load15m: number };
  memory: { total: number; free: number; used: number; usedPct: number; processRss: number };
  disks: Record<string, { total?: number; used?: number; free?: number; usedPct?: number; mount?: string; error?: string }>;
}
export interface BackupFile {
  name: string; size: number; createdAt: number; kind: 'database' | 'media';
}
export interface BackupList {
  available: boolean; dir: string; items: BackupFile[]; message?: string;
}
export interface AlertItem { ts: number; level: string; message: string; }
export interface AlertHistory { available: boolean; items: AlertItem[]; message?: string; }

/** 默认请求超时（毫秒）。调用方可按需通过 req 的第三个参数覆盖。 */
const DEFAULT_TIMEOUT_MS = 15000;

async function req<T>(path: string, opts: RequestInit = {}, timeoutMs: number = DEFAULT_TIMEOUT_MS): Promise<T> {
  const headers: Record<string, string> = Object.assign({}, (opts.headers as Record<string, string>) || {});
  const token = getToken();
  if (token) headers['X-Fp-Token'] = token;
  if (opts.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';

  // 内部控制器同时承担超时与外部取消：外部 signal 能取消本次请求，timeoutMs 到点强制中止，
  // 避免慢请求悬挂。超时后 fetch 立即 reject，不会遗留回调。
  const controller = new AbortController();
  const external = opts.signal;
  const forwardAbort = () => { controller.abort(external?.reason); };
  if (external) {
    if (external.aborted) controller.abort(external.reason);
    else external.addEventListener('abort', forwardAbort, { once: true });
  }
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);

  try {
    const r = await fetch(BASE + path, { ...opts, headers, signal: controller.signal });
    let data: Record<string, unknown> | null = null;
    try { data = await r.json() as Record<string, unknown>; } catch { /* 非 JSON */ }

    if (!r.ok) {
      // 网关/后端可能直接返回 HTTP 401（非业务信封），此前只处理 data.ok=false，
      // 导致前端停留在「已登录」界面且所有请求持续失败。
      if (r.status === 401) clearSession();
      throw new ApiError(String((data && (data.message || data.error)) || ('请求失败 ' + r.status)), data?.code as string | undefined);
    }
    if (data && data.ok === false) {
      const code = data.code as string | undefined;
      // 管理员令牌失效两种码都要清会话；AUTH_UNAUTHORIZED 保留兼容（用户令牌误用等场景）。
      if (code === 'AUTH_ADMIN_REQUIRED' || code === 'AUTH_UNAUTHORIZED') clearSession();
      throw new ApiError(String(data.message || '请求失败'), code);
    }
    return data as T;
  } catch (e) {
    if (timedOut) throw new ApiError('请求超时，请稍后重试', 'TIMEOUT');
    if (external?.aborted) throw new ApiError('请求已取消', 'ABORTED');
    throw e;
  } finally {
    clearTimeout(timer);
    external?.removeEventListener('abort', forwardAbort);
  }
}

export interface AdminRow {
  id: string;
  username: string;
  disabled: boolean;
  createdBy: string;
  createdAt: number;
}
export interface AdminsResult {
  ok: boolean;
  items: AdminRow[];
  superUsername: string;
}

export interface PaymentOrderRow {
  out_trade_no: string;
  user_id: string;
  plan_id: string;
  days: number;
  amount_fen: number;
  status: 'pending' | 'paid' | 'closed' | 'refunded';
  trade_no: string | null;
  paid_at: number | null;
  granted_at: number | null;
  refund_fee: number | null;
  created_at: number;
  channel?: 'alipay' | 'wechat';
}

export interface PaymentEvent {
  id: number;
  ts: number;
  out_trade_no: string;
  channel: 'alipay' | 'wechat';
  stage: string;
  result: 'ok' | 'fail' | 'warn' | 'info';
  code: string | null;
  message: string | null;
  detail: unknown;
  operator: string | null;
  stageLabel: string;
  resultLabel: string;
}

export interface PaymentRefund {
  id: number;
  ts: number;
  out_trade_no: string;
  channel: 'alipay' | 'wechat';
  refund_fee: number;
  out_request_no: string;
  refund_id: string | null;
  reason: string | null;
  status: 'success' | 'failed';
  error_code: string | null;
  error_message: string | null;
  operator: string;
}

export interface RefundRequestRow {
  id: number;
  ts: number;
  updated_at: number;
  out_trade_no: string;
  user_id: string;
  channel: 'alipay' | 'wechat';
  amount_fen: number;
  reason: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'failed' | 'superseded';
  refund_fee: number | null;
  out_request_no: string | null;
  review_note: string | null;
  reviewer: string | null;
  reviewed_at: number | null;
}

export interface PaymentDiagnosis {
  level: 'error' | 'warn' | 'info';
  code: string;
  title: string;
  detail: string;
  suggestion: string;
}

export interface PaymentTraceResult {
  order: (PaymentOrderRow & { channel: 'alipay' | 'wechat' }) | null;
  channel: 'alipay' | 'wechat';
  events: PaymentEvent[];
  refunds: PaymentRefund[];
  requests: RefundRequestRow[];
  diagnostics: PaymentDiagnosis[];
}

export interface AuditRow {
  id: number;
  ts: number;
  admin: string;
  role: string;
  action: string;
  target: string | null;
  detail: string | null;
}

export interface MonitorAlert {
  level: 'critical' | 'warn' | 'info';
  text: string;
}
export interface EmailStats {
  sent: number; failed: number; blocked: number; verified: number; verifyFailed: number; lastSentAt: number;
}
export interface PaymentFunnel {
  created: number; paid: number; granted: number; closed: number; refunded: number; lastReconcileAt: number | null;
}
export interface LogSummary {
  available: boolean; date: string; total: number; sampled: number; truncated: boolean;
  error: number; warn: number; byLevel: Record<string, number>;
  topModules: Array<{ module: string; count: number }>; message?: string;
}
export interface MonitorResult {
  generatedAt: number;
  health: { db: 'ok' | 'error'; env: string; build: string; uptime: number };
  channels: { email: boolean; alipay: boolean; emailStats: EmailStats | null };
  paymentFunnel: PaymentFunnel;
  logSummary: LogSummary | null;
  totals: { users: number; members: number; bannedUsers: number; orders: number; paidOrders: number };
  today: {
    newUsers: number; activeUsers: number; events: number; conversions: number; errors: number;
    paidOrders: number; paidAmountFen: number; refundedAmountFen: number;
  };
  recent: { audit24h: number; stalePendingOrders: number };
  alerts: MonitorAlert[];
}

export const adminApi = {
  payments: (params: { limit?: number; offset?: number; status?: string; channel?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.offset) qs.set('offset', String(params.offset));
    if (params.status) qs.set('status', params.status);
    if (params.channel) qs.set('channel', params.channel);
    return req<{ items: PaymentOrderRow[]; total: number }>('/api/admin/payments?' + qs.toString());
  },
  reconcilePayments: () =>
    req<{ checked: number; closed: number; synced: number; failed: number }>('/api/admin/payments/reconcile', { method: 'POST' }),
  paymentChannels: () => req<{ alipay: boolean; wechat: boolean }>('/api/admin/payments/channels'),
  paymentTrace: (outTradeNo: string) =>
    req<PaymentTraceResult>('/api/admin/payments/' + encodeURIComponent(outTradeNo) + '/trace'),
  paymentEvents: (params: { channel?: string; result?: string; code?: string; limit?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.channel) qs.set('channel', params.channel);
    if (params.result) qs.set('result', params.result);
    if (params.code) qs.set('code', params.code);
    if (params.limit) qs.set('limit', String(params.limit));
    return req<{ items: PaymentEvent[]; channels: { alipay: boolean; wechat: boolean } }>(
      '/api/admin/payments/trace?' + qs.toString()
    );
  },
  paymentRefunds: (outTradeNo: string) =>
    req<{ items: PaymentRefund[] }>('/api/admin/payments/refunds?outTradeNo=' + encodeURIComponent(outTradeNo)),
  refundPayment: (outTradeNo: string, refundFee: number, reason?: string) =>
    req<{
      outTradeNo: string; channel: 'alipay' | 'wechat'; refundFee: number; totalRefundFee: number;
      remainingFen: number; outRequestNo: string; refundId: string | null; status: string;
    }>('/api/admin/payments/refund', {
      method: 'POST', body: JSON.stringify({ outTradeNo, refundFee, reason: reason || '' }),
    }),
  refundRequests: (params: { status?: string; limit?: number; offset?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.offset) qs.set('offset', String(params.offset));
    return req<{ items: RefundRequestRow[]; total: number }>('/api/admin/refund-requests?' + qs.toString());
  },
  approveRefundRequest: (id: number, refundFee: number, reason?: string) =>
    req<{ requestId: number; status: 'approved'; orderStatus?: string; refundFee: number; outRequestNo: string }>(
      `/api/admin/refund-requests/${id}/approve`, {
        method: 'POST', body: JSON.stringify({ refundFee, reason: reason || '' }),
      },
    ),
  rejectRefundRequest: (id: number, reason: string) =>
    req<{ requestId: number; status: 'rejected'; reviewNote: string }>(
      `/api/admin/refund-requests/${id}/reject`, {
        method: 'POST', body: JSON.stringify({ reason }),
      },
    ),
  confirmRefund: (outTradeNo: string, outRequestNo: string) =>
    req<{
      outTradeNo: string; outRequestNo: string; channel: 'alipay' | 'wechat';
      refundFee: number; totalRefundFee: number; remainingFen: number; status: string;
      alreadyConfirmed?: boolean;
    }>('/api/admin/payments/refund/confirm', {
      method: 'POST', body: JSON.stringify({ outTradeNo, outRequestNo }),
    }),
  audit: (limit = 100) => req<{ items: AuditRow[] }>('/api/admin/audit?limit=' + limit),
  login: (username: string, password: string) =>
    req<{ token: string; username: string; super: boolean; ttl: number }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  me: () => req<{ username: string; super: boolean; id: string | null }>('/api/admin/me'),
  admins: () => req<AdminsResult>('/api/admin/admins'),
  // 不传 password 时后端随机生成并回显，前端直接展示；管理员不强制改密、不做横幅提醒
  createAdmin: (username: string, password?: string) =>
    req<{ ok: boolean; id: string; username: string; password?: string }>('/api/admin/admins', {
      method: 'POST', body: JSON.stringify({ username, ...(password ? { password } : {}) }),
    }),
  resetAdminPassword: (id: string, password?: string) =>
    req<{ ok: boolean; username: string; password?: string }>('/api/admin/admins/' + encodeURIComponent(id) + '/password', {
      method: 'POST', body: JSON.stringify(password ? { password } : {}),
    }),
  setAdminDisabled: (id: string, disabled: boolean) =>
    req<{ ok: boolean; username: string; disabled: boolean }>(
      '/api/admin/admins/' + encodeURIComponent(id) + (disabled ? '/disable' : '/enable'),
      { method: 'POST' }
    ),
  deleteAdmin: (id: string) =>
    req<{ ok: boolean; username: string }>('/api/admin/admins/' + encodeURIComponent(id), { method: 'DELETE' }),
  overview: (days: number) => req<Overview>('/api/admin/overview?days=' + days),
  monitor: () => req<MonitorResult>('/api/admin/monitor'),
  serverStatus: () => req<ServerStatus>('/api/admin/ops/server'),
  alerts: (limit = 50) => req<AlertHistory>('/api/admin/ops/alerts?limit=' + limit),
  logSummary: (date: string, hour?: number | null) =>
    req<LogSummary>('/api/admin/ops/logs/summary?date=' + encodeURIComponent(date) + (hour != null ? '&hour=' + hour : '')),
  backups: () => req<BackupList>('/api/admin/ops/backups'),
  createBackup: () => req<{ ok: boolean; output: string; backups: BackupList }>('/api/admin/ops/backups', { method: 'POST' }),
  backupUrl: (name: string) => BASE + '/api/admin/ops/backups/' + encodeURIComponent(name) + '/download?tk=' + encodeURIComponent(getToken() || ''),
  logDownloadUrl: (params: { date: string; hour?: number | null; level?: string; module?: string; q?: string }) => {
    const qs = new URLSearchParams({ date: params.date });
    if (params.hour != null) qs.set('hour', String(params.hour));
    if (params.level) qs.set('level', params.level);
    if (params.module) qs.set('module', params.module);
    if (params.q) qs.set('q', params.q);
    return BASE + '/api/admin/ops/logs/download?' + qs.toString() + '&tk=' + encodeURIComponent(getToken() || '');
  },
  users: (params: { page: number; size: number; q?: string }) => {
    const qs = new URLSearchParams({ page: String(params.page), size: String(params.size) });
    if (params.q) qs.set('q', params.q);
    return req<UsersResult>('/api/admin/users?' + qs.toString());
  },
  noticesMeta: () => req<NoticeMetaResult>('/api/admin/notices/meta'),
  notices: () => req<NoticeListResult>('/api/admin/notices'),
  noticePreview: (params: {
    q?: string; member?: string; scope?: string;
    excludedUserIds?: string[]; userIds?: string[];
  }) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.member && params.member !== 'all') qs.set('member', params.member);
    if (params.scope) qs.set('scope', params.scope);
    if (params.excludedUserIds?.length) qs.set('excludedUserIds', params.excludedUserIds.join(','));
    if (params.userIds?.length) qs.set('userIds', params.userIds.join(','));
    return req<NoticePreviewResult>('/api/admin/notices/preview?' + qs.toString());
  },
  publishNotice: (input: NoticePublishInput) =>
    req<{ ok: boolean; item: NoticeItem; recipientCount: number }>('/api/admin/notices', {
      method: 'POST', body: JSON.stringify(input),
    }),
  revokeNotice: (id: string) =>
    req<{ ok: boolean; id: string }>('/api/admin/notices/' + encodeURIComponent(id), { method: 'DELETE' }),
  deletedAccounts: (params: { page: number; size: number; q?: string }) => {
    const qs = new URLSearchParams({ page: String(params.page), size: String(params.size) });
    if (params.q) qs.set('q', params.q);
    return req<DeletedAccountsResult>('/api/admin/deleted-accounts?' + qs.toString());
  },
  business: (days: number) => req<BusinessResult>('/api/admin/metrics/business?days=' + days),
  performance: (days: number, page = '') =>
    req<PerformanceResult>('/api/admin/metrics/performance?days=' + days + '&page=' + encodeURIComponent(page)),
  timeseries: (days: number) => req<TimeseriesResult>('/api/admin/timeseries?days=' + days),
  analyticsStats: () => req<AnalyticsStats>('/api/admin/analytics/stats'),
  topEvents: (days: number, limit = 20) => req<{ days: number; items: TopEvent[] }>(`/api/admin/metrics/events?days=${days}&limit=${limit}`),

  // 用户封禁 / 解封
  banUser: (id: string, reason?: string) =>
    req<{ id: string; banned: boolean }>(`/api/admin/users/${encodeURIComponent(id)}/ban`, {
      method: 'POST', body: JSON.stringify({ reason: reason || '' }),
    }),
  unbanUser: (id: string) =>
    req<{ id: string; banned: boolean }>(`/api/admin/users/${encodeURIComponent(id)}/unban`, { method: 'POST' }),
  // 重置用户密码（仅超管）：重置后该用户旧令牌立即失效
  // 服务端随机生成初始密码并回显；同时加密存库供列表查看，用户网站顶部会提示其修改
  resetUserPassword: (id: string) =>
    req<{ id: string; email: string | null; password?: string; mustChangePassword: boolean }>(
      `/api/admin/users/${encodeURIComponent(id)}/password`,
      { method: 'POST', body: JSON.stringify({}) }
    ),
  // 删除用户账号（仅超管）：账号匿名化后移入已注销账号留档库，旧登录态立即失效。
  deleteUser: (id: string, reason?: string) =>
    req<{ id: string; deleted: boolean; reason: string }>(
      `/api/admin/users/${encodeURIComponent(id)}/delete`,
      { method: 'POST', body: JSON.stringify({ reason: reason || '' }) }
    ),

  // 会员兑换码
  memberCodes: (params: { status?: string; q?: string; limit?: number; offset?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.q) qs.set('q', params.q);
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.offset) qs.set('offset', String(params.offset));
    return req<CodesResult>('/api/admin/member-codes?' + qs.toString());
  },
  generateCodes: (params: { plan: string; count: number; note?: string }) =>
    req<{ items: MemberCode[] }>('/api/admin/member-codes/generate', {
      method: 'POST', body: JSON.stringify(params),
    }),
  markSold: (code: string) =>
    req<{ code: string; status: string }>('/api/admin/member-codes/sell', {
      method: 'POST', body: JSON.stringify({ code }),
    }),
  discardCode: (code: string) =>
    req<{ code: string; status: string }>('/api/admin/member-codes/discard', {
      method: 'POST', body: JSON.stringify({ code }),
    }),

  // 批量标记已卖出 / 批量废弃：单次最多 200 个，后端逐码返回成败
  markSoldBatch: (codes: string[]) =>
    req<BatchCodesResult>('/api/admin/member-codes/sell', {
      method: 'POST', body: JSON.stringify({ codes }),
    }),
  discardCodesBatch: (codes: string[]) =>
    req<BatchCodesResult>('/api/admin/member-codes/discard', {
      method: 'POST', body: JSON.stringify({ codes }),
    }),

  // 会员模块可见性
  moduleAccess: () => req<ModuleAccessResult>('/api/admin/module-access'),
  saveModuleAccess: (levels: Record<string, ModuleLevel>) =>
    req<ModuleAccessResult>('/api/admin/module-access', {
      method: 'PUT', body: JSON.stringify({ levels }),
    }),
  resetModuleAccess: () =>
    req<ModuleAccessResult>('/api/admin/module-access/reset', { method: 'POST', body: '{}' }),

  // 会员套餐档位与价格（全站价格页、兑换码和支付宝下单共用同一份配置）
  memberPlans: () => req<MemberPlansResult>('/api/admin/member-plans'),
  saveMemberPlans: (plans: MemberPlan[]) =>
    req<MemberPlansResult>('/api/admin/member-plans', {
      method: 'PUT', body: JSON.stringify({ plans }),
    }),
  resetMemberPlans: () =>
    req<MemberPlansResult>('/api/admin/member-plans/reset', { method: 'POST', body: '{}' }),

  // 线上日志查询：opts.signal 用于取消被新筛选条件取代的旧请求。
  logs: (params: { date: string; hour?: number | null; level?: string; module?: string; q?: string; limit?: number }, opts?: { signal?: AbortSignal }) => {
    const qs = new URLSearchParams({ date: params.date });
    if (params.hour != null) qs.set('hour', String(params.hour));
    if (params.level) qs.set('level', params.level);
    if (params.module) qs.set('module', params.module);
    if (params.q) qs.set('q', params.q);
    if (params.limit) qs.set('limit', String(params.limit));
    return req<LogsResult>('/api/admin/logs?' + qs.toString(), { signal: opts?.signal });
  },

  // ---------- 会员课程（管理后台直接读写 /api/courses） ----------
  // 后台用 role=admin 令牌，后端对 /api/courses 前缀放行管理员，无需站长本人账号。
  courses: () => req<CoursesResult>('/api/courses'),
  createSeries: (body: { title: string; desc?: string; teacher?: string; teacherTitle?: string; teacherBio?: string; intro?: Record<string, string> }) =>
    req<{ ok: boolean; series: CourseSeries }>('/api/courses/series', { method: 'POST', body: JSON.stringify(body) }),
  updateSeries: (id: string, body: Record<string, unknown>) =>
    req<{ ok: boolean; series: CourseSeries }>('/api/courses/series/' + encodeURIComponent(id), { method: 'PUT', body: JSON.stringify(body) }),
  deleteSeries: (id: string) =>
    req<{ ok: boolean }>('/api/courses/series/' + encodeURIComponent(id), { method: 'DELETE' }),
  updateLesson: (id: string, body: { title?: string; seq?: number }) =>
    req<{ ok: boolean }>('/api/courses/lesson/' + encodeURIComponent(id), { method: 'PUT', body: JSON.stringify(body) }),
  deleteLesson: (id: string) =>
    req<{ ok: boolean }>('/api/courses/lesson/' + encodeURIComponent(id), { method: 'DELETE' }),

  // 二进制上传：XHR 以便拿到进度；经本服务中转，由服务端决定落本地还是转存 OSS
  uploadLesson: (sid: string, file: File, title: string, onProgress?: (pct: number) => void) =>
    uploadBinary('/api/courses/series/' + encodeURIComponent(sid) + '/lesson?title=' + encodeURIComponent(title),
      file, file.type || 'application/octet-stream', onProgress),
  uploadCover: (sid: string, file: File) =>
    uploadBinary('/api/courses/series/' + encodeURIComponent(sid) + '/cover',
      file, file.type || 'image/jpeg'),

  // 数据源设置（管理员专属，主站已移除入口）
  dataConfig: () => req<DataConfig>('/api/config'),
  saveDataConfig: (body: DataConfig) =>
    req<DataConfig & { ok: boolean }>('/api/config', { method: 'POST', body: JSON.stringify(body) }),

  // 存储通道设置：上传是否走 OSS 内网端点（默认 true）
  courseSettings: () => req<CourseSettings>('/api/admin/courses/settings'),
  saveCourseSettings: (body: { ossInternal: boolean }) =>
    req<CourseSettings>('/api/admin/courses/settings', { method: 'PUT', body: JSON.stringify(body) }),

  // <video>/<img> 带不了自定义头，播放地址用 ?tk= 传管理员令牌
  videoUrl: (lessonId: string) =>
    BASE + '/api/courses/video/' + encodeURIComponent(lessonId) + '?tk=' + encodeURIComponent(getToken() || ''),
  coverUrl: (sid: string) =>
    BASE + '/api/courses/cover/' + encodeURIComponent(sid) + '?tk=' + encodeURIComponent(getToken() || ''),
};

/** 二进制上传：不经 JSON 层，直接 POST 原始字节，支持进度回调。 */
function uploadBinary(path: string, file: Blob, contentType: string, onProgress?: (pct: number) => void): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', BASE + path);
    const token = getToken();
    if (token) x.setRequestHeader('X-Fp-Token', token);
    x.setRequestHeader('Content-Type', contentType);
    if (onProgress) {
      x.upload.onprogress = (e) => {
        if (e.lengthComputable) onProgress(Math.min(100, Math.round((e.loaded / e.total) * 100)));
      };
    }
    x.onload = () => {
      let d: { ok?: boolean; error?: string } = {};
      try { d = JSON.parse(x.responseText); } catch { /* 非 JSON */ }
      if (x.status >= 200 && x.status < 300 && d.ok) return resolve({ ok: true });
      reject(new ApiError(d.error || ('上传失败 ' + x.status)));
    };
    x.onerror = () => reject(new ApiError('上传网络中断'));
    x.send(file);
  });
}
