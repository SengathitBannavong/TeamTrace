import { z } from 'zod';
import { DEFAULT_SETTINGS } from '../domain/ProjectConfig.js';

// Limits: spec/03-use-cases.md → Input limits.
const weight = z.number().int().min(0).max(100);

export const weights = z
  .strictObject({ I1: weight, I2: weight, I3: weight, I4: weight, I5: weight, I6: weight })
  .refine((w) => Object.values(w).reduce((sum, v) => sum + v, 0) === 100, {
    message: 'Indicator weights must sum to 100',
  });

export const flagThresholdK = z.number().min(0.1).max(0.9);

const day = z.iso.date().transform((s) => new Date(`${s}T00:00:00Z`));

// YYYYS: a 4-digit year and term 1–3, e.g. 20261.
export const term = z
  .string()
  .trim()
  .regex(/^\d{4}[1-3]$/, 'Term must be YYYYS with S from 1 to 3, e.g. 20261');
export const courseCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{2,20}$/, 'Course Code must be 2-20 letters or digits, e.g. IT4490');
export const classCode = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9]{1,20}$/, 'Class Code must be 1-20 letters or digits, e.g. 157240');

export const createProjectBody = z
  .strictObject({
    name: z.string().trim().min(3).max(100),
    term,
    courseCode,
    classCode,
    startDate: day,
    endDate: day,
    minGroupSize: z.number().int().min(1).max(10).optional(),
    maxGroupSize: z.number().int().min(1).max(10).optional(),
    flagThresholdK: flagThresholdK.optional(),
    warmUpWeeks: z.number().int().min(0).max(6).optional(),
    weights: weights.optional(),
  })
  .superRefine((p, ctx) => {
    if (p.endDate <= p.startDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'End date must be after start date',
      });
    }
    const min = p.minGroupSize ?? DEFAULT_SETTINGS.minGroupSize;
    const max = p.maxGroupSize ?? DEFAULT_SETTINGS.maxGroupSize;
    if (min > max) {
      ctx.addIssue({
        code: 'custom',
        path: ['minGroupSize'],
        message: 'Minimum Group size must not exceed the maximum',
      });
    }
  });

// US-07 analysis settings, plus the Term fields and the end date (#130).
export const updateProjectBody = z
  .strictObject({
    weights: weights.optional(),
    flagThresholdK: flagThresholdK.optional(),
    term: term.optional(),
    courseCode: courseCode.optional(),
    classCode: classCode.optional(),
    endDate: day.optional(),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), {
    message: 'Nothing to update',
  });

export const projectIdParam = z.object({ projectId: z.uuid() });
export const projectStudentParam = z.object({ projectId: z.uuid(), userId: z.uuid() });

// FR40: the Student must accept the data notice; the server records it, so it checks it too.
export const joinProjectBody = z.strictObject({
  joinCode: z.string().trim().min(1),
  acceptDataNotice: z.literal(true),
});

export const deleteProjectBody = z.strictObject({
  confirmationName: z.string().min(1).max(200),
});

export const groupIdParam = z.object({ groupId: z.uuid() });

export const transferLeaderBody = z.strictObject({ newLeaderId: z.uuid() });

export const groupingLockBody = z.strictObject({ locked: z.boolean() });

export const assignStudentBody = z.strictObject({ targetGroupId: z.uuid() });
