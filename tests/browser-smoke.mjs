/**
 * @file browser-smoke.mjs
 * @description 빌드된 번들을 실제 Chrome에서 실행하는 스모크 테스트입니다. 설치된 Chrome을 사용하므로
 * 브라우저를 내려받지 않습니다.
 *
 * 실행: node tests/browser-smoke.mjs (사전에 npm run build 필요)
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import { chromium } from 'playwright-core';

const dist = (name) => readFileSync(new URL(`../dist/${name}`, import.meta.url));
const files = {
  '/app-fetch.min.js': dist('app-fetch.min.js'),
  '/app-fetch.mjs': dist('app-fetch.mjs'),
};
const token = Math.random().toString(36).slice(2);

const server = http.createServer(async (req, res) => {
  if (files[req.url]) {
    res.setHeader('content-type', 'text/javascript');
    res.end(files[req.url]);
    return;
  }
  if (req.url === '/') {
    res.setHeader('content-type', 'text/html');
    res.end('<!doctype html><script src="/app-fetch.min.js"></script>');
    return;
  }
  res.setHeader('content-type', 'application/json');
  if (req.url === '/api/stall') {
    res.write('{"partial":');
    return;
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  res.end(
    JSON.stringify({
      url: req.url,
      type: req.headers['content-type'] ?? null,
      auth: req.headers.authorization ?? null,
      body: Buffer.concat(chunks).toString(),
    }),
  );
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);

  for (const format of ['iife', 'esm']) {
    const result = await page.evaluate(
      async ([bundleFormat, secret]) => {
        const lib = bundleFormat === 'iife' ? window.appFetch : await import('/app-fetch.mjs');
        const api = lib.appFetch.create({
          baseURL: '/api',
          headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
        });
        const failure = (promise) => promise.then(() => null, (error) => error.name + ': ' + error.message);
        const form = new FormData();
        form.append('file', new Blob([secret]), 'a.txt');

        return {
          query: await api('/q', { query: { tags: ['a', '한글'] }, headers: { Authorization: undefined } }).getData(),
          upload: await api('/upload', { method: 'post', body: form }).getData(),
          stall: await failure(api('/stall', { totalTimeout: 200 }).getData()),
          blocked: await failure(api('https://evil.invalid/steal')),
          backslash: await api('/\\evil.invalid/x').getData(),
        };
      },
      [format, token],
    );

    assert.equal(decodeURIComponent(result.query.url), '/api/q?tags[0]=a&tags[1]=한글');
    assert.equal(result.query.auth, `Bearer ${token}`);
    assert.match(result.upload.type, /^multipart\/form-data; boundary=/);
    assert.ok(result.upload.body.includes(token));
    assert.equal(result.stall, 'TimeoutError: Request Timeout. totalTimeout : 200ms');
    assert.match(result.blocked, /does not match baseURL/);
    assert.equal(result.backslash.url, '/api/evil.invalid/x');
    console.log(`ok ${format} (Chrome ${browser.version()})`);
  }
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
