import { defineConfig } from 'vitest/config';

// 실패한 무작위 입력을 재현하려면 로그의 시드로 다시 실행합니다: TEST_SEED=<값> npm test
const seed = process.env.TEST_SEED ?? String(Date.now() % 2 ** 31);
console.log(`TEST_SEED=${seed}`);

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['./tests/harness/seed.ts'],
    env: { TEST_SEED: seed },
  },
});
