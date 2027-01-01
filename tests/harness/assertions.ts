/**
 * AGENTS.md 아키텍처 규칙 검증용 Assertion 헬퍼
 */

import { expect } from 'vitest';
import { appFetch, HttpError } from '../../src';
import { setupMockFetch } from './mock-fetch';

/**
 * 네이티브 Headers 인스턴스 무결성 검증
 */
export function assertHeadersPreserved(headers: unknown, expectedRecord: Record<string, string>): void {
  expect(headers).toBeInstanceOf(Headers);
  const h = headers as Headers;
  for (const [key, value] of Object.entries(expectedRecord)) {
    expect(h.get(key)).toBe(value);
  }
}

interface IsolationConfig {
  baseURL: string;
  headers: Record<string, string>;
}

/**
 * 두 인스턴스를 동시에 호출해 baseURL, 헤더, 인터셉터가 서로 섞이지 않는지 실제 전송 값으로 검증
 */
export async function assertInstanceIsolation(
  configA: IsolationConfig,
  configB: IsolationConfig,
): Promise<void> {
  const mock = setupMockFetch(globalThis);
  const intercepted: string[] = [];
  const build = (config: IsolationConfig, name: string) =>
    appFetch.create({
      ...config,
      beforeRequest: (options) => {
        intercepted.push(name);
        options.headers.set('X-Instance', name);
      },
    });

  await Promise.all([build(configA, 'a')('/isolation'), build(configB, 'b')('/isolation')]);

  expect(intercepted.toSorted()).toEqual(['a', 'b']);
  for (const [config, name] of [[configA, 'a'], [configB, 'b']] as const) {
    const call = mock.calls.find((item) => item.url === `${config.baseURL}/isolation`);
    assertHeadersPreserved(call?.headers, { ...config.headers, 'X-Instance': name });
  }
  mock.restore();
}

/**
 * HttpError 인스턴스 및 상태 코드 검증
 */
export function assertHttpError(error: unknown, expectedStatus: number): void {
  expect(error).toBeInstanceOf(HttpError);
  const httpErr = error as HttpError;
  expect(httpErr.status).toBe(expectedStatus);
}

/**
 * 쿼리 순환참조 예외 발생 검증
 */
export async function assertCircularReferenceRejected(action: () => Promise<unknown>): Promise<void> {
  await expect(action()).rejects.toThrow('Circular reference detected in query parameters');
}
