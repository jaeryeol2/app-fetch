# app-fetch Testing Standards

This document defines what a test must cover to satisfy Rule 9 of `AGENTS.md`: the 8 target environments, dynamic/varied scenario generation, SSR/CSR dual mode, instance isolation, data formats, failure handling, file location, and the lint/compile gate.

---

## 1. Coding Standards Apply to Tests
Test code is held to the same standards as `src/`: Zero-Dependency, the ban on
`any`, the `switch` threshold, the `forEach` ban and the loop/pre-allocation
rules. They are not restated here — see
[Coding Standards](coding-standards.md) and
[Core Architecture & Standards](app-fetch-core.md), which are the single source
of truth for them.

---

## 2. Scope of the 8 Core Target Environments
The harness must perform unit tests against the following 8 target environments:
1. **Vue 3** (CSR environment — native browser AJAX and reactive state)
2. **Nuxt 3** (SSR & CSR dual-mode environment)
3. **React 18/19** (CSR environment — client state and component lifecycle)
4. **Next.js App Router** (SSR Server Component / Server Action & CSR Hydration communication)
5. **NestJS / Node.js Backend** (backend service singleton injection and inter-server communication)
6. **JSP / Legacy HTML** (`dist/app-fetch.min.js` IIFE script tag and `window.appFetch`)
7. **Server Template Engines** (Handlebars, EJS, Thymeleaf pre-binding SSR)
8. **Bundle Validation** (ESM `app-fetch.mjs`, CJS `app-fetch.cjs`, IIFE integrity)

Real runtimes cover React and Vue (`real-csr.test.ts`, `real-ssr.test.ts`), Chrome (`browser-smoke.mjs`), Next.js (`next-smoke.mjs`) and Node (`runtime-smoke.mjs`). Nuxt, NestJS and template engines are covered only by call patterns on a mocked `fetch`; do not describe those as verified in the real framework.

---

## 3. Mandatory Dynamic/Random Varied Scenario Validation Principle (Dynamic & Varied Testing Architecture)
- **Strictly forbid reusing static fixtures**: Exclude fixed, hardcoded data, and dynamically generate varied data on every run.
- **Dynamic variable elements**:
  - Random values (`Math.random()`, `Date.now()`, random UUID/strings)
  - Variable query keys/values (arrays, nested objects, Date, Map, Set, RegExp, etc.)
  - Random timeouts and network delays (ms)
  - Dynamically randomized HTTP error status codes (drawn variably from 400–599)
  - Various body payload types (JSON, Blob, FormData, plain text, Uint8Array binary, etc.)
  - Dynamic auth tokens and individual header combinations
  - Variable exponential backoff factors (factor, initialDelay, maxRetries)
- Prevent tests from meaninglessly passing by repeating the same pattern every time; maintain a fully dynamic test architecture so that boundary conditions (edge cases) and variable parameter combinations are evaluated differently on every run.

---

## 4. SSR & CSR Dual-Mode Integrated Validation Rule
- When writing and running tests for Next.js (App Router / Pages Router), Nuxt 3, and JSP / legacy HTML / template engine environments, you must integrate-test both **server-side rendering (SSR: Node.js server environment)** and **client-side rendering (CSR: browser DOM / hydration environment)**, both independently and in combined scenarios.

---

## 5. Mandatory `appFetch.create()` Instance Validation Principle
- When writing unit tests, you must include not only direct calls to the base `appFetch` function, but also tests for creating a custom instance via `appFetch.create()`, verifying the inheritance/merging behavior of default options (`baseURL`, `headers`, `timeout`, etc.), and validating isolation between multiple instances.

---

## 6. Various Data Format Validation Principle
- Beyond typical JSON payloads, you must include and verify request-body and response-parsing (`getData`) scenarios for `FormData`, `File`/`Blob` uploads, `URLSearchParams`, plain text, and binary (`application/octet-stream`, images/PDF, etc.) formats.

---

## 7. Mandatory Failure & Error-Handling Scenario Validation Principle
- Beyond the 200 OK success case, you must fully cover failure and error-handling scenarios in the test suite: HTTP 4xx/5xx error responses, timeout occurrence (`AbortError`), `HttpError` exception handling, automatic retry/delay retry failures and `onError` interceptor exception collection, query circular-reference errors, and error-object wrapping via the `returnError` helper.

---

## 8. Strict Test File Location Principle
- All unit tests must **always be created and written only under the `tests/` folder**. The suite is committed to the repository and run by CI (`.github/workflows/ci.yml`) on every push and pull request.
- Temporary or throwaway test scripts go under `tests/tmp/`, which is registered in `.gitignore` and never committed.

---

## 9. Readability and Lint/Compile Validation
- After modifying code, always run `npm run build` and `npm test` to confirm that bundle generation, type checking, linting, and unit tests all complete successfully at 100%.
