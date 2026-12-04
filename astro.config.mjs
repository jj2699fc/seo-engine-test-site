// @ts-check
import { defineConfig } from 'astro/config';
import { writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SITE_URL = (process.env.SITE_URL || JSON.parse(readFileSync(new URL('./content/site.json', import.meta.url), 'utf8')).url).replace(/\/$/, '');
const NOINDEX = process.env.SITE_NOINDEX === '1';

/** 建置完成後輸出 Cloudflare `_headers`（底線開頭的檔案無法放在 pages/） */
const headersIntegration = {
	name: 'cloudflare-headers',
	hooks: {
		'astro:build:done': ({ dir }) => {
			const lines = ['/*', '  X-Content-Type-Options: nosniff'];
			if (NOINDEX) lines.push('  X-Robots-Tag: noindex');
			writeFileSync(fileURLToPath(new URL('_headers', dir)), lines.join('\n') + '\n');
		},
	},
};

// https://astro.build/config
export default defineConfig({
	site: SITE_URL,
	trailingSlash: 'always',
	build: { format: 'directory' },
	integrations: [headersIntegration],
});
