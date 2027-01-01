/**
 * 테스트의 난수를 TEST_SEED 기반으로 바꿔, 무작위 입력으로 실패한 실행을 그대로 재현할 수 있게 합니다.
 * 시드는 실행마다 달라지므로 동적 데이터 원칙은 유지됩니다.
 */

let state = Number(process.env.TEST_SEED) >>> 0;

/** mulberry32 */
Math.random = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};

crypto.randomUUID = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const digit = Math.floor(Math.random() * 16);
    return (char === 'x' ? digit : (digit & 0x3) | 0x8).toString(16);
  }) as ReturnType<Crypto['randomUUID']>;
