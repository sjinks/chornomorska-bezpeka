import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Catalog } from '../src/catalog.ts';
import {
    archivePages,
    canonical,
    collectIssues,
    escapeHtml,
    fallbackMarker,
    homepageFallback,
    homepageTitle,
    homepageDescription,
    socialMetadata,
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
    const social = socialMetadata({
        title: homepageTitle,
        description: homepageDescription,
        base,
        route: '',
        type: 'website',
    });
    writeFileSync(
        homepage,
        html
            .replace(fallbackMarker, () => homepageFallback(issues, catalog.articles.length))
            .replace('</head>', () => `<link rel="canonical" href="${escapeHtml(canonical(base))}">\n    ${social}\n</head>`),
    );

    for (const [route, content] of archivePages(issues, base)) {
        writePage(route, content);
    }

    writeFileSync(join(dist, '404.html'), notFoundPage(base));
    writeFileSync(join(dist, 'sitemap.xml'), sitemap(issues, base));
    writeFileSync(join(dist, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${canonical(base, 'sitemap.xml')}\n`);

    console.log(`Generated ${issues.length} issue pages and ${catalog.articles.length} article pages`);
}
