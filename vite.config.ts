import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import type { Catalog } from './src/catalog.ts';
import { archivePages, collectIssues, notFoundPage, siteUrl } from './scripts/archive-html.ts';

// Relative asset paths let the same build work at / or any subdirectory.
export default defineConfig({
    base: './',
    plugins: [
        {
            name: 'archive-development-pages',
            apply: 'serve',
            configureServer(server) {
                server.middlewares.use((request, response, next) => {
                    const pathname = request.url?.split('?')[0] ?? '';
                    if (!/^\/(?:issues|articles)(?:\/|$)/u.test(pathname)) {
                        next();
                        return;
                    }

                    if (request.method !== 'GET' && request.method !== 'HEAD') {
                        next();
                        return;
                    }
                    const catalog: Catalog = JSON.parse(readFileSync(new URL('./public/catalog.json', import.meta.url), 'utf8'));
                    const base = siteUrl(process.env.ARCHIVE_SITE_URL || undefined);
                    const route = pathname.replace(/^\//u, '').replace(/\/?$/u, '/');
                    let page: string | undefined;
                    for (const [key, content] of archivePages(collectIssues(catalog.articles), base)) {
                        if (key === route) {
                            page = content;
                            break;
                        }
                    }
                    if (page && !pathname.endsWith('/')) {
                        response.statusCode = 308;
                        response.setHeader('Location', pathname + '/');
                        response.end();
                        return;
                    }

                    response.statusCode = page ? 200 : 404;
                    response.setHeader('Content-Type', 'text/html; charset=utf-8');
                    response.end(request.method === 'HEAD' ? undefined : page ?? notFoundPage(base));
                });
            },
        },
    ],
});
