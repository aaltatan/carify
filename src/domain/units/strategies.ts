export interface ConversionStrategy {
  convert(value: number, from: string, to: string): number;
}

export class MissingConversionError extends Error {
  constructor(
    readonly from: string,
    readonly to: string,
  ) {
    super(`no conversion from '${from}' to '${to}'`);
  }
}

/** One factor per unit (its size in the base unit), so every pair is the exact inverse of its reverse. */
export class LinearStrategy implements ConversionStrategy {
  constructor(private readonly factors: Readonly<Record<string, number>>) {}

  convert(value: number, from: string, to: string): number {
    const fromFactor = this.factors[from];

    const toFactor = this.factors[to];

    if (fromFactor === undefined || toFactor === undefined) {
      throw new MissingConversionError(from, to);
    }

    return (value * fromFactor) / toFactor;
  }
}

/** Explicit functions per ordered pair, keyed "from->to", for affine scales such as temperature. */
export class TableStrategy implements ConversionStrategy {
  constructor(private readonly table: Readonly<Record<string, (value: number) => number>>) {}

  convert(value: number, from: string, to: string): number {
    const fn = this.table[`${from}->${to}`];

    if (fn === undefined) {
      throw new MissingConversionError(from, to);
    }

    return fn(value);
  }
}

/** Piecewise-linear interpolation between measured points (a, b), clamped at both ends. */
export class InterpolatedStrategy implements ConversionStrategy {
  constructor(
    private readonly a: string,
    private readonly b: string,
    private readonly points: readonly (readonly [number, number])[],
  ) {}

  convert(value: number, from: string, to: string): number {
    if (from === this.a && to === this.b) {
      return interpolate(this.points, value);
    }

    if (from === this.b && to === this.a) {
      return interpolate(
        this.points.map(([x, y]) => [y, x] as const),
        value,
      );
    }

    throw new MissingConversionError(from, to);
  }
}

function interpolate(points: readonly (readonly [number, number])[], value: number): number {
  const first = points[0];

  const last = points[points.length - 1];

  const clamped = Math.min(Math.max(value, first[0]), last[0]);

  for (let i = 1; i < points.length; i++) {
    const [lowX, lowY] = points[i - 1];

    const [highX, highY] = points[i];

    if (lowX <= clamped && clamped <= highX) {
      return lowY + ((clamped - lowX) / (highX - lowX)) * (highY - lowY);
    }
  }

  return last[1];
}
