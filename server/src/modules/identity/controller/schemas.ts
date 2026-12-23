import { z } from 'zod';

// Lengths match app_user columns; 72 is bcrypt's input limit (spec/07-api.md, POST /auth/login).
export const displayName = z.string().trim().min(1).max(100);
export const email = z.string().trim().toLowerCase().pipe(z.email().max(255));
export const password = z.string().min(8).max(72);
// MSSV; an empty text means none.
export const studentCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^([A-Z0-9]{5,20})?$/)
  .transform((code) => code || null)
  .optional();
