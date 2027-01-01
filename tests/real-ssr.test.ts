/**
 * 실제 React/Vue 서버 렌더러를 Node 환경에서 실행하고 로컬 HTTP 서버와 통신합니다 (fetch 모킹 없음).
 */
import { text } from 'node:stream/consumers';
import { PassThrough } from 'node:stream';
import { createElement, Suspense, use } from 'react';
import { renderToPipeableStream } from 'react-dom/server';
import { createSSRApp, defineComponent, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { appFetch } from '../src';
import { startApiServer, type ApiServer } from './harness/api-server';
import { randomString } from './harness/generators';

interface Item {
  name: string;
}

let server: ApiServer;

beforeAll(async () => {
  server = await startApiServer();
});

afterAll(() => server.close());

it('React 19 SSR: Suspense 스트리밍 중 받은 데이터가 HTML에 들어간다', async () => {
  const name = randomString('react-ssr');
  const pending = appFetch(`/items/${name}`, { baseURL: server.baseURL }).getData<Item>();
  const View = () => createElement('p', null, (use(pending) as Item).name);

  const output = new PassThrough();
  renderToPipeableStream(
    createElement(Suspense, { fallback: 'loading' }, createElement(View)),
  ).pipe(output);
  expect(await text(output)).toContain(`<p>${name}</p>`);
});

it('Vue 3 SSR: 동시 요청에서 사용자별 토큰이 섞이지 않는다', async () => {
  const api = appFetch.create({ baseURL: server.baseURL });
  const names = Array.from({ length: 10 }, () => randomString('vue-ssr'));
  const View = defineComponent({
    props: { name: { type: String, required: true } },
    async setup(props) {
      const data = await api(`/items/${props.name}`, {
        headers: { Authorization: `Bearer ${props.name}` },
      }).getData<Item>();
      return () => h('p', (data as Item).name);
    },
  });

  const pages = await Promise.all(
    names.map((name) => renderToString(createSSRApp(View, { name }))),
  );
  expect(pages).toEqual(names.map((name) => `<p>${name}</p>`));
  for (const name of names) {
    const request = server.requests.find((item) => item.url === `/items/${name}`);
    expect(request?.authorization).toBe(`Bearer ${name}`);
  }
});
