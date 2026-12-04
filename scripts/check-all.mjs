#!/usr/bin/env node
// 完整檢查（npm run check）：內容檢查 → 一般模式建置 → noindex 模式建置 → SEO 檢查（兩種模式比對）。
// 全過才算可以上線。輸出留在 .check/normal 與 .check/noindex 方便查看。
import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, existsSync, renameSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE_URL = process.env.SITE_URL || JSON.parse(readFileSync(join(ROOT, 'content', 'site.json'), 'utf8')).url;
const run = (cmd, env = {}) => execSync(cmd, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, SITE_URL, ...env } });
const CHECK = join(ROOT, '.check');
if (existsSync(CHECK)) renameSync(CHECK, join(ROOT, `.check-old-${Date.now()}`));
mkdirSync(CHECK);
try {
  run('node scripts/lint-content.mjs');
  run('npx astro build', { SITE_NOINDEX: '0' });
  cpSync(join(ROOT, 'dist'), join(CHECK, 'normal'), { recursive: true });
  run('npx astro build', { SITE_NOINDEX: '1' });
  cpSync(join(ROOT, 'dist'), join(CHECK, 'noindex'), { recursive: true });
  run(`node scripts/seo-check.mjs --normal .check/normal --noindex .check/noindex --content content --site-url ${JSON.stringify(SITE_URL)} --json .check/result.json`);
  run('npx astro build', { SITE_NOINDEX: process.env.SITE_NOINDEX || '0' }); // 讓 dist/ 回到要部署的模式
  console.log('\n完整檢查：全部通過 ✓');
} catch {
  console.error('\n完整檢查：沒有通過，請看上面的錯誤訊息。');
  process.exit(1);
}
