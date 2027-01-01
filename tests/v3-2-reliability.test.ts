/**
 * 3.2.0 신뢰성/관측성 회귀 테스트
 *
 * 1) 인스턴스 retryStrategy가 있어도 호출별 retry: 0이 재시도를 끈다
 * 2) undefined/null 헤더 값이 문자열로 전송되거나 인스턴스 헤더를 덮어쓰지 않는다
 * 3) onError가 예외를 던져도 원본 에러가 cause로 남고 나머지 훅이 실행된다
 * 4) 모든 훅이 url/method/attempt/elapsedMs 맥락을 받는다
 * 5) totalTimeout이 재시도 전체와 본문 수신까지 제한한다
 * 6) strictJson이 2xx의 깨진 JSON을 ParseError로 거부한다
 * 7) logger 옵션이 console을 대체한다
 * 8) Retry-After 대기에도 jitter가 더해진다
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { appFetch, exponentialBackoffRetry, getData } from '../src';
import type { AfterResponseContext, BeforeRequestContext, OnErrorContext } from '../src';
import { randomInt, randomString } from './harness/generators';

const jsonResponse = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });

const captureError = async (task: () => Promise<unknown>): Promise<Error> => {
  try {
    await task();
  } catch (error) {
    return error as Error;
  }
  throw new Error('expected rejection');
};

const sentHeaders = (init?: RequestInit): Headers => new Headers(init?.headers);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('retry: 0은 인스턴스 retryStrategy를 끈다', () => {
  const countAttempts = async (run: (base: string) => Promise<unknown>): Promise<number> => {
    const spy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => jsonResponse(503, {}));
    await run(`https://${randomString('host', 5).replace('_', '-')}.test`);
    return spy.mock.calls.length;
  };
  const maxRetries = randomInt(1, 4);
  const retryStrategy = exponentialBackoffRetry({ maxRetries, initialDelay: 1 });

  it('호출별 retry: 0과 파생 인스턴스의 retry: 0은 1회만 전송한다', async () => {
    expect(
      await countAttempts((baseURL) =>
        appFetch.create({ baseURL, retryStrategy })('/a', { method: 'put', retry: 0 }),
      ),
    ).toBe(1);
    vi.restoreAllMocks();
    expect(
      await countAttempts((baseURL) =>
        appFetch.create({ baseURL, retryStrategy }).create({ retry: 0 })('/a'),
      ),
    ).toBe(1);
  });

  it('retry를 지정하지 않거나 전략을 함께 주면 전략이 유지되고 원본 인스턴스는 오염되지 않는다', async () => {
    expect(
      await countAttempts(async (baseURL) => {
        const api = appFetch.create({ baseURL, retryStrategy });
        await api('/off', { retry: 0 });
        await api('/on');
      }),
    ).toBe(1 + maxRetries + 1);
    vi.restoreAllMocks();
    expect(
      await countAttempts((baseURL) => appFetch(`${baseURL}/a`, { retry: 0, retryStrategy })),
    ).toBe(maxRetries + 1);
  });
});

describe('undefined/null 헤더 값', () => {
  it.each([undefined, null])('%s 값은 무시되고 인스턴스 기본 헤더가 유지된다', async (empty) => {
    const token = `Bearer ${randomString('t', 12)}`;
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => jsonResponse(200, {}));
    const api = appFetch.create({
      baseURL: 'https://api.test',
      headers: { Authorization: token, 'X-Empty': empty } as unknown as HeadersInit,
    });
    await api('/a', { headers: { authorization: empty } as unknown as HeadersInit });

    const headers = sentHeaders(spy.mock.calls[0][1]);
    expect(headers.get('authorization')).toBe(token);
    expect(headers.has('x-empty')).toBe(false);
  });

  it('beforeRequest에서 대입한 객체의 undefined 값도 전송하지 않는다', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => jsonResponse(200, {}));
    await appFetch('https://api.test/a', {
      beforeRequest: (options) => {
        options.headers = { 'X-A': '1', 'X-B': undefined } as unknown as HeadersInit;
      },
    });
    const headers = sentHeaders(spy.mock.calls[0][1]);
    expect(headers.get('x-a')).toBe('1');
    expect(headers.has('x-b')).toBe(false);
  });
});

describe('onError 예외 격리', () => {
  const original = new TypeError(randomString('network'));
  const failing = () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(original);
  };

  it('훅이 던진 에러에 원본이 cause로 남고 뒤의 훅도 원본 에러로 실행된다', async () => {
    failing();
    const hookError = new Error('logger down');
    const second = vi.fn();
    const error = await captureError(() =>
      appFetch('https://api.test/a', {
        onError: [
          () => {
            throw hookError;
          },
          second,
        ],
      }),
    );
    expect(error).toBe(hookError);
    expect(error.cause).toBe(original);
    expect(second).toHaveBeenCalledTimes(1);
    expect(second.mock.calls[0][0]).toBe(original);
  });

  it('이미 cause가 있거나 확장 불가능한 에러, Error가 아닌 값은 그대로 전달한다', async () => {
    failing();
    const cause = new Error('own cause');
    const withCause = new Error('mapped', { cause });
    const frozen = Object.freeze(new Error('frozen'));
    for (const thrown of [withCause, frozen, 'plain string']) {
      const error = await captureError(() =>
        appFetch('https://api.test/a', {
          onError: () => {
            throw thrown;
          },
        }),
      );
      expect(error).toBe(thrown);
    }
    expect(withCause.cause).toBe(cause);
  });

  it('원본의 cause를 꺼내 던져도 cause 순환이 생기지 않는다', async () => {
    const root = new Error('root');
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed', { cause: root }));
    const error = await captureError(() =>
      appFetch('https://api.test/a', {
        onError: (failure) => {
          throw (failure as Error).cause;
        },
      }),
    );
    expect(error).toBe(root);
    expect(error.cause).toBeUndefined();
  });
});

describe('훅 맥락', () => {
  it('beforeRequest/afterResponse가 최종 URL, 메서드, 시도 횟수, 경과 시간을 받는다', async () => {
    const id = randomInt();
    let calls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      jsonResponse(++calls === 1 ? 503 : 200, {}),
    );
    const before: BeforeRequestContext[] = [];
    const after: AfterResponseContext[] = [];
    await appFetch.create({ baseURL: 'https://api.test/v1' })('/items', {
      method: 'put',
      query: { id },
      retry: 1,
      delay: 20,
      beforeRequest: (_options, context) => {
        before.push(context);
      },
      afterResponse: (_response, context) => {
        after.push(context);
      },
    });
    const common = { path: '/items', url: `https://api.test/v1/items?id=${id}`, method: 'PUT' };
    expect(before).toEqual([
      { ...common, attempt: 1 },
      { ...common, attempt: 2 },
    ]);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ ...common, attempt: 2 });
    expect(after[0].elapsedMs).toBeGreaterThanOrEqual(15);
  });

  it('onError가 마지막 시도의 맥락을 받고, URL 생성 전에 실패하면 url은 undefined다', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('down'));
    const contexts: OnErrorContext[] = [];
    const onError = (_error: unknown, context: OnErrorContext) => {
      contexts.push(context);
    };
    await captureError(() => appFetch('https://api.test/a', { retry: 2, onError }));
    await captureError(() =>
      appFetch('https://evil.test/a', { baseURL: 'https://api.test', onError }),
    );
    expect(contexts[0]).toMatchObject({ url: 'https://api.test/a', method: 'GET', attempt: 3 });
    expect(contexts[1]).toMatchObject({ path: 'https://evil.test/a', attempt: 1 });
    expect(contexts[1].url).toBeUndefined();
  });
});

describe('totalTimeout (실제 서버)', () => {
  let server: http.Server;
  let baseURL: string;
  let hits = 0;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      hits++;
      if (req.url === '/hang') {
        return;
      }
      if (req.url === '/503') {
        res.writeHead(503).end();
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      if (req.url === '/stall') {
        res.write('{"partial":');
        return;
      }
      res.end('{"ok":true}');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  const expectTotalTimeout = async (task: () => Promise<unknown>, totalTimeout: number) => {
    const startedAt = performance.now();
    const error = await captureError(task);
    expect(error.name).toBe('TimeoutError');
    expect(error.message).toBe(`Request Timeout. totalTimeout : ${totalTimeout}ms`);
    expect(performance.now() - startedAt).toBeLessThan(totalTimeout + 1000);
  };

  it.each([true, false])('본문 수신이 멈추면 중단한다 (AbortSignal.any 지원: %s)', async (native) => {
    const anyRef = AbortSignal.any;
    if (!native) {
      Reflect.deleteProperty(AbortSignal, 'any');
    }
    try {
      const totalTimeout = randomInt(80, 160);
      const api = appFetch.create({ baseURL, totalTimeout });
      const response = await api('/stall', { signal: new AbortController().signal });
      expect(response.status).toBe(200);
      await expectTotalTimeout(() => response.getData(), totalTimeout);
    } finally {
      Object.defineProperty(AbortSignal, 'any', {
        value: anyRef,
        configurable: true,
        writable: true,
      });
    }
  });

  it('시도별 timeout과 무관하게 재시도 전체를 제한하고 onError는 1회만 호출한다', async () => {
    hits = 0;
    const totalTimeout = randomInt(150, 220);
    const onError = vi.fn();
    await expectTotalTimeout(
      () => appFetch('/hang', { baseURL, timeout: 60, retry: 9, totalTimeout, onError }),
      totalTimeout,
    );
    expect(hits).toBeGreaterThan(1);
    expect(hits).toBeLessThan(6);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('재시도 대기 중에도 중단한다', async () => {
    const totalTimeout = randomInt(60, 120);
    await expectTotalTimeout(
      () => appFetch('/503', { baseURL, retry: 1, delay: 30_000, totalTimeout }),
      totalTimeout,
    );
  });

  it('제한 안에 끝나면 영향이 없고 사용자 abort도 그대로 동작한다', async () => {
    const api = appFetch.create({ baseURL, totalTimeout: 5000 });
    expect(await api('/ok').getData()).toEqual({ ok: true });

    const controller = new AbortController();
    setTimeout(() => controller.abort(), 30);
    const error = await captureError(() => api('/hang', { signal: controller.signal }));
    expect(error.name).toBe('AbortError');
  });
});

describe('strictJson과 logger', () => {
  const secret = randomString('secret', 12);
  const respond = (status: number, body = `<html>${secret}</html>`) =>
    vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(
        async () =>
          new Response(body, { status, headers: { 'Content-Type': 'application/json' } }),
      );

  it('2xx의 깨진 JSON을 본문 노출 없이 ParseError로 거부하고, 다시 호출해도 같은 에러다', async () => {
    respond(200);
    const response = await appFetch.create({ strictJson: true })('https://api.test/a');
    const first = await captureError(() => response.getData());
    expect(first.name).toBe('ParseError');
    expect(`${first.message}${String(first.cause)}`).not.toContain(secret);
    expect(await captureError(() => getData(response))).toBe(first);
  });

  it('에러 응답, 빈 본문, 정상 JSON은 strictJson의 영향을 받지 않는다', async () => {
    const logger = { warn: vi.fn(), error: vi.fn() };
    const api = appFetch.create({ strictJson: true, logger });
    respond(randomInt(500, 599));
    expect(await api('https://api.test/a').getData()).toContain(secret);
    vi.restoreAllMocks();
    respond(200, '');
    expect(await api('https://api.test/a').getData()).toBeNull();
    vi.restoreAllMocks();
    respond(200, 'null');
    expect(await api('https://api.test/a').getData()).toBeNull();
  });

  it('기본값은 기존처럼 문자열로 폴백하고, 경고는 logger로만 나간다', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const logger = { warn: vi.fn(), error: vi.fn() };
    respond(200);
    expect(await appFetch('https://api.test/a', { logger }).getData()).toContain(secret);
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain(secret);

    await appFetch('https://api.test/a', {
      logger,
      retryStrategy: () => ({ shouldRetry: true }),
    });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => jsonResponse(503, {}));
    await appFetch('https://api.test/a', { logger, retry: 20 });
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(consoleError).not.toHaveBeenCalled();
    expect(consoleWarn).not.toHaveBeenCalled();
  });
});

describe('Retry-After jitter', () => {
  it('서버가 지정한 시간보다 짧지 않고 maxDelay를 넘지 않게 분산한다', async () => {
    const retryAfterMs = randomInt(1000, 2000);
    const initialDelay = randomInt(200, 500);
    const context = { attempt: 1, maxRetries: 0, method: 'GET', retryAfterMs };
    const delays = await Promise.all(
      Array.from({ length: 50 }, async () => {
        const decision = await exponentialBackoffRetry({ initialDelay })(context);
        return decision.delay ?? -1;
      }),
    );
    expect(Math.min(...delays)).toBeGreaterThanOrEqual(retryAfterMs);
    expect(Math.max(...delays)).toBeLessThanOrEqual(retryAfterMs + initialDelay);
    expect(new Set(delays).size).toBeGreaterThan(1);

    const capped = await exponentialBackoffRetry({ initialDelay, maxDelay: retryAfterMs })(context);
    expect(capped).toEqual({ shouldRetry: true, delay: retryAfterMs });
  });
});
