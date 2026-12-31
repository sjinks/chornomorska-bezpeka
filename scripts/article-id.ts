import { createHash } from 'node:crypto';
import { articleHref } from '../src/article-links.ts';

/**
 * Preserve the original published ID when a bibliographic correction changes its hash.
 * Keys are current (corrected) hashes; values are the already published IDs.
 */
export function readPermalinks(value: unknown): Map<string, string> {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new Error('Article permalinks must be an object');
    }

    const permalinks = new Map<string, string>();
    for (const [hash, retainedId] of Object.entries(value)) {
        if (typeof retainedId !== 'string') {
            throw new Error('Invalid retained article ID');
        }

        articleHref(hash);
        articleHref(retainedId);
        permalinks.set(hash, retainedId);
    }

    return permalinks;
}

export function articleId(fields: string[], permalinks: ReadonlyMap<string, string>): string {
    const hash = createHash('sha256').update(JSON.stringify(fields)).digest('hex').slice(0, 16);
    return permalinks.get(hash) ?? hash;
}
