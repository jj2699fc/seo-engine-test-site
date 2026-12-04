# Astro SEO 起手式

一個「只要換內容就能出站」的 SEO 網站範本。建置結果是純靜態檔（文章頁不送任何 JavaScript），可放在任何靜態主機（例如 Cloudflare Pages）。

AI 或人用它建站的步驟與規則，請看 [AGENTS.md](AGENTS.md)。

## 已經做好的 SEO 項目

- 每頁獨立的 title、description、canonical（絕對網址）、`lang`、單一 h1
- Open Graph、Twitter card
- 結構化資料（JSON-LD）：WebSite、Organization、Article、BreadcrumbList、FAQPage
- sitemap.xml（含 lastmod）、robots.txt、rss.xml、404 頁（noindex、不進 sitemap）
- 網址一律結尾斜線，文章列表自動分頁
- 圖片自動轉 AVIF＋WebP 多尺寸、標好寬高；首圖優先載入，其他延遲載入
- 測試站一鍵整站 noindex（`SITE_NOINDEX=1`，同時輸出 `X-Robots-Tag` 標頭）

## 自動檢查

- `scripts/lint-content.mjs`（建置前）：必填欄位、日期是否真實存在、更新日順序、slug 格式與重複、圖片檔是否存在、站內連結是否指到存在的頁面、引號是否成對。這些是 Astro 本身不會擋、或只會警告的錯。
- `scripts/seo-check.mjs`（`npm run check`）：對建好的網站逐條檢查上面所有 SEO 項目，並比對一般模式與 noindex 模式。

## 快速開始

```bash
npm install
npm run dev      # 本機預覽
npm run check    # 完整檢查，全過才算完成
```

## 來源

由 SEO 基底選型實驗中 Astro 的第 2 份樣本整理而來（Astro 7.4.14）。實測：Lighthouse 四項皆 100、文章頁壓縮後約 2.2 KB、0 個已知漏洞。
