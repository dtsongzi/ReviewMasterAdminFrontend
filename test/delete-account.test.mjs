// 超管删除账号：按钮位置、权限门禁、留档库账号名唯一性的契约守卫（源码静态检查）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('API 层提供仅超管可用的删除账号接口，删除原因可选', () => {
  const api = read('src/api.ts');
  assert.match(api, /deleteUser: \(id: string, reason\?: string\)/);
  assert.match(api, /\/api\/admin\/users\/\$\{encodeURIComponent\(id\)\}\/delete/);
});

test('用户列表：删除账号按钮放在封禁/重置密码之后，且仅超管可见', () => {
  const src = read('src/pages/Users.tsx');
  const ban = src.indexOf('toggleBan(u)');
  const reset = src.indexOf('onClick={() => resetPassword(u)}');
  const del = src.indexOf('onClick={() => deleteUser(u)}');
  assert.ok(ban > -1 && reset > -1 && del > -1, '封禁、重置密码、删除账号三个入口都要存在');
  assert.ok(ban < reset && reset < del, '删除账号按钮必须在封禁、重置密码之后');
  assert.match(src, /\{superAdmin && u\.banReason !== 'account_deleted' \? \(/, '仅超管可见且排除已注销账号');
  assert.match(src, /title: '删除账号'/, '删除不可逆，必须结构化二次确认');
  assert.match(src, /input: \{ label: '删除原因/, '删除原因记入审计');
  assert.match(src, /danger: true/, '危险操作需红色确认态');
  assert.match(src, /adminApi\.deleteUser\(u\.id, reason\)/, '确认后调用删除接口');
});

test('用户子列表：加宽内容区并让宽表横向滚动，不再挤压换行', () => {
  const css = read('src/styles.css');
  const users = read('src/pages/Users.tsx');
  assert.match(css, /\.content \{[^}]*max-width: 1760px/, '内容区上限需放宽给宽表');
  assert.match(css, /\.table-users \{[^}]*min-width: 1180px/, '用户表要保留最小宽度');
  assert.match(css, /\.table-users th, \.table-users td \{[^}]*white-space: nowrap/, '列内容不得换行');
  assert.match(users, /<div className="table-scroll">\s*<table className="table table-users">/, '用户表应包在横向滚动容器内');
});

test('已注销账号留档库：展示账号名并区分超管删除，账号名不唯一', () => {
  const page = read('src/pages/DeletedAccounts.tsx');
  assert.match(page, /账号名/, '留档库需展示账号名');
  assert.match(page, /\{r\.nickname \|\| '—'\}/, '账号名从留档记录读取');
  assert.match(page, /用户 ID \/ 账号名 \/ 邮箱 \/ 手机号/, '支持按账号名检索');
  assert.match(page, /r\.reason === 'admin_delete' \? '超管删除'/, '区分超管删除方式');

  const api = read('src/api.ts');
  assert.match(api, /nickname: string \| null;/, '留档行含账号名字段');
});
