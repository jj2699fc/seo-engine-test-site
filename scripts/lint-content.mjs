#!/usr/bin/env node
// 內容檢查（建置前自動執行）：補 Astro 本身不會擋的錯。每條都列出「哪個檔、哪一欄、怎麼修」，全部列完才結束。
// 檢查：必填欄位、日期是否真的存在（擋 2026-02-30）、updated 不早於 date、slug 格式與不重複、
//       圖片檔存在、圖片替代文字、站內連結指到存在的頁面。結束碼：全過 0，有錯 1。
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT = join(ROOT, 'content');
const errors = [];
const err = (file, msg) => errors.push(`content/${file}：${msg}`);

function frontmatter(file) {
  const text = readFileSync(join(CONTENT, file), 'utf8');
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) { err(file, '開頭缺少 --- 包住的 frontmatter'); return [{}, text]; }
  const fm = {};
  m[1].split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const mm = line.match(/^(\w+):\s*(.*)$/);
    if (!mm) { err(file, `frontmatter 第 ${i + 2} 行看不懂：${line}`); return; }
    let v = mm[2].trim();
    if (v.startsWith('"') !== v.endsWith('"') || (v === '"')) err(file, `欄位 ${mm[1]}（第 ${i + 2} 行）引號沒有成對`);
    fm[mm[1]] = v.replace(/^"|"$/g, '');
  });
  return [fm, m[2]];
}
function realDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, mo, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

const site = JSON.parse(readFileSync(join(CONTENT, 'site.json'), 'utf8'));
for (const k of ['name', 'description', 'author', 'language']) if (!site[k]) err('site.json', `缺少 ${k}`);
for (const [k, v] of Object.entries(site.updated || {})) if (!realDate(v)) err('site.json', `updated.${k} 不是存在的日期（要 YYYY-MM-DD）：${v}`);

// 文章
const REQUIRED = ['title', 'description', 'date', 'updated', 'image', 'imageAlt', 'author'];
const posts = [];
const postFiles = readdirSync(join(CONTENT, 'posts')).filter((f) => f.endsWith('.md'));
for (const f of postFiles) {
  const file = `posts/${f}`;
  const [fm, body] = frontmatter(file);
  for (const k of REQUIRED) if (!fm[k]) err(file, `缺少必填欄位 ${k}`);
  for (const k of ['date', 'updated']) if (fm[k] && !realDate(fm[k])) err(file, `${k} 不是存在的日期（要 YYYY-MM-DD）：${fm[k]}`);
  if (realDate(fm.date) && realDate(fm.updated) && fm.updated < fm.date) err(file, `updated（${fm.updated}）早於 date（${fm.date}）`);
  const slug = fm.slug || f.replace(/\.md$/, '');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) err(file, `slug「${slug}」只能用小寫英文、數字和連字號`);
  if (fm.image && !existsSync(join(CONTENT, fm.image))) err(file, `image 指到不存在的檔案：${fm.image}（圖片放在 content/images/）`);
  if (fm.description && fm.description.length > 160) err(file, `description 有 ${fm.description.length} 字，建議 160 字以內`);
  posts.push({ file, slug, body });
}
const seen = new Map();
for (const p of posts) {
  if (seen.has(p.slug)) err(p.file, `slug「${p.slug}」和 ${seen.get(p.slug)} 重複（網址會撞在一起，其中一篇會消失）`);
  else seen.set(p.slug, p.file);
}

// 站內連結：只允許指到會產生的頁面
const per = site.postsPerPage || 6;
const pageCount = Math.max(1, Math.ceil(posts.length / per));
const valid = new Set(['/', '/posts/', '/faq/', '/about/', '/rss.xml', '/sitemap.xml', '/robots.txt']);
for (let n = 2; n <= pageCount; n++) valid.add(`/posts/page/${n}/`);
for (const p of posts) valid.add(`/posts/${p.slug}/`);
const linkRe = /\]\((\/[^)\s#?]*)[^)]*\)|href="(\/[^"#?]*)[^"]*"/g;
function checkLinks(file, text) {
  for (const m of text.matchAll(linkRe)) {
    const path = m[1] || m[2];
    if (path.startsWith('/images/') || path.startsWith('/_astro/')) continue;
    if (!valid.has(path)) err(file, `站內連結指到不存在的頁面：${path}${!path.endsWith('/') && !path.includes('.') ? '（網址結尾要加 /）' : ''}`);
  }
}
for (const p of posts) checkLinks(p.file, p.body);
for (const f of ['home.md', 'about.md', 'notfound.md']) if (existsSync(join(CONTENT, f))) { const [fm, body] = frontmatter(f); if (!fm.title || !fm.description) err(f, '缺少 title 或 description'); checkLinks(f, body); }
if (existsSync(join(CONTENT, 'faq.json'))) {
  const faq = JSON.parse(readFileSync(join(CONTENT, 'faq.json'), 'utf8'));
  checkLinks('faq.json', JSON.stringify(faq).replace(/\\"/g, '"'));
}

if (errors.length) {
  console.error(`內容檢查：發現 ${errors.length} 個問題，請先修正再建置：`);
  for (const e of errors) console.error('  ✗ ' + e);
  process.exit(1);
}
console.log(`內容檢查：通過（${posts.length} 篇文章、${pageCount} 頁列表）`);
