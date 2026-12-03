import { z } from 'zod';

import { PURCHASE_STATUSES, VEHICLE_CONDITIONS } from '../enums';
import { quantitySchema } from '../units';
import { calendarDate, minorAmount } from './common';

// Optional parts in Carify: the owner can record just the expiry dates that drive reminders.
export const insuranceAndRegistrationSchema = z.object({
  insurance_policy_number: z.string().optional(),
  insurance_company: z.string().optional(),
  insurance_expiry_date: calendarDate.optional(),
  registration_number: z.string().optional(),
  registration_expiry_date: calendarDate.optional(),
});

export const sellerInfoSchema = z.object({
  name: z.string(),
  city: z.string().optional(),
  address: z.string().optional(),
  phone_number: z.string().optional(),
  email: z.string().optional(),
});

export const purchaseInfoSchema = z.object({
  date: calendarDate,
  price_minor: minorAmount,
  status: z.enum(PURCHASE_STATUSES).default('new'),
  condition: z.enum(VEHICLE_CONDITIONS).optional(),
  odometer_at_purchase: quantitySchema('length').optional(),
  seller: sellerInfoSchema.optional(),
  notes: z.string().default(''),
});

export type InsuranceAndRegistration = z.infer<typeof insuranceAndRegistrationSchema>;
export type PurchaseInfo = z.infer<typeof purchaseInfoSchema>;
