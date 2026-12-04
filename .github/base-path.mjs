// 只用在 GitHub Pages 測試主機：網站放在 /<倉庫名>/ 子路徑底下，把頁面裡從根目錄開始的站內連結補上子路徑。
// 正式站放在網域根目錄，不需要這一步。用法：node .github/base-path.mjs dist /seo-engine-test-site
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const [dir, base] = process.argv.slice(2);
if (!dir || !/^\/[\w.-]+$/.test(base || '')) throw new Error('用法：node base-path.mjs <dist> </子路徑>');
const fix = (value) => value.split(',').map((part) => part.replace(/^(\s*)\/(?!\/)/, `$1${base}/`)).join(',');
const walk = (folder) => readdirSync(folder).flatMap((name) => {
	const path = join(folder, name);
	return statSync(path).isDirectory() ? walk(path) : path.endsWith('.html') ? [path] : [];
});
let count = 0;
for (const file of walk(dir)) {
	const html = readFileSync(file, 'utf8');
	const out = html.replace(/\b(href|src|srcset)="([^"]*)"/g, (all, name, value) => `${name}="${fix(value)}"`);
	if (out !== html) { writeFileSync(file, out); count++; }
}
console.log(`補上子路徑 ${base}：${count} 個頁面`);
