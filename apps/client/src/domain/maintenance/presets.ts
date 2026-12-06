import type { FuelType, ServiceType } from '../enums';

export type PresetDef = {
  service_type: ServiceType;
  interval_km: number | null;
  interval_months: number | null;
  skipFor?: readonly FuelType[];
};

/** The default schedule new cars are seeded from, in display order. */
export class PresetRegistry {
  private readonly defs: PresetDef[] = [];

  register(def: PresetDef): this {
    if (this.defs.some((d) => d.service_type === def.service_type)) {
      throw new Error(`preset '${def.service_type}' is already registered`);
    }

    this.defs.push(def);

    return this;
  }

  forFuel(fuel: FuelType): PresetDef[] {
    return this.defs.filter((def) => !def.skipFor?.includes(fuel));
  }
}

const ENGINE_ONLY = ['electric'] as const;

// Generic intervals for a beginner; the owner's manual wins, and every item can be edited or turned off.
export const presets = new PresetRegistry()
  .register({ service_type: 'oil_change', interval_km: 10_000, interval_months: 12, skipFor: ENGINE_ONLY })
  .register({ service_type: 'air_filter', interval_km: 20_000, interval_months: 24, skipFor: ENGINE_ONLY })
  .register({ service_type: 'cabin_filter', interval_km: 15_000, interval_months: 12 })
  .register({ service_type: 'fuel_filter', interval_km: 40_000, interval_months: null, skipFor: ENGINE_ONLY })
  .register({ service_type: 'spark_plugs', interval_km: 40_000, interval_months: null, skipFor: ['electric', 'diesel'] })
  .register({ service_type: 'timing_belt', interval_km: 100_000, interval_months: 60, skipFor: ENGINE_ONLY })
  .register({ service_type: 'drive_belt', interval_km: 60_000, interval_months: 48, skipFor: ENGINE_ONLY })
  .register({ service_type: 'brakes', interval_km: 20_000, interval_months: 12 })
  .register({ service_type: 'brake_fluid', interval_km: null, interval_months: 24 })
  .register({ service_type: 'coolant', interval_km: 60_000, interval_months: 48 })
  .register({ service_type: 'transmission', interval_km: 60_000, interval_months: null })
  .register({ service_type: 'differential_fluid', interval_km: 60_000, interval_months: null })
  .register({ service_type: 'power_steering_fluid', interval_km: 60_000, interval_months: 48, skipFor: ENGINE_ONLY })
  .register({ service_type: 'tire_rotation', interval_km: 10_000, interval_months: null })
  .register({ service_type: 'alignment', interval_km: 20_000, interval_months: 12 })
  .register({ service_type: 'tires', interval_km: 50_000, interval_months: 72 })
  .register({ service_type: 'suspension', interval_km: 20_000, interval_months: 12 })
  .register({ service_type: 'battery_check', interval_km: null, interval_months: 12 })
  .register({ service_type: 'battery', interval_km: null, interval_months: 48 })
  .register({ service_type: 'ac_service', interval_km: null, interval_months: 24 })
  .register({ service_type: 'wiper_blades', interval_km: null, interval_months: 12 })
  .register({ service_type: 'inspection', interval_km: null, interval_months: 12 });
