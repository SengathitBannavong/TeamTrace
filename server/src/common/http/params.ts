import { z } from 'zod';

export const projectIdParam = z.object({ projectId: z.uuid() });
export const groupIdParam = z.object({ groupId: z.uuid() });
