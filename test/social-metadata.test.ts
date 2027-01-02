import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Article, Catalog } from '../src/catalog.ts';
import { articleHref } from '../src/article-links.ts';
import {
    articleDescription,
    collectIssues,
    escapeHtml,
    homepageDescription,
    homepageTitle,
    issueLabel,
    journalName,
    siteUrl,
} from '../scripts/archive-html.ts';
import { generateArchive } from '../scripts/generate-archive.ts';

const sourceHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const originalCatalog: Catalog = JSON.parse(readFileSync(new URL('../public/catalog.json', import.meta.url), 'utf8'));

test('shared social metadata is part of each generated page head, without changing canonical routes', () => {
    const article: Article = {
        ...originalCatalog.articles[0],
        title: 'Quoted "title" & <publication>',
        originalAuthors: ['First & Second'],
    };
    const catalog: Catalog = { ...originalCatalog, articles: [article, ...originalCatalog.articles.slice(1)] };
    const base = siteUrl('https://archive.example.org/nested/archive/');
    const directory = mkdtempSync(join(tmpdir(), 'social-metadata-'));

    try {
        writeFileSync(join(directory, 'index.html'), sourceHtml);
        generateArchive(directory, catalog, base);

        function check(route: string, title: string, description: string, type: string): void {
            const html = readFileSync(join(directory, route, 'index.html'), 'utf8');
            const head = html.split('</head>')[0];
            const canonical = new URL(route, base).href;
            const image = new URL('social-preview.png', base).href;
            assert.equal((head.match(/rel="canonical"/gu) ?? []).length, 1);
            assert.ok(head.includes(`rel="canonical" href="${canonical}"`));
            for (const [property, content] of Object.entries({
                'og:type': type,
                'og:title': title,
                'og:description': description,
                'og:url': canonical,
                'og:image': image,
                'og:image:type': 'image/png',
                'og:image:width': '1200',
                'og:image:height': '630',
            })) {
                const tag = `<meta property="${property}" content="${escapeHtml(content)}">`;
                assert.ok(head.includes(tag), tag);
                assert.equal(head.split(`property="${property}"`).length, 2);
            }

            for (const [name, content] of Object.entries({
                'twitter:card': 'summary_large_image',
                'twitter:title': title,
                'twitter:description': description,
                'twitter:image': image,
            })) {
                const tag = `<meta name="${name}" content="${escapeHtml(content)}">`;
                assert.ok(head.includes(tag), tag);
            }
            assert.match(head, /property="og:image:alt" content="[^"]+"/u);
            assert.match(head, /name="twitter:image:alt" content="[^"]+"/u);
            assert.doesNotMatch(head, /<publication>/u);
        }

        check('', homepageTitle, homepageDescription, 'website');
        check('issues/', `Архів номерів | ${journalName}`, `Каталог номерів часопису «${journalName}».`, 'website');
        for (const issue of collectIssues(catalog.articles)) {
            const label = issueLabel(issue);
            check(issue.route, `${label} | ${journalName}`, `Зміст номера ${label} часопису «${journalName}».`, 'website');
            for (const record of issue.articles) {
                check(articleHref(record.id), `${record.title} | ${journalName}`, articleDescription(record), 'article');
            }
        }

        const missing = readFileSync(join(directory, '404.html'), 'utf8');
        assert.doesNotMatch(missing, /property="og:|name="twitter:|rel="canonical"/u);
        assert.match(missing, /name="robots" content="noindex"/u);
        const homepage = readFileSync(join(directory, 'index.html'), 'utf8');
        assert.ok(homepage.includes(`<title>${homepageTitle}</title>`));
        assert.ok(homepage.includes(`content="${homepageDescription}"`));
        assert.doesNotMatch(homepage, /2005—2013/u);
    } finally {
        rmSync(directory, { recursive: true, force: true });
    }
});

test('social preview is a raster PNG of the advertised dimensions', () => {
    const png = readFileSync(new URL('../public/social-preview.png', import.meta.url));
    assert.deepEqual(png.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    assert.equal(png.readUInt32BE(8), 13);
    assert.equal(png.toString('ascii', 12, 16), 'IHDR');
    assert.equal(png.readUInt32BE(16), 1200);
    assert.equal(png.readUInt32BE(20), 630);
});
