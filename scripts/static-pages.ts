import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Catalog } from '../src/catalog.ts';
import { siteUrl } from './archive-html.ts';
import { generateArchive } from './generate-archive.ts';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const catalog: Catalog = JSON.parse(readFileSync(join(dist, 'catalog.json'), 'utf8'));
generateArchive(dist, catalog, siteUrl(process.env.ARCHIVE_SITE_URL || undefined));
