/**
 * @vitest-environment happy-dom
 *
 * 실제 React/Vue 런타임으로 컴포넌트를 마운트하고 로컬 HTTP 서버와 통신합니다 (fetch 모킹 없음).
 */
import { act, createElement, StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createApp, defineComponent, h, onMounted, ref } from 'vue';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { appFetch } from '../src';
import { startApiServer, type ApiServer } from './harness/api-server';
import { randomString } from './harness/generators';

interface Item {
  name: string;
}

let server: ApiServer;

beforeAll(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  server = await startApiServer();
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await server.close();
});

describe('React 19 (실제 런타임)', () => {
  it('StrictMode의 effect 재실행과 언마운트 abort를 거쳐도 마지막 결과만 렌더링한다', async () => {
    const name = randomString('react');
    const token = `Bearer ${randomString('token')}`;
    const api = appFetch.create({ baseURL: server.baseURL, headers: { Authorization: token } });
    const aborted: string[] = [];

    const View = () => {
      const [text, setText] = useState('loading');
      useEffect(() => {
        const controller = new AbortController();
        api(`/items/${name}`, { signal: controller.signal })
          .getData<Item>()
          .then(
            (data) => setText((data as Item).name),
            (error: Error) => aborted.push(error.name),
          );
        return () => controller.abort();
      }, []);
      return createElement('p', null, text);
    };

    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => {
      root.render(createElement(StrictMode, null, createElement(View)));
    });
    expect(container.textContent).toBe('loading');
    // act 안에서는 상태 갱신이 보류되므로, 매번 act로 비운 뒤 밖에서 확인합니다.
    await vi.waitFor(async () => {
      await act(async () => undefined);
      expect(container.textContent).toBe(name);
    });

    expect(aborted).toEqual(['AbortError']);
    expect(server.requests.at(-1)?.authorization).toBe(token);
    await act(async () => root.unmount());
  });
});

describe('Vue 3 (실제 런타임)', () => {
  it('onMounted에서 받은 데이터가 반응형 상태로 렌더링된다', async () => {
    const name = randomString('vue');
    const View = defineComponent(() => {
      const text = ref('loading');
      onMounted(async () => {
        const data = await appFetch(`/items/${name}`, { baseURL: server.baseURL }).getData<Item>();
        text.value = (data as Item).name;
      });
      return () => h('p', text.value);
    });

    const container = document.createElement('div');
    const app = createApp(View);
    app.mount(container);
    expect(container.textContent).toBe('loading');
    await vi.waitFor(() => expect(container.textContent).toBe(name));
    app.unmount();
  });
});
