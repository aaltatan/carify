/** A FIFO queue: each job starts only after the previous one settles, whether it resolved or rejected. */
export function serial(): <T>(job: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();

  return <T>(job: () => Promise<T>): Promise<T> => {
    const result = tail.then(job);

    tail = result.catch(() => undefined);

    return result;
  };
}
