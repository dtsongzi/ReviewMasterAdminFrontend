import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('后台 API：覆盖渠道状态、链路追踪、异常列表、退款流水与退款接口', () => {
  const api = read('src/api.ts');
  for (const p of [
    '/api/admin/payments/channels',
    '/api/admin/payments/trace',
    '/api/admin/payments/refunds',
    '/api/admin/payments/refund',
    '/api/admin/payments/refund/confirm',
    "/api/admin/payments/' + encodeURIComponent(outTradeNo) + '/trace"
  ]) {
    assert.ok(api.includes(p), '缺少接口：' + p);
  }
  assert.match(api, /interface PaymentDiagnosis/);
  assert.match(api, /interface PaymentTraceResult/);
  assert.match(api, /channel\?: 'alipay' \| 'wechat'/, '订单类型必须带渠道');
});

test('支付订单页：渠道筛选、渠道状态、追踪弹窗与退款原因', () => {
  const page = read('src/pages/Payments.tsx');
  assert.match(page, /adminApi\.paymentChannels\(\)/);
  assert.match(page, /adminApi\.paymentTrace\(no\)/);
  assert.match(page, /adminApi\.paymentEvents\(\{ result: 'fail'/);
  assert.match(page, /诊断建议/);
  assert.match(page, /事件时间线/);
  assert.match(page, /退款流水/);
  assert.match(page, /refundReason/);
  assert.match(page, /remainingFen/);
  assert.match(page, /adminApi\.confirmRefund\(no, outRequestNo\)/, '历史失败退款必须可按原单号核实，不能重新退款');
  assert.match(page, /核实并修正/);
  assert.match(page, /Number\.isInteger\(n\)/, '金额格式应统一走 yuan()，整数不带小数');
});

test('追踪样式：诊断级别、事件结果与失败入口均有对应样式', () => {
  const css = read('src/styles.css');
  for (const cls of ['.trace-diag.error', '.trace-diag.warn', '.trace-result.fail', '.trace-failures', '.trace-modal']) {
    assert.ok(css.includes(cls), '缺少样式：' + cls);
  }
});
