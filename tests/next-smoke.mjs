/**
 * @file next-smoke.mjs
 * @description 패키징한 app-fetch를 실제 Next.js App Router 앱에 설치해 프로덕션 빌드로 검증합니다.
 * 서버 컴포넌트(패치된 fetch와 데이터 캐시), 라우트 핸들러, 클라이언트 하이드레이션을 확인합니다.
 * 저장소를 더럽히지 않도록 임시 폴더에서 실행합니다.
 *
 * 실행: node tests/next-smoke.mjs (사전에 npm run build 필요, 네트워크와 Chrome 필요)
 */

import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import http from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = fileURLToPath(new URL('..', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'app-fetch-next-'));
const run = (command, args, cwd) =>
  execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

const counts = {};
const api = http.createServer((req, res) => {
  counts[req.url] = (counts[req.url] ?? 0) + 1;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ count: counts[req.url] }));
});
await new Promise((resolve) => api.listen(0, '127.0.0.1', resolve));

const getFreePort = () =>
  new Promise((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

let app;
let browser;
try {
  cpSync(join(root, 'tests/next-smoke'), dir, { recursive: true });
  run('npm', ['pack', '--ignore-scripts', '--pack-destination', dir], root);
  const filename = readdirSync(dir).find((name) => name.endsWith('.tgz'));
  run('npm', ['install', '--no-audit', '--no-fund', `./${filename}`], dir);

  const next = join(dir, 'node_modules/next/dist/bin/next');
  const env = {
    ...process.env,
    API_URL: `http://127.0.0.1:${api.address().port}`,
    NEXT_TELEMETRY_DISABLED: '1',
  };
  execFileSync(process.execPath, [next, 'build'], { cwd: dir, env, stdio: 'inherit' });

  const port = await getFreePort();
  app = spawn(process.execPath, [next, 'start', '-p', String(port)], { cwd: dir, env, stdio: 'inherit' });
  const url = `http://127.0.0.1:${port}/`;
  const readPage = async () => {
    for (let attempt = 0; attempt < 50; attempt++) {
      try {
        return await (await fetch(url)).text();
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
    }
    throw new Error('Next.js server did not start');
  };

  assert.match(await readPage(), /cached=1 fresh=1/, 'server component renders fetched data');
  assert.match(await readPage(), /cached=1 fresh=2/, 'next.revalidate reaches the patched fetch');

  browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  await page.goto(url);
  await page.getByText('client=client').waitFor({ timeout: 10_000 });
  console.log('ok next (server component, data cache, route handler, hydration)');
} finally {
  await browser?.close();
  app?.kill();
  api.close();
  rmSync(dir, { recursive: true, force: true });
}
