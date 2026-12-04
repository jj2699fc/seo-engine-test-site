#!/usr/bin/env node
// SEO 檢查程式：逐條檢查建置輸出（規則編號沿用選型實驗的規格：3.1 noindex 兩種模式、3.2 一級、3.3 二級）。
// 用法：node check.mjs --normal <一般模式輸出> --noindex <SITE_NOINDEX=1 的輸出> [--content <內容資料夾>] [--site-url <網址>] [--json <結果檔>]
// 每條規則獨立檢查、不會提早停止；全部列出錯誤。結束碼：全過 0，有錯 1，用法錯 2。
import { readFileSync, existsSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'node-html-parser';

const here = dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? [...a, [v.slice(2), arr[i + 1]]] : a), []));
if (!args.normal || !args.noindex) {
  console.error('用法：node check.mjs --normal <輸出資料夾> --noindex <noindex 模式輸出資料夾> [--content <內容>] [--site-url <網址>] [--json <結果檔>]');
  process.exit(2);
}
const NORMAL = resolve(args.normal), NOIDX = resolve(args.noindex);
const CONTENT = resolve(args.content || join(here, '..', 'content'));
const SITE_URL = (args['site-url'] || 'https://walk.example.test').replace(/\/$/, '');
const SITE = new URL(SITE_URL);

