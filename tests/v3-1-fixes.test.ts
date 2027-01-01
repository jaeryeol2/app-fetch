/**
 * @file v3-1-fixes.test.ts
 * @description 3.1.0 수정 사항 회귀 테스트입니다.
 * 1) toJSON 값(Dayjs 등)과 URLSearchParams 쿼리 직렬화
 * 2) baseURL '/'에서도 동작하는 절대 URL 차단
 * 3) setTimeout 상한을 넘는 timeout
 * 4) 네트워크 에러 경로에서 retryStrategy가 던진 예외의 onError 전달
 * 5) HttpError 상속, 6) Content-Type 파라미터 오판, 7) interface body 타입
 * 8) 차단 URL의 beforeRequest 미실행, 9) 예외 시 응답 본문 해제, 10) 스트림 본문 duplex
 * 11) abort 사유 보존, 12) 파싱 실패 로그의 본문 비노출
 * @vitest-environment node
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appFetch, getData, HttpError } from '../src';
import type { FetchInterceptors } from '../src';

const randomInt = (min: number, max: number): number =>
  min + Math.floor(Math.random() * (max - min + 1));
const randomId = (): string => crypto.randomUUID().slice(0, 8);

/** Dayjs처럼 내부 필드와 toJSON을 가진 값 */
class DayLike {
  $L = 'ko';
  $y = randomInt(2000, 2030);
  constructor(readonly iso: string) {}
  toJSON(): string {
    return this.iso;
  }
}

