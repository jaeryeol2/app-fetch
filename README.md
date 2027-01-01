# app-fetch

**English** | [한국어](https://github.com/jaeryeol2/app-fetch/blob/main/README.ko.md)

[![npm version](https://img.shields.io/npm/v/app-fetch.svg)](https://www.npmjs.com/package/app-fetch)
[![npm downloads](https://img.shields.io/npm/dm/app-fetch.svg)](https://www.npmjs.com/package/app-fetch)
[![License: MIT](https://img.shields.io/npm/l/app-fetch.svg)](https://github.com/jaeryeol2/app-fetch/blob/main/LICENSE)

A small, type-safe wrapper around the native `fetch` API. It adds timeouts, retries, interceptors, and query serialization, with no dependencies, and works the same in browsers, SSR, and Node.js 18+.

```typescript
import { appFetch } from 'app-fetch';

const users = await appFetch('https://api.example.com/users', {
  query: { page: 1, tags: ['a', 'b'] },
  retry: 2,
}).getData();
```

## Contents

- [Installation](#installation)
- [Quick Start](#quick-start)
- [Guide](#guide): [Instances](#instances) · [Query and Body](#query-and-body) · [Timeouts](#timeouts) · [Retries](#retries) · [Interceptors](#interceptors) · [Reading Responses](#reading-responses) · [Handling Errors](#handling-errors) · [Streaming](#streaming)
- [Security](#security)
- [Server Environments](#server-environments): [SSR](#ssr) · [Corporate Proxy](#corporate-proxy) · [Session Expiration](#session-expiration)
- [Project Wrapper Example](#project-wrapper-example)
- [API Reference](#api-reference)
- [Upgrading and Versioning](#upgrading-and-versioning)

## Installation

```bash
npm install app-fetch
```

Without a bundler (JSP, plain HTML), load the script tag build. It exposes `window.appFetch` and runs on Chrome 73+ and Safari 12.1+.

```html
<script src="https://unpkg.com/app-fetch@3"></script>
<script>
  const { appFetch } = window.appFetch;
  appFetch('/api/users').getData().then(console.log);
</script>
```

<details>
<summary>Files in the package</summary>

| File | Format | Use |
| :--- | :--- | :--- |
| `dist/app-fetch.mjs` | ESM | `import`, bundlers, SSR. Not minified, with a source map |
| `dist/app-fetch.cjs` | CommonJS | `require()` in Node.js. Not minified, with a source map |
| `dist/app-fetch.min.js` | IIFE, minified | `<script>` tag (ES2019 syntax) |
| `dist/@types/app-fetch.d.mts`, `.d.cts` | TypeScript | Types for `import` and `require` |

</details>

## Quick Start

For a real project, create one instance per API and turn on the two safety options that are off by default.

```typescript
import { appFetch } from 'app-fetch';

interface User {
  id: number;
  name: string;
}

const api = appFetch.create({
  baseURL: 'https://api.example.com',
  timeout: 5000,       // per attempt, until headers arrive
  totalTimeout: 15000, // whole call, including retries and the body
  strictJson: true,    // broken JSON in a 2xx response throws instead of becoming a string
  retry: 2,
});

// GET
const user = await api('/users/1').getData<User>();

// POST: objects are sent as JSON
const response = await api('/users', { method: 'post', body: { name: 'Hong' } });
if (!response.ok) {
  console.error(response.status, await response.getData());
}
```

Two things to remember:

- **HTTP 4xx/5xx responses do not throw.** Check `response.ok`, or convert them to errors as shown in [Handling Errors](#handling-errors).
- **`method` is written in lowercase** and sent in uppercase.

## Guide

### Instances

`appFetch.create(defaults)` returns a client with its own defaults. Use one per service.

```typescript
const userApi = appFetch.create({ baseURL: 'https://user.internal', timeout: 3000 });
const paymentApi = appFetch.create({ baseURL: 'https://payment.internal', timeout: 10000 });

// Derive a child that inherits everything from its parent
const adminApi = userApi.create({ headers: { 'X-Role': 'admin' } });
```

How call options combine with instance defaults:

| Option | Rule |
| :--- | :--- |
| `headers` | Merged by name; the call wins |
| `beforeRequest`, `afterResponse`, `onError` | Both run: instance first, then the call |
| Everything else | The call replaces the default |
| `undefined` values | Ignored, so the default stays. Also true for `undefined`/`null` inside a `headers` object |

### Query and Body

```typescript
await appFetch('https://api.example.com/search', {
  query: { filter: { status: 'active', tags: ['ts', 'js'] }, page: 2 },
});
// ?filter.status=active&filter.tags[0]=ts&filter.tags[1]=js&page=2  (URL-encoded)
```

- `query` supports nested objects, arrays, `Date`, `Map`, `Set`, `RegExp`, and objects with `toJSON()` such as Dayjs. `undefined` and `null` are skipped. Circular references throw.
- If your server expects repeated keys (`tag=a&tag=b`), pass a `URLSearchParams`.
- `body` accepts plain objects and arrays (sent as JSON) and native types such as `FormData`, `Blob`, `URLSearchParams`, and `ReadableStream`.
- For `FormData`, a preset `Content-Type` is removed so the runtime can add the multipart boundary.
- `GET` and `HEAD` cannot have a body, so it is dropped. `DELETE` can have one.

### Timeouts

| Option | Limits | Default |
| :--- | :--- | :--- |
| `timeout` | Each attempt, **until response headers arrive**. Includes `beforeRequest` | 3000 ms |
| `totalTimeout` | The whole call: every attempt, retry waits, and reading the body with `getData()` | No limit |

> ⚠️ **`timeout` alone does not stop a stalled body.** If the server sends headers and then hangs, `getData()` waits forever. Set `totalTimeout` to prevent this.

With `timeout: 3000, retry: 3`, a call can take 4 × 3 seconds plus waits. `totalTimeout` caps that too. Use `0` or `Infinity` to turn a limit off.

To cancel a call yourself, pass a `signal`. Aborting it stops immediately, even during a retry wait.

### Retries

```typescript
import { appFetch, exponentialBackoffRetry } from 'app-fetch';

// Fixed delay
await appFetch('https://api.example.com/a', { retry: 3, delay: 500 });

// Exponential backoff with jitter
await appFetch('https://api.example.com/b', {
  retryStrategy: exponentialBackoffRetry({ maxRetries: 3, initialDelay: 100 }),
});

// Your own rule
await appFetch('https://api.example.com/c', {
  retryStrategy: {
    shouldRetry: ({ method, response, attempt }) =>
      method === 'GET' && response?.status !== 401 && attempt <= 3,
    getDelay: ({ attempt, retryAfterMs }) => retryAfterMs ?? attempt * 200,
  },
});
```

| | `retry: N` | `exponentialBackoffRetry()` | Your own strategy |
| :--- | :--- | :--- | :--- |
| **Retries on** | Network errors, timeouts, 408, 429, 500, 502, 503, 504 | Same (change with `statusCodes`) | You decide |
| **Methods** | All except POST and PATCH | GET, HEAD, OPTIONS, PUT, DELETE (change with `methods`) | **All, including POST** |
| **Wait** | `delay` | Exponential, randomized | You decide |
| **`Retry-After`** | Followed up to 30 s | Followed up to `maxDelay`, plus jitter | Read `retryAfterMs` |

If `Retry-After` exceeds the limit, the response is returned without retrying.

> ⚠️ **Avoid duplicate processing.**
> - Your own strategy has no method guard. Filter by `method` (always uppercase), or every POST on the instance may be resent.
> - PUT and DELETE are retried by default. If they have side effects such as sending notifications, pass `retry: 0`, which also turns off the instance's `retryStrategy`, or use an idempotency key.
> - If `timeout` is shorter than the server's processing time, the request is resent while the first one is still running.

Never retried:

- 2xx responses
- Calls cancelled through `signal`, or past `totalTimeout`
- Failures before sending: query or body serialization, or an exception in `beforeRequest`
- Exceptions in `afterResponse` or `retryStrategy`
- `ReadableStream` bodies, which can only be read once
- Anything after the 10th attempt, whatever `retry` says

In browsers, a cross-origin server must send `Access-Control-Expose-Headers: Retry-After` for the header to be readable.

### Interceptors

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
    console.error(`${method} ${path} failed on attempt ${attempt}`, error);
  },
});
```

| Hook | Runs | Arguments |
| :--- | :--- | :--- |
| `beforeRequest` | Before **every attempt** | `options`, `{ path, url, method, attempt }` |
| `afterResponse` | Once, for the final response, including 4xx/5xx | A clone of the response, `{ path, url, method, attempt, elapsedMs }` |
| `onError` | Once, when the call throws. Not for 4xx/5xx | `error`, `{ path, url, method, attempt, elapsedMs }` |

Each hook takes one function or an array that runs in order.

- **Change headers with `.set()`, `.append()`, or `.delete()`.** Assigning `options.headers = {...}` replaces everything, including the JSON `Content-Type`.
- **Do not log `url` as is** if your query strings carry tokens. In `onError` it is `undefined` when the URL could not be built.
- **Read the body inside `afterResponse`.** A clone that is not being read when the hook returns is discarded.
- **If an `onError` hook throws**, the remaining hooks still run, and the original error is kept in `cause`.
- **Put paired work such as loading counters in `try/finally`** around the call. `beforeRequest` can run more often than the other hooks.
- `onError` does not cover errors thrown later by `getData()`.

### Reading Responses

`getData()` parses the body based on `Content-Type`. All three forms do the same:

```typescript
import { appFetch, getData } from 'app-fetch';

const a = await appFetch('/users').getData();

const response = await appFetch('/users');
const b = await response.getData();
const c = await getData(response); // cached, returns the same value as b
```

| `Content-Type` | Result |
| :--- | :--- |
| `application/json`, `*+json` | `T` |
| `text/*`, XML, JavaScript, YAML, GraphQL | `string` |
| Images, audio, video, fonts, PDF, archives, Office files, `application/octet-stream` | `Blob` |
| `multipart/*`, `application/x-www-form-urlencoded` | `FormData` |
| Empty body, 204, 205 | `null` |
| Missing, unknown, or failed to parse | `string`, or `Blob` if it is not valid UTF-8 |

Text and JSON are decoded with the response `charset`, such as `EUC-KR`.

> ⚠️ **By default, broken JSON in a 2xx response is returned as a string.** This happens, for example, when a proxy returns an HTML page labeled as JSON. Set `strictJson: true` to throw a `ParseError` instead. Error responses always fall back, so you can still see the raw body. This is planned to become the default in the next major version.

`getData()` consumes the body. To use `response.body` or `response.json()` yourself, do not call it.

### Handling Errors

| Situation | How to detect it |
| :--- | :--- |
| HTTP 4xx/5xx | `response.ok === false` (not thrown) |
| `timeout`, `totalTimeout`, or `AbortSignal.timeout()` exceeded | `error.name === 'TimeoutError'` |
| Cancelled with `controller.abort()` | `error.name === 'AbortError'` |
| Broken JSON with `strictJson: true` | `error.name === 'ParseError'` |
| Network failure, DNS failure, or CORS block | `error.name === 'TypeError'` (browsers do not tell them apart) |

To treat HTTP errors as exceptions, use `HttpError` and `returnError`:

```typescript
import { appFetch, HttpError, returnError } from 'app-fetch';

const getOrders = async () => {
  try {
    const response = await appFetch('https://api.example.com/orders');
    const data = await response.getData();
    if (!response.ok) {
      throw new HttpError('Failed to load orders', response.status, data);
    }
    return { status: response.status, message: 'success', data };
  } catch (error) {
    // HttpError -> its status, message and data. Anything else -> status 500
    return returnError<unknown>(error);
  }
};
```

Check success with `response.ok` rather than a fixed code like `status === 200`, so a change to `201` or `204` on the server does not break the client.

### Streaming

For long-lived streams such as SSE, do not set `totalTimeout`, and read `response.body` directly. To stop when no data arrives for a while, reset a timer on every chunk:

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

## Security

### What the library blocks

When `baseURL` is set, **absolute `http(s)` URLs with a different origin throw before anything is sent**. This keeps a path built from user input from carrying your auth headers to another host.

```typescript
const api = appFetch.create({
  baseURL: 'https://api.example.com',
  headers: { Authorization: 'Bearer ...' },
});

await api('https://api.example.com/items?page=2'); // ✅ same origin
await api('https://evil.test/steal');              // ❌ throws
await api('https://partner.test/data', { allowAbsoluteUrls: true }); // ✅ allowed, but sends the token too
```

To call external APIs, create a separate instance without auth headers.

### What you must handle

- **Path traversal:** wrap user input in `encodeURIComponent()`. With `` `/users/${id}` ``, an `id` of `../../admin` reaches another API on the same host.
- **Redirects:** `fetch` drops `Authorization` when redirected to another origin, but **keeps custom headers such as `X-API-Key`**. Set `redirect: 'error'` on server clients that use them.
- **Error messages:** `returnError()` includes the raw message of unexpected errors. Log it, but do not show it to users.
- **Response size:** there is no limit, and `getData()` loads the whole body into memory. For untrusted servers, read `response.body` and check the size.
- **Shared state on servers:** never store per-user tokens in a module-level instance or interceptor. Concurrent requests share it, and tokens can leak between users. Pass them per call.

To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Server Environments

### SSR

Node.js has no current page, so a relative `baseURL` such as `/api` fails there. Use an absolute URL on the server:

```typescript
const api = appFetch.create({
  baseURL: typeof window === 'undefined' ? process.env.INTERNAL_API_URL : '/api',
});
```

### Corporate Proxy

Node.js `fetch` ignores `HTTP_PROXY` and `HTTPS_PROXY` by default. On Node.js 24+, one environment variable turns them on:

```bash
NODE_USE_ENV_PROXY=1 HTTPS_PROXY=http://proxy.corp.local:8080 node server.js
```

Otherwise, pass an `undici` dispatcher:

```typescript
import { ProxyAgent } from 'undici';

const api = appFetch.create({
  baseURL: 'https://api.example.com',
  dispatcher: new ProxyAgent('http://proxy.corp.local:8080'),
});
```

> ⚠️ **Install the `undici` major version that your Node.js includes.** Check it with `node -p process.versions.undici`; for Node.js 24, use `npm i undici@^7`. A mismatch fails every request with `TypeError: fetch failed` (cause: `invalid onRequestStart method`).

Add a corporate CA with `NODE_EXTRA_CA_CERTS=/path/to/ca.pem`. If your framework patches `fetch`, as Next.js does, check that `dispatcher` still takes effect.

### Session Expiration

Servers that redirect to a login page when a session expires look successful, because `fetch` follows the redirect and returns the login page with status 200. Check for the redirect:

```typescript
const response = await api('/orders');
if (response.redirected && new URL(response.url).pathname.startsWith('/login')) {
  location.href = response.url;
}
```

## Project Wrapper Example

If your backend uses a common response format, wrap the instance once:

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

[`examples/sample.ts`](https://github.com/jaeryeol2/app-fetch/blob/main/examples/sample.ts) is a fuller version with shared interceptors, backend error messages, and file downloads.

## API Reference

### `appFetch(path, options?)`

Returns a promise of a native `Response` with an added `getData()`. The promise itself also has `getData()`. `appFetch.create(defaults)` returns an instance with the same signature and its own `create()`.

### Options

All native `fetch` options are passed through, along with the following.

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `baseURL` | `string` | – | Prefix for relative paths |
| `allowAbsoluteUrls` | `boolean` | `false` | Allow absolute URLs to other origins when `baseURL` is set |
| `method` | lowercase string | `'get'` | `get`, `head`, `options`, `delete`, `post`, `put`, `patch` |
| `query` | `object` | – | Serialized into the URL |
| `body` | `object \| BodyInit` | – | For `post`, `put`, `patch`, `delete` |
| `headers` | `HeadersInit` | – | Merged with instance headers |
| `timeout` | `number` | `3000` | Limit per attempt, until headers arrive (ms) |
| `totalTimeout` | `number` | – | Limit for the whole call, including the body (ms) |
| `signal` | `AbortSignal` | – | Cancels the call and its retries |
| `retry` | `number` | `0` | Number of retries. Per call, `0` also turns off the instance's `retryStrategy` |
| `delay` | `number` | `0` | Wait between retries (ms) |
| `retryStrategy` | function or object | – | Replaces `retry`. See [Retries](#retries) |
| `strictJson` | `boolean` | `false` | Throw a `ParseError` on broken JSON in 2xx responses |
| `logger` | `{ warn, error }` | `console` | Receives internal warnings |
| `beforeRequest`, `afterResponse`, `onError` | function or array | – | See [Interceptors](#interceptors) |
| `dispatcher` | `unknown` | – | Node.js only. See [Corporate Proxy](#corporate-proxy) |
| `duplex` | `'half'` | – | Set automatically for `ReadableStream` bodies |

### `exponentialBackoffRetry(config?)`

| Config | Default | Description |
| :--- | :--- | :--- |
| `maxRetries` | `3` | Number of retries |
| `initialDelay` | `100` | First wait (ms) |
| `factor` | `2` | Multiplier for each following wait |
| `maxDelay` | `30000` | Longest wait (ms). A longer `Retry-After` stops retrying |
| `jitter` | `true` | Pick a random wait between 0 and the computed value |
| `statusCodes` | `[408, 429, 500, 502, 503, 504]` | Statuses to retry |
| `methods` | `['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE']` | Methods to retry, in any case |

### Helpers

| Helper | Description |
| :--- | :--- |
| `getData<T>(response)` | Parse a response body. Returns `T \| Blob \| FormData \| string \| null` |
| `new HttpError(message, status, data?)` | Error that carries an HTTP status and response data |
| `returnError<T>(error)` | Convert any error to `{ status, message, data }` |
| `mergeFetchOptions(interceptors, options?)` | Add a shared set of interceptors to call options |
| `setInterceptors(target, interceptors)` | Replace hooks in a shared interceptor object. Do not use it per request on a server |
| `composeInterceptors(base, custom)` | Join two hook lists in order |

Types such as `AppFetchOptions`, `AppFetchResponse`, `RetryContext`, and `OnErrorContext` are exported too.

## Upgrading and Versioning

| Version | What to check |
| :--- | :--- |
| 3.0.0 | `exponentialBackoffRetry()` no longer retries POST and PATCH unless you list them in `methods` |
| 2.0.0 | With `baseURL`, absolute URLs to other origins need `allowAbsoluteUrls: true` |

Breaking changes, including changed defaults, ship only in major versions. They are announced in the [CHANGELOG](CHANGELOG.md) and available as an option at least one month earlier.

## License

[MIT](https://github.com/jaeryeol2/app-fetch/blob/main/LICENSE)
