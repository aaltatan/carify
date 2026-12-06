// Ported from car-care `enums.py`. Each enum is a tuple of values plus its union type.

export const LICENSE_PLATE_TYPES = ['temporary', 'permanent'] as const;
export type LicensePlateType = (typeof LICENSE_PLATE_TYPES)[number];

export const FUEL_TYPES = ['gasoline', 'diesel', 'electric', 'hybrid', 'plug_in_hybrid', 'other'] as const;
export type FuelType = (typeof FUEL_TYPES)[number];

export const TRANSMISSION_TYPES = ['manual', 'auto', 'cvt', 'double_clutch', 'other'] as const;
export type TransmissionType = (typeof TRANSMISSION_TYPES)[number];

export const BODY_STYLES = [
  'hatchback',
  'sedan',
  'suv',
  'coupe',
  'van',
  'minivan',
  'pickup',
  'truck',
  'wagon',
  'convertible',
  'other',
] as const;
export type BodyStyle = (typeof BODY_STYLES)[number];

export const PURCHASE_STATUSES = ['new', 'used', 'demo'] as const;
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number];

export const VEHICLE_CONDITIONS = ['new', 'excellent', 'good', 'fair', 'poor'] as const;
export type VehicleCondition = (typeof VEHICLE_CONDITIONS)[number];

export const DRIVETRAIN_TYPES = ['front', 'rear', 'all_wheel', 'four_wheel'] as const;
export type DrivetrainType = (typeof DRIVETRAIN_TYPES)[number];

export const ASPIRATION_TYPES = ['naturally_aspirated', 'turbocharged', 'supercharged'] as const;
export type AspirationType = (typeof ASPIRATION_TYPES)[number];

export const TIRE_CONSTRUCTIONS = ['R', 'D', 'B', 'ZR'] as const;
export type TireConstruction = (typeof TIRE_CONSTRUCTIONS)[number];

// cabin_filter, brake_fluid, battery_check and the types after 'other' are new in Carify, for the preset schedule.
export const SERVICE_TYPES = [
  'oil_change',
  'oil_filter',
  'air_filter',
  'cabin_filter',
  'fuel_filter',
  'spark_plugs',
  'battery',
  'battery_check',
  'brakes',
  'brake_fluid',
  'tires',
  'tire_rotation',
  'alignment',
  'transmission',
  'coolant',
  'wiper_blades',
  'inspection',
  'recall',
  'repair',
  'other',
  'timing_belt',
  'drive_belt',
  'differential_fluid',
  'power_steering_fluid',
  'suspension',
  'ac_service',
] as const;
export type ServiceType = (typeof SERVICE_TYPES)[number];

export const EXPENSE_CATEGORIES = [
  'fuel',
  'charging',
  'maintenance',
  'repair',
  'parts',
  'tires',
  'insurance',
  'registration',
  'tax',
  'parking',
  'tolls',
  'cleaning',
  'other',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
