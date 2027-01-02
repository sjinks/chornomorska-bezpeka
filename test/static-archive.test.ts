import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Article, Catalog } from '../src/catalog.ts';
import { articleHref, articleLanguage } from '../src/article-links.ts';
import { articleId, readPermalinks } from '../scripts/article-id.ts';
import {
    articlePage,
    collectIssues,
    citation,
    defaultSiteUrl,
    escapeHtml,
    fallbackMarker,
    siteUrl,
} from '../scripts/archive-html.ts';
import { generateArchive } from '../scripts/generate-archive.ts';

const catalog: Catalog = JSON.parse(readFileSync(new URL('../public/catalog.json', import.meta.url), 'utf8'));

test('generated archive contains all articles and reachable issue pages with portable links', () => {
    const directory = mkdtempSync(join(tmpdir(), 'archive-test-'));
    const base = siteUrl('https://archive.example.org/subdir/');
    try {
        writeFileSync(join(directory, 'index.html'), `<html><head></head><body><div id="root">${fallbackMarker}</div></body></html>`);
        generateArchive(directory, catalog, base);
        const homepage = readFileSync(join(directory, 'index.html'), 'utf8');
        const issuesIndex = readFileSync(join(directory, 'issues/index.html'), 'utf8');
        const sitemap = readFileSync(join(directory, 'sitemap.xml'), 'utf8');
        const issues = collectIssues(catalog.articles);

        assert.equal(issues.length, 28);
        assert.equal(catalog.articles.length, 371);
        assert.match(homepage, /href="issues\//u);
        assert.match(issuesIndex, /<ul class="archive-issue-list" role="list">/u);
        assert.match(homepage, /href="https:\/\/archive\.example\.org\/subdir\/">/u);
        assert.equal((sitemap.match(/<loc>/gu) ?? []).length, catalog.articles.length + issues.length + 2);
        assert.equal(readFileSync(join(directory, 'robots.txt'), 'utf8'), `User-agent: *\nAllow: /\nSitemap: ${base.href}sitemap.xml\n`);

        for (const issue of issues) {
            assert.ok(homepage.includes(`href="${issue.route}"`));
            assert.ok(issuesIndex.includes(`href="../${issue.route}"`));
            const html = readFileSync(join(directory, issue.route, 'index.html'), 'utf8');
            assert.ok(sitemap.includes(`<loc>${base.href}${issue.route}</loc>`));
            assert.match(html, /<ul class="archive-article-list" role="list">/u);
            const issueUrl = new URL(issue.route, base);
            for (const article of issue.articles) {
                const path = articleHref(article.id);
                const articleUrl = new URL(path, base);
                assert.ok(html.includes(`href="../../${path}"`));
                assert.equal(new URL(`../../${path}`, issueUrl).href, articleUrl.href);

                const detail = readFileSync(join(directory, path, 'index.html'), 'utf8');
                assert.ok(detail.includes(escapeHtml(article.title)));
                assert.ok(detail.includes(`href="${articleUrl.href}"`));
                assert.ok(detail.includes(`href="../../${issue.route}"`));
                assert.ok(sitemap.includes(`<loc>${articleUrl.href}</loc>`));
                assert.equal(new URL('../../archive-static.css', articleUrl).href, `${base.href}archive-static.css`);

                const actualAuthors = [...detail.matchAll(/name="citation_author" content="([^"]*)"/gu)].map((match) => match[1]);
                assert.deepEqual(actualAuthors, article.originalAuthors.map(escapeHtml));
                if (!article.pdf) {
                    assert.doesNotMatch(detail, /citation_pdf_url/u);
                    assert.doesNotMatch(detail, /contentUrl/u);
                }
                assert.doesNotMatch(detail, /citation_lastpage|citation_issn|citation_abstract/u);
            }
        }

        const missing = readFileSync(join(directory, '404.html'), 'utf8');
        assert.match(missing, /href="\/subdir\/issues\/"/u);
        assert.match(missing, /name="robots" content="noindex"/u);
        assert.doesNotMatch(missing, /rel="canonical"/u);
    } finally {
        rmSync(directory, { recursive: true, force: true });
    }
});

test('archive validates canonical configuration and paths', () => {
    assert.equal(siteUrl().href, defaultSiteUrl);
    for (const value of [
        'http://example.com/',
        'https://user@example.com/',
        'https://example.com/?query',
        'https://example.com/#fragment',
        'https://example.com/subdir',
        'https://example.com/%2f/',
    ]) {
        assert.throws(() => siteUrl(value), Error);
    }
    assert.throws(() => articleHref('../../etc/passwd'), Error);
    assert.throws(() => collectIssues([{ ...catalog.articles[0], year: '../' }]), Error);
    assert.throws(() => collectIssues([catalog.articles[0], catalog.articles[0]]), Error);
    assert.deepEqual(['українська', 'російська', 'англійська', 'unknown'].map(articleLanguage), ['uk', 'ru', 'en', undefined]);
});

test('bibliographic corrections can retain their already published ID', () => {
    const fields = ['2005', '1', '1', '3', 'Corrected title'];
    const currentHash = articleId(fields, new Map());
    const previousId = '0123456789abcdef';
    assert.notEqual(currentHash, previousId);
    assert.equal(articleId(fields, readPermalinks({ [currentHash]: previousId })), previousId);
    assert.throws(() => readPermalinks({ [currentHash]: '../index.html' }), Error);
});

test('HTML and JSON-LD escape untrusted catalog values without changing attribution', () => {
    const article: Article = {
        ...catalog.articles[0],
        title: 'Example </script><script>alert("x")</script>&',
        originalAuthors: ['First & Author', 'Second <Author>'],
        authorIds: ['alias'],
        searchAuthorIds: ['other alias'],
        language: 'англійська',
        pdf: 'javascript:alert(1)',
    };
    const [issue] = collectIssues([article]);
    const html = articlePage(article, issue, siteUrl());
    assert.match(html, /<h1 lang="en">/u);
    const renderedCitation = html.match(/<p id="citation" class="archive-citation">(.*?)<\/p>/u)?.[1];
    assert.ok(renderedCitation);
    assert.ok(renderedCitation.includes(`<span lang="en">${escapeHtml(article.title)}.</span>`));
    assert.equal(renderedCitation.replace(/<\/?(?:span[^>]*|cite)>/gu, ''), escapeHtml(citation(article)));
    assert.ok(html.includes(escapeHtml(article.title)));
    assert.doesNotMatch(html, /<script>alert/u);
    assert.doesNotMatch(html, /citation_pdf_url|alias/u);
    const data = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/u);
    assert.ok(data);
    assert.equal(JSON.parse(data[1]).headline, article.title);
    assert.deepEqual(JSON.parse(data[1]).author.map((entry: { name: string }) => entry.name), article.originalAuthors);

    const withPdf = articlePage({ ...article, pdf: 'https://example.org/document.pdf?x=1&y=2' }, issue, siteUrl());
    assert.match(withPdf, /name="citation_pdf_url" content="https:\/\/example\.org\/document\.pdf\?x=1&amp;y=2"/u);
    const privatePdf = articlePage({ ...article, pdf: 'https://user:secret@example.org/document.pdf' }, issue, siteUrl());
    assert.doesNotMatch(privatePdf, /citation_pdf_url|secret/u);
});
