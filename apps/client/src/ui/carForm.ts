import type {
  AspirationType,
  BodyStyle,
  DrivetrainType,
  FuelType,
  LicensePlateType,
  PurchaseStatus,
  TransmissionType,
} from '../domain/enums';
import { fromMinor, toMinor } from '../domain/money';
import { parseLocaleNumber } from '../domain/numbers';
import { type VehicleProfile, vehicleProfileSchema } from '../domain/schemas';

/** A number typed with its unit. */
export type QuantityInput = { text: string; unit: string };

type UnitPrefs = { currency: string; length: string; volume: string; pressure: string; fuel_efficiency: string };

/** Everything the car form edits, as the text the user typed. */
export type CarForm = {
  make: string;
  model: string;
  year: string;
  nickname: string;
  vin: string;
  plate: string;
  plate_type: LicensePlateType;
  color: string;
  body_style: BodyStyle;
  transmission: TransmissionType;
  drivetrain: DrivetrainType;
  fuel_type: FuelType;
  tank: QuantityInput;
  efficiency: QuantityInput;
  cylinders: string;
  cylinder_size: QuantityInput;
  aspiration: AspirationType;
  horsepower: string;
  doors: string;
  seats: string;
  tire_width: string;
  aspect_ratio: string;
  rim: string;
  load_index: string;
  speed_index: string;
  pressure_front: QuantityInput;
  pressure_rear: QuantityInput;
  insurance_company: string;
  policy_number: string;
  insurance_expiry: string;
  registration_number: string;
  registration_expiry: string;
  purchase_date: string;
  purchase_price: string;
  purchase_odometer: QuantityInput;
  purchase_status: PurchaseStatus;
};

export type CarFormErrors = Partial<Record<keyof CarForm, string>>;

export type CarFormResult = { ok: true; profile: VehicleProfile } | { ok: false; errors: CarFormErrors };

const SPEC_DEFAULTS = {
  body_style: 'sedan',
  transmission: 'auto',
  drivetrain: 'front',
  fuel_type: 'gasoline',
  aspiration: 'naturally_aspirated',
} as const;

export function emptyCarForm(prefs: UnitPrefs): CarForm {
  const q = (unit: string): QuantityInput => ({ text: '', unit });

  return {
    make: '',
    model: '',
    year: '',
    nickname: '',
    vin: '',
    plate: '',
    plate_type: 'permanent',
    color: '',
    ...SPEC_DEFAULTS,
    tank: q(prefs.volume),
    efficiency: q(prefs.fuel_efficiency),
    cylinders: '',
    cylinder_size: q('cc'),
    horsepower: '',
    doors: '',
    seats: '',
    tire_width: '',
    aspect_ratio: '',
    rim: '',
    load_index: '',
    speed_index: '',
    pressure_front: q(prefs.pressure),
    pressure_rear: q(prefs.pressure),
    insurance_company: '',
    policy_number: '',
    insurance_expiry: '',
    registration_number: '',
    registration_expiry: '',
    purchase_date: '',
    purchase_price: '',
    purchase_odometer: q(prefs.length),
    purchase_status: 'new',
  };
}

const str = (n: number | undefined) => (n === undefined ? '' : String(n));

const qin = (q: { value: number; unit: string } | undefined, unit: string): QuantityInput =>
  q === undefined ? { text: '', unit } : { text: String(q.value), unit: q.unit };

export function toCarForm(profile: VehicleProfile, prefs: UnitPrefs): CarForm {
  const empty = emptyCarForm(prefs);

  const spec = profile.specification;

  const tires = profile.tires;

  const paper = profile.insurance_and_registration;

  const purchase = profile.purchase_info;

  return {
    ...empty,
    make: profile.make,
    model: profile.model,
    year: String(profile.year),
    nickname: profile.nickname ?? '',
    vin: profile.identifier?.vin ?? '',
    plate: profile.identifier?.license_plate?.value ?? '',
    plate_type: profile.identifier?.license_plate?.type ?? empty.plate_type,
    ...(spec && {
      color: spec.color,
      body_style: spec.body_style,
      transmission: spec.transmission_type,
      drivetrain: spec.drivetrain,
      fuel_type: spec.fuel.type,
      tank: qin(spec.fuel.tank_capacity, prefs.volume),
      efficiency: qin(spec.fuel.efficiency, prefs.fuel_efficiency),
      cylinders: str(spec.engine.cylinders_count),
      cylinder_size: qin(spec.engine.cylinder_size, 'cc'),
      aspiration: spec.engine.aspiration,
      horsepower: str(spec.horsepower),
      doors: str(spec.doors_count),
      seats: str(spec.seats_count),
    }),
    ...(tires && {
      tire_width: String(tires.width.value),
      aspect_ratio: String(Math.round(tires.aspect_ratio * 100)),
      rim: String(tires.rim_diameter.value),
      load_index: String(tires.load_index),
      speed_index: tires.max_speed_index,
      pressure_front: qin(tires.default_pressure.front_left, prefs.pressure),
      pressure_rear: qin(tires.default_pressure.rear_left, prefs.pressure),
    }),
    insurance_company: paper?.insurance_company ?? '',
    policy_number: paper?.insurance_policy_number ?? '',
    insurance_expiry: paper?.insurance_expiry_date ?? '',
    registration_number: paper?.registration_number ?? '',
    registration_expiry: paper?.registration_expiry_date ?? '',
    purchase_date: purchase?.date ?? '',
    purchase_price: purchase ? String(fromMinor(purchase.price_minor, prefs.currency)) : '',
    purchase_odometer: qin(purchase?.odometer_at_purchase, prefs.length),
    purchase_status: purchase?.status ?? empty.purchase_status,
  };
}

