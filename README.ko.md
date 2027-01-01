# app-fetch

[English](https://github.com/jaeryeol2/app-fetch/blob/main/README.md) | **한국어**

[![npm version](https://img.shields.io/npm/v/app-fetch.svg)](https://www.npmjs.com/package/app-fetch)
[![npm downloads](https://img.shields.io/npm/dm/app-fetch.svg)](https://www.npmjs.com/package/app-fetch)
[![License: MIT](https://img.shields.io/npm/l/app-fetch.svg)](https://github.com/jaeryeol2/app-fetch/blob/main/LICENSE)

네이티브 `fetch` API를 감싼 작고 타입 안전한 래퍼입니다. 의존성 없이 타임아웃, 재시도, 인터셉터, 쿼리 직렬화를 더하며, 브라우저, SSR, Node.js 18 이상에서 똑같이 동작합니다.

```typescript
import { appFetch } from 'app-fetch';

const users = await appFetch('https://api.example.com/users', {
  query: { page: 1, tags: ['a', 'b'] },
  retry: 2,
}).getData();
```

## 목차

- [설치](#설치)
- [빠른 시작](#빠른-시작)
- [가이드](#가이드): [인스턴스](#인스턴스) · [쿼리와 본문](#쿼리와-본문) · [타임아웃](#타임아웃) · [재시도](#재시도) · [인터셉터](#인터셉터) · [응답 읽기](#응답-읽기) · [에러 처리](#에러-처리) · [스트리밍](#스트리밍)
- [보안](#보안)
- [서버 환경](#서버-환경): [SSR](#ssr) · [사내 프록시](#사내-프록시) · [세션 만료](#세션-만료)
- [프로젝트 래퍼 예제](#프로젝트-래퍼-예제)
- [API 레퍼런스](#api-레퍼런스)
- [업그레이드와 버전 정책](#업그레이드와-버전-정책)

## 설치

```bash
npm install app-fetch
```

번들러가 없는 환경(JSP, 일반 HTML)에서는 스크립트 태그용 파일을 불러옵니다. `window.appFetch`로 노출되며 Chrome 73 이상, Safari 12.1 이상에서 동작합니다.

```html
<script src="https://unpkg.com/app-fetch@3"></script>
<script>
  const { appFetch } = window.appFetch;
  appFetch('/api/users').getData().then(console.log);
</script>
```

<details>
<summary>패키지에 포함된 파일</summary>

| 파일 | 형식 | 용도 |
| :--- | :--- | :--- |
| `dist/app-fetch.mjs` | ESM | `import`, 번들러, SSR. 압축하지 않고 소스맵 포함 |
| `dist/app-fetch.cjs` | CommonJS | Node.js의 `require()`. 압축하지 않고 소스맵 포함 |
| `dist/app-fetch.min.js` | IIFE, 압축 | `<script>` 태그 (ES2019 문법) |
| `dist/@types/app-fetch.d.mts`, `.d.cts` | TypeScript | `import`와 `require`용 타입 |

</details>

## 빠른 시작

실제 프로젝트에서는 API마다 인스턴스를 하나 만들고, 기본으로 꺼져 있는 안전 옵션 두 개를 켜세요.

```typescript
import { appFetch } from 'app-fetch';

interface User {
  id: number;
  name: string;
}

const api = appFetch.create({
  baseURL: 'https://api.example.com',
  timeout: 5000,       // 시도별 제한. 응답 헤더를 받을 때까지
  totalTimeout: 15000, // 호출 전체 제한. 재시도와 본문 수신 포함
  strictJson: true,    // 2xx 응답의 JSON이 깨졌으면 문자열로 반환하지 않고 에러 발생
  retry: 2,
});

// GET
const user = await api('/users/1').getData<User>();

// POST: 객체는 JSON으로 전송
const response = await api('/users', { method: 'post', body: { name: '홍길동' } });
if (!response.ok) {
  console.error(response.status, await response.getData());
}
```

두 가지만 기억하세요.

- **HTTP 4xx/5xx 응답은 예외가 아닙니다.** `response.ok`를 확인하거나 [에러 처리](#에러-처리)처럼 예외로 바꾸세요.
- **`method`는 소문자로 씁니다.** 전송할 때 대문자로 바뀝니다.

## 가이드

### 인스턴스

`appFetch.create(defaults)`는 자체 기본값을 가진 클라이언트를 만듭니다. 서비스마다 하나씩 만들어 쓰세요.

```typescript
const userApi = appFetch.create({ baseURL: 'https://user.internal', timeout: 3000 });
const paymentApi = appFetch.create({ baseURL: 'https://payment.internal', timeout: 10000 });

// 부모의 설정을 모두 물려받는 하위 인스턴스
const adminApi = userApi.create({ headers: { 'X-Role': 'admin' } });
```

호출할 때 준 옵션은 인스턴스 기본값과 이렇게 합쳐집니다.

| 옵션 | 규칙 |
| :--- | :--- |
| `headers` | 이름별로 합치고, 같은 이름은 호출 값이 우선 |
| `beforeRequest`, `afterResponse`, `onError` | 둘 다 실행. 인스턴스 것이 먼저, 호출 것이 나중 |
| 그 외 | 호출 값이 기본값을 대체 |
| `undefined` 값 | 무시하고 기본값 유지. `headers` 객체 안의 `undefined`/`null`도 동일 |

### 쿼리와 본문

```typescript
await appFetch('https://api.example.com/search', {
  query: { filter: { status: 'active', tags: ['ts', 'js'] }, page: 2 },
});
// ?filter.status=active&filter.tags[0]=ts&filter.tags[1]=js&page=2  (실제로는 URL 인코딩됨)
```

- `query`는 중첩 객체, 배열, `Date`, `Map`, `Set`, `RegExp`, 그리고 Dayjs처럼 `toJSON()`이 있는 객체를 지원합니다. `undefined`와 `null`은 건너뛰고, 순환 참조는 에러를 냅니다.
- 서버가 반복 키(`tag=a&tag=b`)를 요구하면 `URLSearchParams`를 전달하세요.
- `body`에는 일반 객체와 배열(JSON으로 전송), 그리고 `FormData`, `Blob`, `URLSearchParams`, `ReadableStream` 같은 네이티브 타입을 넣을 수 있습니다.
- `FormData`를 보내면 미리 설정된 `Content-Type`을 제거합니다. 멀티파트 boundary를 런타임이 직접 넣어야 하기 때문입니다.
- `GET`과 `HEAD`는 본문을 가질 수 없어 제거됩니다. `DELETE`는 가질 수 있습니다.

### 타임아웃

| 옵션 | 제한 범위 | 기본값 |
| :--- | :--- | :--- |
| `timeout` | 시도별로 **응답 헤더를 받을 때까지**. `beforeRequest` 실행 시간 포함 | 3000ms |
| `totalTimeout` | 호출 전체. 모든 시도, 재시도 대기, `getData()`의 본문 수신 포함 | 제한 없음 |

> ⚠️ **`timeout`만으로는 본문이 멈춘 경우를 막지 못합니다.** 서버가 헤더만 보내고 멈추면 `getData()`가 끝없이 기다립니다. `totalTimeout`을 지정해 막으세요.

`timeout: 3000, retry: 3`이면 한 번의 호출이 최대 4 × 3초에 대기 시간까지 걸릴 수 있습니다. `totalTimeout`은 이 시간도 제한합니다. 제한을 끄려면 `0`이나 `Infinity`를 지정하세요.

직접 취소하려면 `signal`을 전달하세요. 취소하면 재시도 대기 중이어도 즉시 중단됩니다.

### 재시도

```typescript
import { appFetch, exponentialBackoffRetry } from 'app-fetch';

// 고정 간격
await appFetch('https://api.example.com/a', { retry: 3, delay: 500 });

// 무작위 지연(jitter)을 더한 지수 백오프
await appFetch('https://api.example.com/b', {
  retryStrategy: exponentialBackoffRetry({ maxRetries: 3, initialDelay: 100 }),
});

// 직접 만든 규칙
await appFetch('https://api.example.com/c', {
  retryStrategy: {
    shouldRetry: ({ method, response, attempt }) =>
      method === 'GET' && response?.status !== 401 && attempt <= 3,
    getDelay: ({ attempt, retryAfterMs }) => retryAfterMs ?? attempt * 200,
  },
});
```

| | `retry: N` | `exponentialBackoffRetry()` | 직접 만든 전략 |
| :--- | :--- | :--- | :--- |
| **재시도 대상** | 네트워크 에러, 타임아웃, 408, 429, 500, 502, 503, 504 | 동일 (`statusCodes`로 변경) | 직접 결정 |
| **메서드** | POST, PATCH를 제외한 전부 | GET, HEAD, OPTIONS, PUT, DELETE (`methods`로 변경) | **POST를 포함한 전부** |
| **대기 시간** | `delay` | 지수적으로 증가, 무작위 적용 | 직접 결정 |
| **`Retry-After`** | 30초까지 따름 | `maxDelay`까지 따르고 jitter 추가 | `retryAfterMs`로 확인 |

`Retry-After`가 상한을 넘으면 재시도하지 않고 그 응답을 반환합니다.

> ⚠️ **중복 처리에 주의하세요.**
> - 직접 만든 전략에는 메서드 제한이 없습니다. `method`(항상 대문자)로 거르지 않으면 인스턴스의 모든 POST가 다시 전송될 수 있습니다.
> - PUT과 DELETE는 기본으로 재시도합니다. 알림 발송 같은 부수 효과가 있으면 `retry: 0`을 지정하거나 멱등성 키를 쓰세요. `retry: 0`은 인스턴스의 `retryStrategy`도 끕니다.
> - `timeout`이 서버 처리 시간보다 짧으면, 첫 요청이 처리되는 동안 같은 요청이 다시 전송됩니다.

다음은 재시도하지 않습니다.

- 2xx 응답
- `signal`로 취소했거나 `totalTimeout`을 넘긴 호출
- 전송 전의 실패: 쿼리나 본문 직렬화 오류, `beforeRequest`의 예외
- `afterResponse`나 `retryStrategy`의 예외
- 한 번만 읽을 수 있는 `ReadableStream` 본문
- 10번째 시도 이후 (`retry` 값과 무관)

브라우저의 cross-origin 요청에서는 서버가 `Access-Control-Expose-Headers: Retry-After`를 보내야 이 헤더를 읽을 수 있습니다.

### 인터셉터

```typescript
const api = appFetch.create({
  baseURL: 'https://api.example.com',
  beforeRequest: (options) => {
    options.headers.set('Authorization', `Bearer ${getToken()}`);
  },
  afterResponse: (response, { method, path, elapsedMs }) => {
    console.info(`${method} ${path} ${response.status} (${elapsedMs}ms)`);
  },
  onError: (error, { method, path, attempt }) => {
    console.error(`${method} ${path} ${attempt}번째 시도에서 실패`, error);
  },
});
```

| 훅 | 실행 시점 | 인자 |
| :--- | :--- | :--- |
| `beforeRequest` | **매 시도** 전 | `options`, `{ path, url, method, attempt }` |
| `afterResponse` | 최종 응답에 1회 (4xx/5xx 포함) | 응답 복제본, `{ path, url, method, attempt, elapsedMs }` |
| `onError` | 호출이 예외로 끝날 때 1회 (4xx/5xx는 제외) | `error`, `{ path, url, method, attempt, elapsedMs }` |

훅에는 함수 하나 또는 배열을 지정하며, 배열은 순서대로 실행됩니다.

- **헤더는 `.set()`, `.append()`, `.delete()`로 바꾸세요.** `options.headers = {...}`로 대입하면 JSON `Content-Type`까지 모두 교체됩니다.
- **쿼리에 토큰이 있다면 `url`을 그대로 로그에 남기지 마세요.** URL을 만들지 못한 경우 `onError`의 `url`은 `undefined`입니다.
- **`afterResponse`의 본문은 훅 안에서 읽으세요.** 훅이 끝날 때까지 읽기 시작하지 않은 복제본은 버려집니다.
- **`onError` 훅이 예외를 던져도** 나머지 훅은 실행되고, 원본 에러는 `cause`에 남습니다.
- **로딩 카운터처럼 짝이 맞아야 하는 처리는 호출을 감싼 `try/finally`에 두세요.** `beforeRequest`는 다른 훅보다 여러 번 실행될 수 있습니다.
- 이후 `getData()`에서 발생한 에러는 `onError`로 전달되지 않습니다.

### 응답 읽기

`getData()`는 `Content-Type`에 맞게 본문을 파싱합니다. 아래 세 방식의 결과는 같습니다.

```typescript
import { appFetch, getData } from 'app-fetch';

const a = await appFetch('/users').getData();

const response = await appFetch('/users');
const b = await response.getData();
const c = await getData(response); // 캐시된 값이므로 b와 같음
```

| `Content-Type` | 결과 |
| :--- | :--- |
| `application/json`, `*+json` | `T` |
| `text/*`, XML, JavaScript, YAML, GraphQL | `string` |
| 이미지, 오디오, 비디오, 폰트, PDF, 압축 파일, Office 문서, `application/octet-stream` | `Blob` |
| `multipart/*`, `application/x-www-form-urlencoded` | `FormData` |
| 빈 본문, 204, 205 | `null` |
| 없거나 알 수 없는 형식, 파싱 실패 | `string`, UTF-8이 아니면 `Blob` |

텍스트와 JSON은 `EUC-KR`처럼 응답에 지정된 `charset`으로 디코딩합니다.

> ⚠️ **기본 설정에서는 2xx 응답의 JSON이 깨져 있으면 문자열로 반환합니다.** 프록시가 HTML 페이지를 JSON이라고 표시해 돌려주는 경우 등입니다. `strictJson: true`를 지정하면 대신 `ParseError`가 발생합니다. 에러 응답은 원문을 확인할 수 있도록 항상 문자열로 반환합니다. 다음 메이저 버전에서 기본값으로 바꿀 예정입니다.

`getData()`는 본문을 소비합니다. `response.body`나 `response.json()`을 직접 쓰려면 `getData()`를 호출하지 마세요.

### 에러 처리

| 상황 | 판별 방법 |
| :--- | :--- |
| HTTP 4xx/5xx | `response.ok === false` (예외 아님) |
| `timeout`, `totalTimeout`, `AbortSignal.timeout()` 초과 | `error.name === 'TimeoutError'` |
| `controller.abort()`로 취소 | `error.name === 'AbortError'` |
| `strictJson: true`에서 깨진 JSON | `error.name === 'ParseError'` |
| 네트워크 단절, DNS 실패, CORS 차단 | `error.name === 'TypeError'` (브라우저는 셋을 구분해 주지 않음) |

HTTP 에러를 예외로 다루려면 `HttpError`와 `returnError`를 사용하세요.

```typescript
import { appFetch, HttpError, returnError } from 'app-fetch';

const getOrders = async () => {
  try {
    const response = await appFetch('https://api.example.com/orders');
    const data = await response.getData();
    if (!response.ok) {
      throw new HttpError('주문 조회 실패', response.status, data);
    }
    return { status: response.status, message: 'success', data };
  } catch (error) {
    // HttpError는 status, message, data를 그대로, 그 외 에러는 status 500으로 변환
    return returnError<unknown>(error);
  }
};
```

성공 여부는 `status === 200`처럼 고정된 코드가 아니라 `response.ok`로 확인하세요. 서버가 `201`이나 `204`로 바꿔도 클라이언트가 깨지지 않습니다.

### 스트리밍

SSE처럼 오래 이어지는 스트림에는 `totalTimeout`을 지정하지 말고 `response.body`를 직접 읽으세요. 일정 시간 데이터가 오지 않을 때 중단하려면 청크를 받을 때마다 타이머를 다시 겁니다.

```typescript
const controller = new AbortController();
const response = await api('/stream', { signal: controller.signal });
const reader = response.body!.getReader();

const startIdleTimer = () =>
  setTimeout(() => controller.abort(new DOMException('Body idle', 'TimeoutError')), 10_000);

let idle = startIdleTimer();
try {
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    clearTimeout(idle);
    idle = startIdleTimer();
    handle(chunk.value);
  }
} finally {
  clearTimeout(idle);
}
```

## 보안

### 라이브러리가 막아 주는 것

`baseURL`이 있으면 **origin이 다른 `http(s)` 절대 URL은 전송 전에 에러가 됩니다.** 사용자 입력으로 만든 경로가 인증 헤더를 실은 채 다른 호스트로 나가는 것을 막습니다.

```typescript
const api = appFetch.create({
  baseURL: 'https://api.example.com',
  headers: { Authorization: 'Bearer ...' },
});

await api('https://api.example.com/items?page=2'); // ✅ 같은 origin
await api('https://evil.test/steal');              // ❌ 에러
await api('https://partner.test/data', { allowAbsoluteUrls: true }); // ✅ 허용. 단, 토큰도 전송됨
```

외부 API를 호출하려면 인증 헤더가 없는 인스턴스를 따로 만드세요.

### 직접 처리해야 하는 것

- **경로 조작:** 사용자 입력은 `encodeURIComponent()`로 감싸세요. `` `/users/${id}` ``에서 `id`가 `../../admin`이면 같은 호스트의 다른 API가 호출됩니다.
- **리다이렉트:** `fetch`는 다른 origin으로 리다이렉트될 때 `Authorization`은 제거하지만 **`X-API-Key` 같은 커스텀 헤더는 그대로 보냅니다.** 이런 헤더를 쓰는 서버 측 클라이언트에는 `redirect: 'error'`를 지정하세요.
- **에러 메시지:** `returnError()`에는 예상하지 못한 에러의 원본 메시지가 담깁니다. 로그에만 남기고 사용자에게 보여 주지 마세요.
- **응답 크기:** 제한이 없으며 `getData()`는 본문 전체를 메모리에 올립니다. 신뢰할 수 없는 서버라면 `response.body`를 직접 읽으며 크기를 확인하세요.
- **서버의 공유 상태:** 사용자별 토큰을 모듈 전역 인스턴스나 인터셉터에 저장하지 마세요. 동시 요청이 이를 공유하므로 토큰이 다른 사용자에게 섞일 수 있습니다. 호출할 때마다 전달하세요.

취약점 신고 방법은 [SECURITY.md](SECURITY.md)를 참고하세요.

## 서버 환경

### SSR

Node.js에는 현재 페이지가 없어 `/api` 같은 상대 `baseURL`이 동작하지 않습니다. 서버에서는 절대 URL을 쓰세요.

```typescript
const api = appFetch.create({
  baseURL: typeof window === 'undefined' ? process.env.INTERNAL_API_URL : '/api',
});
```

### 사내 프록시

Node.js `fetch`는 기본적으로 `HTTP_PROXY`와 `HTTPS_PROXY`를 무시합니다. Node.js 24 이상에서는 환경 변수 하나로 켤 수 있습니다.

```bash
NODE_USE_ENV_PROXY=1 HTTPS_PROXY=http://proxy.corp.local:8080 node server.js
```

그 외에는 `undici` 디스패처를 전달하세요.

```typescript
import { ProxyAgent } from 'undici';

const api = appFetch.create({
  baseURL: 'https://api.example.com',
  dispatcher: new ProxyAgent('http://proxy.corp.local:8080'),
});
```

> ⚠️ **Node.js에 내장된 것과 같은 메이저 버전의 `undici`를 설치하세요.** `node -p process.versions.undici`로 확인하며, Node.js 24라면 `npm i undici@^7`입니다. 버전이 다르면 모든 요청이 `TypeError: fetch failed`(cause: `invalid onRequestStart method`)로 실패합니다.

사내 CA 인증서는 `NODE_EXTRA_CA_CERTS=/path/to/ca.pem`으로 추가합니다. Next.js처럼 `fetch`를 패치하는 프레임워크에서는 `dispatcher`가 실제로 적용되는지 확인하세요.

### 세션 만료

세션이 만료되면 로그인 페이지로 리다이렉트하는 서버는 성공한 것처럼 보입니다. `fetch`가 리다이렉트를 따라가 로그인 페이지를 200으로 돌려주기 때문입니다. 리다이렉트 여부를 확인하세요.

```typescript
const response = await api('/orders');
if (response.redirected && new URL(response.url).pathname.startsWith('/login')) {
  location.href = response.url;
}
```

## 프로젝트 래퍼 예제

백엔드에 공통 응답 형식이 있다면 인스턴스를 한 번만 감싸세요.

```typescript
import { appFetch, HttpError, returnError } from 'app-fetch';
import type { AppFetchOptions } from 'app-fetch';

interface ApiResult<T> {
  status: number;
  message: string;
  data: T | null;
}

const api = appFetch.create({ baseURL: 'https://api.example.com', totalTimeout: 15000 });

export const request = async <T>(path: string, options?: AppFetchOptions): Promise<ApiResult<T>> => {
  try {
    const response = await api(path, options);
    const data = await response.getData<T>();
    if (!response.ok) {
      throw new HttpError(`HTTP ${response.status}`, response.status, data);
    }
    return { status: response.status, message: 'success', data: data as T };
  } catch (error) {
    return returnError<T>(error);
  }
};
```

공통 인터셉터, 백엔드 에러 메시지, 파일 다운로드까지 다루는 예제는 [`examples/sample.ts`](https://github.com/jaeryeol2/app-fetch/blob/main/examples/sample.ts)에 있습니다.

## API 레퍼런스

### `appFetch(path, options?)`

네이티브 `Response`에 `getData()`를 더한 Promise를 반환합니다. Promise에서도 `getData()`를 바로 호출할 수 있습니다. `appFetch.create(defaults)`는 같은 시그니처와 자체 `create()`를 가진 인스턴스를 반환합니다.

### 옵션

네이티브 `fetch` 옵션은 모두 그대로 전달되며, 아래 옵션을 함께 쓸 수 있습니다.

| 옵션 | 타입 | 기본값 | 설명 |
| :--- | :--- | :--- | :--- |
| `baseURL` | `string` | – | 상대 경로 앞에 붙는 주소 |
| `allowAbsoluteUrls` | `boolean` | `false` | `baseURL`이 있어도 다른 origin의 절대 URL 허용 |
| `method` | 소문자 문자열 | `'get'` | `get`, `head`, `options`, `delete`, `post`, `put`, `patch` |
| `query` | `object` | – | URL 쿼리로 직렬화 |
| `body` | `object \| BodyInit` | – | `post`, `put`, `patch`, `delete`에서 사용 |
| `headers` | `HeadersInit` | – | 인스턴스 헤더와 병합 |
| `timeout` | `number` | `3000` | 시도별 제한. 응답 헤더를 받을 때까지 (ms) |
| `totalTimeout` | `number` | – | 본문 수신을 포함한 호출 전체 제한 (ms) |
| `signal` | `AbortSignal` | – | 호출과 재시도를 취소 |
| `retry` | `number` | `0` | 재시도 횟수. 호출별 `0`은 인스턴스의 `retryStrategy`도 끔 |
| `delay` | `number` | `0` | 재시도 간격 (ms) |
| `retryStrategy` | 함수 또는 객체 | – | `retry`를 대체. [재시도](#재시도) 참고 |
| `strictJson` | `boolean` | `false` | 2xx 응답의 JSON이 깨졌으면 `ParseError` 발생 |
| `logger` | `{ warn, error }` | `console` | 내부 경고를 받을 로거 |
| `beforeRequest`, `afterResponse`, `onError` | 함수 또는 배열 | – | [인터셉터](#인터셉터) 참고 |
| `dispatcher` | `unknown` | – | Node.js 전용. [사내 프록시](#사내-프록시) 참고 |
| `duplex` | `'half'` | – | `ReadableStream` 본문이면 자동 지정 |

### `exponentialBackoffRetry(config?)`

| 설정 | 기본값 | 설명 |
| :--- | :--- | :--- |
| `maxRetries` | `3` | 재시도 횟수 |
| `initialDelay` | `100` | 첫 대기 시간 (ms) |
| `factor` | `2` | 다음 대기 시간에 곱하는 배수 |
| `maxDelay` | `30000` | 최대 대기 시간 (ms). `Retry-After`가 더 길면 재시도 중단 |
| `jitter` | `true` | 0과 계산값 사이에서 무작위로 대기 |
| `statusCodes` | `[408, 429, 500, 502, 503, 504]` | 재시도할 상태 코드 |
| `methods` | `['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE']` | 재시도할 메서드 (대소문자 무관) |

### 헬퍼

| 헬퍼 | 설명 |
| :--- | :--- |
| `getData<T>(response)` | 응답 본문 파싱. `T \| Blob \| FormData \| string \| null` 반환 |
| `new HttpError(message, status, data?)` | HTTP 상태 코드와 응답 데이터를 담는 에러 |
| `returnError<T>(error)` | 모든 에러를 `{ status, message, data }`로 변환 |
| `mergeFetchOptions(interceptors, options?)` | 공통 인터셉터를 호출 옵션에 결합 |
| `setInterceptors(target, interceptors)` | 공유 인터셉터 객체의 훅을 교체. 서버에서 요청마다 쓰지 말 것 |
| `composeInterceptors(base, custom)` | 두 훅 목록을 순서대로 결합 |

`AppFetchOptions`, `AppFetchResponse`, `RetryContext`, `OnErrorContext` 등의 타입도 export합니다.

## 업그레이드와 버전 정책

| 버전 | 확인할 것 |
| :--- | :--- |
| 3.0.0 | `exponentialBackoffRetry()`는 `methods`에 적지 않으면 POST와 PATCH를 재시도하지 않음 |
| 2.0.0 | `baseURL`이 있으면 다른 origin의 절대 URL에 `allowAbsoluteUrls: true` 필요 |

기본값 변경을 포함한 호환성 변경은 메이저 버전에서만 합니다. 최소 한 달 전에 [CHANGELOG](CHANGELOG.md)로 예고하고 옵션으로 먼저 제공합니다.

## 라이선스

[MIT](https://github.com/jaeryeol2/app-fetch/blob/main/LICENSE)
