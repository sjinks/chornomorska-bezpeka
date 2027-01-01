import type { Catalog } from '../src/catalog.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNames(value: unknown): value is string[] {
    return (
        Array.isArray(value) &&
        value.length > 0 &&
        value.every((name) => typeof name === 'string' && name.trim() === name && name.length > 0)
    );
}

/**
 * Apply owner-verified publication-language credits, without altering the imported catalog
 * or its Ukrainian author identities. Fail rather than silently reassign an author.
 */
export function applyPublicationCredits(catalog: Catalog, value: unknown): Catalog {
    if (!Array.isArray(value)) {
        throw Error('Expected publication author credit overrides');
    }

    const authors = new Map(catalog.authors.map((author) => [author.id, author.name]));
    const articles = new Map(catalog.articles.map((article) => [article.id, article]));
    const credits = new Map<string, string[]>();

    const entries: unknown[] = value;
    for (const entry of entries) {
        if (!isRecord(entry) || typeof entry.id !== 'string' || !isNames(entry.navigation) || !isNames(entry.credits)) {
            throw Error('Invalid publication author credit override');
        }

        const { id, navigation: expectedNavigation, credits: expectedCredits } = entry;
        const article = articles.get(id);

        if (!article || credits.has(id)) {
            throw Error(`Unknown or duplicate publication author credit override: ${id}`);
        }

        const navigation = article.authorIds.map((authorId) => authors.get(authorId));

        if (
            !['російська', 'англійська'].includes(article.language) ||
            navigation.length !== expectedNavigation.length ||
            navigation.length !== expectedCredits.length ||
            navigation.some((name, index) => name !== expectedNavigation[index])
        ) {
            throw Error(`Author credit override no longer matches publication ${id}`);
        }

        credits.set(id, [...expectedCredits]);
    }

    return {
        ...catalog,
        articles: catalog.articles.map((article) => ({
            ...article,
            originalAuthors: credits.get(article.id) ?? article.originalAuthors,
        })),
    };
}
