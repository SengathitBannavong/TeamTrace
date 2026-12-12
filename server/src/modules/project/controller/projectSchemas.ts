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

export const createProjectBody = z
  .strictObject({
    name: z.string().trim().min(3).max(100),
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

// US-07: only the analysis settings are editable here; the AC names weights and k.
export const updateProjectBody = z
  .strictObject({ weights: weights.optional(), flagThresholdK: flagThresholdK.optional() })
  .refine((b) => b.weights !== undefined || b.flagThresholdK !== undefined, {
    message: 'Nothing to update',
  });

export const projectIdParam = z.object({ projectId: z.uuid() });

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