// Where a schema error lands in the form.
const FIELD_OF_PATH: Record<string, keyof CarForm> = {
  make: 'make',
  model: 'model',
  year: 'year',
  'identifier.vin': 'vin',
  'identifier.license_plate.value': 'plate',
  'tires.load_index': 'load_index',
  'tires.max_speed_index': 'speed_index',
  'tires.aspect_ratio': 'aspect_ratio',
  'purchase_info.date': 'purchase_date',
  'purchase_info.price_minor': 'purchase_price',
};

/** Parses the typed text (Arabic digits included) and validates it with the domain schema. */
export function fromCarForm(form: CarForm, prefs: UnitPrefs): CarFormResult {
  const errors: CarFormErrors = {};

  const num = (field: keyof CarForm, text: string): number | undefined => {
    if (text.trim() === '') {
      return undefined;
    }

    const value = parseLocaleNumber(text);

    if (value === null) {
      errors[field] = 'invalid';

      return undefined;
    }

    return value;
  };

  const qty = (field: keyof CarForm, input: QuantityInput) => {
    const value = num(field, input.text);

    return value === undefined ? undefined : { value, unit: input.unit };
  };

  const compact = <T extends object>(obj: T): T | undefined => {
    const entries = Object.entries(obj).filter(([, v]) => v !== undefined && v !== '');

    return entries.length === 0 ? undefined : (Object.fromEntries(entries) as T);
  };

  const specTyped = compact({
    color: form.color,
    tank: form.tank.text,
    efficiency: form.efficiency.text,
    cylinders: form.cylinders,
    cylinder_size: form.cylinder_size.text,
    horsepower: form.horsepower,
    doors: form.doors,
    seats: form.seats,
  });

  const specChanged = (Object.keys(SPEC_DEFAULTS) as (keyof typeof SPEC_DEFAULTS)[]).some(
    (key) => form[key] !== SPEC_DEFAULTS[key],
  );

  const specification =
    specTyped || specChanged
      ? {
          color: form.color,
          body_style: form.body_style,
          transmission_type: form.transmission,
          drivetrain: form.drivetrain,
          engine: compact({
            cylinders_count: num('cylinders', form.cylinders),
            cylinder_size: qty('cylinder_size', form.cylinder_size),
            aspiration: form.aspiration,
          }),
          fuel: compact({
            type: form.fuel_type,
            tank_capacity: qty('tank', form.tank),
            efficiency: qty('efficiency', form.efficiency),
          }),
          horsepower: num('horsepower', form.horsepower),
          doors_count: num('doors', form.doors),
          seats_count: num('seats', form.seats),
        }
      : undefined;

  const width = num('tire_width', form.tire_width);

  const ratio = num('aspect_ratio', form.aspect_ratio);

  const rim = num('rim', form.rim);

  const front = qty('pressure_front', form.pressure_front);

  const rear = qty('pressure_rear', form.pressure_rear);

  const tires = compact({
    width: width === undefined ? undefined : { value: width, unit: 'mm' },
    aspect_ratio: ratio === undefined ? undefined : ratio / 100,
    rim_diameter: rim === undefined ? undefined : { value: rim, unit: 'in' },
    load_index: num('load_index', form.load_index),
    max_speed_index: form.speed_index || undefined,
    default_pressure:
      front && rear ? { front_left: front, front_right: front, rear_left: rear, rear_right: rear } : undefined,
  });

  const price = num('purchase_price', form.purchase_price);

  const purchase =
    form.purchase_date !== '' || price !== undefined
      ? compact({
          date: form.purchase_date,
          price_minor: price === undefined ? 0 : toMinor(price, prefs.currency),
          status: form.purchase_status,
          odometer_at_purchase: qty('purchase_odometer', form.purchase_odometer),
        })
      : undefined;

  if (purchase !== undefined && form.purchase_date === '') {
    errors.purchase_date = 'required';
  }

  const year = num('year', form.year);

  const raw = compact({
    make: form.make.trim(),
    model: form.model.trim(),
    year,
    nickname: form.nickname.trim(),
    identifier: compact({
      vin: form.vin.trim(),
      license_plate: form.plate.trim() ? { value: form.plate.trim(), type: form.plate_type } : undefined,
    }),
    specification,
    tires,
    insurance_and_registration: compact({
      insurance_company: form.insurance_company.trim(),
      insurance_policy_number: form.policy_number.trim(),
      insurance_expiry_date: form.insurance_expiry,
      registration_number: form.registration_number.trim(),
      registration_expiry_date: form.registration_expiry,
    }),
    purchase_info: purchase,
  });

  const parsed = vehicleProfileSchema.safeParse(raw ?? {});

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = FIELD_OF_PATH[issue.path.join('.')];

      if (field !== undefined && errors[field] === undefined) {
        errors[field] = issue.message;
      }
    }

    if (Object.keys(errors).length === 0) {
      errors.make = parsed.error.issues[0]?.message ?? 'invalid';
    }
  }

  if (Object.keys(errors).length > 0 || !parsed.success) {
    return { ok: false, errors };
  }

  return { ok: true, profile: parsed.data };
}
