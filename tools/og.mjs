// Saves tools/og.html as og-image.jpg, the picture a shared link shows:  node tools/og.mjs
// Uses Microsoft Edge, or the browser named in the EXE environment variable.
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const { serve } = await import(pathToFileURL(resolve('node_modules/arcade-kit/tools/serve.mjs')).href);
const server = await serve({ dir: '.', port: 0, quiet: true });
const browser = await chromium.launch(process.env.EXE ? { executablePath: process.env.EXE } : { channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto(`http://127.0.0.1:${server.address().port}/tools/og.html`);
await page.evaluate(() => window.ready);
await page.waitForTimeout(300);
await page.screenshot({ path: 'og-image.jpg', type: 'jpeg', quality: 86 });
await browser.close(); server.close();
