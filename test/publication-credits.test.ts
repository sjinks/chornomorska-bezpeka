import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Catalog } from '../src/catalog.ts';
import { applyPublicationCredits } from '../scripts/publication-credits.ts';

const catalog: Catalog = JSON.parse(readFileSync(new URL('../public/catalog.json', import.meta.url), 'utf8'));
const article = catalog.articles.find(
    ({ title }) => title === 'Пути подготовки к защите от террористических актов в Украине',
);
assert.ok(article);
const source = {
    ...catalog,
    articles: [{ ...article, originalAuthors: ['Захматов В.Д.', 'Пятова А.В.', 'Щербак Н.В.'] }],
};
const corrected = {
    id: article.id,
    navigation: ['Захматов Володимир', 'Пятова Анжела', 'Щербак Микола'],
    credits: ['Захматов Владимир', 'Пятова Анжела', 'Щербак Николай'],
};

test('verified byline changes only publication-language credit, keeping IDs and author order', () => {
    const updated = applyPublicationCredits(source, [corrected]);

    assert.deepEqual(updated.articles[0], { ...source.articles[0], originalAuthors: corrected.credits });
    assert.deepEqual(source.articles[0].originalAuthors, ['Захматов В.Д.', 'Пятова А.В.', 'Щербак Н.В.']);
    assert.deepEqual(updated.authors, source.authors);
    assert.deepEqual(
        article.originalAuthors,
        corrected.credits,
        'the committed public catalogue has the verified credit',
    );
});

test('unknown, duplicate, reordered or differently sized bylines fail instead of changing attribution', () => {
    assert.throws(() => applyPublicationCredits(source, [{ ...corrected, id: 'missing' }]), /Unknown or duplicate/u);
    assert.throws(() => applyPublicationCredits(source, [corrected, corrected]), /Unknown or duplicate/u);
    assert.throws(
        () => applyPublicationCredits(source, [{ ...corrected, navigation: [...corrected.navigation].reverse() }]),
        /no longer matches/u,
    );
    assert.throws(
        () => applyPublicationCredits(source, [{ ...corrected, credits: ['Unrelated author'] }]),
        /no longer matches/u,
    );
    assert.throws(() => applyPublicationCredits(source, [{ ...corrected, credits: [null, '', 9] }]), /Invalid/u);
    assert.throws(
        () =>
            applyPublicationCredits({ ...source, articles: [{ ...source.articles[0], language: 'українська' }] }, [
                corrected,
            ]),
        /no longer matches/u,
    );
});
