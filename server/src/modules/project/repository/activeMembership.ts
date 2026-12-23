import type { Prisma } from '../../../generated/prisma/client.js';

/**
 * The Student's active Group membership in a Project, read under a lock on their project_member row.
 * Every path that puts a Student in a Group reads it first, so two at once cannot both see "no Group" (BR-01).
 */
export async function lockActiveMembership(
  tx: Prisma.TransactionClient,
  projectId: string,
  userId: string,
) {
  await tx.$queryRaw`
    SELECT user_id FROM project_member
    WHERE project_id = ${projectId}::uuid AND user_id = ${userId}::uuid FOR UPDATE`;
  return tx.group_member.findFirst({
    where: { user_id: userId, status: 'ACTIVE', student_group: { project_id: projectId } },
    select: { id: true, group_id: true, is_leader: true },
  });
}
