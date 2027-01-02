import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import type { Article, Catalog } from '../src/catalog.ts';
import { articlePage, citation, collectIssues, escapeHtml, journalName, siteUrl } from '../scripts/archive-html.ts';

const catalog: Catalog = JSON.parse(readFileSync(new URL('../public/catalog.json', import.meta.url), 'utf8'));
const script = readFileSync(new URL('../public/archive-citation.js', import.meta.url), 'utf8');

function record(id: string): Article {
    const result = catalog.articles.find((article) => article.id === id);
    assert.ok(result);
    return result;
}

test('citation matches the editor’s DSTU 8302:2015 example exactly', () => {
    const article = record('2869d1bdadd14699');
    assert.equal(
        citation(article),
        'Османлы Дж. Чего хочет США в Прикаспийском регионе — нефти, и только?. Чорноморська Безпека. 2010. № 3 (17). С. 30.',
    );
});

test('citations preserve source order, initials, compounds, missing authors and punctuation', () => {
    const article = record('2869d1bdadd14699');
    const format = (originalAuthors: string[], title = 'Назва') => citation({ ...article, originalAuthors, title });
    const suffix = 'Чорноморська Безпека. 2010. № 3 (17). С. 30.';

    assert.equal(format([]), `Назва. ${suffix}`);
    assert.equal(format(['Барановська В.М.']), `Барановська В. М. Назва. ${suffix}`);
    assert.equal(format(['Іванець Андрій', 'Шумило-Тапиола Ольга']), `Іванець А., Шумило-Тапиола О. Назва. ${suffix}`);
    assert.equal(
        format(['Taylor William B.', 'Manring Nicholas J.', 'Ehmann Claire']),
        `Taylor W. B., Manring N. J., Ehmann C. Назва. ${suffix}`,
    );
    assert.equal(format(['Eyl-Mazzega Marc-Antoine']), `Eyl-Mazzega M.-A. Назва. ${suffix}`);
    assert.equal(format(['Эль-Маззега Марк Антуан']), `Эль-Маззега М. А. Назва. ${suffix}`);
    assert.equal(
        format(['Загороднюк Павел', 'Артеменко Владимир', 'Мельник Игорь', 'Омелянская Ольга']),
        `Загороднюк П., Артеменко В., Мельник И., Омелянская О. Назва. ${suffix}`,
    );
    assert.equal(format(['Ли Женинь']), `Ли Ж. Назва. ${suffix}`);
    assert.equal(format(['Unknown']), `Unknown. Назва. ${suffix}`);
    assert.equal(format([], 'Назва\nстатті'), `Назва статті. ${suffix}`);
    assert.equal(format([], 'Назва.'), `Назва. ${suffix}`);
    assert.equal(format([], 'Назва...'), `Назва... ${suffix}`);
    assert.equal(format([], 'Назва?'), `Назва?. ${suffix}`);

    assert.equal(
        citation({ ...article, originalAuthors: [], title: 'Назва', issueTotal: '', page: '' }),
        'Назва. Чорноморська Безпека. 2010. № 3.',
    );
});

test('all 371 rendered citations match plain text, italicize only the journal, and preserve full credits', () => {
    let count = 0;
    for (const issue of collectIssues(catalog.articles)) {
        for (const article of issue.articles) {
            const html = articlePage(article, issue, siteUrl());
            const rendered = html.match(/<p id="citation" class="archive-citation">(.*?)<\/p>/u)?.[1];
            assert.ok(rendered, article.id);
            assert.equal(rendered.match(/<cite>/gu)?.length, 1, article.id);
            assert.ok(rendered.includes(`<cite>${journalName}</cite>`), article.id);
            assert.equal(rendered.replace(/<\/?(?:span[^>]*|cite)>/gu, ''), escapeHtml(citation(article)), article.id);

            const fullCredit = article.originalAuthors.length
                ? article.originalAuthors.join(', ')
                : 'Не зазначено в каталозі';
            assert.ok(html.includes(`<dt>Автори</dt><dd>${escapeHtml(fullCredit)}</dd>`), article.id);
            const metadata = [...html.matchAll(/name="citation_author" content="([^"]*)"/gu)].map((match) => match[1]);
            assert.deepEqual(metadata, article.originalAuthors.map(escapeHtml), article.id);
            count += 1;
        }
    }
    assert.equal(count, 371);
});

test('copy button sends the exact displayed citation as plain text', async () => {
    const expected = citation(record('2869d1bdadd14699'));
    let click: (() => Promise<void>) | undefined;
    let copied: string | undefined;
    const button = {
        hidden: true,
        addEventListener: (type: string, callback: () => Promise<void>) => {
            assert.equal(type, 'click');
            click = callback;
        },
    };
    const status = { textContent: '' };
    const elements = new Map<string, unknown>([
        ['copy-citation', button],
        ['citation', { textContent: expected }],
        ['copy-status', status],
    ]);
    runInNewContext(script, {
        document: { getElementById: (id: string) => elements.get(id) },
        navigator: {
            clipboard: {
                writeText: async (value: string) => {
                    copied = value;
                },
            },
        },
    });
    assert.equal(button.hidden, false);
    assert.ok(click);
    await click();
    assert.equal(copied, expected);
    assert.equal(status.textContent, 'Скопійовано.');
});

test('corrected Li credit uses one given-name initial and preserves the full metadata credit', () => {
    const article = record('2b40605c93b4bb32');
    assert.equal(
        citation(article),
        'Алибейли Г., Ли Ж. Геополитика современной Китайской Народной Республики. Чорноморська Безпека. 2011. № 3 (21). С. 14.',
    );
    assert.deepEqual(article.originalAuthors, ['Алибейли Гасан', 'Ли Женинь']);
});
