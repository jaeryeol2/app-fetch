/**
 * beforeRequest 인터셉터에 전달되는 요청 옵션입니다. `headers`는 항상 `Headers` 인스턴스로 읽히며,
 * 일반 객체 등 `HeadersInit`을 대입해도 즉시 `Headers`로 정규화됩니다.
 *
 * 헤더는 `options.headers.set()`/`append()`/`delete()`로 수정하세요. `options.headers = {...}` 대입은
 * 인스턴스 기본 헤더와 body 직렬화 시 붙은 `Content-Type: application/json`까지 모두 교체합니다.
 */
export type BeforeRequestOptions = Omit<RequestInit, 'headers'> & {
  get headers(): Headers;
  set headers(value: HeadersInit);
};

/** beforeRequest 인터셉터에 전달되는 요청 맥락입니다. */
export interface BeforeRequestContext {
  /** 호출 시 전달한 경로 (baseURL 결합 전) */
  path: string;
  /** 현재 시도 횟수 (1부터 시작, 재시도마다 증가) */
  attempt: number;
  /** 대문자로 정규화된 요청 메서드 */
  method: string;
  /** baseURL과 query를 결합한 최종 URL. query에 토큰이 있으면 그대로 포함되므로 로그에 남길 때 주의하세요. */
  url: string;
}

/** afterResponse 인터셉터에 전달되는 요청 맥락입니다. */
export interface AfterResponseContext extends BeforeRequestContext {
  /** 첫 시도를 시작한 뒤 흐른 시간(ms). 재시도와 대기 시간을 포함합니다. */
  elapsedMs: number;
}

/** onError 인터셉터에 전달되는 요청 맥락입니다. */
export interface OnErrorContext extends Omit<AfterResponseContext, 'url'> {
  /** 최종 URL. URL을 만들기 전에 실패했으면(쿼리 직렬화 오류, 차단된 절대 URL) undefined입니다. */
  url?: string;
}

/** 라이브러리 내부 경고를 받을 로거입니다. `console`과 호환됩니다. */
export interface AppFetchLogger {
  warn: (message: string, ...args: unknown[]) => void;
  error: (message: string, ...args: unknown[]) => void;
}

export type BeforeRequestInterceptorType = (
  options: BeforeRequestOptions,
  context: BeforeRequestContext,
) => void | Promise<void>;

export type AfterResponseInterceptorType = (
  response: Response,
  context: AfterResponseContext,
) => void | Promise<void>;

export type OnErrorType = (
  error: unknown,
  context: OnErrorContext,
) => void | Promise<void>;

export interface FetchInterceptors {
  beforeRequest?: BeforeRequestInterceptorType | BeforeRequestInterceptorType[];
  afterResponse?: AfterResponseInterceptorType | AfterResponseInterceptorType[];
  onError?: OnErrorType | OnErrorType[];
}

export interface RetryContext {
  response?: Response;
  error?: unknown;
  attempt: number;
  maxRetries: number;
  /** 대문자로 정규화된 요청 메서드 (지정하지 않으면 'GET') */
  method?: string;
  /**
   * 응답의 `Retry-After` 헤더를 밀리초로 해석한 값 (상한 미적용).
   * 헤더가 없거나 해석할 수 없으면 undefined, 이미 지난 날짜면 0입니다.
   */
  retryAfterMs?: number;
}

export type RetryStrategyFunction = (
  context: RetryContext,
) =>
  | { shouldRetry: boolean; delay?: number }
  | Promise<{ shouldRetry: boolean; delay?: number }>;

export interface RetryStrategyObject {
  shouldRetry: (context: RetryContext) => boolean | Promise<boolean>;
  getDelay?: (context: RetryContext) => number | Promise<number>;
}

export type RetryStrategy = RetryStrategyFunction | RetryStrategyObject;

/** 호출 시에는 소문자로 지정하며, 전송 직전 내부에서 대문자로 변환됩니다. */
export type HttpNoBodyMethod = 'get' | 'delete' | 'head' | 'options';
/**
 * 본문 전송이 허용되는 메서드입니다. RFC 9110 기준 본문이 금지되는 것은 GET/HEAD뿐이며
 * DELETE는 본문을 가질 수 있으므로(대량 삭제 API 등) 포함합니다.
 * `HttpNoBodyMethod`와 'delete'가 겹치는 것은 의도된 것으로, 본문 없는 DELETE 호출의
 * 기존 타입 호환성을 유지하기 위함입니다.
 */
