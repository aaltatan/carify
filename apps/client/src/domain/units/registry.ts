import {
  type ConversionStrategy,
  InterpolatedStrategy,
  LinearStrategy,
  TableStrategy,
} from './strategies';

export type FamilyId =
  | 'length'
  | 'mass'
  | 'volume'
  | 'pressure'
  | 'speed'
  | 'fuel_efficiency'
  | 'energy'
  | 'voltage'
  | 'temperature'
  | 'battery_level';

export interface UnitFamily {
  id: FamilyId;
  units: readonly string[];
  base: string;
  strategy: ConversionStrategy;
}

export class DuplicateFamilyError extends Error {
  constructor(readonly family: FamilyId) {
    super(`unit family '${family}' is already registered`);
  }
}

export class UnitNotSupportedError extends Error {
  constructor(
    readonly from: string,
    readonly to: string,
    readonly family: FamilyId,
  ) {
    super(`conversion from '${from}' to '${to}' is not supported in '${family}'`);
  }
}

/** Every unit family the app knows, looked up by family id: a unit code alone is ambiguous ('V'). */
export class UnitRegistry {
  private readonly byId = new Map<FamilyId, UnitFamily>();

  register(family: UnitFamily): this {
    if (this.byId.has(family.id)) {
      throw new DuplicateFamilyError(family.id);
    }

    this.byId.set(family.id, family);

    return this;
  }

  family(id: FamilyId): UnitFamily {
    const family = this.byId.get(id);

    if (family === undefined) {
      throw new Error(`unit family '${id}' is not registered`);
    }

    return family;
  }

  has(id: FamilyId, unit: string): boolean {
    return this.byId.get(id)?.units.includes(unit) ?? false;
  }

  convert(value: number, id: FamilyId, from: string, to: string): number {
    if (!this.has(id, from) || !this.has(id, to)) {
      throw new UnitNotSupportedError(from, to, id);
    }

    if (from === to) {
      return value;
    }

    return this.family(id).strategy.convert(value, from, to);
  }

  families(): FamilyId[] {
    return [...this.byId.keys()];
  }
}

export function linearFamily(
  id: FamilyId,
  base: string,
  factors: Readonly<Record<string, number>>,
): UnitFamily {
  return { id, base, units: Object.keys(factors), strategy: new LinearStrategy(factors) };
}

export function tableFamily(
  id: FamilyId,
  base: string,
  table: Readonly<Record<string, (value: number) => number>>,
): UnitFamily {
  const units = [...new Set(Object.keys(table).flatMap((key) => key.split('->')))];

  return { id, base, units, strategy: new TableStrategy(table) };
}

export function interpolatedFamily(
  id: FamilyId,
  a: string,
  b: string,
  points: readonly (readonly [number, number])[],
): UnitFamily {
  return { id, base: a, units: [a, b], strategy: new InterpolatedStrategy(a, b, points) };
}
