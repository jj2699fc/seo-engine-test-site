import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const posts = defineCollection({
	loader: glob({ pattern: '*.md', base: './content/posts' }),
	schema: z.object({
		title: z.string(),
		description: z.string(),
		slug: z.string().optional(),
		date: z.string(),
		updated: z.string(),
		image: z.string(),
		imageAlt: z.string(),
		author: z.string(),
	}),
});

const pages = defineCollection({
	loader: glob({ pattern: '*.md', base: './content' }),
	schema: z.object({
		title: z.string(),
		description: z.string(),
	}),
});

export const collections = { posts, pages };
