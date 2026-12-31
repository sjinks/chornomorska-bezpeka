import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';

test('Vite development server serves the archive links and a real 404', async () => {
    const server = await createServer({
        logLevel: 'silent',
        server: { host: '127.0.0.1', port: 0, strictPort: true },
    });
    try {
        await server.listen();
        const address = server.httpServer?.address();
        assert.ok(address && typeof address !== 'string');
        const base = `http://127.0.0.1:${address.port}`;
        const index = await fetch(`${base}/issues/`);
        assert.equal(index.status, 200);
        const issuePath = (await index.text()).match(/href="\.\.\/(issues\/\d{4}-\d+\/)"/u)?.[1];
        assert.ok(issuePath);

        const issue = await fetch(`${base}/${issuePath}`);
        assert.equal(issue.status, 200);
        const articlePath = (await issue.text()).match(/href="\.\.\/\.\.\/(articles\/[0-9a-f]{16}\/)"/u)?.[1];
        assert.ok(articlePath);

        const article = await fetch(`${base}/${articlePath}`);
        assert.equal(article.status, 200);
        assert.match(await article.text(), /id="citation"/u);

        const missing = await fetch(`${base}/articles/0000000000000000/`);
        assert.equal(missing.status, 404);
        assert.match(await missing.text(), /Сторінку не знайдено/u);
    } finally {
        await server.close();
    }
});