export type HttpBodyMethod = 'post' | 'put' | 'patch' | 'delete';
export type HttpMethod = HttpNoBodyMethod | HttpBodyMethod;

export interface BaseFetchOptions
  extends FetchInterceptors, Omit<RequestInit, 'method' | 'body'> {
  /** base url */
  baseURL?: string;
  /**
   * baseURL이 설정된 경우 origin이 다른 http(s) 절대 URL 요청을 허용할지 여부 (기본값 false).
   * 인증 헤더가 외부 호스트로 전송되는 것을 막기 위해 기본적으로 차단합니다.
   */
  allowAbsoluteUrls?: boolean;
  /**
   * Node.js(undici) 전용 요청 디스패처. 사내 프록시 등에서 `ProxyAgent`를 전달할 때 사용하며,
   * 네이티브 fetch에 그대로 전달됩니다. 브라우저에서는 무시됩니다.
   */
  dispatcher?: unknown;
  /** 스트리밍 요청 본문의 전송 방식. body가 ReadableStream이면 'half'가 자동으로 지정됩니다. */
  duplex?: 'half';
  /** request timeout */
  timeout?: number;
  /**
   * 재시도, 대기, 본문 수신까지 포함한 전체 제한 시간(ms). 기본값은 제한 없음입니다.
   * `timeout`은 시도별로 헤더 수신까지만 제한하므로, 본문이 멈추는 경우까지 막으려면 지정하세요.
   */
  totalTimeout?: number;
  /** 2xx 응답의 JSON 본문이 깨졌을 때 문자열 폴백 대신 `ParseError`로 거부할지 여부 (기본값 false) */
  strictJson?: boolean;
  /** 내부 경고를 받을 로거 (기본값 console) */
  logger?: AppFetchLogger;
  /** if fail retry count. 호출별 0은 인스턴스의 retryStrategy도 끕니다. */
  retry?: number;
  /** retry delay time */
  delay?: number;
  /** custom retry strategy */
  retryStrategy?: RetryStrategy;
  /** query parameters */
  query?: Record<string, unknown> | object;
}

export interface QueryFetchOptions extends BaseFetchOptions {
  method?: HttpNoBodyMethod;
}

export interface BodyFetchOptions extends BaseFetchOptions {
  method: HttpBodyMethod;
  /** `object`여야 인덱스 시그니처가 없는 interface(DTO)와 배열도 그대로 전달할 수 있습니다. */
  body?: object | BodyInit;
}

export interface HttpErrorType<T = unknown> extends Error {
  status: number;
  /** 에러 응답 본문 등 호출부가 보존할 데이터 */
  data?: T;
}

export interface HttpErrorConstructorType {
  new <T = unknown>(message: string, status: number, data?: T): HttpErrorType<T>;
}

export type AppFetchOptions = QueryFetchOptions | BodyFetchOptions;

export type FlatQueryFunctionType = (
  query: object | Record<string, unknown>,
  parentKey?: string,
  seen?: WeakSet<object>,
) => string[];

/**
 * getData가 Content-Type에 따라 반환할 수 있는 파싱 결과 유니온입니다.
 * JSON은 제네릭 `T`, 바이너리는 `Blob`, 멀티파트는 `FormData`, 텍스트 계열은 `string`,
 * 빈 응답(204/205 등)은 `null`로 파싱됩니다.
 */
export type AppFetchData<T = unknown> = T | Blob | FormData | string | null;

export interface AppFetchResponse extends Response {
  getData: <T = unknown>() => Promise<AppFetchData<T>>;
}

export interface AppFetchPromise extends Promise<AppFetchResponse> {
  getData: <T = unknown>() => Promise<AppFetchData<T>>;
}

export type AppFetchInstance = ((
  path: string,
  options?: AppFetchOptions,
) => AppFetchPromise) & {
  create: (
    defaults: Omit<AppFetchOptions, 'method' | 'query' | 'body'>,
  ) => AppFetchInstance;
};
