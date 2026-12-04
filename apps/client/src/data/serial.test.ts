import { test, expect } from 'vitest';

import { serial } from './serial';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test('runs jobs one at a time in call order', async () => {
  const run = serial();

  const log: string[] = [];

  const job = (n: number, ms: number) => async () => {
    log.push(`s${n}`);

    await sleep(ms);

    log.push(`e${n}`);
  };

  await Promise.all([run(job(1, 30)), run(job(2, 5)), run(job(3, 15))]);

  expect(log).toEqual(['s1', 'e1', 's2', 'e2', 's3', 'e3']);
});

test('a rejected job does not block the next', async () => {
  const run = serial();

  const failing = run(async () => {
    throw new Error('boom');
  });

  await expect(failing).rejects.toThrow('boom');

  expect(await run(async () => 'ok')).toBe('ok');
});
