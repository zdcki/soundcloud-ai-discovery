import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const root = process.cwd();
const mime = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.json':'application/json; charset=utf-8', '.webmanifest':'application/manifest+json' };
const server = http.createServer((req,res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
  const target = path.join(root, pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, ''));
  if (!target.startsWith(root) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
    res.writeHead(404); res.end('Not found'); return;
  }
  res.writeHead(200, { 'Content-Type': mime[path.extname(target)] || 'application/octet-stream' });
  fs.createReadStream(target).pipe(res);
});

await new Promise(resolve => server.listen(4173, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  page.on('pageerror', error => console.error('PAGE_ERROR', error.message));
  await page.addInitScript(() => {
    localStorage.setItem('radar-tracks', JSON.stringify([{
      title: 'Test melodic alternative hip hop seed',
      uploader: 'test-upload-account',
      credit: '',
      url: 'https://soundcloud.com/test-account/test-seed',
      trackId: 'test-seed-001',
      genre: 'alternative hip hop',
      mood: 'melancholic',
      tags: ['alternative hip hop', 'experimental'],
      description: ''
    }]));
    localStorage.setItem('radar-dynamic-feed-v6', '[]');
    localStorage.setItem('radar-dynamic-feed-time-v6', '0');
  });
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const status = document.querySelector('#feedStatus')?.textContent || '';
    return status.includes('Обновлено') || status.includes('Не удалось получить музыку');
  }, { timeout: 60000 });
  const status = await page.locator('#feedStatus').innerText();
  const cards = await page.locator('#recommendationList article.dynamic-rec').count();
  console.log(JSON.stringify({ status, cards }));
  if (!status.includes('Обновлено') || cards < 1) {
    throw new Error('Recommendation feed did not render real Audius candidates: ' + status);
  }
  const firstVote = page.locator('#recommendationList [data-feed-vote]').first();
  await firstVote.click();
  const savedFeedback = await page.evaluate(() => JSON.parse(localStorage.getItem('radar-dynamic-feedback-v1') || '{}'));
  if (!Object.keys(savedFeedback).length) throw new Error('Feedback vote was not saved');
  console.log('Browser feed and feedback smoke test passed');
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
