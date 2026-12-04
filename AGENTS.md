# AGENTS.md — Astro SEO 起手式（給 AI 的工作規則）

本資料夾是一個「改內容就能出站」的 Astro 靜態網站範本，SEO 必備項目都已經做好並有自動檢查。
AI 用它建新站時，**只改內容、不改骨架**；全部檢查通過才算完成。

## 建站流程（照順序）

1. 複製整個資料夾成新專案（不要帶 `node_modules/`、`dist/`、`.astro/`、`.check*/`）。
2. `npm install`
3. 改 `content/site.json`：`url`（正式網址，含 https）、`name`、`tagline`、`description`、`author`、`organization`、`language`、`postsPerPage`、`updated`（首頁／關於／FAQ 的最後更新日）。
4. 改 `content/home.md`、`content/about.md`、`content/notfound.md`、`content/faq.json`。
5. 刪掉示範文章與圖片，在 `content/posts/` 寫新文章、圖片放 `content/images/`。
6. 需要時改 `content/style.css`（外觀）。
7. 跑 `npm run check`，有錯就照訊息修，直到最後一行是「完整檢查：全部通過 ✓」。

## 文章格式（content/posts/<slug>.md）

```md
---
title: "標題（每篇不重複）"
description: "摘要，160 字以內，每篇不重複"
slug: "lowercase-with-dashes"
date: "2026-06-17"
updated: "2026-08-22"
image: "images/封面.jpg"
imageAlt: "描述圖片內容的文字"
author: "作者名"
---

內文（Markdown）。站內連結一律用結尾有 / 的路徑，例如 [關於](/about/)、[文章](/posts/some-slug/)。
```

- 除了 `slug` 以外全部必填（`slug` 省略時用檔名當網址）；值用雙引號包起來。
- 日期格式 `YYYY-MM-DD`，必須是真的存在的日期；`updated` 不可早於 `date`。
- `slug` 只能用小寫英文、數字、連字號，全站不可重複（網址就是 `/posts/<slug>/`）。
- 封面圖片會自動轉成 AVIF／WebP 多種寬度，放原始大圖即可（建議寬 1600px 以上）。

## 三個指令

| 指令 | 做什麼 |
|------|--------|
| `npm run lint` | 只檢查內容（幾秒） |
| `npm run build` | 先檢查內容，再建置到 `dist/` |
| `npm run check` | 內容檢查 → 一般模式建置 → noindex 模式建置 → SEO 全項檢查；最後把 `dist/` 建回要部署的模式 |

環境變數：
- `SITE_URL`：覆蓋 `site.json` 的 `url`（例如預覽站網址）。
- `SITE_NOINDEX=1`：整站加 noindex（測試站／預覽站用，避免被 Google 收錄）。正式站不要設。

## 規則

- **不改** `src/`、`astro.config.mjs`、`scripts/`，除非皇上要求新增功能；改了就要讓 `npm run check` 仍全過。
- **不關、不跳過** 任何檢查；檢查擋下來的就是要修內容。
- 不加前端 JavaScript 套件或追蹤碼，除非皇上要求。
- 不部署、不上線、不 push；完成後回報「檢查全過」與 `dist/` 位置，由皇上決定部署。
- 範例內容全部是虛構的「霧川散步指南」，正式建站時要全部換掉。
