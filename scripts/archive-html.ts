import type { Article } from '../src/catalog.ts';
import { articleHref, articleLanguage } from '../src/article-links.ts';
import { articleCategories, collator, issueKey, safePdf } from '../src/search.ts';

export const journalName = 'Чорноморська Безпека';
export const defaultSiteUrl = 'https://chornomorska-bezpeka.pages.dev/';
export const homepageTitle = `Часопис «${journalName}». Севастопольський архів (2005–2013)`;
export const homepageDescription = `Севастопольський архів часопису «${journalName}» (2005–2013). Пошук статей за назвою, автором, мовою та рубрикою.`;

export function siteUrl(value: string = defaultSiteUrl): URL {
    const url = new URL(value);
    if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        /[?#]/u.test(value) ||
        !/^\/(?:[a-zA-Z0-9._~-]+\/)*$/u.test(url.pathname)
    ) {
        throw new Error('ARCHIVE_SITE_URL must be an HTTPS base URL ending in / without credentials, query, or fragment');
    }
    return url;
}

const htmlEntities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
};

export function escapeHtml(value: string): string {
    return value.replace(/[&<>"']/gu, (character) => htmlEntities[character]);
}

function jsonLd(value: object): string {
    // JSON string escaping alone cannot prevent termination of a script element.
    return JSON.stringify(value).replace(/</gu, '\\u003c');
}

export interface ArchiveIssue {
    year: string;
    number: string;
    total: string;
    route: string;
    articles: Article[];
}

export function collectIssues(articles: Article[]): ArchiveIssue[] {
    const issues = new Map<string, ArchiveIssue>();
    const ids = new Set<string>();

    for (const article of articles) {
        articleHref(article.id);
        if (ids.has(article.id)) {
            throw new Error(`Duplicate article ID: ${article.id}`);
        }
        ids.add(article.id);

        const number = article.issueTotal || article.issue;
        if (!/^\d{4}$/u.test(article.year) || !/^\d+$/u.test(number)) {
            throw new Error(`Invalid issue route for article: ${article.id}`);
        }

        const key = issueKey(article);
        let issue = issues.get(key);
        if (!issue) {
            issue = {
                year: article.year,
                number: article.issue,
                total: article.issueTotal,
                route: `issues/${article.year}-${number}/`,
                articles: [],
            };
            issues.set(key, issue);
        }

        issue.articles.push(article);
    }

    const sorted = [...issues.values()].sort(
        (left, right) => collator.compare(left.year, right.year) || collator.compare(left.total || left.number, right.total || right.number),
    );
    for (const issue of sorted) {
        issue.articles.sort(
            (left, right) => collator.compare(left.page, right.page) || collator.compare(left.title, right.title) || left.id.localeCompare(right.id),
        );
    }
    return sorted;
}

export function issueLabel(issue: Pick<ArchiveIssue, 'year' | 'number' | 'total'>): string {
    const total = issue.total ? ` (${issue.total})` : '';
    return `№ ${issue.number}${total}, ${issue.year}`;
}

function articleIssueLabel(article: Article): string {
    return issueLabel({ year: article.year, number: article.issue, total: article.issueTotal });
}

function languageAttribute(article: Article): string {
    const language = articleLanguage(article.language);
    return language ? ` lang="${language}"` : '';
}

function meta(name: string, content: string): string {
    return `<meta name="${escapeHtml(name)}" content="${escapeHtml(content)}">`;
}

export function canonical(base: URL, route = ''): string {
    return new URL(route, base).href;
}

interface SocialPage {
    title: string;
    description: string;
    base: URL;
    route: string;
    type: 'website' | 'article';
}

export function socialMetadata({ title, description, base, route, type }: SocialPage): string {
    const image = canonical(base, 'social-preview.png');
    const imageAlt = `Маяк над морем. Часопис «${journalName}», Севастопольський архів (2005–2013).`;
    const openGraph = {
        'og:type': type,
        'og:locale': 'uk_UA',
        'og:site_name': journalName,
        'og:title': title,
        'og:description': description,
        'og:url': canonical(base, route),
        'og:image': image,
        'og:image:type': 'image/png',
        'og:image:width': '1200',
        'og:image:height': '630',
        'og:image:alt': imageAlt,
    };
    const twitter = {
        'twitter:card': 'summary_large_image',
        'twitter:title': title,
        'twitter:description': description,
        'twitter:image': image,
        'twitter:image:alt': imageAlt,
    };

    return [
        ...Object.entries(openGraph).map(
            ([property, content]) => `<meta property="${escapeHtml(property)}" content="${escapeHtml(content)}">`,
        ),
        ...Object.entries(twitter).map(([name, content]) => meta(name, content)),
    ].join('\n    ');
}

const staticStylesheet = 'archive-static.css';

interface PageOptions {
    title: string;
    description: string;
    base: URL;
    route: string;
    prefix: string;
    body: string;
    metadata?: string;
    notFound?: boolean;
    script?: string;
    socialType?: SocialPage['type'];
}

function page({ title, description, base, route, prefix, body, metadata = '', notFound = false, script = '', socialType = 'website' }: PageOptions): string {
    const head = notFound ? meta('robots', 'noindex') : `<link rel="canonical" href="${escapeHtml(canonical(base, route))}">`;
    const social = notFound ? '' : socialMetadata({ title, description, base, route, type: socialType });
    const href = escapeHtml(prefix);
    return `<!doctype html>
<html lang="uk">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(title)}</title>
    ${meta('description', description)}
    ${head}
    ${social}
    <link rel="icon" type="image/svg+xml" href="${href}favicon.svg">
    <link rel="stylesheet" href="${href}${staticStylesheet}">
    ${metadata}
    ${script ? `<script src="${href}${escapeHtml(script)}" defer></script>` : ''}
</head>
<body>
    <header class="archive-header">
        <a href="${href}">Часопис «${journalName}»</a>
        <a href="${href}issues/">Архів номерів</a>
    </header>
    <main id="content" class="archive-page">
        ${body}
    </main>
</body>
</html>
`;
}

function issueLinks(issues: ArchiveIssue[], prefix: string): string {
    return `<ul class="archive-issue-list" role="list">
        ${issues.map((issue) => `<li><a href="${prefix}${issue.route}">${escapeHtml(issueLabel(issue))}</a></li>`).join('\n')}
    </ul>`;
}

export const fallbackMarker = '<!-- archive-static-fallback -->';

export function homepageFallback(issues: ArchiveIssue[], count: number): string {
    return `<main class="archive-page">
        <h1>${escapeHtml(homepageTitle)}</h1>
        <p>Електронний каталог публікацій. Записів: ${count}. Номерів: ${issues.length}.</p>
        <h2><a href="issues/">Архів номерів</a></h2>
        <p>Оберіть номер для перегляду списку публікацій. Для інтерактивного пошуку потрібен JavaScript.</p>
        ${issueLinks(issues, '')}
    </main>`;
}

export function archiveIndex(issues: ArchiveIssue[], base: URL): string {
    return page({
        title: `Архів номерів | ${journalName}`,
        description: `Каталог номерів часопису «${journalName}».`,
        base,
        route: 'issues/',
        prefix: '../',
        body: `<h1>Архів номерів</h1>${issueLinks(issues, '../')}`,
    });
}

export function issuePage(issue: ArchiveIssue, base: URL): string {
    const label = issueLabel(issue);
    const entries = issue.articles.map((article) => {
        const authors = article.originalAuthors.length ? `<p class="archive-authors">${escapeHtml(article.originalAuthors.join(', '))}</p>` : '';
        return `<li>
            <h2><a href="../../${articleHref(article.id)}"${languageAttribute(article)}>${escapeHtml(article.title)}</a></h2>
            ${authors}
            ${article.page ? `<p>С. ${escapeHtml(article.page)}</p>` : ''}
        </li>`;
    });
    return page({
        title: `${label} | ${journalName}`,
        description: `Зміст номера ${label} часопису «${journalName}».`,
        base,
        route: issue.route,
        prefix: '../../',
        body: `<h1>${escapeHtml(label)}</h1>
            <p><a href="../../?${escapeHtml(new URLSearchParams({ issue: `${issue.year}:${issue.total || issue.number}` }).toString())}">Переглянути у пошуку</a></p>
            <ul class="archive-article-list" role="list">${entries.join('\n')}</ul>`,
    });
}

// Keep the existing social/search description and publication metadata unchanged.
export function articleDescription(article: Article): string {
    const authors = article.originalAuthors.length ? `${article.originalAuthors.join(', ')}. ` : '';
    const pageNumber = article.page ? ` С. ${article.page}.` : '';
    return `${authors}${article.title}. ${journalName}. ${articleIssueLabel(article)}.${pageNumber}`;
}

function terminated(value: string): string {
    return value.endsWith('.') ? value : `${value}.`;
}

function authorInitials(name: string): string {
    // This Chinese name's family/given-name order has not been verified.
    // Preserve its published credit rather than guessing which part to abbreviate.
    if (name === 'Женинь Ли') {
        return name;
    }

    // Publication credits use surname-first order. Preserve unrecognized forms.
    const [surname, ...givenNames] = name.split(/\s+/u);
    if (!/^\p{L}+(?:[-'’]\p{L}+)*$/u.test(surname) || !givenNames.length) {
        return name;
    }

    const initials: string[] = [];
    for (const givenName of givenNames) {
        if (/^(?:\p{L}{1,2}\.)+$/u.test(givenName)) {
            initials.push(givenName.replace(/\.(?=\p{L})/gu, '. '));
        } else if (/^\p{L}+(?:-\p{L}+)*$/u.test(givenName)) {
            // Follow the editor's "Дж." convention and preserve hyphenated names.
            initials.push(
                givenName
                    .split('-')
                    .map((part) => `${part.startsWith('Дж') ? 'Дж' : part[0]}.`)
                    .join('-'),
            );
        } else {
            return name;
        }
    }
    return `${surname} ${initials.join(' ')}`;
}

function citationParts(article: Article): [string, string, string] {
    const authors = article.originalAuthors.length
        ? `${terminated(article.originalAuthors.map(authorInitials).join(', '))} `
        : '';
    const total = article.issueTotal ? ` (${article.issueTotal})` : '';
    const issue = article.issue ? ` № ${article.issue}${total}.` : '';
    const pageNumber = article.page ? ` С. ${article.page}.` : '';
    const title = article.title.replace(/\s+/gu, ' ').trim();
    return [authors, terminated(title), `. ${article.year}.${issue}${pageNumber}`];
}

export function citation(article: Article): string {
    const [authors, title, suffix] = citationParts(article);
    return `${authors}${title} ${journalName}${suffix}`;
}

function citationHtml(article: Article): string {
    const [authors, title, suffix] = citationParts(article);
    return `${escapeHtml(authors)}<span${languageAttribute(article)}>${escapeHtml(title)}</span> <cite>${escapeHtml(journalName)}</cite>${escapeHtml(suffix)}`;
}

function articleMetadata(article: Article, base: URL, pdf: string | null): string {
    const metadata = [meta('citation_title', article.title)];
    for (const author of article.originalAuthors) {
        metadata.push(meta('citation_author', author));
    }
    metadata.push(meta('citation_journal_title', journalName), meta('citation_publication_date', article.year));
    if (article.issue) {
        metadata.push(meta('citation_issue', article.issue));
    }
    if (article.page) {
        metadata.push(meta('citation_firstpage', article.page));
    }
    if (pdf) {
        metadata.push(meta('citation_pdf_url', pdf));
    }

    const language = articleLanguage(article.language);
    const scholarlyArticle = {
        '@context': 'https://schema.org',
        '@type': 'ScholarlyArticle',
        headline: article.title,
        url: canonical(base, articleHref(article.id)),
        ...(article.originalAuthors.length ? { author: article.originalAuthors.map((name) => ({ '@type': 'Person', name })) } : {}),
        ...(article.year ? { datePublished: article.year } : {}),
        ...(language ? { inLanguage: language } : {}),
        ...(article.page ? { pageStart: article.page } : {}),
        isPartOf: {
            '@type': 'PublicationIssue',
            ...(article.issue ? { issueNumber: article.issue } : {}),
            isPartOf: { '@type': 'Periodical', name: journalName },
        },
        ...(pdf ? { encoding: { '@type': 'MediaObject', contentUrl: pdf } } : {}),
    };
    return `${metadata.join('\n    ')}\n    <script type="application/ld+json">${jsonLd(scholarlyArticle)}</script>`;
}

export function articlePage(article: Article, issue: ArchiveIssue, base: URL): string {
    const label = articleIssueLabel(article);
    const candidate = safePdf(article.pdf);
    const pdfUrl = candidate ? new URL(candidate) : null;
    const pdf = pdfUrl && !pdfUrl.username && !pdfUrl.password ? pdfUrl.href : null;
    const authors = article.originalAuthors.length
        ? escapeHtml(article.originalAuthors.join(', '))
        : 'Не зазначено в каталозі';
    const categories = articleCategories(article);
    return page({
        title: `${article.title} | ${journalName}`,
        description: articleDescription(article),
        base,
        route: articleHref(article.id),
        prefix: '../../',
        metadata: articleMetadata(article, base, pdf),
        socialType: 'article',
        script: 'archive-citation.js',
        body: `<p><a href="../../${issue.route}">${escapeHtml(label)}</a></p>
            <article>
                <h1${languageAttribute(article)}>${escapeHtml(article.title)}</h1>
                <dl class="archive-metadata">
                    <dt>Автори</dt><dd>${authors}</dd>
                    <dt>Часопис</dt><dd>«${journalName}»</dd>
                    <dt>Номер</dt><dd>${escapeHtml(label)}</dd>
                    ${article.page ? `<dt>Початкова сторінка</dt><dd>${escapeHtml(article.page)}</dd>` : ''}
                    ${article.language ? `<dt>Мова</dt><dd>${escapeHtml(article.language)}</dd>` : ''}
                    ${categories.length ? `<dt>Рубрики</dt><dd>${escapeHtml(categories.join(', '))}</dd>` : ''}
                </dl>
                ${pdf ? `<p><a href="${escapeHtml(pdf)}">Відкрити PDF</a></p>` : '<p class="archive-note">У каталозі немає посилання на повний текст цієї публікації.</p>'}
                <h2>Бібліографічне посилання</h2>
                <p id="citation" class="archive-citation">${citationHtml(article)}</p>
                <p><button id="copy-citation" type="button" hidden>Копіювати посилання</button>
                    <span id="copy-status" role="status"></span></p>
            </article>`,
    });
}

export function* archivePages(issues: ArchiveIssue[], base: URL): Generator<[string, string]> {
    yield ['issues/', archiveIndex(issues, base)];
    for (const issue of issues) {
        yield [issue.route, issuePage(issue, base)];
        for (const article of issue.articles) {
            yield [articleHref(article.id), articlePage(article, issue, base)];
        }
    }
}

export function notFoundPage(base: URL): string {
    return page({
        title: `Сторінку не знайдено | ${journalName}`,
        description: 'Сторінку не знайдено.',
        base,
        route: '',
        prefix: base.pathname,
        notFound: true,
        body: '<h1>404: Сторінку не знайдено</h1><p>Перевірте адресу або поверніться до архіву.</p>',
    });
}

export function sitemap(issues: ArchiveIssue[], base: URL): string {
    const routes = ['', 'issues/'];
    for (const issue of issues) {
        routes.push(issue.route, ...issue.articles.map((article) => articleHref(article.id)));
    }
    return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${routes.map((route) => `    <url><loc>${escapeHtml(canonical(base, route))}</loc></url>`).join('\n')}
</urlset>
`;
}
