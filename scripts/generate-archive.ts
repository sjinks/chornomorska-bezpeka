import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Catalog } from '../src/catalog.ts';
import { articleHref } from '../src/article-links.ts';
import {
    archiveIndex,
    articlePage,
    canonical,
    collectIssues,
    escapeHtml,
    fallbackMarker,
    homepageFallback,
    issuePage,
    notFoundPage,
    sitemap,
} from './archive-html.ts';

export function generateArchive(dist: string, catalog: Catalog, base: URL): void {
    const issues = collectIssues(catalog.articles);

    function writePage(route: string, content: string): void {
        const directory = join(dist, route);
        mkdirSync(directory, { recursive: true });
        writeFileSync(join(directory, 'index.html'), content);
    }

    const homepage = join(dist, 'index.html');
    const html = readFileSync(homepage, 'utf8');
    if (!html.includes(fallbackMarker)) {
        throw new Error('Cannot find the static archive fallback marker in the built homepage');
    }
    writeFileSync(
        homepage,
        html
            .replace(fallbackMarker, () => homepageFallback(issues, catalog.articles.length))
            .replace('</head>', () => `<link rel="canonical" href="${escapeHtml(canonical(base))}"></head>`),
    );

    writePage('issues/', archiveIndex(issues, base));
    for (const issue of issues) {
        writePage(issue.route, issuePage(issue, base));
        for (const article of issue.articles) {
            writePage(articleHref(article.id), articlePage(article, issue, base));
        }
    }

    writeFileSync(join(dist, '404.html'), notFoundPage(base));
    writeFileSync(join(dist, 'sitemap.xml'), sitemap(issues, base));
    writeFileSync(join(dist, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${canonical(base, 'sitemap.xml')}\n`);

    console.log(`Generated ${issues.length} issue pages and ${catalog.articles.length} article pages`);
}
