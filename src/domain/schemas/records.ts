import { z } from 'zod';

import { EXPENSE_CATEGORIES, FUEL_TYPES, SERVICE_TYPES } from '../enums';
import { quantitySchema } from '../units';
import { calendarDate, minorAmount } from './common';

const odometer = quantitySchema('length').optional();

export const serviceRecordSchema = z.object({
  date: calendarDate,
  service_type: z.enum(SERVICE_TYPES),
  odometer,
  description: z.string().default(''),
  performed_by: z.string().optional(),
  parts_replaced: z.array(z.string()).default([]),
  cost_minor: minorAmount.optional(),
  notes: z.string().default(''),
});

export const fuelLogSchema = z.object({
  date: calendarDate,
  volume: quantitySchema('volume'),
  fuel_type: z.enum(FUEL_TYPES).default('gasoline'),
  odometer,
  price_per_unit_minor: minorAmount.optional(),
  total_price_minor: minorAmount.optional(),
  station: z.string().optional(),
  is_full_tank: z.boolean().default(true),
});

export const chargingLogSchema = z.object({
  date: calendarDate,
  energy: quantitySchema('energy'),
  odometer,
  price_per_unit_minor: minorAmount.optional(),
  total_price_minor: minorAmount.optional(),
  station: z.string().optional(),
  is_full_charge: z.boolean().default(true),
});

export const expenseSchema = z.object({
  date: calendarDate,
  category: z.enum(EXPENSE_CATEGORIES),
  amount_minor: minorAmount,
  odometer,
  vendor: z.string().optional(),
  description: z.string().default(''),
  notes: z.string().default(''),
});

export type ServiceRecord = z.infer<typeof serviceRecordSchema>;
export type FuelLog = z.infer<typeof fuelLogSchema>;
export type ChargingLog = z.infer<typeof chargingLogSchema>;
export type Expense = z.infer<typeof expenseSchema>;
