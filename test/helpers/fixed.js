// Runs `run` with the time of day and Math.random fixed, so a recording of it repeats exactly.
export function fixed(run) {
  const RealDate = Date,
    random = Math.random,
    at = new RealDate(2026, 0, 1, 10, 9, 30).getTime();
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [at]));
    }
    static now() {
      return at;
    }
  };
  let seed = 1;
  Math.random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  return run().finally(() => {
    globalThis.Date = RealDate;
    Math.random = random;
  });
}
