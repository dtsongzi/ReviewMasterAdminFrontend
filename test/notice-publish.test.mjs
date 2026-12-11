// 消息公告后台：模板/跳转模块/接收人筛选的契约守卫（本仓统一采用源码静态检查）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('后台导航与路由包含消息公告页', () => {
  const layout = read('src/components/Layout.tsx');
  const app = read('src/App.tsx');
  assert.match(layout, /\{ to: '\/notices', label: '消息公告' \}/, '侧栏应有消息公告入口');
  assert.match(app, /import \{ Notices \} from '\.\/pages\/Notices'/);
  assert.match(app, /<Route path="notices" element=\{<Notices \/>\} \/>/);
});

test('API 层提供模板、模块、预览、发布与撤回接口', () => {
  const src = read('src/api.ts');
  assert.match(src, /interface NoticeTemplate/);
  assert.match(src, /interface NoticeModule/);
  assert.match(src, /interface NoticePublishInput/);
  assert.match(src, /noticesMeta: \(\) => req<NoticeMetaResult>\('\/api\/admin\/notices\/meta'\)/);
  assert.match(src, /noticePreview: \(params:/, '发布前必须能按条件预览接收人');
  assert.match(src, /publishNotice: \(input: NoticePublishInput\)/);
  assert.match(src, /revokeNotice: \(id: string\)/);
});

test('公告页：预设模板/自定义内容 + 跳转模块 + 接收人筛选 + 发布撤回', () => {
  const src = read('src/pages/Notices.tsx');
  assert.match(src, /通知公告模板/, '必须能选择预设模板');
  assert.match(src, /<option value="">自定义内容<\/option>/);
  assert.match(src, /jump|跳转模块/, '必须提供跳转模块选择');
  assert.match(src, /不跳转（纯公告）/, '不配置跳转时必须明确说明');
  assert.match(src, /所有人/, '接收人需支持所有人');
  assert.match(src, /按条件筛选/);
  assert.match(src, /昵称 \/ 手机号/, '需支持按昵称/手机号查找');
  assert.match(src, /仅会员/, '需支持会员筛选');
  assert.match(src, /仅非会员/, '需支持非会员筛选');
  assert.match(src, /noticePreview\(/, '筛选结果要能预览');
  assert.match(src, /publishNotice\(/, '必须能发布');
  assert.match(src, /revokeNotice\(/, '必须能撤回');
  assert.match(src, /没有符合筛选条件的接收人/, '空接收人不能发布');
});

test('公告页样式已补齐', () => {
  const css = read('src/styles.css');
  assert.ok(css.includes('.notice-preview {'), '接收人预览需有独立样式');
  assert.ok(css.includes('.field select {'), '下拉选择需与输入框一致的样式');
});
