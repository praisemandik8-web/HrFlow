import type { ConversationKind } from '@prisma/client';
import { db } from '@/lib/db';
import type { SessionUser } from '@/lib/auth/current-user';

/**
 * Department scope of a head: the departments they head plus every descendant.
 * One indexed query thanks to the materialised ancestor path.
 */
export async function headedScope(userId: string): Promise<string[]> {
  const headed = await db.department.findMany({ where: { headId: userId }, select: { id: true } });
  if (headed.length === 0) return [];
  const ids = headed.map((h) => h.id);
  const descendants = await db.department.findMany({ where: { ancestorIds: { hasSome: ids } }, select: { id: true } });
  return Array.from(new Set([...ids, ...descendants.map((d) => d.id)]));
}

/** Departments whose *departmental* conversations this user may read: own department + headed subtree. */
export async function visibleDepartmentIds(user: SessionUser): Promise<string[]> {
  const scope = await headedScope(user.id);
  return Array.from(new Set([...(user.departmentId ? [user.departmentId] : []), ...scope]));
}

/** Can the user author messages on behalf of this department? Admins: any. Heads: their department and descendants. */
export async function canSpeakFor(user: SessionUser, departmentId: string): Promise<boolean> {
  if (user.role === 'ADMIN') return true;
  return (await headedScope(user.id)).includes(departmentId);
}

export async function speakableDepartmentIds(user: SessionUser): Promise<string[] | 'ALL'> {
  return user.role === 'ADMIN' ? 'ALL' : headedScope(user.id);
}

type ParticipantLike = { employeeId: string | null; departmentId: string | null };

/**
 * The single access rule for a conversation:
 *  - direct participants always have access;
 *  - PRIVATE conversations are visible to nobody else (no hierarchy, no admin override);
 *  - DEPARTMENTAL ones are also visible to members of a participant department,
 *    heads of it or of any ancestor (via headedScope), and admins.
 */
export function canAccessConversation(
  user: SessionUser,
  conv: { kind: ConversationKind; participants: ParticipantLike[] },
  visibleDeptIds: string[],
): boolean {
  if (conv.participants.some((p) => p.employeeId === user.id)) return true;
  if (conv.kind === 'PRIVATE') return false;
  if (user.role === 'ADMIN') return true;
  return conv.participants.some((p) => p.departmentId !== null && visibleDeptIds.includes(p.departmentId));
}
