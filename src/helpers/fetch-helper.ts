/**
 * @file fetch-helper.ts
 * @description HTTP 응답 데이터 파싱, HTTP 에러 클래스 및 예외 처리 래퍼 헬퍼 함수 모듈입니다.
 * 모든 가용 가능한 Content-Type(JSON 변종, 이미지/오디오/비디오/폰트/문서/압축 파일 등 바이너리, FormData, Plain/HTML/XML/YAML/JS 텍스트)을 지원합니다.
 * 소나큐브 인지 복잡도(Cognitive Complexity) 최소화를 위해 판별 및 파싱 로직이 독립적인 단일 책임 헬퍼 함수로 분리되어 있습니다.
 * @author jaeryeol2
 */

import type { AppFetchData, AppFetchOptions } from '../@types/fetch-type';

/**
 * HTTP 상태 코드를 포함하는 전용 Error 클래스입니다.
 *
 * @author jaeryeol2
 */
export class HttpError<T = unknown> extends Error {
  status: number;
  data?: T;

  constructor(message: string, status: number, data?: T) {
    super(message);
    this.status = status;
    this.data = data;
    this.name = 'HttpError';
    // HttpError로 고정하면 하위 클래스의 instanceof와 메서드가 깨집니다.
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/**
 * 예외 발생 시 표준 HTTP 에러 데이터 구조체 객체({ status, message, data })를 반환하는 예외 처리 헬퍼 함수입니다.
 * `HttpError`에 담긴 `data`(에러 응답 본문 등)는 그대로 전달되고, 그 외에는 `null`입니다.
 *
 * @template T 반환 데이터의 generic 타입 (기본값: null)
 * @param {unknown} error 발생한 예외 객체 (HttpError, Error 또는 기타 타입)
 * @returns {{ status: number; message: string; data: T | null }} 에러 응답 객체
 * @author jaeryeol2
 */
export const returnError = <T = null>(
  error: unknown,
): { status: number; message: string; data: T | null } => {
  const defaultError = {
    status: 500,
    message: 'Internal Server Error',
    data: null,
  };
  if (error instanceof HttpError) {
    return {
      status: error.status,
      message: error.message,
      data: (error.data ?? null) as T | null,
    };
  }
  if (error instanceof Error) {
    return { ...defaultError, message: error.message };
  }

  return defaultError;
};

/**
 * 바이너리 문서, 압축 파일 및 미디어 패턴 목록입니다.
 */
const BINARY_PATTERNS = [
  'application/octet-stream',
  'pdf',
  'zip',
  'tar',
  'gzip',
  '7z',
  'rar',
  'epub',
  'excel',
  'word',
  'officedocument',
  'vnd.ms-',
];

/**
 * 텍스트 기반 문서, 마크업, 스크립트 및 데이터 구조 패턴 목록입니다.
 */
const TEXT_PATTERNS = [
  'application/xml',
  'text/xml',
  'application/javascript',
  'text/javascript',
  'application/typescript',
  'application/yaml',
  'application/graphql',
];

/**
 * 응답 데이터가 0바이트이거나 204/205 상태인지 확인합니다.
 *
 * @param {Response} response Web Response 객체
 * @returns {boolean} 빈 응답 여부
 */
const isEmptyResponseBody = (response: Response): boolean => {
  return (
    response.status === 204 ||
    response.status === 205 ||
    response.headers.get('content-length') === '0'
  );
};

/**
 * Content-Type이 JSON 계열(application/json, application/ld+json, application/problem+json 등)인지 판별합니다.
 *
 * @param {string} contentType Content-Type 소문자 문자열
 * @returns {boolean} JSON 데이터 여부
 */
const isJsonContentType = (contentType: string): boolean => {
  return contentType.includes('json');
};

/**
 * Content-Type이 FormData 또는 Form-UrlEncoded 계열인지 판별합니다.
 *
 * @param {string} contentType Content-Type 소문자 문자열
 * @returns {boolean} FormData 데이터 여부
 */
const isFormDataContentType = (contentType: string): boolean => {
  return (
    contentType.includes('multipart/') ||
    contentType.includes('form-urlencoded')
  );
};

/**
 * Content-Type이 바이너리 파일(이미지, 오디오, 비디오, 폰트, PDF, ZIP, Office 문서 등)인지 판별합니다.
 *
 * @param {string} contentType Content-Type 소문자 문자열
 * @returns {boolean} 바이너리 파일 여부
 */
const isBinaryContentType = (contentType: string): boolean => {
  if (
    contentType.startsWith('image/') ||
    contentType.startsWith('audio/') ||
    contentType.startsWith('video/') ||
    contentType.startsWith('font/')
  ) {
    return true;
  }
  return BINARY_PATTERNS.some((pattern) => contentType.includes(pattern));
};

/**
 * Content-Type이 텍스트, XML, HTML, JS, TS, YAML, GraphQL 등 텍스트 기반 데이터인지 판별합니다.
 *
 * @param {string} contentType Content-Type 소문자 문자열
 * @returns {boolean} 텍스트 데이터 여부
 */
const isTextContentType = (contentType: string): boolean => {
  if (contentType.startsWith('text/')) {
    return true;
  }
  return TEXT_PATTERNS.some((pattern) => contentType.includes(pattern));
};

/**
 * Content-Type이 알려진 어떤 파서 카테고리에도 매칭되지 않았음을 나타내는 내부 전용 sentinel 값입니다.
 * JSON 바디가 정상적으로 파싱된 `null`("실제 null 값")과, 매칭되는 파서가 없어 fallback이 필요한
 * "파싱 미수행" 상태를 구분하기 위해 사용됩니다.
 */
const NOT_MATCHED: unique symbol = Symbol('app-fetch:not-matched');

/**
 * Content-Type의 charset 파라미터로 디코더를 만듭니다. 레거시 서버의 EUC-KR 등
 * 비 UTF-8 응답이 깨지지 않도록 하며, 지원하지 않는 라벨이면 UTF-8로 대체합니다.
 *
 * @param {string} contentType Content-Type 소문자 문자열
 * @returns {TextDecoder} 텍스트 디코더
 */
const createDecoder = (contentType: string): TextDecoder => {
  const charset = /charset=["']?([^;"'\s]+)/.exec(contentType)?.[1];
  if (charset) {
    try {
      return new TextDecoder(charset);
    } catch {
      // 지원하지 않는 charset 라벨은 UTF-8로 처리합니다.
    }
  }
  return new TextDecoder();
};

/**
 * Content-Type 카테고리에 맞춰 적절한 파서(json, blob, formData, text)를 분기 실행합니다.
 * 매칭되는 카테고리가 없으면 `NOT_MATCHED` sentinel을 반환하여, 파싱된 값이 `null`인 경우와
 * 명확히 구분합니다.
 *
 * @pattern Strategy Pattern - Content-Type 규격에 대응하는 적합한 바디 파싱 알고리즘을 런타임에 분기 실행
 * @template T JSON 파싱 타입
 * @param {ArrayBuffer} buffer 이미 읽어들인 응답 본문 버퍼
 * @param {Headers} headers 응답 헤더 (FormData 재구성에 사용)
 * @param {string} contentType Content-Type 소문자 문자열
 * @returns {Promise<AppFetchData<T> | typeof NOT_MATCHED>} 파싱된 데이터 또는 NOT_MATCHED
 */
const parseBodyByContentType = async <T>(
  buffer: ArrayBuffer,
  headers: Headers,
  contentType: string,
): Promise<AppFetchData<T> | typeof NOT_MATCHED> => {
  // boundary/name 같은 파라미터 값에 우연히 '7z', 'pdf' 등이 들어 있으면 오판하므로
  // 형식 판별에는 미디어 타입만 사용합니다.
  const mediaType = contentType.split(';', 1)[0].trim();

  if (isJsonContentType(mediaType)) {
    return JSON.parse(createDecoder(contentType).decode(buffer)) as T;
  }
  if (isBinaryContentType(mediaType)) {
    return new Blob([buffer], { type: contentType });
  }
  if (isFormDataContentType(mediaType)) {
    return await new Response(buffer, { headers }).formData();
  }
  if (isTextContentType(mediaType)) {
    return createDecoder(contentType).decode(buffer);
  }
  return NOT_MATCHED;
};

/**
 * Content-Type 미지정 또는 알 수 없는 형식에 대해 안전하게 Text/Blob 순으로 Fallback 파싱합니다.
 *
 * @param {ArrayBuffer} buffer 이미 읽어들인 응답 본문 버퍼
 * @param {string} contentType Content-Type 소문자 문자열
 * @returns {string | Blob | null} 파싱된 Fallback 데이터
 */
const parseFallbackBody = (
  buffer: ArrayBuffer,
  contentType: string,
): string | Blob | null => {
  // 이미 메모리에 올라온 버퍼를 대상으로 하므로 두 단계 모두 실제로 시도 가능합니다.
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    // 텍스트 디코딩 실패 시 무시하고 바이너리로 진행
  }

  try {
    return new Blob([buffer], { type: contentType });
  } catch {
    return null;
  }
};

/**
 * Response 인스턴스별 파싱 결과를 보관하여 `getData()` 재호출을 허용합니다.
 * 본문 스트림은 최초 1회만 소비되므로 원본 Response가 미소비 상태로 남지 않습니다.
 */
const parsedBodyCache = new WeakMap<Response, Promise<unknown>>();

/**
 * Response별 abort 리스너 해제 함수입니다. AbortSignal.any 폴백 경로에서는 본문을 받는 동안에도
 * 사용자 signal의 abort가 전달되어야 하므로, 헤더 수신 시점이 아니라 본문 소비가 끝날 때 해제합니다.
 */
const bodySignalDisposers = new WeakMap<Response, () => void>();

/**
 * 본문 소비가 끝날 때 호출할 signal 해제 함수를 Response에 연결합니다.
 *
 * @param {Response} response 대상 Response
 * @param {() => void} dispose signal 해제 함수
 */
export const bindBodySignal = (response: Response, dispose: () => void): void => {
  const previous = bodySignalDisposers.get(response);
  bodySignalDisposers.set(response, () => {
    previous?.();
    dispose();
  });
};

/**
 * Response에 연결된 signal 해제 함수를 1회 실행합니다. (멱등)
 *
 * @param {Response} response 대상 Response
 */
export const releaseBodySignal = (response: Response): void => {
  bodySignalDisposers.get(response)?.();
  bodySignalDisposers.delete(response);
};

/** 본문 파싱에 쓰이는 요청 옵션입니다. */
type ParseOptions = Pick<AppFetchOptions, 'strictJson' | 'logger'>;

/** Response별 파싱 옵션. `getData(response)`로 직접 호출해도 요청 옵션이 적용되게 합니다. */
const parseOptionsByResponse = new WeakMap<Response, ParseOptions>();

/**
 * 요청의 파싱 옵션을 Response에 연결합니다.
 *
 * @param {Response} response 대상 Response
 * @param {ParseOptions} [options] 요청 옵션
 */
export const bindParseOptions = (
  response: Response,
  options?: ParseOptions,
): void => {
  if (options) {
    // options 전체를 보관하면 응답이 살아 있는 동안 요청 본문까지 메모리에 남습니다.
    const { strictJson, logger } = options;
    parseOptionsByResponse.set(response, { strictJson, logger });
  }
};

const PARSE_ERROR_NAME = 'ParseError';

/**
 * 깨진 JSON 본문에 대한 에러를 만듭니다. JSON.parse의 에러 메시지에는 본문 일부가
 * 포함되므로 cause로 연결하지 않습니다.
 *
 * @param {number} status HTTP 상태 코드
 * @returns {Error} name이 'ParseError'인 에러
 */
const createParseError = (status: number): Error => {
  const error = new Error(`Response body is not valid JSON. status : ${status}`);
  error.name = PARSE_ERROR_NAME;
  return error;
};

/**
 * 응답 본문을 정확히 한 번 읽어 메모리에 적재한 뒤 Content-Type에 맞게 파싱합니다.
 *
 * @template T JSON 파싱 시 기대되는 반환 타입
 * @param {Response} response 파싱할 Web Response 인스턴스
 * @returns {Promise<AppFetchData<T>>} 파싱된 응답 데이터
 */
const parseResponseOnce = async <T>(
  response: Response,
): Promise<AppFetchData<T>> => {
  if (isEmptyResponseBody(response)) {
    return null;
  }

  const contentType = (
    response.headers.get('content-type') || ''
  ).toLowerCase();

  // clone 대신 원본 스트림을 소비합니다. clone만 읽으면 원본 본문이 해제되지 않아
  // 연결이 풀로 회수되지 않고 버퍼가 남습니다.
  const buffer = await response.arrayBuffer();
  // Content-Length 없이(chunked 등) 비어 있는 본문도 204와 같이 null로 통일합니다.
  // 그대로 두면 JSON 파싱 실패 로그 후 빈 문자열이 반환되어 "빈 성공" 처리가 호출부마다 달라집니다.
  if (buffer.byteLength === 0) {
    return null;
  }

  try {
    const parsedData = await parseBodyByContentType<T>(
      buffer,
      response.headers,
      contentType,
    );
    if (parsedData !== NOT_MATCHED) {
      return parsedData;
    }
  } catch (error) {
    const options = parseOptionsByResponse.get(response);
    // 에러 응답은 본문이 깨졌어도 상태 코드와 원문이 더 중요하므로 2xx에만 적용합니다.
    if (
      options?.strictJson &&
      response.ok &&
      isJsonContentType(contentType.split(';', 1)[0])
    ) {
      throw createParseError(response.status);
    }
    // JSON.parse의 에러 메시지에는 응답 본문 일부가 포함되므로 이름만 남깁니다.
    (options?.logger ?? console).error(
      'Content parsing failed, executing fallback.',
      error instanceof Error ? error.name : typeof error,
    );
  }

  return parseFallbackBody(buffer, contentType);
};

/**
 * Web Response 객체의 Content-Type 및 응답 상태 코드를 분석하여 적절한 타입으로 데이터를 자동 파싱합니다.
 * JSON 변종, 바이너리 미디어/문서, FormData, Text/XML/Script 등 모든 가용 가능한 Content-Type을 지원합니다.
 *
 * @template T JSON 파싱 시 기대되는 반환 타입
 * @param {Response} response 파싱할 Web Response 인스턴스
 * @returns {Promise<AppFetchData<T>>} 파싱된 응답 데이터 Promise
 * @author jaeryeol2
 */
export const getData = <T = unknown>(
  response: Response,
): Promise<AppFetchData<T>> => {
  const cached = parsedBodyCache.get(response);
  if (cached) {
    return cached as Promise<AppFetchData<T>>;
  }

  const parsing = parseResponseOnce<T>(response);
  parsedBodyCache.set(response, parsing);
  void parsing.finally(() => releaseBodySignal(response)).catch(() => undefined);

  // 실패한 Promise가 캐시에 남으면 이후 재호출이 영구히 같은 에러로 실패합니다.
  // 그 사이 다른 호출이 캐시를 덮어썼을 수 있으므로 동일 참조일 때만 제거합니다.
  // ParseError는 본문이 이미 소비되어 다시 읽을 수 없으므로 캐시에 남겨 같은 에러를 돌려줍니다.
  parsing.catch((error: unknown) => {
    const isParseError = error instanceof Error && error.name === PARSE_ERROR_NAME;
    if (!isParseError && parsedBodyCache.get(response) === parsing) {
      parsedBodyCache.delete(response);
    }
  });

  return parsing;
};
