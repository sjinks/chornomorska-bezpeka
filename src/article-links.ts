/** Article IDs are generated from the catalog and retained when corrected. */
export function articleHref(id: string): string {
    if (!/^[0-9a-f]{16}$/u.test(id)) {
        throw new Error('Invalid article ID');
    }

    return `articles/${id}/`;
}

export function articleLanguage(language: string): string | undefined {
    switch (language) {
        case 'українська':
        case 'uk':
            return 'uk';
        case 'російська':
        case 'ru':
            return 'ru';
        case 'англійська':
        case 'en':
            return 'en';
        default:
            return undefined;
    }
}
