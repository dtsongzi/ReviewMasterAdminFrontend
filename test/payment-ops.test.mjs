import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('后台 API：覆盖渠道状态、链路追踪、异常列表、退款流水与退款审核接口', () => {
  const api = read('src/api.ts');
  for (const p of [
    '/api/admin/payments/channels',
    '/api/admin/payments/trace',
    '/api/admin/payments/refunds',
    '/api/admin/payments/refund',
    '/api/admin/payments/refund/confirm',
    '/api/admin/refund-requests?',
    '/api/admin/refund-requests/${id}/approve',
    '/api/admin/refund-requests/${id}/reject',
    "/api/admin/payments/' + encodeURIComponent(outTradeNo) + '/trace"
  ]) {
    assert.ok(api.includes(p), '缺少接口：' + p);
  }
  assert.match(api, /interface RefundRequestRow/);
  assert.match(api, /interface PaymentDiagnosis/);
  assert.match(api, /interface PaymentTraceResult/);
  assert.match(api, /channel\?: 'alipay' \| 'wechat'/, '订单类型必须带渠道');
});

test('支付订单页：渠道筛选、退款审核、追踪弹窗与失败退款核实', () => {
  const page = read('src/pages/Payments.tsx');
  assert.match(page, /adminApi\.paymentChannels\(\)/);
  assert.match(page, /adminApi\.paymentTrace\(no\)/);
  assert.match(page, /adminApi\.paymentEvents\(\{ result: 'fail'/);
  assert.match(page, /adminApi\.refundRequests\(\{ status: requestFilter/);
  assert.match(page, /adminApi\.approveRefundRequest\(approveFor\.id, fee, approveReason\)/);
  assert.match(page, /adminApi\.rejectRefundRequest\(rejectFor\.id/);
  assert.match(page, /审核通过并退款/);
  assert.match(page, /拒绝退款申请/);
  assert.match(page, /退款申请（\{trace\.requests\.length\}）/);
  assert.ok(!page.includes('adminApi.refundPayment'), '页面不得保留绕过审核的直接退款按钮');
  assert.match(page, /诊断建议/);
  assert.match(page, /事件时间线/);
  assert.match(page, /退款流水/);
  assert.match(page, /adminApi\.confirmRefund\(no, outRequestNo\)/, '历史失败退款必须可按原单号核实，不能重新退款');
  assert.match(page, /核实并修正/);
  assert.match(page, /Number\.isInteger\(n\)/, '金额格式应统一走 yuan()，整数不带小数');
});

test('审核弹窗内可直接选择拒绝，拒绝入口有危险态样式且不允许绕过审核', () => {
  const page = read('src/pages/Payments.tsx');
  assert.match(page, /function openReject\(r: RefundRequestRow\)/, '审核入口必须能直接切到拒绝');
  assert.match(page, /onClick=\{\(\) => openReject\(approveFor\)\}/, '通过弹窗里必须有拒绝选项');
  assert.match(page, /onClick=\{\(\) => openApprove\(rejectFor\)\}/, '拒绝弹窗里可改回通过');
  assert.match(page, /className="btn-danger" onClick=\{\(\) => openReject\(r\)\}/, '列表拒绝按钮需醒目');
  assert.match(page, /className="btn-danger" onClick=\{\(\) => void rejectRefund\(\)\}/);
  assert.ok(!page.includes('onClick={() => void refundRefund'), '不得提供绕过审核的直接退款');
  const css = read('src/styles.css');
  assert.match(css, /\.btn-danger \{/, '拒绝按钮需要独立危险态样式');
});

test('退款状态机：已取代申请不再可重试，但保留在管理平台查单记录中', () => {
  const api = read('src/api.ts');
  assert.match(api, /status: 'pending' \| 'approved' \| 'rejected' \| 'failed' \| 'superseded'/);
  const page = read('src/pages/Payments.tsx');
  assert.match(page, /superseded: '已由新申请取代'/);
  assert.match(page, /<option value="superseded">已由新申请取代<\/option>/, '可按状态筛出已取代申请');
  assert.match(page, /r\.status === 'superseded' \? '已由新申请取代'/, '操作列要说明为何不可重试');
  assert.match(page, /原失败原因、审核人与时间保留在追踪记录中供查单/);
  assert.doesNotMatch(page, /r\.status === 'failed' \|\| r\.status === 'superseded'/,
    '已取代申请不能进入审核按钮分支');
});

test('追踪样式：诊断级别、事件结果与失败入口均有对应样式', () => {
  const css = read('src/styles.css');
  for (const cls of ['.trace-diag.error', '.trace-diag.warn', '.trace-result.fail', '.trace-failures', '.trace-modal']) {
    assert.ok(css.includes(cls), '缺少样式：' + cls);
  }
});
