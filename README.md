# app-fetch 🚀

**English** | [한국어](https://github.com/jaeryeol2/app-fetch/blob/main/README.ko.md)

[![npm version](https://img.shields.io/npm/v/app-fetch.svg)](https://www.npmjs.com/package/app-fetch)
[![npm downloads](https://img.shields.io/npm/dm/app-fetch.svg)](https://www.npmjs.com/package/app-fetch)
[![GitHub](https://img.shields.io/badge/GitHub-jaeryeol2%2Fapp--fetch-181717?logo=github)](https://github.com/jaeryeol2/app-fetch)
[![License: MIT](https://img.shields.io/npm/l/app-fetch.svg)](https://github.com/jaeryeol2/app-fetch/blob/main/LICENSE)

> **Native Web Fetch API Wrapper Library**  
> `app-fetch` is a lightweight, zero-dependency, type-safe HTTP client wrapper built on the standard Web `fetch` API.  

- **Author**: jaeryeol2
- **GitHub**: [github.com/jaeryeol2/app-fetch](https://github.com/jaeryeol2/app-fetch)
- **npm**: [npmjs.com/package/app-fetch](https://www.npmjs.com/package/app-fetch)

> ⚠️ **2.0.0 Breaking Change**: When `baseURL` is configured, **absolute `http(s)` URLs with a different origin are blocked by default**. If your code calls an external API directly through an instance, set `allowAbsoluteUrls: true` on that call. (See item 4 in `7. Safety Guards and SSR Stability` below)

---

## 📌 Key Features

- ⚡ **Zero Dependencies & Native Fetch**: Uses the browser and Node.js native `fetch` API with no external dependencies.
- 📦 **Dual ESM & CommonJS Support**: Built with `tsdown`, providing both `.mjs` and `.cjs` bundles along with their respective type declarations (`.d.mts`/`.d.cts`).
- 🛠 **Custom Instances (`appFetch.create`)**: Create custom clients that encapsulate `baseURL`, default headers, interceptors, and timeout settings.
- 🔍 **Nested Query Parameter Serialization (`query`)**: Automatically encodes and converts arrays (`tags[0]=ts`), nested objects, Date, Map, Set, and more into URL query strings (including circular reference detection).
- 📝 **Smart Request Body Handling (`body`)**: Automatically adds `Content-Type: application/json` and calls `JSON.stringify` for plain objects, while preserving `FormData`, `Blob`, and `URLSearchParams`.
- 🪝 **Composable Interceptors (`beforeRequest`, `afterResponse`, `onError`)**: Chain a single interceptor function or an array of interceptors to handle shared header injection, token refresh, error logging, and more.
- ⏱ **Timeout & Automatic Retry (`timeout`, `retry`, `delay`)**: Provides `AbortController`-based timeouts (default 3,000ms) and safe automatic retries on transient failures (408, 429, 5xx server errors, and network disconnects). Non-idempotent `post`/`patch` requests are excluded from default retries.
- 📄 **Smart Response Parser (`getData` & `.getData()`)**: Supports direct chaining (`await appFetch(...).getData()`), `response.getData()`, and the `getData(response)` helper function. Automatically detects and parses JSON, Blob (images, PDFs, binary files), FormData, plain text, and more based on `Content-Type` and response status.

---

## 📥 Installation & Build

### Installation
```bash
npm install app-fetch
```

### Build Command
```bash
npm run build
```
### 📦 Build Output Structure (`dist/`) and File Details

Running `npm run build` runs `tsdown` and a post-processing script to generate bundle files for each runtime environment in the `dist/` directory.

| Output File | Build Format | Target Environments | Details |
| :--- | :--- | :--- | :--- |
| **`dist/app-fetch.mjs`** | **ESM** (ES Module) | React, Vue, Svelte, Next.js App Router, Vite, Nuxt 3 | ESNext module bundle for modern module bundlers and SSR environments using `import { appFetch } from 'app-fetch'`. Supports tree-shaking. |
| **`dist/app-fetch.cjs`** | **CommonJS** (CJS) | Node.js backend servers (NestJS, Express, Fastify, etc.) | CommonJS module bundle for legacy and Node.js backend environments using `const { appFetch } = require('app-fetch')`. |
| **`dist/app-fetch.min.js`** | **IIFE** (Minified Global) | JSP, legacy HTML, `<script>` tag environments | Minified bundle you can load directly via `<script src="app-fetch.min.js"></script>` in standalone HTML/JSP pages without a bundler. Automatically exposed on the browser global `window.appFetch`. |
| **`dist/@types/app-fetch.d.mts`**<br>**`dist/@types/app-fetch.d.cts`** | **DTS** (TypeScript Declaration) | TypeScript development | Type declaration files for `import` (`.d.mts`) and `require` (`.d.cts`). Provides IDE autocompletion (VS Code, etc.), type checking, and type definitions such as `AppFetchOptions` and `FetchInterceptors`. |

---

## 💡 Usage Examples

### 1. Basic Request

```typescript
import { appFetch, getData } from 'app-fetch';

// Option 1) Direct Promise method chaining (recommended concise approach 🌟)
const users = await appFetch('https://api.example.com/users', {
  query: { page: 1, limit: 10 },
}).getData();

// Option 2) Receive the Response instance and call .getData() directly
const response = await appFetch('https://api.example.com/users');
const usersAlt1 = await response.getData();

// Option 3) Use the global getData(response) helper function
const usersAlt2 = await getData(response);

// POST request (sets Content-Type automatically for object bodies and chains .getData())
const createdUser = await appFetch('https://api.example.com/users', {
  method: 'post',
  body: { name: 'Hong Gil-dong', email: 'hong@example.com' },
}).getData();
```

#### 🌐 JSP / HTML Environment (Script Tag)

The script tag bundle (`app-fetch.min.js`) is built with ES2019 syntax, so it works in older browsers that support `fetch`/`AbortController`, such as Chrome 73+ and Safari 12.1+. (The npm package requires Node.js 18 or later.)

```html
<!-- Load dist/app-fetch.min.js with a script tag -->
<script src="/js/dist/app-fetch.min.js"></script>
<!-- Or CDN: <script src="https://unpkg.com/app-fetch@3"></script> (jsDelivr: https://cdn.jsdelivr.net/npm/app-fetch@3) -->
<script>
  // Use the window.appFetch global object
  const { appFetch, getData } = window.appFetch;

  async function fetchUsers() {
    // Direct chaining with appFetch (.getData())
    const users = await appFetch('/api/users', { query: { page: 1 } }).getData();
    console.log(users);
  }
</script>
```

### 2. Custom Instances (`appFetch.create`)

Use `appFetch.create(defaults)` to create an independent API client instance preconfigured with a shared `baseURL`, default headers, timeout, interceptors, and other options.

#### ⚙️ Basic Instance Usage

```typescript
import { appFetch, getData } from 'app-fetch';

// 1. Create a custom instance with shared options
const apiClient = appFetch.create({
  baseURL: 'https://api.example.com',
  timeout: 5000,
  retry: 2,
  delay: 100,
  headers: {
    'X-Client-Version': '1.0.0',
  },
  beforeRequest: (options, { path, attempt }) => {
    // options.headers is always a Headers instance. Reassigning (options.headers = {...}) replaces
    // both instance default headers and JSON Content-Type, so modify headers with .set()/.append()/.delete().
    options.headers.set('Authorization', 'Bearer my-access-token');
    if (attempt > 1) console.info(`[retry #${attempt - 1}] ${path}`);
  },
  onError: (error) => {
    console.error('[API Error Logged]:', error);
  },
});

// 2. Call the API through the instance (defaults are applied automatically)
const response = await apiClient('/v1/products', {
  query: { category: 'electronics' },
});
const products = await getData(response);
```

#### 🔄 Option Merging and Interceptor Chaining

- **Header Merging (`mergeHeaders`)**: `defaults.headers` and per-call `options.headers` are merged safely with `set()` while preserving native `Headers` behavior.
- **Interceptor Chaining (`composeInterceptors`)**: For `beforeRequest`, `afterResponse`, and `onError`, per-call interceptors are appended after the default interceptors and run in order.
- **Option Overrides**: Scalar options such as `timeout`, `retry`, and `delay` are overridden by per-call values. However, **keys whose value is `undefined` are skipped**, keeping the default value.
- **Deriving Child Instances**: Every created instance also has `.create()`, so you can continue to derive child instances that cumulatively inherit parent defaults.

#### 🏢 Separate Instances for Multi-Tenant / Microservice Setups

```typescript
// Client for the user service
const userApi = appFetch.create({
  baseURL: 'https://user-service.internal',
  timeout: 3000,
});

// Client for the payment service
const paymentApi = appFetch.create({
  baseURL: 'https://payment-service.internal',
  timeout: 10000,
  retry: 3,
});

const userInfo = await userApi('/profile');
// GET requests inherit the instance's retry: 3.
const paymentStatus = await paymentApi('/charge/123');
// POST is excluded from default retries to prevent duplicate charges (sent once).
const paymentResult = await paymentApi('/charge', { method: 'post', body: { amount: 50000 } });
```

### 3. Nested Query Parameter Serialization

```typescript
await appFetch('https://api.example.com/search', {
  query: {
    filter: {
      status: 'active',
      tags: ['typescript', 'javascript'],
    },
    page: 2,
  },
});

// Resulting URL:
// https://api.example.com/search?filter.status=active&filter.tags%5B0%5D=typescript&filter.tags%5B1%5D=javascript&page=2
```

- **Plain objects implementing `toJSON()` (such as Dayjs/Moment)** are serialized using their `toJSON()` output instead of expanding internal fields. (Since 3.1.0)
- Passing **`URLSearchParams`** to `query` sends it as-is, including repeated keys (`tag=a&tag=b`). This is useful for servers that do not accept array syntax like `tags[0]`. (Since 3.1.0)

### 4. Timeout & Strategy Pattern Retry

In addition to simple retry counts, `app-fetch` supports the **Strategy Pattern** for retries, allowing you to inject exponential backoff or custom conditional retry policies.

```typescript
import { appFetch, exponentialBackoffRetry } from 'app-fetch';

// 1. Basic retry options (backward-compatible)
const response1 = await appFetch('https://api.example.com/flaky', {
  timeout: 2000, // 2s timeout per attempt
  retry: 3,      // Retry up to 3 times on 408, 429, 500, 502, 503, 504, or network errors
  delay: 500,    // Wait 500ms between retries
});

// 2. Strategy Pattern - Built-in Exponential Backoff strategy 🌟
const response2 = await appFetch('https://api.example.com/unstable', {
  retryStrategy: exponentialBackoffRetry({
    maxRetries: 3,
    initialDelay: 100, // Up to 100ms, 200ms, 400ms (randomized between 0 and the computed delay via full jitter by default)
    factor: 2,
    statusCodes: [500, 502, 503, 504], // Retry selectively only on these server error status codes
    // methods defaults to GET/HEAD/OPTIONS/PUT/DELETE. To retry POST, specify e.g. methods: ['POST']
  }),
});

// 3. Strategy Pattern - Custom user-defined strategy object
const response3 = await appFetch('https://api.example.com/custom', {
  retryStrategy: {
    shouldRetry: (context) => {
      // Do not retry on 401 Unauthorized
      if (context.response?.status === 401) return false;
      return context.attempt <= 3;
    },
    getDelay: (context) => context.attempt * 200,
  },
});
```

#### 💡 Retry & Timeout Details

- **`timeout` applies per attempt.** It is not a total request budget, so with `timeout: 3000, retry: 3`, a 3-second timeout applies to each attempt individually; in the worst case, the request can take (4 attempts * 3s) + retry delays. To limit total elapsed time including retries, also pass `signal: AbortSignal.timeout(totalMs)`. It aborts immediately even during a retry wait (`delay`).
- **`timeout` applies only until response headers are received.** Reading the body with `getData()` after headers arrive is not covered by `timeout`, so if you need to bound body download time as well, pass a `signal` option (for example, `AbortSignal.timeout(ms)`). This also works on older runtimes without `AbortSignal.any` (Node 18.0-20.2, Chrome 115 or earlier, Safari 17.3 or earlier), where the `signal` link is released once `getData()` finishes consuming the body. Execution time of `beforeRequest` interceptors is included in the timeout. To disable `timeout`, set it to `0` or `Infinity`.
- **`beforeRequest` runs on every retry as well.** Because the interceptor runs again on each retry, token refresh and header injection remain intact on retry requests. The second argument `{ path, attempt }` provides the call path (before joining baseURL) and the attempt number. Modify `options.headers` with `.set()`/`.append()`/`.delete()`. Assigning `options.headers = { ... }` replaces all headers, removing both instance default headers and the `Content-Type: application/json` automatically added for object bodies, which can cause the server to return `415 Unsupported Media Type`.
- **`afterResponse` runs once for the final response only, and does not run if the request rejects.** Requests that end with a network error, timeout, or abort go straight to `onError` without running `afterResponse`. State turned on in `beforeRequest` (such as a loading indicator) should be cleared in both `afterResponse` and `onError`. Keep in mind that `beforeRequest` and `afterResponse` call counts will not match when retries happen. For paired operations like counters or timers, handle them around the call (`try/finally`) instead of in interceptors, or only count in `beforeRequest` when `attempt === 1`.
- **Default retry filtering:** The basic `retry: N` option does not retry typical 4xx client errors such as `400`, `401`, or `404`. It only retries transient errors that may recover: **`408`, `429`, `500`, `502`, `503`, `504`, and network disconnect errors** (excluding codes like `501` and `505`-`511` where resending yields the same result). In addition, non-idempotent **`post`/`patch` requests are excluded from default `retry`** due to the risk of duplicate processing. To retry those requests, specify a `retryStrategy` (such as `exponentialBackoffRetry()`). `put`/`delete` are included in default retries because they are idempotent under RFC 9110, but for APIs with side effects like sending notifications or cleaning up files, set `retry: 0` or add an idempotency key on the server. In particular, if the client `timeout` is shorter than the server's processing time, the same request will be resent while the server is still processing the previous one.
- **Respects the `Retry-After` header.** Basic `retry` and `exponentialBackoffRetry()` wait for the `Retry-After` duration (integer seconds or HTTP-date) instead of `delay`/backoff when present. If the value exceeds the cap (30 seconds for basic `retry`, `maxDelay` for backoff), the request is not retried and the response is returned as-is. Unparseable values such as fractional seconds are ignored. This does not apply automatically to custom strategies; instead, you receive the parsed value in `context.retryAfterMs` (`getDelay: (c) => c.retryAfterMs ?? 1000`). For cross-origin browser requests, the server must send `Access-Control-Expose-Headers: Retry-After` for the header to be readable.
- **⚠️ Custom `retryStrategy` implementations (your own function/object) bypass the `post`/`patch` exclusion safeguard.** When you supply a custom strategy, retries follow your strategy regardless of method, so setting a strategy in instance defaults can retry every POST on that instance and cause duplicate creations. Filter with `context.method` inside your strategy. `context.method` is always normalized to uppercase (`'POST'`) even when the request option is lowercase (`'post'`). `exponentialBackoffRetry()` retries only idempotent methods (GET, HEAD, OPTIONS, PUT, DELETE) by default; to retry POST/PATCH, list them in `methods` (since 3.0.0).
- **Exceptions thrown in `afterResponse` interceptors or `retryStrategy` are not retried.** `onError` runs once, and the error is rethrown to the caller.
- **`retryStrategy` is not called for 2xx success responses.** Strategies are evaluated only for failed responses (`response.ok === false`) and network errors, so a strategy that only checks `attempt` will not retry successful responses.
- **Pre-fetch errors are not retried.** Query circular references, body serialization failures, and `beforeRequest` exceptions would produce the same result on retry, so they trigger `onError` and propagate immediately without waiting. Timeouts, however, remain eligible for retry even if they occur during `beforeRequest`.
- **Timeout errors can be identified with `error.name === 'TimeoutError'`.** The message uses the format `Request Timeout. time : {timeout}ms`, and the original `AbortError` is stored in `error.cause`.
- **Immediate stop on user cancellation (`signal.abort()`):** When a user-provided `AbortSignal` is aborted (`aborted: true`), all retries stop immediately regardless of the remaining retry count (without waiting for an in-progress retry `delay` to finish) and an `AbortError` is thrown to prevent unnecessary duplicate traffic.
- **Retries are automatically blocked when the request body is a `ReadableStream`.** A stream can only be consumed once, so retrying with the same stream is guaranteed to fail on the second request. In this situation, `app-fetch` skips retries regardless of `retry`/`retryStrategy`, returns the initial response or error as-is, and logs the reason with `console.warn`. If you need retries for streaming uploads, use a reusable body type such as `Blob`, `ArrayBuffer`, `string`, or `FormData`.
- **Safety hard cap:** To prevent infinite loops, **the total number of attempts for a single request never exceeds 10** (= 1 initial attempt + up to 9 retries). Even if you specify `retry: 10` or higher, retries stop at the 10th attempt with a warning (`console.warn`), and the full configured count is not applied.

### 5. Response Parsing and Supported Formats (`getData`, `HttpError`, `returnError`)

`getData` inspects the `Content-Type` header and automatically parses the response into the appropriate data type. Text and JSON responses are decoded using the `charset` parameter (for example, `EUC-KR`), falling back to UTF-8 for unsupported charsets.

```typescript
import { appFetch, getData, HttpError, returnError } from 'app-fetch';

try {
  const response = await appFetch('https://api.example.com/data');
  const data = await getData(response);

  if (!response.ok) {
    throw new HttpError('Request failed', response.status);
  }
  console.log('Parsed Data:', data);
} catch (error) {
  const errorResponse = returnError(error);
  // { status: 500 | status, message: '...', data: null }
}
```

#### 🧭 Error Classification

| Case | How to Identify | Notes |
| :--- | :--- | :--- |
| `timeout` exceeded | `error.name === 'TimeoutError'` | Message is `Request Timeout. time : {ms}ms`, original error is in `error.cause` |
| `signal: AbortSignal.timeout(ms)` exceeded | `error.name === 'TimeoutError'` | The runtime's `DOMException` is passed through as-is |
| User cancellation (`controller.abort()`) | `error.name === 'AbortError'` | |
| Network failures | `error.name === 'TypeError'` | Cannot distinguish disconnection, DNS failure, or browser CORS blocking. Messages vary by runtime (Node `fetch failed`, Chrome `Failed to fetch`, Safari `Load failed`), so check name only |
| HTTP 4xx/5xx | `response.ok === false`, `response.status` | Resolves normally as a response rather than throwing an exception |

If you want to handle HTTP errors as exceptions, convert them with a small helper. Pass the error body as the third `data` argument to `HttpError`, and `returnError()` forwards it as-is.

```typescript
const ensureOk = async (response: Response): Promise<Response> => {
  if (!response.ok) {
    throw new HttpError(`HTTP ${response.status}`, response.status, await getData(response));
  }
  return response;
};

try {
  const data = await getData(await ensureOk(await api('/orders')));
} catch (error) {
  const { status, message, data } = returnError(error); // data = backend error body
}
```

> 💡 **Check success with `response.ok` (the 2xx range).** Hardcoding specific codes like `status === 200` or `status === 201` causes silent failures without throwing if the server changes a creation response between `200` and `201`, or returns `202`/`204`. Limit exact status comparisons to failure branches (retry on `429`/`503`, auth on `401`/`403`, etc.) or semantic differences defined in your API contract (`202` accepted vs `201` created), and use a business code in the body rather than HTTP status numbers for business outcomes.

#### 📦 `Content-Type` Categories Supported by `getData`

| Category | Matching `Content-Type` Patterns | Return Type | Details |
| :--- | :--- | :--- | :--- |
| **JSON** | `application/json`, `application/problem+json`, `application/ld+json`, `*.json` | `T` (JSON Object/Array) | Automatically parsed with `await response.json()` |
| **Binary (Blob)** | `image/*`, `audio/*`, `video/*`, `font/*`, `application/octet-stream`, `pdf`, `zip`, `tar`, `gzip`, `7z`, `rar`, `epub`, `excel`, `word`, `officedocument`, `vnd.ms-` | `Blob` | File downloads, image/media streams |
| **FormData** | `multipart/*`, `application/x-www-form-urlencoded` | `FormData` | Automatically parsed with `await response.formData()` |
| **Text / Script** | `text/*`, `application/xml`, `text/xml`, `application/javascript`, `text/javascript`, `application/typescript`, `application/yaml`, `application/graphql` | `string` | Automatically parsed with `await response.text()` |
| **Empty Body** | Status codes `204 No Content`, `205 Reset Content`, header `Content-Length: 0`, or a zero-length body (including chunked responses without `Content-Length`) | `null` | Returns `null` for responses with no body, regardless of status code |
| **Fallback** | Missing or unknown Content-Type | `string \| Blob \| null` | Attempts text decoding first, then falls back to `Blob` on failure |

#### ⏱️ Idle Timeout for Streaming Responses (Recipe)

`timeout` limits the wait until headers arrive, while `AbortSignal.timeout()` limits the entire request duration. For long-lived streaming responses such as SSE where you want to abort if no data arrives for N ms, reset a timer each time a chunk arrives.

```typescript
const controller = new AbortController();
const response = await api('/stream', { signal: controller.signal });
const reader = response.body!.getReader();
let idle = setTimeout(() => controller.abort(new DOMException('Body idle', 'TimeoutError')), 10_000);
try {
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    clearTimeout(idle);
    idle = setTimeout(() => controller.abort(new DOMException('Body idle', 'TimeoutError')), 10_000);
    handle(chunk.value);
  }
} finally {
  clearTimeout(idle);
}
```

#### ⚠️ `getData` Body Consumption

- **`getData()` consumes the response body stream exactly once.** After the call, `response.bodyUsed` becomes `true` so the HTTP connection can be returned to the connection pool immediately.
- **Parsed results are cached per response instance, so calling `getData()` multiple times returns the same value.** If parsing fails, the cache entry is cleared so you can retry on a subsequent call.
- **However, after calling `getData()`, you cannot use APIs that access the raw stream directly, such as `response.body`, `response.json()`, or `response.clone()`.** If you need direct access to the raw stream (for example, large download progress tracking or SSE), skip `getData()` and read `response.body` directly.

```ts
// ✅ Standard case when you need the parsed result
const res = await appFetch('/api/users');
const users = await res.getData<User[]>();
await res.getData<User[]>(); // Returns the same cached value

// ✅ When streaming is needed: do not call getData()
const stream = await appFetch('/api/large-file');
const reader = stream.body?.getReader();
```

---

### 6. Project-wide Wrapper and Custom Types (`sampleFetch`)

Backend API response envelopes vary across projects (for example, `{ status, message, data }` or `{ code, result, isSuccess }`).  
`app-fetch` is not tied to any specific project schema, so you can build a global response type (`ResponseApi<T>`) and custom wrapper client tailored to your project as shown below. (See `examples/sample.ts`.)

> ⚠️ **SSR/server warning: do not put per-user values in global interceptors.** `globalInterceptors` below is shared across the entire module. In environments where a single process handles concurrent requests from multiple users, such as Next.js/Nuxt SSR or NestJS, injecting a user token per request via `setInterceptors` can **leak that token into other users' concurrent requests**. Keep only user-agnostic logic such as logging in global interceptors, and pass per-user tokens via `headers` or a per-request `beforeRequest` when making the call.
>
> ```typescript
> // ❌ Unsafe in SSR: overwrites the global registry on every request
> setInterceptors(globalInterceptors, { beforeRequest: (o) => o.headers.set('Authorization', `Bearer ${userToken}`) });
>
> // ✅ Pass per request
> await sampleFetch('/me', { headers: { Authorization: `Bearer ${userToken}` } });
> ```

```typescript
import { appFetch, getData, HttpError, returnError, mergeFetchOptions } from 'app-fetch';
import type { FetchInterceptors, AppFetchOptions } from 'app-fetch';

/**
 * Sample shared backend API response type used across a project.
 * Customize this to match your project's spec (for example, { code: string, result: T, isSuccess: boolean }).
 */
export interface ResponseApi<T> {
  status: number;
  message: string;
  data: T | null;
}

/**
 * Shared global interceptor registry object used across the project.
 */
const globalInterceptors: FetchInterceptors = {
  beforeRequest: [],
  afterResponse: [],
  onError: [],
};

/**
 * Create a singleton API instance with shared baseURL, timeout, and headers using appFetch.create().
 */
const baseFetch = appFetch.create({
  baseURL: 'https://api.example.com',
  timeout: 5000,
});

/**
 * Returns the raw Web Native Response object as-is.
 */
const native = (path: string, options?: AppFetchOptions): Promise<Response> => {
  const mergedOptions = mergeFetchOptions(globalInterceptors, options);
  return baseFetch(path, mergedOptions);
};

/**
 * Wrapped fetch method that returns responses in the shared ResponseApi<R> format.
 */
const wrap = async <R = unknown>(
  path: string,
  options?: AppFetchOptions,
): Promise<ResponseApi<R>> => {
  try {
    // 1. Merge global interceptors with per-request options
    const mergedOptions = mergeFetchOptions(globalInterceptors, options);

    // 2. Send the HTTP request and parse the response by header (JSON, Blob, FormData, Text, etc.)
    const response = await baseFetch(path, mergedOptions);
    const responseData = await getData(response);

    // 3. Throw HttpError on non-OK HTTP statuses (4xx, 5xx)
    if (!response.ok) {
      let backendMessage = 'do not get response data.';
      if (responseData && typeof responseData === 'object' && 'message' in responseData) {
        backendMessage = String((responseData as Record<string, unknown>).message);
      } else if (typeof responseData === 'string' && responseData) {
        backendMessage = responseData;
      }
      throw new HttpError(backendMessage, response.status);
    }

    // 4-A. File download / binary response (Blob)
    if (responseData instanceof Blob) {
      return { status: response.status, message: 'success', data: responseData as unknown as R };
    }

    // 4-B. Backend already wrapped the response in { data: ... }
    if (responseData && typeof responseData === 'object' && 'data' in responseData) {
      return responseData as ResponseApi<R>;
    }

    // 4-C. Plain JSON object or single value: wrap in the shared format
    return { status: response.status, message: 'success', data: (responseData ?? null) as R };
  } catch (error) {
    // 5. Convert exceptions into the standard error shape
    return returnError<R>(error);
  }
};

/**
 * Main project fetch client entry point.
 */
export const sampleFetch = Object.assign(wrap, { native });
```

---

### 7. Safety Guards and SSR Stability 🛡️

`app-fetch` includes built-in safety guards to prevent crashes and infinite loops under unstable networks and SSR/CSR transitions.

1. **Infinite retry loop protection (safety hard cap of 10)**:
   - To stop infinite retry loops caused by a misconfigured custom retry strategy or a flaky network, **retries are forcibly stopped after 10 attempts**.
2. **Immediate async timeout cancellation in `beforeRequest`**:
   - If `options.timeout` expires while an async interceptor (such as token refresh) is running, `Promise.race` detects the `AbortSignal` event, aborts the request immediately, and throws a `TimeoutError`.
3. **Preventing `response.clone()` stream locking**:
   - `afterResponse` interceptors receive `response.clone()`, so reading the body in an interceptor does not affect subsequent `getData()` parsing. Any clone whose body has not started being read by the time the interceptor returns is immediately canceled to free its memory buffer. Do not store the clone to read later; start reading inside the interceptor (starting it without `await`, such as `res.text().then(...)`, is enough). `getData()` itself consumes the original stream once and caches the result.
4. **Blocking absolute URL `baseURL` bypasses (credential leak / SSRF protection)**:
   - When `baseURL` is set, **any `http(s)` absolute URL with a different origin throws an error before the request is sent**. This prevents paths built from user input (such as `client(req.query.path)`) from sending the instance's auth headers to an external host. The error message includes only the origin instead of the full URL so tokens in query strings are not leaked into logs.
   - This also applies to values that refer to the current origin, such as `baseURL: '/'` (since 3.1.0).
   - Absolute URLs with the **same origin** as `baseURL` (such as pagination `next` links), non-network `blob:`/`data:` URLs, and calls without `baseURL` remain allowed.
   - If you intentionally need to call an external API, pass `allowAbsoluteUrls: true` on the call or the instance. Because the instance's default headers (including tokens) are still sent, create a separate instance without auth headers for external calls.

   ```typescript
   const api = appFetch.create({ baseURL: 'https://api.example.com', headers: { Authorization: 'Bearer ...' } });
   await api('https://evil.test/steal');                                  // ❌ Error: Absolute URL origin "https://evil.test" does not match baseURL
   await api('https://api.example.com/v1/items?page=2');                   // ✅ same origin
   await api('https://partner.test/data', { allowAbsoluteUrls: true });    // ✅ explicitly allowed
   ```

#### 🔒 What the library does not protect against (handle yourself)

- **Wrap user input interpolated into paths with `encodeURIComponent()`.** In `` api(`/users/${id}`) ``, if `id` is `../../admin`, URL normalization escapes the `baseURL` path (`/v1`) and calls another API on the same host. The absolute URL guard only checks the origin and does not block this.
- **Custom auth headers are forwarded across redirects to other hosts.** Native `fetch` strips `Authorization` and `Cookie` on cross-origin redirects, but keeps custom headers such as `X-API-Key`. Set `redirect: 'error'` (or `'manual'`) on server-side clients that use these headers.
- **Do not expose `message` from `returnError()` directly to end users.** It contains the raw message of plain `Error` instances, which can leak internal details. Log it on the server and return a separate message in the response.
- **There is no limit on response body size.** `getData()` buffers the entire body in memory. When calling untrusted servers, bound the total time with `signal` and read `response.body` directly while checking its size.

### 8. Enterprise Setup (Corporate Proxy, SSR baseURL)

#### 🏢 Corporate Proxy (Node.js Server)

Node.js native `fetch` **ignores `HTTP_PROXY`/`HTTPS_PROXY` environment variables by default**. On servers that must route through a proxy, use one of the options below.

```bash
# Option 1) Node.js 24+: enable environment variable proxy (no code changes)
NODE_USE_ENV_PROXY=1 HTTPS_PROXY=http://proxy.corp.local:8080 node server.js
```

```typescript
// Option 2) Pass an undici ProxyAgent as dispatcher (npm i undici@^<Node built-in major>, see note below)
import { ProxyAgent } from 'undici';

const api = appFetch.create({
  baseURL: 'https://api.example.com',
  dispatcher: new ProxyAgent('http://proxy.corp.local:8080'),
});
```

`dispatcher` is passed directly to native `fetch` and ignored in browsers. Because `app-fetch` has zero dependencies, install `undici` in your project to use `ProxyAgent` or `Agent`.

> ⚠️ **Match the major version of `undici` you install with the version built into Node.** Check the built-in version with `node -p process.versions.undici`, then install it with `npm i undici@^<major>` (e.g., Node 24 → built-in 7.x → `undici@^7`). Installing without a version gets you the latest major (8.x), which causes every request on Node 24 to fail from the first call with `TypeError: fetch failed` (cause: `InvalidArgumentError: invalid onRequestStart method`, `UND_ERR_INVALID_ARG`). The error message does not mention a version mismatch, so search by that string.
 If you use a framework that patches server `fetch`, such as Next.js, verify that `dispatcher` is forwarded unchanged. Add corporate CA certificates via the `NODE_EXTRA_CA_CERTS=/path/to/ca.pem` environment variable.

#### 🌐 Use an Absolute Server `baseURL` in SSR

On the server (Node.js), there is no browser `location`, so relative paths like `baseURL: '/api'` cannot be resolved. Relative requests fail in native `fetch`, and absolute URL requests are all blocked by the absolute URL guard (item 4 in "7. Safety Guards and SSR Stability") because there is no origin to compare against. In shared Nuxt/Next.js code, branch `baseURL` by runtime environment.

```typescript
const api = appFetch.create({
  baseURL: typeof window === 'undefined' ? process.env.INTERNAL_API_URL : '/api',
});
```

#### 🔐 Session Expiration Redirects (Monolithic / JSP)

Session-based servers respond with a `302` redirect to the login page when a session expires. Because native `fetch` follows redirects automatically, the caller receives a `200` + `text/html` response, which `getData()` returns as a string and can easily be mistaken for success. Detect this with `response.redirected` and `response.url`.

```typescript
const res = await api('/orders');
if (res.redirected && new URL(res.url).pathname.startsWith('/login')) {
  location.href = res.url; // Handle session expiration
}
```

In browsers, `redirect: 'manual'` returns an opaque response with `status` `0` whose `Location` header cannot be read, so use the approach above instead.

---

## 📖 API Reference

### `appFetch(path, options)` & `appFetch.create(defaults)`

| Function / Method | Parameters | Return Type | Description |
| :--- | :--- | :--- | :--- |
| **`appFetch(path, options)`** | `path: string`, `options?: AppFetchOptions` | `AppFetchPromise` | Sends an HTTP request and returns an extended Promise that supports both `await appFetch(...).getData()` chaining and `res.getData()`. |
| **`appFetch.create(defaults)`** | `defaults: Omit<AppFetchOptions, 'method' \| 'query' \| 'body'>` | `AppFetchInstance` | Creates a custom client instance encapsulating shared `baseURL`, default headers, timeout, and interceptors. The created instance also exposes `.create()`, so you can derive child instances that inherit parent defaults cumulatively. |

#### 🔗 Instance Derivation and Option Merging Rules

- **Instances created with `create()` can derive further instances via `.create()`.** Derived instances inherit parent `baseURL`, headers, and interceptors cumulatively, and child settings take precedence for duplicate keys.
- **`undefined` values passed on a call do not override defaults.** For example, in `api('/x', { timeout: config.timeout })`, if `config.timeout` is `undefined`, the instance's default `timeout` is preserved.

### `AppFetchOptions` (Discriminated Union)

`AppFetchOptions` is a TypeScript **Discriminated Union**, so `query` is allowed on every method while `body` is type-checked and allowed on `POST/PUT/PATCH/DELETE` methods.

- **Only `GET` and `HEAD` disallow a request body.** Per RFC 9110, `DELETE` can include a body (such as bulk-delete APIs) and is serialized the same way as `POST`. Any `body` passed to `GET` or `HEAD` is silently stripped to avoid a native `fetch` `TypeError`.
- **When `body` is `FormData`, the `Content-Type` header is removed automatically.** The runtime must generate the multipart `boundary`, so uploads work even when `application/json` is set in instance default headers. For `URLSearchParams` and `Blob` bodies, any leftover JSON `Content-Type` is also stripped so the runtime fills in `application/x-www-form-urlencoded` or `Blob.type`.
- **Absolute URLs with an explicit scheme (`https:`, `blob:`, `data:`, etc.) are used as-is without joining `baseURL`.** However, `http(s)` URLs whose origin differs from `baseURL` are blocked unless `allowAbsoluteUrls: true` is set. Conversely, paths starting with `//` are normalized as relative paths under `baseURL` when `baseURL` is configured, preventing paths built from user input from sending auth headers to an external host.

| Option | Type | Default | Description |
| :--- | :--- | :---: | :--- |
| `baseURL` | `string` | `undefined` | Base URL joined with all relative paths |
| `allowAbsoluteUrls` | `boolean` | `false` | Allow `http(s)` absolute URLs with a different origin when `baseURL` is set (blocked by default) |
| `method` | `'get' \| 'delete' \| 'head' \| 'options' \| 'post' \| 'put' \| 'patch'` | `'get'` | HTTP method. Specify in lowercase; converted to uppercase internally when sent |
| `query` | `Record<string, unknown> \| object` | `undefined` | Parameters object serialized to the URL query string on any HTTP request (supports nested objects/arrays/Map/Set/Date/`toJSON` objects and `URLSearchParams`) |
| `body` | `object \| BodyInit` | `undefined` | Request body for POST / PUT / PATCH / DELETE requests (plain objects are JSON-serialized automatically; stripped on GET / HEAD) |
| `headers` | `HeadersInit` | `undefined` | Request headers (preserves native Headers behavior via `mergeHeaders`) |
| `timeout` | `number` | `3000` | Request timeout per attempt (ms) |
| `retry` | `number` | `0` | Simple retry count for transient failures (408, 429, 500, 502, 503, 504, and network errors; excludes `post`/`patch`, respects `Retry-After`) |
| `delay` | `number` | `0` | Wait interval between simple retries (ms) |
| `retryStrategy` | `RetryStrategy` | `undefined` | Custom retry strategy function or object using the Strategy Pattern (called only on failed responses and network errors, never on 2xx). Receives `{ response, error, attempt, maxRetries, method, retryAfterMs }` as `context` and bypasses the default method guard, so filter by `method` yourself. **`method` is always uppercase regardless of request options** (`'POST'`), so `c.method === 'post'` is always false |
| `dispatcher` | `unknown` | `undefined` | Node.js (undici) dispatcher. Passes a `ProxyAgent` for a corporate proxy to native `fetch` (ignored in browsers) |
| `duplex` | `'half'` | `undefined` | Set to `'half'` automatically when `body` is a `ReadableStream` (since 3.1.0) |
| `signal` | `AbortSignal` | `undefined` | External AbortSignal (combined with the internal timeout signal via `AbortSignal.any`; stops retries immediately when aborted) |
| `beforeRequest` | `BeforeRequestInterceptorType \| BeforeRequestInterceptorType[]` | `undefined` | Interceptor executed before sending a request (re-runs on every retry). Receives `(options, { path, attempt })` with `options.headers` always a `Headers` instance |
| `afterResponse` | `AfterResponseInterceptorType \| AfterResponseInterceptorType[]` | `undefined` | Interceptor executed right after receiving a response (receives `response.clone()`) |
| `onError` | `OnErrorType \| OnErrorType[]` | `undefined` | Error interceptor executed once per request on network failure, timeout, exceptions in `beforeRequest`/`afterResponse`/`retryStrategy`, or query/body serialization failure (not called on HTTP 4xx/5xx responses because they are not exceptions) |

### Helper Functions

- **`exponentialBackoffRetry(config?): RetryStrategyFunction`**  
  Factory helper that creates an exponential backoff retry strategy function.
  
  | Config Option (`config`) | Type | Default | Description |
  | :--- | :--- | :---: | :--- |
  | `maxRetries` | `number` | `3` | Maximum number of retries |
  | `initialDelay` | `number` | `100` | Initial delay (ms, $100 \times \text{factor}^{\text{attempt}-1}$) |
  | `factor` | `number` | `2` | Exponential backoff multiplier |
  | `statusCodes` | `number[]` | `[408, 429, 500, 502, 503, 504]` | HTTP status codes eligible for retry |
  | `methods` | `string[]` | `['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE']` | Methods to retry (case-insensitive). Specify explicitly to retry POST/PATCH (default changed in 3.0.0) |
  | `jitter` | `boolean` | `true` | Full jitter: picks a random delay between 0 and the computed value to prevent thundering-herd retries |
  | `maxDelay` | `number` | `30000` | Maximum delay cap (ms). If `Retry-After` exceeds this value, returns the response without retrying |

- **`getData<T>(response: Response): Promise<T | Blob | FormData | string | null>`**  
  Helper that automatically parses response data into the matching type (JSON, Blob, FormData, Text, etc.) based on the response `Content-Type` header.
- **`composeInterceptors<T>(base, custom): T[] | undefined`**  
  Safely combines base instance interceptors and per-request interceptors in order.
- **`setInterceptors(mergeInterceptors, interceptors): void`**  
  Safely registers a batch of interceptors into the target interceptor registry object.
- **`mergeFetchOptions(mergeInterceptors, options): AppFetchOptions`**  
  Merges global interceptors with per-request options.
- **`HttpError<T>(message, status, data?)`**  
  Dedicated Error class that preserves the HTTP status code (`status`), message (`message`), and optional data (`data`, such as an error response body). `returnError()` forwards `data` as-is (`null` if omitted).
- **`returnError<T = null>(error: unknown): { status: number; message: string; data: T | null }`**  
  Converts thrown exceptions (Error and HttpError) into a standard error object (`{ status, message, data: null }`).
