import { getCollection, getEntry, type CollectionEntry } from 'astro:content';
import { getImage } from 'astro:assets';
import type { ImageMetadata } from 'astro';
import siteJson from '../../content/site.json';

export const site = siteJson;
export const SITE_URL = (process.env.SITE_URL || siteJson.url).replace(/\/$/, '');
export const NOINDEX = process.env.SITE_NOINDEX === '1';
export const abs = (path: string) => SITE_URL + path;

export type Post = CollectionEntry<'posts'>;

export async function getSortedPosts(): Promise<Post[]> {
	const all = await getCollection('posts');
	return all.sort((a, b) =>
		a.data.date < b.data.date ? 1 : a.data.date > b.data.date ? -1 : a.id.localeCompare(b.id),
	);
}

export const perPage = site.postsPerPage || 6;
export async function getPostPages(): Promise<Post[][]> {
	const posts = await getSortedPosts();
	const out: Post[][] = [];
	for (let i = 0; i < posts.length; i += perPage) out.push(posts.slice(i, i + perPage));
	return out;
}
export const listPath = (n: number) => (n === 1 ? '/posts/' : `/posts/page/${n}/`);
export const postPath = (p: Post) => `/posts/${p.id}/`;
export const maxDate = (arr: string[]) => arr.reduce((m, d) => (d > m ? d : m), '');

export async function getPage(name: 'home' | 'about' | 'notfound') {
	const entry = await getEntry('pages', name);
	if (!entry) throw new Error(`content/${name}.md not found`);
	return entry;
}

// 圖片原檔：content/images/*.jpg，frontmatter 的 image 是相對 content/ 的路徑
const imageModules = import.meta.glob<{ default: ImageMetadata }>('../../content/images/*.{jpg,jpeg,png,webp}', { eager: true });
export function imageFor(rel: string): ImageMetadata {
	const key = `../../content/${rel.replace(/^\.?\//, '')}`;
	const mod = imageModules[key];
	if (!mod) throw new Error(`找不到圖片 ${rel}`);
	return mod.default;
}

export const HERO_WIDTHS = [480, 800, 1200, 1600];
export const HERO_SIZES = '(min-width: 800px) 760px, 100vw';

export async function buildHero(src: ImageMetadata) {
	const srcset = async (format: 'avif' | 'webp', quality: number) => {
		const imgs = await Promise.all(HERO_WIDTHS.map((width) => getImage({ src, width, format, quality })));
		return imgs.map((im, i) => `${im.src} ${HERO_WIDTHS[i]}w`).join(', ');
	};
	const fallback = await getImage({ src, width: 800, format: 'webp', quality: 75 });
	return {
		avif: await srcset('avif', 50),
		webp: await srcset('webp', 75),
		src: fallback.src,
		width: src.width,
		height: src.height,
	};
}

/** og:image / JSON-LD 用的 1200 寬 JPEG，回傳絕對網址 */
export async function ogImage(src: ImageMetadata) {
	const im = await getImage({ src, width: 1200, format: 'jpeg', quality: 80 });
	return abs(im.src);
}
