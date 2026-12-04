import type { APIRoute } from 'astro';
import { site, abs, getSortedPosts, getPostPages, listPath, postPath, maxDate } from '../lib/site';

export const GET: APIRoute = async () => {
	const posts = await getSortedPosts();
	const pages = await getPostPages();
	const entries: [string, string][] = [
		['/', maxDate([site.updated.home, ...posts.map((p) => p.data.updated)])],
		...pages.map((ps, i): [string, string] => [listPath(i + 1), maxDate(ps.map((p) => p.data.updated))]),
		...posts.map((p): [string, string] => [postPath(p), p.data.updated]),
		['/faq/', site.updated.faq],
		['/about/', site.updated.about],
	];
	const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.map(([p, d]) => `  <url><loc>${abs(p)}</loc><lastmod>${d}</lastmod></url>`).join('\n')}
</urlset>
`;
	return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