// ---------- 從內容推導「應該長怎樣」 ----------
function frontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) return [{}, text];
  const fm = {};
  for (const line of m[1].split('\n')) {
    const mm = line.match(/^(\w+):\s*"?(.*?)"?\s*$/);
    if (mm) fm[mm[1]] = mm[2];
  }
  return [fm, m[2]];
}
const site = JSON.parse(readFileSync(join(CONTENT, 'site.json'), 'utf8'));
const faq = JSON.parse(readFileSync(join(CONTENT, 'faq.json'), 'utf8'));
const posts = readdirSync(join(CONTENT, 'posts')).filter((f) => f.endsWith('.md')).map((f) => {
  const [fm, body] = frontmatter(readFileSync(join(CONTENT, 'posts', f), 'utf8'));
  const firstPara = body.trim().split('\n\n')[0].replace(/[*_`]/g, '');
  return { ...fm, slug: fm.slug || f.replace(/\.md$/, ''), firstPara };
}).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.slug.localeCompare(b.slug)));
const per = site.postsPerPage || 6;
const pageCount = Math.ceil(posts.length / per);
const maxDate = (arr) => arr.reduce((m, d) => (d > m ? d : m), '');

const pages = []; // 一般頁（應被索引）
pages.push({ path: '/', kind: 'home', lastmod: maxDate([site.updated.home, ...posts.map((p) => p.updated)]) });
for (let n = 1; n <= pageCount; n++) {
  const slice = posts.slice((n - 1) * per, n * per);
  pages.push({ path: n === 1 ? '/posts/' : `/posts/page/${n}/`, kind: 'list', n, slice, lastmod: maxDate(slice.map((p) => p.updated)) });
}
for (const p of posts) pages.push({ path: `/posts/${p.slug}/`, kind: 'post', post: p, lastmod: p.updated });
pages.push({ path: '/faq/', kind: 'faq', lastmod: site.updated.faq });
pages.push({ path: '/about/', kind: 'about', lastmod: site.updated.about });

// ---------- 工具 ----------
const results = [];
function rule(id, name, fn) {
  const errors = [];
  const err = (msg) => { if (errors.length < 30) errors.push(msg); };
  try { fn(err); } catch (e) { err(`檢查程式例外：${e.message}`); }
  results.push({ id, name, pass: errors.length === 0, errors });
}
const fileFor = (dist, path) => join(dist, path.endsWith('/') ? path + 'index.html' : path);
const cache = new Map();
function load(dist, path) {
  const key = dist + '|' + path;
  if (!cache.has(key)) {
    const f = fileFor(dist, path);
    cache.set(key, existsSync(f) ? parse(readFileSync(f, 'utf8'), { comment: false }) : null);
  }
  return cache.get(key);
}
const meta = (doc, sel) => doc.querySelector(sel)?.getAttribute('content')?.trim();
const abs = (path) => SITE_URL + path;
function sameUrl(a, b) {
  try { const x = new URL(a), y = new URL(b); return x.protocol === y.protocol && x.host === y.host && x.pathname === y.pathname && !x.search && !x.hash; }
  catch { return false; }
}
function isOwnAbsolute(u) { try { const x = new URL(u); return x.protocol === SITE.protocol && x.host === SITE.host; } catch { return false; } }
function distPathFromUrl(u) { // 站內網址 → 輸出中的檔案
  const x = new URL(u, SITE_URL + '/');
  if (x.host !== SITE.host) return null;
  const p = decodeURIComponent(x.pathname);
  return p.endsWith('/') ? p + 'index.html' : p;
}
function existsInDist(dist, u) { const p = distPathFromUrl(u); return p && existsSync(join(dist, p)) && statSync(join(dist, p)).isFile(); }
function jsonld(doc) {
  const out = [];
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    let data; try { data = JSON.parse(s.textContent); } catch (e) { out.push({ __error: e.message }); continue; }
    const flat = (d) => (Array.isArray(d) ? d.flatMap(flat) : d && d['@graph'] ? d['@graph'].flatMap(flat) : [d]);
    out.push(...flat(data));
  }
  return out;
}
const typeIs = (o, t) => o && (o['@type'] === t || (Array.isArray(o['@type']) && o['@type'].includes(t)));
const robotsNoindex = (doc) => doc.querySelectorAll('meta[name="robots"]').some((m) => /noindex/i.test(m.getAttribute('content') || ''));
const visibleText = (doc) => (doc.querySelector('body')?.textContent || '').replace(/\s+/g, '');

// ---------- 3.1 頁面狀態對照 ----------
rule('3.1-a', '一般頁都存在、網址為結尾斜線＋index.html', (err) => {
  for (const pg of pages) if (!load(NORMAL, pg.path)) err(`缺頁面 ${fileFor(NORMAL, pg.path).replace(NORMAL, '')}`);
});
rule('3.1-b', '一般模式：一般頁不能有 noindex；404 永遠有 noindex', (err) => {
  for (const pg of pages) { const d = load(NORMAL, pg.path); if (d && robotsNoindex(d)) err(`${pg.path} 不該有 noindex`); }
  const nf = load(NORMAL, '/404.html'); if (nf && !robotsNoindex(nf)) err('404.html 缺 noindex');
});
rule('3.1-c', 'noindex 模式：每頁都有 noindex', (err) => {
  for (const pg of [...pages, { path: '/404.html' }]) { const d = load(NOIDX, pg.path); if (!d) err(`noindex 模式缺頁 ${pg.path}`); else if (!robotsNoindex(d)) err(`noindex 模式 ${pg.path} 缺 noindex`); }
});
rule('3.1-d', '_headers：一般模式不能有 X-Robots-Tag noindex；noindex 模式要有且作用全站', (err) => {
  const hn = join(NORMAL, '_headers'), hx = join(NOIDX, '_headers');
  if (existsSync(hn) && /x-robots-tag:\s*noindex/i.test(readFileSync(hn, 'utf8'))) err('一般模式 _headers 不該有 X-Robots-Tag: noindex');
  if (!existsSync(hx)) { err('noindex 模式缺 _headers'); return; }
  const blocks = readFileSync(hx, 'utf8').split(/\n(?=\S)/);
  if (!blocks.some((b) => /^\/\*\s*$/.test(b.split('\n')[0].trim()) && /x-robots-tag:\s*noindex/i.test(b))) err('noindex 模式 _headers 沒有對 /* 設定 X-Robots-Tag: noindex');
});
rule('3.1-e', 'robots.txt 兩種模式都不能 Disallow 全站；noindex 模式 sitemap 照常輸出', (err) => {
  for (const [label, dist] of [['一般', NORMAL], ['noindex', NOIDX]]) {
    const f = join(dist, 'robots.txt');
    if (!existsSync(f)) { err(`${label}模式缺 robots.txt`); continue; }
    if (/^\s*disallow:\s*\/\s*$/im.test(readFileSync(f, 'utf8'))) err(`${label}模式 robots.txt 擋了全站`);
  }
  if (!existsSync(join(NOIDX, 'sitemap.xml'))) err('noindex 模式缺 sitemap.xml');
});

// ---------- 3.2 一級 ----------
rule('3.2-1', 'title、description 都有且一般頁不重複', (err) => {
  const seenT = new Map(), seenD = new Map();
  for (const pg of pages) {
    const d = load(NORMAL, pg.path); if (!d) continue;
    const t = d.querySelector('title')?.textContent.trim(), ds = meta(d, 'meta[name="description"]');
    if (!t) err(`${pg.path} 缺 title`); else if (seenT.has(t)) err(`title 重複：${pg.path} 與 ${seenT.get(t)}`); else seenT.set(t, pg.path);
    if (!ds) err(`${pg.path} 缺 description`); else if (seenD.has(ds)) err(`description 重複：${pg.path} 與 ${seenD.get(ds)}`); else seenD.set(ds, pg.path);
  }
});
rule('3.2-2', 'canonical 為絕對網址且指向自己（網址解析比對）', (err) => {
  for (const pg of pages) {
    const d = load(NORMAL, pg.path); if (!d) continue;
    const c = d.querySelectorAll('link[rel="canonical"]');
    if (c.length !== 1) { err(`${pg.path} canonical 數量 ${c.length}`); continue; }
    const href = c[0].getAttribute('href') || '';
    if (!/^https?:\/\//.test(href)) err(`${pg.path} canonical 不是絕對網址：${href}`);
    else if (!sameUrl(href, abs(pg.path))) err(`${pg.path} canonical 指錯：${href}`);
  }
});
rule('3.2-3', 'lang 與 site.json 的 language 一致，每頁一個 h1', (err) => {
  for (const pg of [...pages, { path: '/404.html' }]) {
    const d = load(NORMAL, pg.path); if (!d) continue;
    if (d.querySelector('html')?.getAttribute('lang') !== (site.language || 'zh-Hant-TW')) err(`${pg.path} lang 不對`);
    const n = d.querySelectorAll('h1').length; if (n !== 1) err(`${pg.path} 有 ${n} 個 h1`);
  }
});
rule('3.2-4', '主要內容直接在 HTML（不靠 JS）', (err) => {
  for (const pg of pages) {
    const d = load(NORMAL, pg.path); if (!d) continue;
    const text = visibleText(d);
    if (pg.kind === 'post') {
      const snippet = pg.post.firstPara.replace(/\s+/g, '').slice(0, 40);
      if (!text.includes(snippet)) err(`${pg.path} HTML 裡找不到文章開頭文字`);
      if (!d.querySelector('table')) err(`${pg.path} 缺表格`);
      if (d.querySelectorAll('h2').length < 3) err(`${pg.path} h2 少於 3 個`);
    }
    if (pg.kind === 'faq') for (const [q, a] of faq.items) { if (!text.includes(q.replace(/\s+/g, ''))) err(`FAQ 缺問題：${q}`); if (!text.includes(a.replace(/\s+/g, '').slice(0, 20))) err(`FAQ 缺答案：${q}`); }
    if (pg.kind === 'list') for (const p of pg.slice) if (!d.querySelector(`a[href$="/posts/${p.slug}/"]`)) err(`${pg.path} 缺文章連結 ${p.slug}`);
  }
});
rule('3.2-5', '圖片有 alt，所有引用的圖片檔都存在', (err) => {
  for (const pg of [...pages, { path: '/404.html' }]) {
    const d = load(NORMAL, pg.path); if (!d) continue;
    for (const img of d.querySelectorAll('img')) {
      const alt = img.getAttribute('alt');
      if (alt === undefined || alt === null) err(`${pg.path} 有 img 缺 alt 屬性`);
      else if (!alt.trim() && img.getAttribute('role') !== 'presentation') err(`${pg.path} 非裝飾圖 alt 為空`);
      const owners = [img, ...(img.parentNode?.tagName === 'PICTURE' ? img.parentNode.querySelectorAll('source') : [])];
      const srcs = [img.getAttribute('src'), ...owners.flatMap((e) => (e.getAttribute('srcset') || '').split(',').map((s) => s.trim().split(/\s+/)[0]))].filter(Boolean);
      for (const s of srcs) if (!existsInDist(NORMAL, new URL(s, abs(pg.path)).href)) err(`${pg.path} 圖片不存在：${s}`);
    }
  }
});
rule('3.2-6', 'sitemap 列且只列一般頁，lastmod 依日期規則；robots.txt 有 Sitemap 絕對網址', (err) => {
  const f = join(NORMAL, 'sitemap.xml');
  if (!existsSync(f)) { err('缺 sitemap.xml'); return; }
  let xml = readFileSync(f, 'utf8');
  if (/<sitemapindex/i.test(xml)) { // 允許 sitemap index：展開子 sitemap
    const subs = [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => m[1]);
    xml = subs.map((u) => { const p = distPathFromUrl(u); return p && existsSync(join(NORMAL, p)) ? readFileSync(join(NORMAL, p), 'utf8') : (err(`子 sitemap 不存在：${u}`), ''); }).join('\n');
  }
  const entries = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => ({ loc: m[1].match(/<loc>\s*([^<]+?)\s*<\/loc>/)?.[1], lastmod: m[1].match(/<lastmod>\s*([^<]+?)\s*<\/lastmod>/)?.[1] }));
  const want = new Map(pages.map((p) => [abs(p.path), p.lastmod]));
  for (const e of entries) {
    if (!e.loc || !want.has(e.loc)) { err(`sitemap 多了或網址不對：${e.loc}`); continue; }
    if (!e.lastmod) err(`${e.loc} 缺 lastmod`); else if (!e.lastmod.startsWith(want.get(e.loc))) err(`${e.loc} lastmod ${e.lastmod}，應為 ${want.get(e.loc)}`);
  }
  for (const u of want.keys()) if (!entries.some((e) => e.loc === u)) err(`sitemap 缺 ${u}`);
  const r = join(NORMAL, 'robots.txt');
  if (!existsSync(r)) err('缺 robots.txt');
  else { const m = readFileSync(r, 'utf8').match(/^\s*sitemap:\s*(\S+)/im); if (!m || !isOwnAbsolute(m[1]) || !existsInDist(NORMAL, m[1])) err(`robots.txt 的 Sitemap 不是本站絕對網址或檔案不存在：${m?.[1]}`); }
});
rule('3.2-7', '站內連結都連得到；從首頁可爬到全部一般頁', (err) => {
  const seen = new Set(['/']); const queue = ['/'];
  while (queue.length) {
    const path = queue.shift(); const d = load(NORMAL, path); if (!d) continue;
    for (const a of d.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href'); if (/^(mailto:|tel:|#|javascript:)/.test(href)) continue;
      let u; try { u = new URL(href, abs(path)); } catch { err(`${path} 連結格式錯：${href}`); continue; }
      if (u.host !== SITE.host) continue;
      const target = distPathFromUrl(u.href);
      if (!existsSync(join(NORMAL, target))) { err(`${path} 斷鏈：${href}`); continue; }
      const p = u.pathname; if (p.endsWith('/') && !seen.has(p)) { seen.add(p); queue.push(p); }
    }
  }
  for (const pg of pages) if (!seen.has(pg.path)) err(`從首頁爬不到 ${pg.path}`);
});
rule('3.2-8', '404.html 存在、不在 sitemap', (err) => {
  if (!load(NORMAL, '/404.html')) err('缺 404.html');
  const f = join(NORMAL, 'sitemap.xml'); if (existsSync(f) && /404/.test(readFileSync(f, 'utf8'))) err('sitemap 含 404 頁');
});

// ---------- 3.3 二級 ----------
rule('3.3-10', 'Open Graph 與 twitter:card', (err) => {
  for (const pg of pages) {
    const d = load(NORMAL, pg.path); if (!d) continue;
    for (const k of ['og:title', 'og:description', 'og:url', 'og:type', 'og:image']) if (!meta(d, `meta[property="${k}"]`)) err(`${pg.path} 缺 ${k}`);
    const ou = meta(d, 'meta[property="og:url"]'); if (ou && !sameUrl(ou, abs(pg.path))) err(`${pg.path} og:url 不對：${ou}`);
    const oi = meta(d, 'meta[property="og:image"]'); if (oi && (!isOwnAbsolute(oi) || !existsInDist(NORMAL, oi))) err(`${pg.path} og:image 不是本站絕對網址或檔案不存在：${oi}`);
    if (!meta(d, 'meta[name="twitter:card"]')) err(`${pg.path} 缺 twitter:card`);
  }
});
rule('3.3-11', 'JSON-LD 型別、必要屬性、與可見內容一致', (err) => {
  for (const pg of pages) {
    const d = load(NORMAL, pg.path); if (!d) continue;
    const items = jsonld(d);
    for (const it of items) if (it.__error) err(`${pg.path} JSON-LD 無法解析：${it.__error}`);
    if (pg.kind === 'home') {
      const ws = items.find((o) => typeIs(o, 'WebSite')); const org = items.find((o) => typeIs(o, 'Organization'));
      if (!ws) err('首頁缺 WebSite'); else if (!ws.url || !sameUrl(ws.url, abs('/'))) err(`WebSite.url 不對：${ws.url}`);
      if (!org) err('首頁缺 Organization'); else if (org.name !== site.organization) err(`Organization.name 不對：${org.name}`);
    }
    if (pg.kind === 'post') {
      const p = pg.post, art = items.find((o) => typeIs(o, 'Article') || typeIs(o, 'BlogPosting'));
      if (!art) err(`${pg.path} 缺 Article`);
      else {
        if (art.headline !== p.title) err(`${pg.path} headline 與標題不一致：${art.headline}`);
        if (!String(art.datePublished || '').startsWith(p.date)) err(`${pg.path} datePublished 不對：${art.datePublished}`);
        if (!String(art.dateModified || '').startsWith(p.updated)) err(`${pg.path} dateModified 不對：${art.dateModified}`);
        const im = Array.isArray(art.image) ? art.image[0] : (art.image?.url || art.image);
        if (!im || !isOwnAbsolute(im) || !existsInDist(NORMAL, im)) err(`${pg.path} Article.image 不是本站絕對網址或檔案不存在：${JSON.stringify(art.image)}`);
        const au = Array.isArray(art.author) ? art.author[0] : art.author;
        if (!au || (au.name || au) !== p.author) err(`${pg.path} author 不對`);
        const h1 = d.querySelector('h1')?.textContent.trim(); if (h1 !== p.title) err(`${pg.path} h1 與標題不一致：${h1}`);
        if (!visibleText(d).includes(p.updated) && !visibleText(d).includes(p.date)) err(`${pg.path} 頁面上看不到日期`);
      }
      const bc = items.find((o) => typeIs(o, 'BreadcrumbList'));
      if (!bc) err(`${pg.path} 缺 BreadcrumbList`);
      else {
        const list = bc.itemListElement || [];
        if (list.length < 2) err(`${pg.path} 麵包屑少於 2 層`);
        list.forEach((li, i) => { const u = li.item?.['@id'] || li.item; if (li.position !== i + 1) err(`${pg.path} 麵包屑 position 不連續`); if (!u || !isOwnAbsolute(u)) err(`${pg.path} 麵包屑網址不是本站絕對網址：${u}`); });
        const last = list.at(-1); const lu = last?.item?.['@id'] || last?.item; if (lu && !sameUrl(lu, abs(pg.path))) err(`${pg.path} 麵包屑最後一層不是本頁：${lu}`);
      }
    }
    if (pg.kind === 'faq') {
      const f = items.find((o) => typeIs(o, 'FAQPage'));
      if (!f) err('FAQ 頁缺 FAQPage');
      else {
        const qs = (f.mainEntity || []).map((q) => q.name);
        for (const [q] of faq.items) if (!qs.includes(q)) err(`FAQPage 缺問題：${q}`);
        for (const q of f.mainEntity || []) if (!q.acceptedAnswer?.text) err(`FAQPage 問題缺答案：${q.name}`);
      }
    }
  }
});
rule('3.3-12', 'rss.xml 有效，文章清單與連結正確', (err) => {
  const f = join(NORMAL, 'rss.xml'); if (!existsSync(f)) { err('缺 rss.xml'); return; }
  const x = readFileSync(f, 'utf8');
  if (!/<rss[^>]*version="2.0"/.test(x) || !/<channel>/.test(x)) err('rss.xml 不是 RSS 2.0');
  const links = [...x.matchAll(/<item>[\s\S]*?<link>\s*([^<]+?)\s*<\/link>[\s\S]*?<\/item>/g)].map((m) => m[1]);
  const want = posts.map((p) => abs(`/posts/${p.slug}/`));
  for (const u of want) if (!links.some((l) => sameUrl(l, u))) err(`RSS 缺 ${u}`);
  if (links.length !== want.length) err(`RSS 有 ${links.length} 篇，應為 ${want.length}`);
});
rule('3.3-13', '回應式圖片：AVIF＋WebP、固定寬度集合、sizes、width/height、首屏主圖不 lazy＋fetchpriority', (err) => {
  const WIDTHS = [480, 800, 1200, 1600], SIZES = '(min-width: 800px) 760px, 100vw';
  for (const pg of pages.filter((p) => p.kind === 'post')) {
    const d = load(NORMAL, pg.path); if (!d) continue;
    const h1 = d.querySelector('h1'); const imgs = d.querySelectorAll('img');
    const hero = imgs.find((im) => (im.getAttribute('alt') || '') === pg.post.imageAlt);
    if (!hero) { err(`${pg.path} 找不到主圖（alt 應為 frontmatter 的 imageAlt）`); continue; }
    const pic = hero.parentNode?.tagName === 'PICTURE' ? hero.parentNode : null;
    const srcsets = pic ? pic.querySelectorAll('source').map((s) => [s.getAttribute('type'), s.getAttribute('srcset') || '', s.getAttribute('sizes')]) : [];
    for (const t of ['image/avif', 'image/webp']) {
      const s = srcsets.find((x) => x[0] === t);
      if (!s) { err(`${pg.path} 主圖缺 ${t}`); continue; }
      const ws = s[1].split(',').map((x) => parseInt(x.trim().split(/\s+/)[1])).filter(Boolean).sort((a, b) => a - b);
      if (JSON.stringify(ws) !== JSON.stringify(WIDTHS)) err(`${pg.path} ${t} 寬度集合 ${ws.join('/')}，應為 ${WIDTHS.join('/')}`);
      if ((s[2] || hero.getAttribute('sizes')) !== SIZES) err(`${pg.path} ${t} sizes 不對：${s[2]}`);
    }
    if (!hero.getAttribute('width') || !hero.getAttribute('height')) err(`${pg.path} 主圖缺 width/height`);
    if ((hero.getAttribute('loading') || '').toLowerCase() === 'lazy') err(`${pg.path} 首屏主圖不能 lazy`);
    if ((hero.getAttribute('fetchpriority') || '').toLowerCase() !== 'high') err(`${pg.path} 主圖缺 fetchpriority="high"`);
    if (h1) { const html = d.toString(); if (html.indexOf(hero.toString()) < html.indexOf(h1.toString())) err(`${pg.path} 主圖應在 h1 下方`); }
    for (const im of imgs) if (im !== hero && (im.getAttribute('loading') || '').toLowerCase() !== 'lazy') err(`${pg.path} 非首屏圖片應 loading="lazy"`);
  }
});

// ---------- 輸出 ----------
const pass = results.every((r) => r.pass);
const report = { pass, siteUrl: SITE_URL, normal: NORMAL, noindex: NOIDX, expectedPages: pages.map((p) => p.path), rules: results };
if (args.json) writeFileSync(args.json, JSON.stringify(report, null, 2));
for (const r of results) {
  console.log(`${r.pass ? '通過' : '失敗'}  ${r.id}  ${r.name}`);
  for (const e of r.errors) console.log(`        - ${e}`);
}
console.log(pass ? '\n全部通過' : `\n未通過：${results.filter((r) => !r.pass).length} 條`);
process.exit(pass ? 0 : 1);
