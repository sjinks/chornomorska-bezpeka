import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Catalog } from '../src/catalog.ts';
import { defaults, filterArticles, normalize, readFilters } from '../src/search.ts';

const { articles }: Catalog = JSON.parse(readFileSync(new URL('../public/catalog.json', import.meta.url), 'utf8'));

test('hyphen and dash variants match the same title without modifying punctuation or URL queries', () => {
    const variants = ['-', '\u2010', '\u2011', '\u2012', '\u2013', '\u2014'];
    for (const article of variants.map((dash) => ({ ...articles[0], title: `Чорноморсько${dash}Каспійський регіон` }))) {
        for (const dash of variants) {
            const q = `Чорноморсько${dash}Каспійський`;
            const filters = readFilters('?' + new URLSearchParams({ q }).toString());
            assert.equal(filters.q, q);
            assert.deepEqual(filterArticles([article], filters), [article]);
        }
    }
    assert.notEqual(normalize('1−2'), normalize('1-2'));
});

test('every actual dashed title can be searched with ordinary hyphens', () => {
    const dashed = articles.filter((article) => /[\u2010-\u2014]/u.test(article.title));
    assert.ok(dashed.length > 0);
    for (const article of dashed) {
        const q = article.title.replace(/[\u2010-\u2014]/gu, '-');
        assert.ok(filterArticles(articles, { ...defaults, q }).includes(article));
    }
});