describe('3.1.0 Fixes', () => {
  const calledUrl = (): string => String(vi.mocked(fetch).mock.calls[0]?.[0]);

  beforeEach(() => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({}));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('toJSON을 구현한 쿼리 값은 내부 필드가 아니라 toJSON 결과로 직렬화된다', async () => {
    const iso = new Date(randomInt(0, Date.now())).toISOString();
    const client = appFetch.create({ baseURL: 'https://api.example.com' });
    await client('/s', {
      query: { at: new DayLike(iso), list: [new DayLike(iso)], nested: { at: new DayLike(iso) } },
    });

    expect(Object.fromEntries(new URL(calledUrl()).searchParams)).toEqual({
      at: iso,
      'list[0]': iso,
      'nested.at': iso,
    });
  });

  it('URLSearchParams를 query로 전달하면 반복 키까지 그대로 전송된다', async () => {
    const params = new URLSearchParams([['tag', randomId()], ['tag', `${randomId()} &=`]]);
    await appFetch('https://api.example.com/s?x=1', { query: params });

    expect(new URL(calledUrl()).searchParams.getAll('tag')).toEqual(params.getAll('tag'));
  });

  it("baseURL이 '/'여도 외부 절대 URL을 차단하고 '//host'를 상대 경로로 취급한다", async () => {
    vi.stubGlobal('location', { href: 'https://app.example.com/page' });
    const host = `evil-${randomId()}.test`;
    const client = appFetch.create({ baseURL: '/', headers: { Authorization: randomId() } });

    await expect(client(`https://${host}/x`)).rejects.toThrow('does not match baseURL');
    expect(fetch).not.toHaveBeenCalled();

    for (const prefix of ['//', '/\\', '\\\\', '/\t/', '\n//']) {
      vi.mocked(fetch).mockClear();
      await client(`${prefix}${host}/x`);
      expect(new URL(calledUrl(), location.href).href).toBe(`https://app.example.com/${host}/x`);
    }
    await expect(client('https://app.example.com/same')).resolves.toBeDefined();
  });

  it.each([Infinity, 2 ** 31, 2 ** 31 + randomInt(1, 1e6)])(
    'setTimeout 상한을 넘는 timeout(%s)은 즉시 만료되지 않는다',
    async (timeout) => {
      vi.mocked(fetch).mockImplementation(
        (_url, init) =>
          new Promise((resolve, reject) => {
            const timer = setTimeout(() => resolve(Response.json({})), randomInt(15, 30));
            init?.signal?.addEventListener('abort', () => {
              clearTimeout(timer);
              reject(init.signal?.reason);
            });
          }),
      );
      await expect(appFetch('https://api.example.com', { timeout })).resolves.toBeDefined();
    },
  );

  it('네트워크 에러 처리 중 retryStrategy가 던진 예외도 onError를 1회 거친다', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('fetch failed'));
    const failure = new Error(`strategy-${randomId()}`);
    const onError = vi.fn();

    await expect(
      appFetch('https://api.example.com', {
        retryStrategy: () => {
          throw failure;
        },
        onError,
      }),
    ).rejects.toBe(failure);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toBe(failure);
  });

  it('HttpError를 상속한 클래스의 instanceof와 메서드가 유지된다', () => {
    class ApiError extends HttpError<{ code: string }> {
      code(): string | undefined {
        return this.data?.code;
      }
    }
    const code = randomId();
    const error = new ApiError('fail', randomInt(400, 599), { code });

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toBeInstanceOf(HttpError);
    expect(error.code()).toBe(code);
  });

  it.each(['7z', 'pdf', 'json', 'rar'])(
    'Content-Type 파라미터에 "%s"가 들어 있어도 미디어 타입으로만 판별한다',
    async (token) => {
      const boundary = `----Boundary${randomId()}${token}`;
      const value = randomId();
      const multipart = new Response(
        `--${boundary}\r\nContent-Disposition: form-data; name="a"\r\n\r\n${value}\r\n--${boundary}--\r\n`,
        { headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` } },
      );
      const form = await getData(multipart);
      expect(form).toBeInstanceOf(FormData);
      expect((form as FormData).get('a')).toBe(value);

      const text = new Response(value, {
        headers: { 'Content-Type': `text/plain; name="report.${token}"` },
      });
      expect(await getData(text)).toBe(value);
    },
  );

  it('인덱스 시그니처가 없는 interface와 배열을 body로 전달할 수 있다', async () => {
    interface CreateUserDto {
      name: string;
    }
    const dto: CreateUserDto = { name: randomId() };
    await appFetch('https://api.example.com', { method: 'post', body: dto });
    await appFetch('https://api.example.com', { method: 'post', body: [dto] });

    const bodies = vi.mocked(fetch).mock.calls.map(([, init]) => init?.body);
    expect(bodies).toEqual([JSON.stringify(dto), JSON.stringify([dto])]);
  });

  it('차단된 절대 URL에는 beforeRequest를 실행하지 않는다', async () => {
    const interceptors = { beforeRequest: vi.fn(() => undefined), onError: vi.fn(() => undefined) } satisfies FetchInterceptors;
    const client = appFetch.create({ baseURL: 'https://api.example.com', ...interceptors });

    await expect(client(`https://${randomId()}.test`)).rejects.toThrow('does not match baseURL');
    expect(interceptors.beforeRequest).not.toHaveBeenCalled();
    expect(interceptors.onError).toHaveBeenCalledTimes(1);
  });

  it.each(['afterResponse', 'retryStrategy'] as const)(
    '%s가 예외를 던지면 버려지는 응답 본문을 취소한다',
    async (hook) => {
      const cancel = vi.fn();
      const body = new ReadableStream({
        start: (controller) => controller.enqueue(new Uint8Array(randomInt(1, 64))),
        cancel,
      });
      vi.mocked(fetch).mockResolvedValue(
        new Response(body, { status: hook === 'afterResponse' ? 200 : 503 }),
      );
      const failure = new Error(randomId());

      await expect(
        appFetch('https://api.example.com', {
          [hook]: () => {
            throw failure;
          },
        }),
      ).rejects.toBe(failure);
      await vi.waitFor(() => expect(cancel).toHaveBeenCalledTimes(1));
    },
  );

  it('ReadableStream 본문에만 duplex: half를 지정한다', async () => {
    const bytes = crypto.getRandomValues(new Uint8Array(randomInt(1, 64)));
    // 실제 Request 생성자로 검증해야 duplex 누락 시의 TypeError가 드러납니다.
    const received: Uint8Array[] = [];
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      received.push(new Uint8Array(await new Request(url, init).arrayBuffer()));
      return Response.json({});
    });
    await appFetch('https://api.example.com', { method: 'post', body: new Blob([bytes]).stream() });
    await appFetch('https://api.example.com', { method: 'post', body: bytes });

    expect(received).toEqual([bytes, bytes]);
    expect(vi.mocked(fetch).mock.calls[1]?.[1]).not.toHaveProperty('duplex');
  });

  it('beforeRequest 실행 중 만료된 AbortSignal.timeout()은 TimeoutError로 전달된다', async () => {
    await expect(
      appFetch('https://api.example.com', {
        signal: AbortSignal.timeout(randomInt(5, 15)),
        beforeRequest: () => new Promise((resolve) => setTimeout(resolve, 60)),
      }),
    ).rejects.toMatchObject({ name: 'TimeoutError' });
  });

  it('JSON 파싱 실패 로그에 응답 본문을 남기지 않는다', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const secret = `token=${randomId()}`;
    const response = new Response(secret, { headers: { 'Content-Type': 'application/json' } });

    expect(await getData(response)).toBe(secret);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls.flat().map(String).join(' ')).not.toContain(secret.slice(0, 5));
  });
});
