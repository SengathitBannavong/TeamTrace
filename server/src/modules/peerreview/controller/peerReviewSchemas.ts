import { z } from 'zod';

export const projectIdParam = z.object({ projectId: z.uuid() });
export const roundIdParam = z.object({ roundId: z.uuid() });

export const openRoundBody = z.strictObject({
  closesAt: z.iso.datetime().transform((value) => new Date(value)),
});

export const extendRoundBody = z.strictObject({
  closesAt: z.iso.datetime().transform((value) => new Date(value)),
});

export const saveDraftBody = z.strictObject({
  ratings: z.array(
    z.strictObject({
      rateeMemberId: z.uuid(),
      score: z.number().int().min(1).max(5),
      comment: z.string().trim().min(1).max(1000),
    }),
  ),
});
